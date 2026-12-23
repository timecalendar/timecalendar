import { Dexie } from "dexie"
const db = new Dexie("x"); db.version(1).stores({ a: "id" }); console.log("module level create on the server: ok"); await db.a.get("1").then((r) => console.log("query returned", r), (e) => console.log("query on the server rejects:", e.name))
