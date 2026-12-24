import { useEffect, useState } from "react"
import { registerRootComponent } from "expo"
import { ScrollView, Text } from "react-native"
import { run } from "./t58-run"
function App() {
  const [lines, set] = useState(["running"])
  useEffect(() => { setTimeout(() => { const out = [`Hermes ${!!global.HermesInternal}, release ${!__DEV__}`]; try { run((s) => { out.push(s); console.log("T58 " + s) }) } catch (e) { out.push("CRASH " + e.message); console.log("T58 CRASH " + e.stack) } set(out) }, 1500) }, [])
  return <ScrollView style={{ backgroundColor: "#fff", padding: 20, paddingTop: 60 }}>{lines.map((l, i) => <Text key={i} style={{ fontSize: 13, marginBottom: 8, color: "#000" }}>{l}</Text>)}</ScrollView>
}
registerRootComponent(App)
