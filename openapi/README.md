# TimeCalendar OpenAPI

`openapi.json` describes the API of the server. The server writes it, and the API
clients are generated from it.

| Folder        | What                                            | Written by                            | Checked in CI |
| ------------- | ----------------------------------------------- | ------------------------------------- | ------------- |
| `openapi.json` | The API of this commit                         | `pnpm run generate:openapi` in `server/` | Yes        |
| `javascript/` | The client of the website                       | `./openapi/generate-web-client.sh`    | Yes           |
| `../mobile/src/api/generated/` | The client of the phone app    | `pnpm run generate` in `mobile/`      | Yes           |
| `dart/`       | The client of the Flutter app, which is retired | `generate-openapi-client.sh -t dart`  | No            |
| `released/`   | The API that installed apps talk to today       | By hand, see [its page](released/README.md) | Yes     |

After a change of the API, run the first three in this order and commit the
result: `pnpm generate:api-clients`, from the root, does that. The first one
needs no service and no secret: it works on a fresh checkout. It fails when a
route has neither a guard nor `@Public()`, or when the document leaves out the
shape of an answer. `generate-web-client.sh` needs Docker and nothing else.

`./openapi/check-released.sh` says whether `openapi.json` still works for the
apps that are installed. It needs Docker too, and takes a few seconds.

## The Dart client

It reads the document of a running server, at `API_URL`. It needs Java, `jq`,
Maven and Flutter:

```sh
cd openapi && ./generate-openapi-client.sh -t dart
```

It writes no other client, and refuses an argument it does not know, `-t js`
included.
