import { build } from "esbuild"
await build({ entryPoints: ["src/blob.ts","src/dexie.ts"].concat(process.argv.slice(2)), bundle: true, outdir: "dist", format: "esm", target: "es2022", nodePaths: [process.cwd()+"/node_modules"], jsx: "automatic", define: {"process.env.NODE_ENV":'"production"',"import.meta.env.MODE":'"production"'}, loader: {".wasm":"file"}, logLevel: "warning" })
