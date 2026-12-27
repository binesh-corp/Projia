//! The chat relay against a real Postgres and Redis. Each test has its own schema, lock
//! namespace and workspace (so its own channels).

use std::time::Duration;

use ai_hub::chat_relay::{ChatRelay, channel};
use ai_hub::config::Config;
use ai_hub::relay::{Hub, PARTITIONS};
use futures_util::StreamExt;
use redis::aio::PubSubStream;
use serde_json::{Value, json};
use tokio_postgres::{Client, NoTls};
use uuid::Uuid;

const SCHEMA: &str = include_str!("schema.sql");

struct World {
    config: Config,
    db: Client,
    workspace: Uuid,
}

async fn world() -> World {
    let name = format!("chat_test_{}", Uuid::new_v4().simple());
    let mut config = Config::from_env().expect("test environment");
    config.queue = name.clone();
    config.lock_namespace = (Uuid::new_v4().as_u128() % 1_000_000) as i32 + 1;
    config.chat_worker_credential = None;

    let (db, driver) = config.database.connect(NoTls).await.unwrap();
    tokio::spawn(driver);
    db.batch_execute(&format!("CREATE SCHEMA {name}; SET search_path = {name}; {SCHEMA}"))
        .await
        .unwrap();
    config.database.options(format!("-c search_path={name}"));
    let workspace = Uuid::new_v4();
    db.execute("INSERT INTO workspaces VALUES ($1::text::uuid, 'acme')", &[&workspace.to_string()])
        .await
        .unwrap();
    World { config, db, workspace }
}

impl World {
    /// The row `record_chat_event` writes. Returns its event_id.
    async fn add(&self, conversation: Uuid, number: i32) -> String {
        let current = json!({ "recipients": ["u1", "u2"], "data": { "n": number } }).to_string();
        self.db
            .query_one(
                "INSERT INTO domain_events (type, workspace_id, entity_type, entity_id, origin, current) \
                 VALUES ('chat.message.created', $1::text::uuid, 'conversation', $2::text::uuid, 'chat', $3::text::jsonb) \
                 RETURNING event_id::text",
                &[&self.workspace.to_string(), &conversation.to_string(), &current],
            )
            .await
            .unwrap()
            .get(0)
    }

    async fn pending(&self) -> i64 {
        self.db
            .query_one("SELECT count(*) FROM domain_events WHERE published_at IS NULL", &[])
            .await
            .unwrap()
            .get(0)
    }

    async fn listen(&self) -> PubSubStream {
        let client = redis::Client::open(self.config.redis_url.as_str()).unwrap();
        let mut pubsub = client.get_async_pubsub().await.unwrap();
        pubsub.psubscribe(format!("chat:{}:*", self.workspace)).await.unwrap();
        pubsub.into_on_message()
    }

    async fn relay(&self) -> ChatRelay {
        let mut relay = ChatRelay::connect(&self.config).await.unwrap();
        relay.rebalance().await.unwrap();
        relay
    }

    /// A worker added in the panel, as Django stores it.
    async fn register(&self, credential: &str) {
        self.db
            .execute(
                "INSERT INTO chat_workers (credential_hash) VALUES (encode(sha256(convert_to($1, 'UTF8')), 'hex'))",
                &[&credential],
            )
            .await
            .unwrap();
    }

    /// (status, partition_count, has a heartbeat)
    async fn worker(&self) -> (String, i16, bool) {
        let row = self
            .db
            .query_one("SELECT status, partition_count, last_heartbeat_at IS NOT NULL FROM chat_workers", &[])
            .await
            .unwrap();
        (row.get(0), row.get(1), row.get(2))
    }
}

/// The next `count` messages as (channel, body), and proof that no more follow.
async fn receive(stream: &mut PubSubStream, count: usize) -> Vec<(String, Value)> {
    let mut messages = Vec::new();
    while messages.len() < count {
        let message = tokio::time::timeout(Duration::from_secs(5), stream.next()).await.unwrap().unwrap();
        let body = serde_json::from_str(&message.get_payload::<String>().unwrap()).unwrap();
        messages.push((message.get_channel_name().to_string(), body));
    }
    assert!(tokio::time::timeout(Duration::from_millis(200), stream.next()).await.is_err());
    messages
}

fn numbers(messages: &[(String, Value)], name: &str) -> Vec<i64> {
    messages
        .iter()
        .filter(|(channel, _)| channel == name)
        .map(|(_, body)| body["data"]["n"].as_i64().unwrap())
        .collect()
}

fn run<F: Future<Output = ()>>(test: F) {
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(test);
}

#[test]
fn the_channel_names_workspace_and_conversation() {
    assert_eq!(channel("w", "c"), "chat:w:c");
}

#[test]
fn an_event_is_published_on_its_channel_in_the_shape_live_reads() {
    run(async {
        let world = world().await;
        let mut stream = world.listen().await;
        let mut relay = world.relay().await;
        let conversation = Uuid::new_v4();
        let event_id = world.add(conversation, 1).await;

        assert_eq!(relay.relay_batch().await.unwrap(), 1);

        let messages = receive(&mut stream, 1).await;
        assert_eq!(messages[0].0, format!("chat:{}:{conversation}", world.workspace));
        assert_eq!(
            messages[0].1,
            json!({
                "id": event_id,
                "type": "message.created",
                "workspace_id": world.workspace.to_string(),
                "workspace_slug": "acme",
                "project_id": null,
                "conversation_id": conversation.to_string(),
                "recipients": ["u1", "u2"],
                "data": { "n": 1 },
            })
        );
        assert_eq!(world.pending().await, 0);
    });
}

#[test]
fn one_conversation_is_published_in_order_across_batches() {
    run(async {
        let world = world().await;
        let mut stream = world.listen().await;
        let mut relay = world.relay().await;
        let conversation = Uuid::new_v4();
        for number in 0..450 {
            world.add(conversation, number).await;
        }

        while relay.relay_batch().await.unwrap() > 0 {}

        let messages = receive(&mut stream, 450).await;
        let name = channel(&world.workspace.to_string(), &conversation.to_string());
        assert_eq!(numbers(&messages, &name), (0..450).collect::<Vec<_>>());
    });
}

#[test]
fn two_conversations_each_keep_their_own_order_over_two_relays() {
    run(async {
        let world = world().await;
        let mut stream = world.listen().await;
        let mut first = world.relay().await;
        let mut second = world.relay().await;
        first.rebalance().await.unwrap();
        second.rebalance().await.unwrap();
        assert_eq!(first.partitions().len(), 8);
        assert_eq!(second.partitions().len(), 8);
        let conversations: Vec<Uuid> = (0..20).map(|_| Uuid::new_v4()).collect();
        for number in 0..10 {
            for conversation in &conversations {
                world.add(*conversation, number).await;
            }
        }

        let a = first.relay_batch().await.unwrap();
        let b = second.relay_batch().await.unwrap();

        // one workspace, yet both get work: the partition is the conversation's
        assert!(a > 0 && b > 0);
        assert_eq!(a + b, 200);
        let messages = receive(&mut stream, 200).await;
        for conversation in &conversations {
            let name = channel(&world.workspace.to_string(), &conversation.to_string());
            assert_eq!(numbers(&messages, &name), (0..10).collect::<Vec<_>>());
        }
    });
}

#[test]
fn pending_events_are_published_after_a_relay_drops() {
    run(async {
        let world = world().await;
        let mut stream = world.listen().await;
        let first = world.relay().await;
        let mut second = world.relay().await;
        assert!(second.partitions().is_empty());
        let conversation = Uuid::new_v4();
        for number in 0..5 {
            world.add(conversation, number).await;
        }
        assert_eq!(second.relay_batch().await.unwrap(), 0);

        drop(first);
        tokio::time::sleep(Duration::from_millis(500)).await;
        second.rebalance().await.unwrap();
        assert_eq!(second.partitions().len(), PARTITIONS as usize);
        assert_eq!(second.relay_batch().await.unwrap(), 5);

        let name = channel(&world.workspace.to_string(), &conversation.to_string());
        assert_eq!(numbers(&receive(&mut stream, 5).await, &name), vec![0, 1, 2, 3, 4]);
        assert_eq!(world.pending().await, 0);
    });
}

#[test]
fn a_registered_worker_reports_its_heartbeat_and_partitions() {
    run(async {
        let mut world = world().await;
        world.register("secret").await;
        world.config.chat_worker_credential = Some("secret".into());

        let _relay = world.relay().await;

        assert_eq!(world.worker().await, ("active".to_string(), PARTITIONS as i16, true));
    });
}

#[test]
fn an_unknown_credential_gets_no_partitions() {
    run(async {
        let mut world = world().await;
        world.register("secret").await;
        world.config.chat_worker_credential = Some("wrong".into());

        assert!(ChatRelay::connect(&world.config).await.is_err());

        assert_eq!(world.worker().await, ("pending".to_string(), 0, false));
    });
}

#[test]
fn a_disabled_worker_stops_and_the_others_take_over() {
    run(async {
        let mut world = world().await;
        world.register("secret").await;
        let mut built_in = world.relay().await;
        world.config.chat_worker_credential = Some("secret".into());
        let mut worker = world.relay().await;
        built_in.rebalance().await.unwrap();
        worker.rebalance().await.unwrap();
        assert_eq!(worker.partitions().len(), 8);

        world
            .db
            .execute("UPDATE chat_workers SET status = 'disabled', partition_count = 0", &[])
            .await
            .unwrap();
        assert!(worker.rebalance().await.is_err());
        drop(worker);
        tokio::time::sleep(Duration::from_millis(500)).await;
        built_in.rebalance().await.unwrap();

        assert_eq!(built_in.partitions().len(), PARTITIONS as usize);
        assert_eq!(world.worker().await.1, 0);
    });
}

#[test]
fn the_workflow_relay_leaves_chat_events_alone() {
    run(async {
        let world = world().await;
        let mut hub = Hub::connect(&world.config).await.unwrap();
        hub.rebalance().await.unwrap();
        world.add(Uuid::new_v4(), 1).await;

        assert_eq!(hub.relay_batch().await.unwrap(), 0);

        assert_eq!(world.pending().await, 1);
    });
}

#[test]
fn an_unreachable_redis_leaves_events_pending() {
    run(async {
        let mut world = world().await;
        world.config.redis_url = "redis://127.0.0.1:1/".into();
        world.add(Uuid::new_v4(), 1).await;

        assert!(ChatRelay::connect(&world.config).await.is_err());

        assert_eq!(world.pending().await, 1);
    });
}
