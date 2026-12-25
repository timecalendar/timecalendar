// The school and the full student of the proof. Usage: school PORT | seed STATE | small STATE | full STATE | change STATE COUNT ROUND | read STATE
import crypto from "node:crypto"
import fs from "node:fs"
import http from "node:http"

import {
  createStudent,
  newAddress,
  PASSWORD,
  signIn,
} from "../../server/keycloak/tokens.mjs"
const [command, ...rest] = process.argv.slice(2)
const API = process.env.API ?? "http://127.0.0.1:37365",
  SCHOOL = process.env.SCHOOL_PORT ?? "37999"
const sha = (t) => crypto.createHash("sha256").update(t).digest("hex")
const iso = (ms) => new Date(ms).toISOString().replace(".000Z", "Z")
const day0 = Date.now() - (Date.now() % 86_400_000),
  H = 3_600_000
const id = (group, n) =>
  sha(`${state.email}/${group}/${n}`).replace(
    /^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/,
    "$1-$2-4$3-8$4-$5",
  )
let state = {}
// 60 days, 2 classes of each of 5 calendars a day
const classOf = (cal, n) => ({
  uid: `c${cal}-${n}`,
  title: `Matiere ${(cal * 12 + n) % 60}`,
  start: day0 + Math.floor(n / 2) * 24 * H + (7 + cal + (n % 2) * 5) * H,
})
if (command === "school") {
  const stamp = (ms) => iso(ms).replace(/[-:]/g, "")
  http
    .createServer((req, res) => {
      const cal = Number(
          new URL(req.url, "http://x").searchParams.get("n") ?? 0,
        ),
        count = Number(
          new URL(req.url, "http://x").searchParams.get("count") ?? 120,
        )
      const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//proof//EN"]
      for (let n = 0; n < count; n++) {
        const c = classOf(cal, n)
        lines.push(
          "BEGIN:VEVENT",
          `UID:${c.uid}`,
          `DTSTAMP:${stamp(day0)}`,
          `DTSTART:${stamp(c.start)}`,
          `DTEND:${stamp(c.start + H)}`,
          `SUMMARY:${c.title}`,
          "LOCATION:Salle 206",
          "END:VEVENT",
        )
      }
      lines.push("END:VCALENDAR", "")
      res.setHeader("content-type", "text/calendar")
      res.end(lines.join("\r\n"))
    })
    .listen(Number(rest[0] ?? SCHOOL), "127.0.0.1")
}
async function call(method, path, body, token) {
  const r = await fetch(API + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body && JSON.stringify(body),
  })
  const text = await r.text()
  if (!r.ok)
    throw new Error(`${method} ${path} ${r.status} ${text.slice(0, 400)}`)
  return text ? JSON.parse(text) : null
}
let token
const enter = async () => {
  const s = await signIn({ email: state.email })
  token = s.access_token
  return s
}
async function pull() {
  // everything, and where the account is
  let position = 0,
    epoch = null
  const all = new Map()
  for (;;) {
    const a = await call(
      "POST",
      "/v1/sync",
      {
        account: state.account,
        epoch,
        position,
        sentAt: iso(Date.now()),
        format: 1,
        changes: [],
      },
      token,
    )
    for (const r of a.records) all.set(`${r.kind}/${r.record}`, r)
    epoch = a.epoch
    position = a.position
    if (!a.more) return { epoch, position, all }
  }
}
async function push(changes) {
  let { epoch, position } = await pull()
  for (let from = 0; from < changes.length;) {
    const part = changes.slice(from, from + 100).map((c) => ({
      id: crypto.randomUUID(),
      at: iso(Date.now()),
      seen: position,
      ...c,
    }))
    const a = await call(
      "POST",
      "/v1/sync",
      {
        account: state.account,
        epoch,
        position,
        sentAt: iso(Date.now()),
        format: 1,
        changes: part,
      },
      token,
    )
    const bad = a.results.filter((r) => r.status !== "ok" || r.refused)
    if (bad.length) throw new Error(JSON.stringify(bad.slice(0, 3)))
    position = a.position
    from += a.results.length
    if (!a.results.length && !a.more) throw new Error("nothing applied")
  }
}
const calendars = async (count, classes) => {
  const out = []
  for (let n = 0; n < count; n++) {
    const { token: link } = await call("POST", "/calendars", {
      url: `http://127.0.0.1:${SCHOOL}/${crypto.randomUUID()}.ics?n=${n}&count=${classes}`,
      name: `Calendrier ${n}`,
      customData: null,
      schoolName: "Ecole du Vent",
    })
    out.push(link)
  }
  return out
}
const LONG =
    "Chapitre a relire avant la seance, avec les exercices de la feuille. ",
  color = "#445566"
const copy = (cal, n) => {
  const c = classOf(cal, n)
  return {
    uid: c.uid,
    title: c.title,
    titleKey: c.title.toLowerCase(),
    start: iso(c.start),
    end: iso(c.start + H),
    location: "Salle 206",
    calendarId: null,
    hadTwin: false,
  }
}
const markKey = (c) => sha(["class", c.uid, c.titleKey, c.start].join("\n"))
const begin = async () => {
  state = { email: newAddress() }
  await createStudent({ email: state.email })
  const s = await enter()
  const answer = await call(
    "POST",
    "/v1/account",
    { person: sha(`${s.issuer}\n${s.sub}`).slice(0, 32) },
    token,
  )
  state.account = answer.account?.id ?? answer.id ?? answer.accountId
  if (!state.account) throw new Error(JSON.stringify(answer))
}
const save = () => {
  fs.writeFileSync(rest[0], JSON.stringify({ ...state, password: PASSWORD }))
  console.log(JSON.stringify(state))
}
if (command === "seed") {
  // 865 records: 5 calendars, 200 events, 500 tasks, 60 subjects, 100 marks
  await begin()
  const out = []
  ;(await calendars(5, 120)).forEach((link, n) =>
    out.push({
      kind: "calendar",
      record: id("calendar", n),
      set: { name: `Calendrier ${n}`, visible: true, color: null },
      link,
    }),
  )
  for (let n = 0; n < 200; n++)
    out.push({
      kind: "personalEvent",
      record: id("event", n),
      set: {
        title: `Evenement ${n}`,
        color,
        time: {
          startsAt: iso(day0 + (n % 60) * 24 * H + (8 + (n % 9)) * H),
          endsAt: iso(day0 + (n % 60) * 24 * H + (9 + (n % 9)) * H),
        },
        location: "Bibliotheque",
        description: LONG.repeat(1 + (n % 3)),
        exam: null,
      },
    })
  for (let n = 0; n < 500; n++)
    out.push({
      kind: "task",
      record: id("task", n),
      set: {
        owner: { personalEvent: id("event", n % 200) },
        text: `Tache ${n} ${LONG}`,
        done: n % 3 === 0,
        position: `a${String(n).padStart(4, "0")}`,
      },
    })
  for (let n = 0; n < 60; n++)
    out.push({
      kind: "subject",
      record: `matiere ${n}`,
      set: {
        rawTitle: `Matiere ${n}`,
        title: `Cours ${n}`,
        color: "#1E88E5",
        emoji: "\u{1F4D8}",
        note: LONG,
        exam: null,
        hidden: null,
      },
    })
  for (let n = 0; n < 100; n++) {
    const c = copy(n % 5, n)
    out.push({
      kind: "classMark",
      record: markKey(c),
      set: {
        class: c,
        hidden: n < 60 ? true : null,
        exam: n < 60 ? null : "yes",
      },
    })
  }
  await push(out)
  save()
} else if (command === "small") {
  // a student without an account: his calendar only, for `dev-import`
  state = { email: newAddress() }
  await createStudent({ email: state.email })
  state.link = (await calendars(1, 120))[0]
  save()
} else if (command === "full") {
  // a student without an account: the links of five calendars of 340 classes
  state = { email: newAddress() }
  await createStudent({ email: state.email })
  state.links = await calendars(5, 340)
  save()
} else if (command === "change") {
  // COUNT records of three kinds that Home and Calendar draw
  state = JSON.parse(fs.readFileSync(rest[0], "utf8"))
  await enter()
  const [, count, round] = rest.map(Number)
  await push(
    Array.from({ length: count }, (_, n) =>
      n % 3 === 0
        ? {
            kind: "subject",
            record: `matiere ${n}`,
            set: { title: `Cours ${n} (${round})` },
          }
        : n % 3 === 1
          ? {
              kind: "personalEvent",
              record: id("event", n),
              set: { title: `Evenement ${n} (${round})` },
            }
          : {
              kind: "task",
              record: id("task", n),
              set: { text: `Tache ${n} (${round})` },
            },
    ),
  )
} else if (command === "read") {
  state = JSON.parse(fs.readFileSync(rest[0], "utf8"))
  await enter()
  if (!state.account)
    state.account = (
      await call("GET", "/v1/account", undefined, token)
    ).account?.id
  const { all } = await pull()
  console.log(JSON.stringify([...all.values()]))
}

if (command === "account") {
  // STATE NOTE: a new account with one subject. The same address again when STATE is there.
  const [file, note] = rest,
    before = fs.existsSync(file)
      ? JSON.parse(fs.readFileSync(file, "utf8"))
      : null
  if (before) {
    state = { email: before.email }
    for (let n = 0; ; n++) {
      try {
        await createStudent({ email: state.email })
        break
      } catch (e) {
        if (n > 40) throw e
        await new Promise((r) => setTimeout(r, 5000))
      }
    }
    const s = await enter()
    const a = await call(
      "POST",
      "/v1/account",
      { person: sha(`${s.issuer}\n${s.sub}`).slice(0, 32) },
      token,
    )
    state.account = a.account.id
  } else {
    await begin()
    state.link = (await calendars(1, 120))[0]
  }
  await push([
    {
      kind: "subject",
      record: "matiere 0",
      set: {
        rawTitle: "Matiere 0",
        title: null,
        color: null,
        emoji: null,
        note,
        exam: null,
        hidden: null,
      },
    },
  ])
  save()
} else if (command === "erase") {
  state = JSON.parse(fs.readFileSync(rest[0], "utf8"))
  await enter()
  console.log(
    JSON.stringify(
      await call(
        "DELETE",
        "/v1/account",
        { account: state.account, appleConfirmation: null },
        token,
      ),
    ),
  )
}
