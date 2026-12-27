-- The oldest unpublished chat events of the partitions this relay owns.
-- $1: the partitions, $2: the partition count. The partition is the conversation's (entity_id).
SELECT e.id,
       e.event_id::text AS event_id,
       substr(e.type, length('chat.') + 1) AS event_type,
       e.workspace_id::text AS workspace_id,
       w.slug::text AS workspace_slug,
       e.project_id::text AS project_id,
       e.entity_id::text AS conversation_id,
       e.current::text AS current
FROM domain_events e
LEFT JOIN workspaces w ON w.id = e.workspace_id
WHERE e.published_at IS NULL
  AND e.type LIKE 'chat.%'
  AND ((hashtext(e.entity_id::text)::bigint + 2147483648) % $2::int)::int = ANY ($1::int[])
ORDER BY e.id
LIMIT 200
