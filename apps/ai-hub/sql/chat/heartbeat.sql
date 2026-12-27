-- No row is updated for a disabled or removed worker. $1: its credential, $2: its partition count.
UPDATE chat_workers
SET status = 'active', last_heartbeat_at = now(), partition_count = $2::int
WHERE credential_hash = encode(sha256(convert_to($1::text, 'UTF8')), 'hex')
  AND status <> 'disabled'
