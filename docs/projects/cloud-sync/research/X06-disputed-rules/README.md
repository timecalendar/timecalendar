# X06 code

The simulator of X01 with more clients, more winner rules and more scripts. Report: [`../X06-disputed-rules.md`](../X06-disputed-rules.md). This is spike code, not for production.

| File | What |
| --- | --- |
| `src/client.ts` | F1, X01's client |
| `src/ids-client.ts` | F3 and F3T. Copied from A01, then changed |
| `src/final-client.ts` | F2, written from the text of A02 section 5 |
| `src/names-client.ts`, `src/base-client.ts` | C02 and C01 as first written, from their text |
| `src/server.ts` | One server for all. `wins` holds the winner rules, `push` and `pull` serve F1 and F3, `sync` serves F2 |
| `sim/oracle.ts`, `sim/world.ts`, `sim/script.ts` | The judge, the simulated phones, the random scripts |
| `sim/cases.ts` | The 79 scripts of part A and the 20 of part C |
| `sim/winners.ts` | Part B |
| `sim/x06-mutants.ts` | The 54 planted bugs |
| `sim/one.ts` | Runs one script as `run.ts` prints it, from standard input, with its trace |
| `results/` | The raw output behind the tables. `rand-main.txt` and `mutants.txt` are from before the last fixes |

## How to run

Node 24, a `postgres:14` container called `cloud-sync-x06`, `npm install`, and `mobile-migrations` as a copy of the committed mobile migrations (as in X01). `env.sh` reads the container's address.

```sh
./cases.sh A F1:arrival:win:1 F3:arrival:win:1 F3:repaired:win:1 F2:repaired   # client:winner:deletes:count net
./cases.sh C F3:repaired:win:1
./rand.sh 55 500 "71 72 73" "F3:repaired:win:1 F2:repaired" --without rollback  # seconds, scripts, seeds, designs
./win.sh 55 200 1 "F3 F2" "steady changedDays" arrival,repaired                 # seconds, histories, first seed
node sim/x06-mutants.ts --hand                                                  # planted bugs, hand-written scripts only
```

`F3:repaired` is F3T. When you call `sim/cases.ts` directly, set `DELETES=win`: an empty value turns the delete rule off.
