output.tries = output.tries + 1
output.name = json(http.get("http://localhost:3005/calendars/by-token/e2e-rename-calendar").body).name
console.log("try " + output.tries + ": " + output.name)
