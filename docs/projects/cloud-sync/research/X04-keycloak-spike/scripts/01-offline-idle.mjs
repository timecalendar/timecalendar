// Which setting governs the offline session lifetime, and what does expiry look like?
import { createRealm, createUser, updateClient, updateRealm, admin, App, Browser, claims, brief, reporter, sleep } from "./lib.mjs"
const r = reporter("01-offline-idle")
const CASES = [
  ["A realm 8s, client unset", 8, null],
  ["B realm 8s, client 3600s", 8, 3600],
  ["C realm 3600s, client 8s", 3600, 8],
  ["D realm 3600s, client unset (control)", 3600, null],
]
const out = await Promise.all(CASES.map(async ([name, realmIdle, clientIdle], i) => {
  const L = [], realm = await createRealm(`tc-idle-${i}`, { offlineSessionIdleTimeout: realmIdle })
  let clientUuid
  const c = await updateClient(realm, "timecalendar-mobile", (c) => { if (clientIdle) c.attributes["client.offline.session.idle.timeout"] = String(clientIdle) })
  clientUuid = c.id
  const uid = await createUser(realm, "a@example.test")
  const app = new App(realm)
  let t = await app.exchange(await app.passwordLogin(new Browser(), "a@example.test"))
  const life = (x) => `refresh_expires_in=${x.refresh_expires_in}, exp-iat=${claims(x.refresh_token).exp - claims(x.refresh_token).iat}`
  L.push(`sign-in: ${life(t)}`)
  for (let k = 1; k <= 3; k++) {
    await sleep(5000)
    const x = await app.refresh(t.refresh_token)
    L.push(`refresh after 5s idle, total ${k * 5}s: ${brief(x)}${x.status === 200 ? ", " + life(x.body) : ""}`)
    if (x.status !== 200) return [name, L]
    t = x.body
  }
  await sleep(11000)
  const sessions = () => admin("GET", `/${realm}/users/${uid}/offline-sessions/${clientUuid}`).then((s) => s.length)
  L.push(`offline sessions listed by admin after 11s idle: ${await sessions()}`)
  L.push(`refresh after 11s idle: ${brief(await app.refresh(t.refresh_token))}`)
  L.push(`offline sessions listed after the failed refresh: ${await sessions()}`)
  if (realmIdle === 8) {
    await updateRealm(realm, { offlineSessionIdleTimeout: 3600 })
    L.push(`realm raised to 3600s afterwards, same token: ${brief(await app.refresh(t.refresh_token))}`)
  }
  return [name, L]
}))
for (const [n, L] of out) { r.h(n); L.forEach((l) => r.log(l)) }

r.h("E token issued under a short realm value, realm raised BEFORE expiry")
{
  const realm = await createRealm("tc-idle-4", { offlineSessionIdleTimeout: 8 })
  await createUser(realm, "a@example.test")
  const app = new App(realm), one = await app.exchange(await app.passwordLogin(new Browser(), "a@example.test"))
  const two = await app.exchange(await app.passwordLogin(new Browser(), "a@example.test"))
  await updateRealm(realm, { offlineSessionIdleTimeout: 3600 })
  const x = await app.refresh(one.refresh_token)
  r.log("refreshed inside its 8s", `${brief(x)}, new refresh_expires_in=${x.body.refresh_expires_in}`)
  await sleep(11000)
  r.log("other session, first refresh after 11s", brief(await app.refresh(two.refresh_token)))
}
r.save()
