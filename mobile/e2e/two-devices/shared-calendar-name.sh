# Two phones hold the same shared calendar. Each renames it, the other one shows it.
# Played by run_two_devices.sh.
#
# The name of a shared calendar is what two phones can already change for each
# other without an account. Account scenarios follow the same shape.

API="${E2E_API:-http://localhost:3005}"
TOKEN=e2e-rename-calendar

server_name() { curl -fsS --max-time 5 "$API/calendars/by-token/$TOKEN" | jq -er .name; }
server_name_is() { [ "$(server_name)" = "$1" ]; }

# Never the same name twice, so that no phone can show an old one and pass.
run="$(date +%H%M%S)"
from_a="Phone A $run"
from_b="Phone B $run"

before="$(server_name)"
on_both open-shared-calendar.yaml "TOKEN=$TOKEN" "NAME=$before"

# B leaves the name form open with a text, and A changes the same name meanwhile.
on B type-name.yaml "NAME=$from_b"
on A type-name.yaml "NAME=$from_a"
on A save-name.yaml "NAME=$from_a"
wait_until 30 "the server has the name from A" server_name_is "$from_a"

# The open form kept B's text. The last save wins, on both phones.
on B save-name.yaml "NAME=$from_b"
wait_until 30 "the server has the name from B" server_name_is "$from_b"
on A see-name.yaml "NAME=$from_b"

# And the other way round.
on A type-name.yaml "NAME=$from_a again"
on A save-name.yaml "NAME=$from_a again"
wait_until 30 "the server has the second name from A" server_name_is "$from_a again"
on B see-name.yaml "NAME=$from_a again"
