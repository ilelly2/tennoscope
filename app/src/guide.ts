import type { AcquisitionGuide, GuideDrop, GuidePart } from './backend'
import { familyGuide } from './families'

export { familyGuide } from './families'

const count = new Intl.NumberFormat('en-US')

export function formatNumber(value: number): string {
  return count.format(value)
}

function unit(value: number, name: string): string {
  return `${value} ${name}${value === 1 ? '' : 's'}`
}

/** A foundry time, at most two units: "3 days", "1 day 12 hours", "1 hour 30 minutes". */
export function formatDuration(seconds: number): string {
  if (seconds <= 0) return 'instant'
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor(seconds % 86400 / 3600)
  const minutes = Math.round(seconds % 3600 / 60)
  if (days) return hours ? `${unit(days, 'day')} ${unit(hours, 'hour')}` : unit(days, 'day')
  if (hours) return minutes ? `${unit(hours, 'hour')} ${unit(minutes, 'minute')}` : unit(hours, 'hour')
  return unit(Math.max(minutes, 1), 'minute')
}

/** "Mars/Gradivus (Caches), Rotation B · 12.65%", or the rarity where no chance is published. */
export function dropLine(drop: GuideDrop): string {
  if (drop.chance !== null) return `${drop.location} · ${drop.chance}%`
  return drop.rarity ? `${drop.location} · ${drop.rarity}` : drop.location
}

function morePlaces(shown: number, total: number, noun = 'place'): string {
  const more = total - shown
  return more > 0 ? `, and ${more} more ${noun}${more === 1 ? '' : 's'}` : ''
}

/** Where the blueprint comes from, one line per way to get it. */
export function blueprintSources(guide: AcquisitionGuide): string[] {
  const lines: string[] = []
  const blueprint = guide.components.find(part => part.kind === 'blueprint')
  if (guide.blueprint_credits) lines.push(`Market: ${formatNumber(guide.blueprint_credits)} credits`)
  if (blueprint && blueprint.drops.total > 0) {
    if (blueprint.relics) {
      lines.push(`Void Relics: ${blueprint.drops.top.map(drop => drop.location.replace(/ Relic$/, '')).join(', ')}${morePlaces(blueprint.drops.top.length, blueprint.drops.total, 'relic')}`)
    } else {
      const best = blueprint.drops.top[0]
      lines.push(`Drops: ${best.location}${best.chance !== null ? ` (${best.chance}%)` : ''}${morePlaces(1, blueprint.drops.total)}`)
    }
  }
  if (guide.drops.total > 0) {
    const best = guide.drops.top[0]
    lines.push(`Drops built: ${best.location}${best.chance !== null ? ` (${best.chance}%)` : ''}${morePlaces(1, guide.drops.total)}`)
  }
  if (guide.vaulted) lines.push('Vaulted: these relics no longer drop. Trade for the parts or wait for a Prime Resurgence.')
  if (guide.platinum) lines.push(`${lines.length ? 'Or buy it built' : 'Market'}: ${formatNumber(guide.platinum)} platinum`)
  if (!lines.length) lines.push(familyGuide(guide.name)?.summary ?? 'The catalog lists no source for this item. The wiki has the details.')
  return lines
}

/** What the foundry takes besides the blueprint: "Chassis, 3× Orokin Cell". */
export function needsLine(guide: AcquisitionGuide): string | null {
  const needs = guide.components
    .filter(part => part.kind !== 'blueprint')
    .map(part => part.count > 1 ? `${formatNumber(part.count)}× ${part.name}` : part.name)
  return needs.length ? needs.join(', ') : null
}

/** A collection row's catalog path: ranked rows are keyed `<path>#<rank>`. */
export function catalogPath(id: string): string {
  return id.split('#')[0]
}

/** Copies held of each catalog path, summed across ranked rows. */
export function heldCounts(items: readonly { id: string; quantity: number }[]): Map<string, number> {
  const held = new Map<string, number>()
  for (const item of items) {
    const path = catalogPath(item.id)
    held.set(path, (held.get(path) ?? 0) + item.quantity)
  }
  return held
}

/** Copies held of a part: a Warframe part may be held as its built component or its blueprint. */
export function heldOf(part: { path: string }, held: ReadonlyMap<string, number>): { built: number; blueprints: number } {
  const blueprintPath = part.path.endsWith('Component') ? `${part.path.slice(0, -'Component'.length)}Blueprint` : null
  return { built: held.get(part.path) ?? 0, blueprints: blueprintPath ? held.get(blueprintPath) ?? 0 : 0 }
}

export interface ChecklistLine {
  path: string
  name: string
  kind: GuidePart['kind']
  need: number
  have: number
}

export interface Checklist {
  /** The blueprint, parts and whole items first, then every resource, summed across the parts. */
  lines: ChecklistLine[]
  /** Foundry credits for the item and every part still to build. */
  credits: number
  /** Lines short of what they need. */
  missing: number
  ready: boolean
}

/**
 * Everything building the item takes, against what the last inventory read held. A part already
 * built does not count what its own blueprint would have taken; a part held only as a blueprint
 * counts as the part, but its resources are still needed.
 */
export function resourceChecklist(guide: AcquisitionGuide, held: ReadonlyMap<string, number>): Checklist {
  const lines: ChecklistLine[] = []
  const resources = new Map<string, ChecklistLine>()
  const addResource = (path: string, name: string, count: number) => {
    const seen = resources.get(path)
    if (seen) seen.need += count
    else resources.set(path, { path, name, kind: 'resource', need: count, have: held.get(path) ?? 0 })
  }
  let credits = guide.build?.credits ?? 0
  for (const part of guide.components) {
    if (part.kind === 'resource') continue
    const have = heldOf(part, held)
    lines.push({ path: part.path, name: part.name, kind: part.kind, need: part.count, have: have.built + have.blueprints })
  }
  for (const part of guide.components) {
    if (part.kind === 'resource') addResource(part.path, part.name, part.count)
  }
  for (const part of guide.components) {
    if (part.kind !== 'part' || !part.recipe.length) continue
    const builds = Math.ceil(Math.max(0, part.count - heldOf(part, held).built) / (part.build?.quantity ?? 1))
    if (!builds) continue
    credits += (part.build?.credits ?? 0) * builds
    for (const line of part.recipe) addResource(line.path, line.name, line.count * builds)
  }
  lines.push(...resources.values())
  const missing = lines.filter(line => line.have < line.need).length
  return { lines, credits, missing, ready: missing === 0 }
}
