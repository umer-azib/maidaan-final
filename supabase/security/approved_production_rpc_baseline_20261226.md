# Approved production RPC baseline

Source: the user-supplied read-only Supabase query result preserved byte-for-byte in [`approved_production_rpc_baseline_20261226.json`](./approved_production_rpc_baseline_20261226.json).

The JSON `function_body` field is the supplied `pg_proc.prosrc` text. The `complete_definition` field is retained as retrieved too; for each function, it contains `AS $function$` followed by that exact `function_body` and `$function$` (verified byte-for-byte after JSON decoding).

## Fingerprint procedure

1. Parse the JSON as UTF-8.
2. Select each row's `function_body` string without trimming or changing it.
3. Encode that string as UTF-8 bytes.
4. Calculate SHA-256 over those exact bytes.

No line-ending conversion, whitespace trimming, case conversion, SQL reformatting, or Unicode normalization is performed. The manual migration and read-only verifier independently compare `convert_to(pg_proc.prosrc, 'UTF8')` to the exact approved bytes decoded from the stored base64 representation. This comparison does not require `pgcrypto`; an exact byte match necessarily has the fingerprint listed below.

| Signature | UTF-8 body bytes | SHA-256 |
| --- | ---: | --- |
| `public.accept_join_request(uuid,uuid)` | 2305 | `bbe31c9b8d4f9ff3b88aeaa71c5627d105c60983f6844bc69283d715f7968a66` |
| `public.update_match_recruitment(uuid,uuid,integer)` | 898 | `8cbd7a02c74d4a56a97e098c79f61fda32acc069c350d01bc64c3a14a355d2db` |

Both supplied definitions report owner `postgres`, `SECURITY DEFINER`, exactly one function setting `search_path=public, pg_temp`, and ACL `{postgres=X/postgres,service_role=X/postgres}`. The SQL checks those metadata separately from the body bytes, including that `anon` and `authenticated` lack effective EXECUTE and `service_role` retains explicit and effective EXECUTE.

## Reproduce fingerprints locally

```js
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const rows = JSON.parse(fs.readFileSync('supabase/security/approved_production_rpc_baseline_20261226.json', 'utf8'));
for (const row of rows) {
  const bytes = Buffer.from(row.function_body, 'utf8');
  process.stdout.write(`${row.function_signature} ${bytes.length} ${createHash('sha256').update(bytes).digest('hex')}\n`);
}
```
