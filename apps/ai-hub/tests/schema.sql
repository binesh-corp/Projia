-- The columns of domain_events the hub touches. A Django test runs the hub's queries against
-- the real table, so a change there cannot leave this copy behind unnoticed.
CREATE TABLE domain_events (
    id bigserial PRIMARY KEY,
    event_id uuid NOT NULL DEFAULT gen_random_uuid(),
    type text NOT NULL,
    workspace_id uuid NOT NULL,
    origin text NOT NULL DEFAULT 'ui',
    changed_fields text[] NOT NULL DEFAULT '{}',
    occurred_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz
);
-- what the chat relay reads besides
ALTER TABLE domain_events
    ADD COLUMN project_id uuid,
    ADD COLUMN entity_type text NOT NULL DEFAULT 'work_item',
    ADD COLUMN entity_id uuid NOT NULL DEFAULT gen_random_uuid(),
    ADD COLUMN current jsonb NOT NULL DEFAULT '{}';
CREATE TABLE workspaces (id uuid PRIMARY KEY, slug text NOT NULL);
CREATE TABLE chat_workers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    status text NOT NULL DEFAULT 'pending',
    credential_hash text NOT NULL UNIQUE,
    last_heartbeat_at timestamptz,
    partition_count smallint NOT NULL DEFAULT 0
);
