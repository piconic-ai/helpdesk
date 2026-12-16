import { overridesStatement, parseOverrides } from './extension-store'
import { appliedStatement, parseApplied } from './migrations-store'
import { projectReadStatements } from './project-extensions-store'

// What a request needs to know about the installation, read in one D1 round
// trip. A Worker far from its database pays a whole round trip per query, so
// these reads are batched instead of awaited one after another.
export async function readStartup(db: D1Database) {
  const [overrides, applied, marker, records] = await db.batch([
    overridesStatement(db),
    appliedStatement(db),
    ...projectReadStatements(db),
  ])
  return {
    overrides: parseOverrides(overrides.results),
    applied: parseApplied(applied.results),
    project: { marker: marker.results, records: records.results },
  }
}
