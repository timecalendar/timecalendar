# Phone B signs out and keeps its data: an edit made meanwhile is in the account
# after the next sign-in. Phone A signs out and removes its data: A is empty, and
# B and the account are not. Played by run_two_devices.sh.

source "$SCRIPT_DIR/two-devices/lib/account.sh"
prepare_browser A
prepare_browser B

run="$(date +%H%M%S)"
first="Driving $run"
kept="Kept on B $run"

on A add-first-data.yaml "EVENT=$first"
on A sign-in-and-add.yaml "EMAIL=$BOB"
wait_until 60 "the account has the event of A" account_has "$first"
on B sign-in-on-empty-phone.yaml "EMAIL=$BOB" "EVENT=$first"

on B sign-out-keep.yaml "EVENT=$first"
on B rename-event.yaml "FROM=$first" "TO=$kept"
# Signed out, the phone sends nothing.
wait_until 0 "the account did not change" account_has "$first"
on B sign-in-again.yaml "EMAIL=$BOB"
wait_until 60 "the account has the edit made while signed out" account_has "$kept"
on A see-event.yaml "EVENT=$kept"

before="$(account_versions)"
on A sign-out-remove.yaml
wait_until 0 "the account did not change" [ "$(account_versions)" = "$before" ]
wait_until 0 "the account still has the event" account_has "$kept"
on B see-event.yaml "EVENT=$kept"
