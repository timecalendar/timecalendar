# Feature flags

Flags are served by the company Flipt instance through standard OpenFeature over Flipt's OFREP API. Each product stage is its own Flipt environment: `timecalendar-preprod` and `timecalendar-production`. The flag state lives in the Git repository Flipt reads its flags from (the flag-state repository below), and the Flipt deployment itself is managed with the rest of the infrastructure, outside this repository.

## Evaluating a flag

Declare the flag and its fallback value in `feature-flags.ts`, then inject `FeatureFlagService`:

```ts
// feature-flags.ts
export const FEATURE_FLAGS = {
  exportGuidesV1: { key: "export-guides-v1", defaultValue: false },
  cottoFeedback: { key: "cotto-feedback", defaultValue: false },
}

// anywhere in the server
if (await this.featureFlags.isEnabled(FEATURE_FLAGS.cottoFeedback, { targetingKey: calendar.id }))
```

- `isEnabled(flag, context?)` evaluates an on/off flag (`BOOLEAN_FLAG_TYPE` in Flipt).
- `getVariant(flag, context?)` evaluates a multi-variant flag (`VARIANT_FLAG_TYPE`) to one of the variant keys declared in the registry (`{ key, variants: ["a", "b"], defaultValue: "a" }`).
- The context is the targeting context Flipt segments match on. Every attribute is a string (Flipt reads it as a string map). `targetingKey` identifies the subject; percentage rollouts hash it, and without one Flipt draws a random key on every evaluation.
- No method throws. A flag that is missing, or a source that cannot be reached, evaluates to the flag's `defaultValue`. Pick the default that is safe when Flipt is down.
- With Flipt, only flags declared in `FEATURE_FLAGS` are evaluated: any other key evaluates to its default without a request.

The anonymous `GET /feature-flags/evaluate?keys=a,b` endpoint evaluates keys without context; an unknown key evaluates to `false`. With Flipt, only registered flags can be `true`, and since there is no `targetingKey` a percentage rollout would be drawn once and served to every caller for 5 s: give flags that clients read here a plain on/off value.

A boot-time switch such as `FEEDBACK_PROVIDER` (crisp or cotto) maps onto a variant flag, `{ key: "feedback-provider", variants: ["crisp", "cotto"], defaultValue: "crisp" }`, once the code reads it per request.

## Where the values come from

The provider is chosen once, when the server starts:

| FLIPT_URL, FLIPT_ENVIRONMENT, FLIPT_TOKEN | Source |
|---|---|
| all three set | Flipt, the only source of truth. A flag missing in the Flipt environment evaluates to its default, whatever the `feature_flag` table says. |
| any of them unset, empty or invalid | The local `feature_flag` table, as before Flipt: dev (seeded by `npm run db:init` from `fixtures/feature-flag.fixtures.yml`), Jest and CI e2e (which never read FLIPT_*), and every deployed environment Flipt has not been enabled for. One warning at startup says which variable is missing or invalid, never its value. |

With Flipt:

- Requests go to `FLIPT_URL/ofrep/v1/evaluate/flags/<key>` with `Authorization: Bearer FLIPT_TOKEN` and `X-Flipt-Environment: FLIPT_ENVIRONMENT`, and give up after 2 s, body included.
- Answers are cached for 5 s per flag and context (Flipt itself picks up changes to the flag-state repository within 5 s), so a flag change reaches every pod within about 10 s.
- When Flipt fails (unreachable, timeout, 5xx, rejected token, rate limited), each flag keeps its last known value; one it never evaluated falls back to its default. The server logs one warning when the outage starts, with the HTTP status when there is one (a 404 there usually means FLIPT_ENVIRONMENT names no Flipt environment), and one line when Flipt answers again.
- Startup never waits for Flipt. Right after it, the server evaluates every registered flag once and logs each one the environment does not define (`... does not define export-guides-v1 ...`).

The `feature_flag` table and `DatabaseFeatureFlagProvider` are the fallback for environments without Flipt. Once production and preprod run on Flipt, they can be removed.

## Adding a flag

1. Add it to `FEATURE_FLAGS` with a safe default.
2. Create it in every Flipt environment, in the UI or with a commit to the flag-state repository (`timecalendar/<stage>/default/features.yaml`, see below).
3. For local runs on the table, add it to `fixtures/feature-flag.fixtures.yml` if dev and e2e need it on.

## Enabling Flipt for an environment

The order matters: the moment the server sees FLIPT_*, the table stops counting.

1. **Flipt side**, once for both stages: declare the `timecalendar-preprod` and `timecalendar-production` environments (directories `timecalendar/preprod` and `timecalendar/production`) and a static token for the TimeCalendar servers, following the Flipt deployment's procedure for adding a product.

2. **Flags** (flag-state repository): copy the environment's current table into `timecalendar/<stage>/default/features.yaml`. Read the rows first (`SELECT key, enabled FROM feature_flag ORDER BY key;` against that environment's database) and keep each `enabled` value as it is:

   ```yaml
   version: "1.6"
   namespace:
       key: default
       name: Default
   flags:
       - key: export-guides-v1
         name: Export guides v1
         description: Serves the per-school calendar export guides (GET /v1/export-guides).
         type: BOOLEAN_FLAG_TYPE
         enabled: true # the value of the environment's feature_flag row
   ```

3. **TimeCalendar side** (the environment's deployment values for the `k8s/timecalendar` chart): add `FLIPT_TOKEN` (the token from step 1) to the server's environment secret (`timecalendar-env-secret`), then turn the chart on in the values:

   ```yaml
   featureFlags:
     enabled: true
   ```

   The chart then renders `FLIPT_URL` (its in-cluster Flipt default, `featureFlags.url`) and `FLIPT_ENVIRONMENT=timecalendar-<stage>` into the server ConfigMap, and the ConfigMap checksum (`server.configMapChecksumEnabled`, set in both environments' values) rolls the server pods. Without it, restart them (`server.podAnnotations`): the variables are read once at startup. A change to `FLIPT_TOKEN` alone, such as a rotation, leaves the ConfigMap unchanged and always needs that restart. Override `featureFlags.url` or `featureFlags.environment` only to point elsewhere.

4. **Check** the new pods log `Feature flags served by Flipt at ..., environment timecalendar-<stage>`, then neither `does not define` nor `cannot evaluate flags`, and that `GET /v1/export-guides?locale=fr&clientSchema=1` still answers as before.

Do preprod first. To roll back, set `featureFlags.enabled: false` (and restart the pods if the checksum is off): the server returns to the table.

## Locally against Flipt

Set the three variables in `server/.env` (see `.env.sample`), with `FLIPT_URL` pointing at the Flipt instance's public URL, `FLIPT_ENVIRONMENT=timecalendar-preprod` and a token Flipt accepts. Without them, the server uses the local table.
