-- A worker added in the panel and not disabled. $1: its credential.
SELECT id::text
FROM chat_workers
WHERE credential_hash = encode(sha256(convert_to($1::text, 'UTF8')), 'hex')
  AND status <> 'disabled'
