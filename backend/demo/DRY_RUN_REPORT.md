# Persistent demo seeder dry-run report

The implementation has not been connected to Supabase, and no production dry-run has been performed. This is the expected report shape for a first local invocation after environment validation.

```json
{
  "mode": "dry-run",
  "planned": {
    "authAccounts": 6,
    "matches": 6,
    "teams": 2,
    "joinRequests": 7,
    "acceptedRequests": 5,
    "participantsViaAcceptRpc": 5,
    "groupChats": 3,
    "directChats": 1,
    "courts": 4,
    "futureSlots": 4
  },
  "authIdentities": [
    { "alias": "player-1", "disposition": "available" }
  ],
  "comparisonCounts": {
    "missing": 0,
    "exact-match": 0,
    "conflicting-data": 0
  },
  "writesPerformed": false
}
```

The actual report includes all six Auth aliases and their dispositions, plus one comparison for each planned application record. A collision or comparison conflict stops the dry-run. Matched Auth emails and UUIDs are omitted.

Hub owner profiles are created with `is_verified=false`. Their courts stay hidden from public Discover until an administrator separately approves verification through the existing moderation flow.
