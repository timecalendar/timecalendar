// Mock of the agreed protocol: revision counter, batch ids remembered, per-field values, arrival order wins.
export const makeServer = () => {
  const rows = new Map(), seen = new Set(); let rev = 0; const stats = { batches: 0, duplicates: 0 }
  return { rows, stats, handle({ cursor, batch }) {
    if (batch) { if (seen.has(batch.id)) stats.duplicates++; else { seen.add(batch.id); stats.batches++; rev++
      for (const c of batch.changes) { const r = rows.get(c.key) ?? {}; for (const [f, v] of Object.entries(c.fields)) r[f] = { v, rev }; rows.set(c.key, r) } } }
    const changes = []; for (const [key, r] of rows) { const fields = Object.fromEntries(Object.entries(r).filter(([, x]) => x.rev > cursor).map(([f, x]) => [f, x.v])); if (Object.keys(fields).length) changes.push({ key, fields }) }
    return structuredClone({ cursor: rev, changes }) }, view: () => Object.fromEntries([...rows].sort().map(([k, r]) => [k, Object.fromEntries(Object.entries(r).sort().map(([f, x]) => [f, x.v]))])) }
}
