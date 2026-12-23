# X02 event identity: how to rerun

Throwaway code behind [`../X02-event-identity.md`](../X02-event-identity.md). It is not production code and is not type checked.

**Never commit the timetables.** The public histories below contain names of teachers. This folder holds code only.

## Contents

| Path | What it is |
| --- | --- |
| `scripts/replay.py` | Puts an edit on each future class of a real history, and checks later where it landed. Section 4.3 of the report |
| `scripts/icslib.py` | Reads a calendar file and a history. The other scripts need it |
| `scripts/transitions.py` | What changes between two versions of a file. It also holds the title rule |
| `scripts/check_port.py` | Compares the Python copy of the server's matching with the real one |
| `scripts/*.py`, others | One question each: numbering of ADE, Hyperplanning and CELCAT, titles, two exports of one class |
| `scripts/*.sh` | Searches for public histories |
| `sim/sim.ts` | The invented timetable with a known truth. Section 4.4 of the report |
| `sim/find-event-changes.ts`, `sim/event-comparison-utils.ts` | Copies of the server's code at `02f4ed27`, with other import lines |

## Public histories used

The replay gives the same numbers as the report at these commits.

| Name | Repository | Commit | Files | System | Edits replayed |
| --- | --- | --- | --- | --- | --- |
| `heb` | <https://github.com/HEB-ESI/horaires-ics> | `022f5192433539b4aaca6169dd1fa18e9e88e0a7` | all, one in three replayed | Hyperplanning | 62,821 |
| `metis` | <https://github.com/medialab/metis-calendars> | `3d795035e0f749171a2d4bad069da7e98427893e` | all | ADE | 5,741 |
| `isorez` | <https://github.com/OscarIsorez/Timetable> | `a565db8b1da12f8110364ca42269b00f18192ab4` | all | ADE | 1,409 |
| `magloire` | <https://github.com/Magloire07/ade> | `b47953fc9b64129f5c33515af749774faf2891b9` | all | ADE | 266 |
| `ent` | <https://github.com/llclarall/ENT> | `ba9ee83b92531891ab526e2c94570137cd7d4dfa` | all | ADE | 238 |
| `nezzeur` | <https://github.com/nezzeur/edt> | `825af0dd95668a8c568f1452081bd0cd95290581` | all | ADE | 64 |
| `lianil` | <https://github.com/LianilVIII/celcat_calendar> | `43ecf4927ac20f8af3bcd86ad4a6df847638c2a3` | all | CELCAT, one group | 1,024 |
| `r0edt` | <https://github.com/R0R033/edt> | `d53d2ad069b6431ab5d67b173fca41b100ef80f1` | `edt.ics` | CELCAT, many parallel groups | 1,901 |
| `hizaak` | <https://github.com/hizaak/celcat-ics-subscription> | `de293cc06c3399b785c00aa3385cf265a26c11f2` | all | CELCAT, the group of `lianil` | 1,244, not in the table of the report |

A public repository can disappear. If one does, the replay skips it and says so.

## Run the replay

The scripts expect the folder `/tmp/cloud-sync-spikes/event-identity`, with the clones in `data/`.

```sh
D=/tmp/cloud-sync-spikes/event-identity
mkdir -p $D/data
git clone --no-checkout https://github.com/LianilVIII/celcat_calendar $D/data/lianil
git -C $D/data/lianil update-ref HEAD 43ecf4927ac20f8af3bcd86ad4a6df847638c2a3
git -C $D/data/lianil log --no-renames --reverse --raw --no-abbrev \
  --format='C %H %aI' -- '*.ics' '*.ical' > $D/lianil.raw
cd scripts
python3 replay.py lianil lianil $D/lianil.raw
```

- `r0edt` uses the clone `data/r0`, with `-- edt.ics` as the file filter.
- `heb` is cloned in `data/heb.git-src`. Its replay takes a last argument, `3`, to use one file in three. It lasts about 5 seconds on 8 cores.
- In the output, `content` is the rule of D06, `uid` the present behaviour. Rows `3` and `of 2` are the wrong ones, row `4` the lost ones.
- For the ADE row of the report, add the five ADE repositories.
