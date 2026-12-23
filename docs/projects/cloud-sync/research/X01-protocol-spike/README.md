# X01 protocol spike: how to rerun

Throwaway code behind [`../X01-protocol-spike.md`](../X01-protocol-spike.md). It is not production code and is not type checked.

## Contents

| Path | What it is |
| --- | --- |
| `src/shared.ts` | Record kinds, field checks and the wire types |
| `src/server.ts` | Tables, `push` and `pull` on Postgres |
| `src/client.ts` | The sync client: outbox, cursor, full merge. No network code |
| `src/client-schema.ts` | The SQLite migration sync adds on top of the real mobile migrations |
| `src/local-store.ts` | Maps kinds to the real mobile tables. Every variant needs it |
| `src/checklist.ts` | Task positions |
| `src/doc-server.ts`, `src/doc-client.ts` | Variant 4: one document per account |
| `sim/script.ts` | Generates scripts of actions |
| `sim/world.ts` | Runs a script on real SQLite files and real Postgres transactions |
| `sim/oracle.ts` | Judges the result from what the student did, without knowing the protocol |
| `sim/mutants.ts` | The planted bugs, and variants 2, 3 and 5, as text patches on copies of the sources |
| `sim/directed.ts`, `sim/directed-mutants.ts` | Hand-written scripts, and every planted bug against them |
| `sim/gap.ts` | The commit-order gap, shown with plain SQL |
| `sim/order.ts` | Property P10, sign-in order |
| `bench/` | Payload, time, size and throughput, and the request examples of the report |
| `results/` | Output of the runs quoted in the report |

## Run

Needs Node 24 (it runs TypeScript directly) and Docker.

```sh
cp -r docs/projects/cloud-sync/research/X01-protocol-spike /tmp/x01 && cd /tmp/x01
npm install
docker run -d --name cloud-sync-spike-pg -p 127.0.0.1::5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:14 -c max_connections=300
export NODE_NO_WARNINGS=1 MOBILE_MIGRATIONS=<repo>/mobile/src/db/migrations
export PGHOST=127.0.0.1 PGPORT=$(docker port cloud-sync-spike-pg 5432 | sed 's/.*://')

node sim/directed.ts sim/core.ts                               # 11 hand-written scripts
node sim/run.ts sim/core.ts --runs 2000 --seed 1 --length 50   # random scripts
node sim/run.ts sim/core.ts --runs 2000 --seed 1 --length 50 --without restore,snapshot
node sim/run.ts sim/doc.ts --runs 2000 --seed 4                # variant 4
node sim/mutants.ts --no-shrink --jobs 5 --limit 75 --runs 100000 --seed 61
node sim/directed-mutants.ts
node sim/gap.ts
node bench/bench.ts sim/core.ts 60

docker rm -f -v cloud-sync-spike-pg
```

- Replay a failure with the printed seed and path: `--seed 603 --path 1532 --trace`. Paths are only valid for the same generator, `--length` and `--without`.
- Each run makes its own database and drops it at the end. A run stopped by a time limit leaves its database behind in the container.
- Phones are SQLite files in `/dev/shm`. Planted bugs are copied to `/tmp/cloud-sync-spikes/mutants`.
- Through Docker's port proxy each query cost about 1.2 ms more on this machine. The container's own IP address avoids that on Linux.
- For faster random runs, switch off `fsync` in this container. Switch it back on before `bench/`.
