// Refresh token rotation with refreshTokenMaxReuse 0, 1 and 2.
import { createRealm, createUser, App, Browser, claims, brief, reporter } from "./lib.mjs"
const r = reporter("02-rotation")
const short = (x) => (x.status === 200 ? "200" : `${x.status} ${x.body.error} "${x.body.error_description}"`)
const all = await Promise.all([0, 1, 2].map(async (max) => {
  const L = [], realm = await createRealm(`tc-rot-${max}`, { refreshTokenMaxReuse: max })
  await createUser(realm, "a@example.test")
  const app = new App(realm)
  const login = async () => (await app.exchange(await app.passwordLogin(new Browser(), "a@example.test"))).refresh_token
  const h = (s) => L.push(`### ${s}`)

  h("lost response: keep retrying with the same token T0")
  {
    const T0 = await login(); let last, results = []
    for (let i = 0; i < 5; i++) { const x = await app.refresh(T0); results.push(short(x)); if (x.status !== 200) break; last = x.body.refresh_token }
    L.push(`T0 x${results.length}: ${results.join(" | ")}`)
    L.push(`then the newest token received: ${short(await app.refresh(last))}`)
  }
  h("app killed before saving: T0 -> (T1 lost), restart, T0 -> T1b saved, then normal life")
  {
    const T0 = await login(); await app.refresh(T0)
    const b = await app.refresh(T0); const res = [short(b)]; let cur = b.body.refresh_token
    for (let i = 0; i < 3 && cur; i++) { const x = await app.refresh(cur); res.push(short(x)); cur = x.body.refresh_token }
    L.push(res.join(" | "))
  }
  h("two parallel refreshes, then the app keeps one of the two answers")
  for (const keep of ["first answered", "second answered"]) {
    const tally = {}
    for (let n = 0; n < 6; n++) {
      const T0 = await login(), done = []
      await Promise.all([0, 1].map(async () => done.push(await app.refresh(T0))))
      const both = done.map(short).join(" + ")
      const kept = done[keep === "first answered" ? 0 : 1]
      const next = kept.status === 200 ? short(await app.refresh(kept.body.refresh_token)) : "(kept answer was the error)"
      const k = `${both} => next refresh: ${next}`; tally[k] = (tally[k] ?? 0) + 1
    }
    for (const [k, v] of Object.entries(tally)) L.push(`keep ${keep}, ${v}/6: ${k}`)
  }
  h("both answers of a retry are used: T0 -> T1, T0 -> T1b, then T1b, then T1")
  {
    const T0 = await login(), a = await app.refresh(T0), b = await app.refresh(T0)
    if (b.status === 200) {
      L.push(`T1b: ${short(await app.refresh(b.body.refresh_token))}; T1: ${short(await app.refresh(a.body.refresh_token))}`)
    } else L.push(`second use of T0 already refused: ${short(b)}`)
  }
  h("old token after a newer one was used: T0 -> T1 -> T2, then T0, then T2")
  {
    const T0 = await login(), a = await app.refresh(T0), b = await app.refresh(a.body.refresh_token)
    L.push(`T0 again: ${short(await app.refresh(T0))}; T2: ${short(await app.refresh(b.body.refresh_token))}`)
  }
  h("does a replay on one phone hurt the other phone of the same user?")
  {
    const phoneA = await login(), phoneB = await login()
    const a = await app.refresh(phoneA); await app.refresh(a.body.refresh_token)
    L.push(`phone A replay: ${short(await app.refresh(phoneA))}; phone B: ${short(await app.refresh(phoneB))}`)
  }
  h("access token of a session killed by replay, at the userinfo endpoint")
  {
    const T0 = await login(), a = await app.refresh(T0), b = await app.refresh(a.body.refresh_token)
    const ui = async () => (await fetch(`${app.oidc}/userinfo`, { headers: { authorization: `Bearer ${b.body.access_token}` } })).status
    const before = await ui(); await app.refresh(T0)
    L.push(`userinfo before the replay ${before}, after ${await ui()}; the JWT itself still has ${claims(b.body.access_token).exp - Math.floor(Date.now() / 1000)}s left`)
  }
  return [max, L]
}))
for (const [m, L] of all) { r.h(`refreshTokenMaxReuse = ${m}`); L.forEach((l) => r.log(l)) }
r.save()
