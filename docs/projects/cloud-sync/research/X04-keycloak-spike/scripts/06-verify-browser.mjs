// Email verification opened in another browser. Real Chromium, two separate cookie jars.
import { chromium } from "playwright-core"
import fs from "node:fs"
import { createRealm, admin, findUsers, App, reporter, mailTo, sleep, PASSWORD, claims } from "./lib.mjs"
const r = reporter("06-verify-browser"); fs.mkdirSync("out/shots", { recursive: true })
const realm = await createRealm("tc-verify")
const exe = process.env.CHROME ?? `${process.env.HOME}/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`
const chrome = await chromium.launch({ executablePath: exe })
const ctx = async () => {
  const c = await chrome.newContext({ locale: "fr-FR", viewport: { width: 390, height: 780 } }); c.back = null
  c.on("response", (res) => { const l = res.headers().location; if (l?.startsWith("fr.samuelprak.timecalendar")) c.back = l }); return c
}
const see = async (p) => (await p.locator("body").innerText()).replace(/\s+/g, " ").trim().slice(0, 330)
const shot = (p, n) => p.screenshot({ path: `out/shots/${n}.png` })
const register = async (c, email) => {
  const app = new App(realm), p = await c.newPage(); await p.goto(app.authUrl()); await p.click('a[href*="registration"]')
  await p.fill("#email", email); await p.click('input[type="submit"]'); await p.waitForURL(/VERIFY_EMAIL/); return { app, p }
}
const state = async (email) => { const [u] = await findUsers(realm, email); return { emailVerified: u.emailVerified, requiredActions: u.requiredActions, credentials: (await admin("GET", `/${realm}/users/${u.id}/credentials`)).length } }

r.h("different browser (iPhone sheet, link opens in Safari)")
{
  const email = "iphone@example.test", sheet = await ctx(), safari = await ctx()
  const { app, p } = await register(sheet, email); r.log("sheet waits on", await see(p)); await shot(p, "1-sheet-waiting")
  const m = await mailTo(email), s = await safari.newPage(); await s.goto(m.link); r.log("Safari shows", await see(s)); await shot(s, "2-safari-confirm")
  const next = s.locator('a[href*="action-token"]').first()
  if (await next.count()) { await next.click(); await s.waitForLoadState(); r.log("Safari after confirming", await see(s)); await shot(s, "3-safari-choose-password") }
  r.log("buttons and links left in Safari", await s.locator("a, input[type=submit], button").evaluateAll((e) => e.map((x) => x.innerText || x.value).filter(Boolean)))
  r.log("account state", await state(email))
  const [safariUrl] = [s.url()]
  await sleep(7000); r.log("sheet after 7s, untouched", await see(p)); r.log("sheet went back to the app by itself", String(!!sheet.back)); await shot(p, "4-sheet-after")
  const resend = p.locator('a[href*="login-actions"]').first()
  if (await resend.count()) { await resend.click(); await p.waitForLoadState(); r.log("student taps 'resend' in the sheet", await see(p)); await shot(p, "5-sheet-resend") }
  // Fresh sign-in from the app
  const q = await sheet.newPage(); await q.goto(new App(realm).authUrl({ login_hint: email })); r.log("app reopens sign-in with login_hint, email field", await q.inputValue("#username").catch(() => "none"))
  await q.fill("#password", PASSWORD).catch(() => {}); await q.click('[name="login"]').catch(() => {}); await q.waitForLoadState(); r.log("student has no password yet; typing one", await see(q)); await shot(q, "6-no-password")
}
r.h("same browser, other tab (Android, link opens in the default browser that owns the sheet)")
{
  const email = "android@example.test", c = await ctx(), { app, p } = await register(c, email)
  const m = await mailTo(email), t = await c.newPage(); await t.goto(m.link); r.log("new tab shows", await see(t))
  await sleep(6000); r.log("first tab meanwhile", await see(p))
  if (await t.locator("#password-new").count()) {
    await t.fill("#password-new", PASSWORD); await t.fill("#password-confirm", PASSWORD); await t.click('[type="submit"]'); await sleep(1500)
    r.log("after choosing a password, back to the app from the new tab", String(!!c.back)); await sleep(5000); r.log("first tab at the end", await see(p))
  }
  r.log("account state", await state(email))
}
r.h("different browser, student finishes in Safari by choosing a password there")
{
  const email = "iphone2@example.test", sheet = await ctx(), safari = await ctx(), { p } = await register(sheet, email)
  const m = await mailTo(email), s = await safari.newPage(); await s.goto(m.link); await s.locator('a[href*="action-token"]').first().click(); await s.waitForSelector("#password-new")
  await s.fill("#password-new", PASSWORD); await s.fill("#password-confirm", PASSWORD); await s.click('[type="submit"]'); await sleep(2000)
  r.log("Safari at the end", await see(s)); await shot(s, "7-safari-end"); r.log("Safari sent the student to the app", String(!!safari.back)); r.log("links in Safari", await s.locator("a").evaluateAll((e) => e.map((x) => `${x.innerText} -> ${x.getAttribute("href")}`)))
  await sleep(5000); r.log("sheet at the end", await see(p)); r.log("account state", await state(email))
  const app = new App(realm), q = await sheet.newPage(); await q.goto(app.authUrl({ login_hint: email })); await q.fill("#password", PASSWORD); await q.click('[name="login"]'); await sleep(1500); r.log("app reopens sign-in, one password entry: back in the app", String(!!sheet.back))
}
r.h("mitigation: iPhone case, then 'forgot password' from the app")
{
  const email = "iphone@example.test", c = await ctx(), other = await ctx(), app = new App(realm), p = await c.newPage()
  await p.goto(app.authUrl({ login_hint: email })); await p.click('a[href*="reset-credentials"]'); r.log("reset page prefilled", await p.inputValue("#username")); await p.fill("#username", email); await p.click('[type="submit"]'); await p.waitForLoadState()
  const m = await mailTo(email, { after: 1 }); r.log("mail", m?.subject ?? "none"); const s = await other.newPage(); await s.goto(m.link); r.log("link in Safari shows", await see(s))
  const next = s.locator('a[href*="action-token"]').first(); if (await next.count()) { await next.click(); await s.waitForLoadState(); r.log("Safari next", await see(s)) }
  if (await s.locator("#password-new").count()) { await s.fill("#password-new", PASSWORD); await s.fill("#password-confirm", PASSWORD); await s.click('[type="submit"]'); await sleep(1500); r.log("Safari after the password", `${await see(s)} | sent to the app: ${!!other.back}`) }
  r.log("account state", await state(email))
}
await chrome.close(); r.save()
