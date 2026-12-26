# Phone A has data and signs in. Phone B is empty, signs in, and shows the data of A.
# Then each phone shows what the other one changes, also after airplane mode.
# Played by run_two_devices.sh.

source "$SCRIPT_DIR/two-devices/lib/account.sh"
prepare_browser A
prepare_browser B

# Never the same title twice, so that no phone can show an old one and pass.
run="$(date +%H%M%S)"
first="Dentist $run"
from_a="Phone A $run"
from_b="Phone B $run"
from_plane="Plane B $run"

on A add-first-data.yaml "EVENT=$first"
on A sign-in-and-add.yaml "EMAIL=$ALICE"
wait_until 60 "the account has the event of A" account_has "$first"
on B sign-in-on-empty-phone.yaml "EMAIL=$ALICE" "EVENT=$first"

on A rename-event.yaml "FROM=$first" "TO=$from_a"
wait_until 60 "the account has the edit of A" account_has "$from_a"
on B see-event.yaml "EVENT=$from_a"

on B rename-event.yaml "FROM=$from_a" "TO=$from_b"
wait_until 60 "the account has the edit of B" account_has "$from_b"
on A see-event.yaml "EVENT=$from_b"

airplane_mode B enable
on B rename-event.yaml "FROM=$from_b" "TO=$from_plane"
# Without this, an airplane mode that does nothing would pass.
wait_until 0 "the account still has the edit before it" account_has "$from_b"
airplane_mode B disable
wait_until 60 "the account has the edit made in airplane mode" account_has "$from_plane"
on A see-event.yaml "EVENT=$from_plane"
