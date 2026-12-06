import type { AcquisitionGuide, GuideDrop } from './backend'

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
  if (!lines.length) lines.push('The catalog lists no source for this item. The wiki has the details.')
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
