# TimeCalendar OpenAPI

`openapi.json` describes the REST API. It is written from the code of `server/`,
and the API clients are written from it. Never edit any of them by hand.

| Client                        | Used by              |
| ----------------------------- | -------------------- |
| `openapi/javascript`          | `web/`               |
| `mobile/src/api/generated`    | `mobile/`            |
| `openapi/dart`                | `app/`, the old app  |

## After a change of the API

From the root of the repository:

```sh
pnpm generate:api-clients
```

It writes `openapi.json`, then the clients of the website and the phone app.
Commit everything it writes. CI fails when `openapi.json` or the client of the
phone app is behind.

It needs Java, Postgres and Redis (`server/docker-compose.yml`, or `DATABASE_URL`
and `REDIS_URL`), and a Firebase key. A key made for nothing else is enough:

```sh
./ci/generate-dummy-firebase-key.sh server/config/serviceAccountKey.json
```

To write the clients again from the present `openapi.json`, which needs only Java:

```sh
pnpm generate:api-clients --from-document
```

## The old Flutter app

`openapi/dart` stays as it is while the old app lives. To write it again, start
the server, install Flutter, Maven and jq, then run `./generate-openapi-client.sh`
in this folder. It writes no other client, and refuses `-t js`.
