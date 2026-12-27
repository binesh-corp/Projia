//! Chat events from the outbox to Redis, on `chat:{workspace_id}:{conversation_id}`.
//!
//! Partitioned by conversation and held by advisory locks like `relay`, so each conversation has
//! one publisher at a time, which sends in outbox order (Django locks the conversation while it
//! writes, so that is commit order). An event is marked only after Redis took it: what a lost
//! worker left is published by whoever takes its partitions, at least once.
//!
//! With `CHAT_WORKER_CREDENTIAL` this is one of the workers of the `chat_workers` table: it
//! reports there, and stops when the admin disables or removes it.

use std::time::Duration;

use redis::AsyncConnectionConfig;
use redis::aio::MultiplexedConnection;
use serde_json::{Value, json};
use tokio::time::{Instant, sleep};
use tokio_postgres::{Client, NoTls};

use crate::Result;
use crate::config::Config;
use crate::relay::{BATCH, MEMBER_LOCK, PARTITIONS, share_partitions};

/// Keeps these locks apart from the ones of `relay`.
const LOCKS: i32 = 0x0100_0000;
const IDLE: Duration = Duration::from_millis(100);
const HOUSEKEEPING: Duration = Duration::from_secs(2);
const MAX_BACKOFF: Duration = Duration::from_secs(10);
const REDIS_TIMEOUT: Duration = Duration::from_secs(5);

const PENDING: &str = include_str!("../sql/chat/pending.sql");
const AUTHENTICATE: &str = include_str!("../sql/chat/authenticate.sql");
const HEARTBEAT: &str = include_str!("../sql/chat/heartbeat.sql");
const MARK: &str = include_str!("../sql/mark.sql");

pub fn channel(workspace_id: &str, conversation_id: &str) -> String {
    format!("chat:{workspace_id}:{conversation_id}")
}

pub struct ChatRelay {
    db: Client,
    redis: MultiplexedConnection,
    credential: Option<String>,
    lock_namespace: i32,
    partitions: Vec<i32>,
}

impl ChatRelay {
    pub async fn connect(config: &Config) -> Result<Self> {
        // for rediss://; already installed when another part of the program did it first
        #[allow(deprecated)]
        let _ = rustls::crypto::ring::default_provider().install_default();
        // Redis first: a relay that cannot publish must not take a share of the partitions
        let timeouts = AsyncConnectionConfig::new()
            .set_connection_timeout(Some(REDIS_TIMEOUT))
            .set_response_timeout(Some(REDIS_TIMEOUT));
        let redis = redis::Client::open(config.redis_url.as_str())?
            .get_multiplexed_async_connection_with_config(&timeouts)
            .await?;
        let (db, driver) = config.database.connect(NoTls).await?;
        tokio::spawn(async move {
            if let Err(error) = driver.await {
                eprintln!("chat relay: database connection lost: {error}");
            }
        });
        let credential = config.chat_worker_credential.clone();
        if let Some(credential) = &credential {
            db.query_opt(AUTHENTICATE, &[credential]).await?.ok_or("unknown or disabled chat worker")?;
        }
        let lock_namespace = config.lock_namespace ^ LOCKS;
        db.execute("SELECT pg_advisory_lock_shared($1, $2)", &[&lock_namespace, &MEMBER_LOCK])
            .await?;
        Ok(Self { db, redis, credential, lock_namespace, partitions: Vec::new() })
    }

    pub fn partitions(&self) -> &[i32] {
        &self.partitions
    }

    /// Takes this relay's share and, for a registered worker, reports it. An error means the
    /// relay must be dropped, which frees its partitions.
    pub async fn rebalance(&mut self) -> Result<()> {
        share_partitions(&self.db, self.lock_namespace, &mut self.partitions).await?;
        if let Some(credential) = &self.credential {
            let count = self.partitions.len() as i32;
            if self.db.execute(HEARTBEAT, &[credential, &count]).await? == 0 {
                return Err("the chat worker was disabled or removed".into());
            }
        }
        Ok(())
    }

    /// Publishes one batch, one event after the other, and stops at the first failure so nothing
    /// overtakes it. Returns how many were read.
    pub async fn relay_batch(&mut self) -> Result<usize> {
        if self.partitions.is_empty() {
            return Ok(0);
        }
        let rows = self.db.query(PENDING, &[&self.partitions, &PARTITIONS]).await?;

        let mut delivered = Vec::new();
        let mut failure: Option<crate::Error> = None;
        for row in &rows {
            // without the database the locks are gone and another relay may be publishing these
            if self.db.is_closed() {
                failure = Some("the database connection closed".into());
                break;
            }
            let workspace_id: &str = row.get("workspace_id");
            let conversation_id: &str = row.get("conversation_id");
            let current: Value = serde_json::from_str(row.get("current"))?;
            let event = json!({
                "id": row.get::<_, &str>("event_id"),
                "type": row.get::<_, &str>("event_type"),
                "workspace_id": workspace_id,
                "workspace_slug": row.get::<_, Option<&str>>("workspace_slug"),
                "project_id": row.get::<_, Option<&str>>("project_id"),
                "conversation_id": conversation_id,
                "recipients": current["recipients"],
                "data": current["data"],
            });
            let published: redis::RedisResult<i64> = redis::cmd("PUBLISH")
                .arg(channel(workspace_id, conversation_id))
                .arg(event.to_string())
                .query_async(&mut self.redis)
                .await;
            if let Err(error) = published {
                failure = Some(error.into());
                break;
            }
            delivered.push(row.get::<_, i64>("id"));
        }

        if !delivered.is_empty() {
            self.db.execute(MARK, &[&delivered]).await?;
        }
        match failure {
            Some(failure) => Err(failure),
            None => Ok(rows.len()),
        }
    }
}

/// Relay for ever, reconnecting with a growing pause.
pub async fn run(config: &Config) {
    let mut backoff = IDLE;
    loop {
        let relayed: Result<()> = async {
            let mut relay = ChatRelay::connect(config).await?;
            let mut housekept: Option<Instant> = None;
            loop {
                if housekept.is_none_or(|at| at.elapsed() >= HOUSEKEEPING) {
                    relay.rebalance().await?;
                    housekept = Some(Instant::now());
                }
                if relay.db.is_closed() {
                    return Err("the database connection closed".into());
                }
                let read = relay.relay_batch().await?;
                backoff = IDLE;
                if read < BATCH {
                    sleep(IDLE).await;
                }
            }
        }
        .await;
        if let Err(error) = relayed {
            eprintln!("chat relay stopped: {error}; retrying in {backoff:?}");
        }
        sleep(backoff).await;
        backoff = (backoff * 2).min(MAX_BACKOFF);
    }
}
