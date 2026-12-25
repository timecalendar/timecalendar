#!/usr/bin/env node
// Checks a running local login server: `node server/keycloak/check.mjs`. Takes
// about 45 seconds. In the shared realm it only signs in as alice: the rest
// happens in realms of its own, removed at the end. Run it after a change of the
// realm file or of the Keycloak version.
import assert from "node:assert/strict"
import crypto from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import {
  KEYCLOAK_URL,
  MAILBOX_URL,
  SHARED_REALM,
  STAND_INS_URL,
  admin,
  claims,
  createRealm,
  createStudent,
  dropRealm,
  refresh,
  signIn,
} from "./tokens.mjs"

const DAY = 86_400
const realms = []
const ownRealm = async (options) => {
  const realm = await createRealm(options)
  realms.push(realm)
  return realm
}
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 60, `${actual} is not ${expected}`)
const post = (url, form) =>
  fetch(url, { method: "POST", body: new URLSearchParams(form) })
const deletionClient = {
  client_id: "account-deletion",
  client_secret: "timecalendar-local-deletion-secret",
}
const authorize = (client_id, redirect_uri, extra) =>
  fetch(
    `${KEYCLOAK_URL}/realms/${SHARED_REALM}/protocol/openid-connect/auth?${new URLSearchParams(
      {
        client_id,
        redirect_uri,
        response_type: "code",
        scope: "openid email offline_access",
        code_challenge_method: "S256",
        code_challenge: crypto.randomBytes(32).toString("base64url"),
        ...extra,
      },
    )}`,
  )

const checks = {
  "alice signs in with a password, Google and Apple, as one account":
    async () => {
      const subjects = new Set()
      for (const method of ["password", "google", "apple"])
        subjects.add((await signIn({ method })).sub)
      assert.deepEqual([...subjects], ["00000000-0000-4000-8000-000000000001"])
    },
  // The student may choose Google or Apple on the page for an email address.
  "the phone and the website read which provider signed the student in, and nobody else does":
    async () => {
      for (const client of ["phone", "web"])
        for (const [method, provider] of [
          ["password", undefined],
          ["google", "google"],
          ["apple", "apple"],
        ]) {
          const tokens = await signIn({ client, method })
          assert.equal(claims(tokens.id_token).identity_provider, provider)
          assert.equal(claims(tokens.access_token).identity_provider, undefined)
        }
    },
  "the tokens say what the server checks, for the phone and the website":
    async () => {
      for (const [client, azp, days] of [
        ["phone", "timecalendar-mobile", 400],
        ["web", "app", 30],
      ]) {
        const tokens = await signIn({ client })
        const access = claims(tokens.access_token)
        assert.equal(access.iss, `${KEYCLOAK_URL}/realms/${SHARED_REALM}`)
        assert.equal(access.typ, "Bearer")
        assert.equal(access.azp, azp)
        assert.equal(access.email, "alice@example.test")
        assert.ok(access.aud.includes("app"))
        // Lets the server read the Apple token when an account is deleted.
        assert.ok(access.aud.includes("account-deletion"))
        // What linking another provider from the app needs, and nothing more.
        assert.deepEqual(access.resource_access, {
          account: { roles: ["manage-account-links"] },
        })
        assert.equal(claims(tokens.id_token).aud, azp)
        assert.equal(tokens.expires_in, 300)
        near(tokens.refresh_expires_in, days * DAY)
        assert.equal(
          (await refresh(tokens.refresh_token, { client })).status,
          200,
        )
      }
    },
  "every checkout and every phone build has its return address": async () => {
    const accepted = [
      [
        "app",
        "http://timecalendar-worker-0123456789ab.timecalendar.localhost:41234/auth/callback",
      ],
      ["app", "http://localhost:3006/auth/callback"],
      ["app", "https://web.timecalendar.host:1443/auth/callback"],
      ["timecalendar-mobile", "fr.samuelprak.timecalendar://oauth/callback"],
      [
        "timecalendar-mobile",
        "fr.samuelprak.timecalendar.dev://oauth/callback",
      ],
      [
        "timecalendar-mobile",
        "fr.samuelprak.timecalendar.perf://oauth/callback",
      ],
    ]
    for (const [client, address] of accepted)
      assert.equal((await authorize(client, address)).status, 200, address)
    const other = await authorize(
      "timecalendar-mobile",
      "other.app://oauth/callback",
    )
    assert.equal(other.status, 400)
  },
  "pages are in French, and in English when asked": async () => {
    const address = "http://localhost:3006/auth/callback"
    assert.match(
      await (await authorize("app", address)).text(),
      /<html[^>]* lang="fr"/,
    )
    const english = await authorize("app", address, { ui_locales: "en" })
    assert.match(await english.text(), /<html[^>]* lang="en"/)
  },
  "the deletion client reads the Apple token, withdraws it, and deletes the student":
    async () => {
      const realm = await ownRealm()
      const tokens = await signIn({
        realm,
        method: "apple",
        email: "new@example.test",
      })
      const read = async (provider) => {
        const answer = await post(
          `${KEYCLOAK_URL}/realms/${realm}/broker/${provider}/token`,
          {
            ...deletionClient,
            token: tokens.access_token,
          },
        )
        return { status: answer.status, body: await answer.json() }
      }
      const apple = await read("apple")
      assert.equal(apple.status, 200, JSON.stringify(apple))
      assert.match(apple.body.access_token, /^apple-access-/)
      assert.notEqual((await read("google")).status, 200)
      const token = apple.body.access_token
      await post(`${STAND_INS_URL}/apple/revoke`, { token })
      const state = await fetch(`${STAND_INS_URL}/apple/revoked?token=${token}`)
      assert.deepEqual(await state.json(), { revoked: true })

      const service = await post(
        `${KEYCLOAK_URL}/realms/${realm}/protocol/openid-connect/token`,
        {
          ...deletionClient,
          grant_type: "client_credentials",
        },
      )
      const { access_token } = await service.json()
      const deleted = await fetch(
        `${KEYCLOAK_URL}/admin/realms/${realm}/users/${tokens.sub}`,
        {
          method: "DELETE",
          headers: { authorization: `Bearer ${access_token}` },
        },
      )
      assert.equal(deleted.status, 204)
      assert.equal(
        (await refresh(tokens.refresh_token, { realm })).body.error,
        "invalid_grant",
      )
    },
  "a realm of its own has short sessions, the shared one keeps its lengths":
    async () => {
      const realm = await ownRealm({ accessSeconds: 3, idleSeconds: 5 })
      const { email } = await createStudent({ realm })
      const tokens = await signIn({ realm, email })
      assert.equal(tokens.expires_in, 3)
      assert.equal(tokens.refresh_expires_in, 5)
      await sleep(7000)
      const late = await refresh(tokens.refresh_token, { realm })
      assert.equal(late.body.error, "invalid_grant")
      const shared = await admin("GET", `/${SHARED_REALM}`)
      assert.equal(shared.offlineSessionIdleTimeout, 400 * DAY)
      assert.equal(shared.accessTokenLifespan, 300)
    },
  "five wrong passwords lock the password, not a phone already signed in":
    async () => {
      const realm = await ownRealm()
      const { id, email } = await createStudent({ realm })
      const phone = await signIn({ realm, email })
      for (let n = 0; n < 5; n++) {
        // Two failures within a second lock too, by another rule.
        await sleep(1200)
        await assert.rejects(
          signIn({ realm, email, password: `wrong-password-${n}` }),
        )
      }
      const lock = await admin(
        "GET",
        `/${realm}/attack-detection/brute-force/users/${id}`,
      )
      assert.equal(lock.numFailures, 5)
      assert.equal(lock.disabled, true)
      await assert.rejects(
        signIn({ realm, email }),
        /does not return to the app/,
      )
      const renewal = await refresh(phone.refresh_token, { realm })
      assert.equal(renewal.status, 200, JSON.stringify(renewal.body))
      const again = await refresh(renewal.body.refresh_token, { realm })
      assert.equal(again.status, 200, JSON.stringify(again.body))
      const state = await admin(
        "GET",
        `/${realm}/attack-detection/brute-force/users/${id}`,
      )
      assert.equal(state.disabled, true)
    },
  "the profile has no name, and the mailbox answers": async () => {
    const profile = await admin("GET", `/${SHARED_REALM}/users/profile`)
    assert.deepEqual(
      profile.attributes.map((a) => a.name),
      ["username", "email"],
    )
    assert.equal((await fetch(`${MAILBOX_URL}/api/v1/info`)).status, 200)
  },
}

let failed = 0
for (const [name, check] of Object.entries(checks)) {
  try {
    await check()
    console.log(`ok   ${name}`)
  } catch (error) {
    failed++
    console.log(`FAIL ${name}\n     ${error.stack}`)
  }
}
for (const realm of realms) await dropRealm(realm)
process.exit(failed ? 1 : 0)
