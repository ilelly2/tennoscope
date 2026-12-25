import type { AcquisitionGuide, ItemClass, MasteryAccount, MasteryEntry, MasteryPart } from './backend'
import { blueprintSources, familyGuide, formatDuration, formatNumber, heldOf, partSources, resourceChecklist, type Building, type Checklist, type ChecklistLine } from './guide'

/**
 * Where an item stands on the way to being mastered, nearest first:
 * `level` is owned and unranked, `building` waits in the foundry, `ready` has every material,
 * `blueprint` lacks only its blueprint, `partial` has some of its parts, `none` has none.
 */
export type MasteryState = 'mastered' | 'level' | 'building' | 'ready' | 'blueprint' | 'partial' | 'none'

export interface MasteryRow {
  entry: MasteryEntry
  mastered: boolean
  owned: number
  rank: number
  /** Mastery points still to earn from it. */
  pointsLeft: number
  state: MasteryState
  check: Checklist | null
  short: ChecklistLine[]
  /** Parts whose blueprint and resources are both held, so the foundry can start them now. */
  readyParts: string[]
  /** Its Mastery Rank requirement is above the account's. */
  locked: boolean
}

export interface Holdings {
  held: ReadonlyMap<string, number>
  mastered: ReadonlySet<string>
  account: MasteryAccount
}

function partReady(part: MasteryPart, held: ReadonlyMap<string, number>, building: Building): boolean {
  if (part.kind !== 'part' || !part.recipe.length) return false
  const have = heldOf(part, held, building)
  if (have.built + have.building >= part.count || have.blueprints === 0) return false
  return part.recipe.every(line => (held.get(line.path) ?? 0) >= line.count)
}

function blueprintBuilding(components: readonly MasteryPart[], building: Building): boolean {
  const blueprint = components.find(part => part.kind === 'blueprint')
  return blueprint !== undefined && (building[blueprint.path] ?? 0) > 0
}

/** Whether the foundry makes it. A Kuva weapon lists a blueprint and nothing else, and no one sells it. */
function buildable(components: readonly MasteryPart[]): boolean {
  return components.some(part => part.kind !== 'blueprint')
}

export function masteryRow(entry: MasteryEntry, { held, mastered: done, account }: Holdings): MasteryRow {
  const mastered = done.has(entry.path)
  const owned = held.get(entry.path) ?? 0
  const rank = mastered ? entry.max_rank : Math.min(account.ranks[entry.path] ?? 0, entry.max_rank)
  const check = buildable(entry.components) ? resourceChecklist(entry, held, account.building) : null
  const short = check?.lines.filter(line => line.have < line.need) ?? []
  // A resource everyone holds is no progress: only the item's own parts count as having started.
  const started = check?.lines.some(line => line.kind !== 'resource' && line.have > 0) ?? false
  const state: MasteryState = mastered ? 'mastered'
    : owned > 0 ? 'level'
    : blueprintBuilding(entry.components, account.building) ? 'building'
    : check?.ready ? 'ready'
    : short.length === 1 && short[0].kind === 'blueprint' ? 'blueprint'
    : started ? 'partial'
    : 'none'
  return {
    entry, mastered, owned, rank, state, check, short,
    pointsLeft: (entry.max_rank - rank) * entry.rank_points,
    readyParts: mastered || owned > 0 ? [] : entry.components.filter(part => partReady(part, held, account.building)).map(part => part.name),
    locked: account.rank !== null && entry.mastery_rank > account.rank,
  }
}

const EASE: Record<MasteryState, number> = { level: 0, building: 1, ready: 2, blueprint: 3, partial: 4, none: 5, mastered: 6 }

/** Easiest mastery first: rank what is owned, then build what is nearest to built. */
export function byEase(left: MasteryRow, right: MasteryRow): number {
  return EASE[left.state] - EASE[right.state]
    // An item ranks slower the higher it gets, so of two owned ones the lower is quicker points.
    || (left.state === 'partial' || left.state === 'none' ? left.short.length - right.short.length : 0)
    || Number(left.locked) - Number(right.locked)
    || right.pointsLeft - left.pointsLeft
    || (left.entry.build?.seconds ?? 0) - (right.entry.build?.seconds ?? 0)
    || left.entry.name.localeCompare(right.entry.name)
}

/**
 * The shortest way to more mastery from what the account holds. Something to build is only offered
 * when the account's rank lets it be used and its parts can still be had.
 */
export function recommended(rows: readonly MasteryRow[], limit: number): MasteryRow[] {
  return rows
    .filter(row => row.state === 'level' || (!row.locked && (
      row.state === 'building' || row.state === 'ready' || row.state === 'blueprint'
      || (row.state === 'partial' && !row.entry.vaulted))))
    .toSorted(byEase)
    .slice(0, limit)
}

/** What to do about an item now, in a few words. */
export function nextAction(row: MasteryRow): string {
  const { entry, state, short } = row
  switch (state) {
    case 'mastered': return 'Mastered'
    case 'level': return row.rank > 0 ? `Rank it up: ${row.rank} of ${entry.max_rank}` : `Rank it up to ${entry.max_rank}`
    case 'building': return 'In the foundry: claim it, then rank it up'
    case 'ready': return row.readyParts.length ? `Ready: build the ${list(row.readyParts)} first` : 'Ready to build now'
    case 'blueprint': return 'Only the blueprint is missing'
    default:
      if (row.readyParts.length) return `Build the ${list(row.readyParts)}`
      if (!short.length) return entry.source ?? familyGuide(entry.name)?.summary ?? 'Open it for how to get it'
      return `Missing ${list([...short.slice(0, 2).map(line => line.name), ...(short.length > 2 ? [`${short.length - 2} more`] : [])])}`
  }
}

function list(names: readonly string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

/**
 * Mastery points a rank asks for in all: 2,500 × rank² up to 30, then 147,500 more for each
 * Legendary rank.
 */
export function rankThreshold(rank: number): number {
  return rank <= 30 ? 2500 * rank * rank : 2_250_000 + 147_500 * (rank - 30)
}

export function rankName(rank: number): string {
  return rank > 30 ? `Legendary ${rank - 30}` : `Mastery Rank ${rank}`
}

export type MasteredFilter = 'open' | 'mastered' | 'all'
export type OwnedFilter = 'all' | 'owned' | 'unowned'
export type BuildFilter = 'all' | 'ready' | 'blueprint' | 'part'
export type VariantFilter = 'all' | 'normal' | 'prime'
export type MasterySort = 'ease' | 'name' | 'points'
export interface MasteryFilters {
  search: string
  class: ItemClass | 'all'
  mastered: MasteredFilter
  owned: OwnedFilter
  build: BuildFilter
  variant: VariantFilter
  sort: MasterySort
  page: number
}
export const DEFAULT_FILTERS: MasteryFilters = { search: '', class: 'all', mastered: 'open', owned: 'all', build: 'all', variant: 'all', sort: 'ease', page: 1 }

export function filterRows(rows: readonly MasteryRow[], filters: MasteryFilters): MasteryRow[] {
  const query = filters.search.trim().toLocaleLowerCase()
  return rows
    .filter(row => !query || row.entry.name.toLocaleLowerCase().includes(query))
    .filter(row => filters.class === 'all' || row.entry.class === filters.class)
    .filter(row => filters.variant === 'all' || row.entry.prime === (filters.variant === 'prime'))
    .filter(row => filters.mastered === 'all' || row.mastered === (filters.mastered === 'mastered'))
    .filter(row => filters.owned === 'all' || (row.owned > 0) === (filters.owned === 'owned'))
    .filter(row => filters.build === 'all'
      || (filters.build === 'part' ? row.readyParts.length > 0 : row.state === filters.build))
    .toSorted((left, right) => filters.sort === 'ease' ? byEase(left, right)
      : (filters.sort === 'points' ? right.pointsLeft - left.pointsLeft : 0)
        || left.entry.name.localeCompare(right.entry.name))
}

export interface Step {
  id: string
  title: string
  /** Where to go or what is short, one line each. */
  detail: string[]
  image_url: string | null
  /** The picture stands for a blueprint. */
  blueprint?: boolean
  done: boolean
}

function shortOf(lines: readonly { name: string; count: number; path: string }[], held: ReadonlyMap<string, number>, times = 1): string[] {
  return lines
    .map(line => ({ name: line.name, short: line.count * times - (held.get(line.path) ?? 0) }))
    .filter(line => line.short > 0)
    .map(line => `${formatNumber(line.short)} more ${line.name}`)
}

const buildCost = (build: AcquisitionGuide['build']) => build ? `${formatNumber(build.credits)} credits · ${formatDuration(build.seconds)}` : null

/** Everything between the account and this item's mastery, in the order to do it. */
export function buildSteps(guide: AcquisitionGuide, holdings: Holdings): Step[] {
  const { held, mastered: done, account } = holdings
  const building = account.building
  const mastered = done.has(guide.path)
  const owned = (held.get(guide.path) ?? 0) > 0
  const claim = blueprintBuilding(guide.components, building)
  // Owning it, or having it in the foundry, settles everything the build took.
  const built = owned || claim
  const steps: Step[] = []

  for (const part of buildable(guide.components) ? guide.components : []) {
    if (part.kind === 'resource') continue
    const have = heldOf(part, held, building)
    const image_url = part.image_url
    const id = part.path
    if (part.kind === 'blueprint') {
      steps.push({ id, image_url: guide.image_url, blueprint: true, title: `Get the ${guide.name} blueprint`, detail: blueprintSources(guide), done: built || have.built >= part.count })
    } else if (built || have.built >= part.count) {
      steps.push({ id, image_url, title: `Get the ${part.name}`, detail: [], done: true })
    } else if (have.building > 0) {
      steps.push({ id, image_url, title: `Claim the ${part.name} from the foundry`, detail: ['It is being built.'], done: false })
    } else if (have.blueprints > 0) {
      const builds = Math.ceil((part.count - have.built) / (part.build?.quantity ?? 1))
      const short = shortOf(part.recipe, held, builds)
      const cost = buildCost(part.build)
      steps.push({
        id, image_url, done: false,
        title: `Build the ${part.name} in the foundry`,
        detail: [short.length ? `You have the blueprint. Still short: ${short.join(', ')}` : 'You have the blueprint and the resources.', ...(cost ? [cost] : [])],
      })
    } else {
      const need = part.count - have.built
      const sources = partSources(part)
      steps.push({
        id, image_url, done: false,
        title: `Get ${need > 1 ? `${need}× ${part.name}` : `the ${part.name}`}`,
        detail: sources.length ? sources : [part.kind === 'ingredient' ? 'It is an item of its own: open it below for how to get it.' : familyGuide(guide.name)?.summary ?? 'The catalog lists no source for this part. The wiki has the details.'],
      })
    }
  }

  const resources = guide.components.filter(part => part.kind === 'resource')
  if (resources.length) {
    const short = resources.filter(part => (held.get(part.path) ?? 0) < part.count)
    steps.push({
      id: 'resources',
      image_url: (short[0] ?? resources[0]).image_url,
      title: `Gather the resources for ${guide.name}`,
      detail: built ? [] : short.map(part => {
        const where = partSources(part)[0]
        return `${formatNumber(part.count - (held.get(part.path) ?? 0))} more ${part.name}${where ? `. ${where}` : ''}`
      }),
      done: built || short.length === 0,
    })
  }

  if (steps.length) {
    const cost = buildCost(guide.build)
    steps.push({
      id: 'build', image_url: guide.image_url,
      title: claim && !owned ? `Claim ${guide.name} from the foundry` : `Build ${guide.name} in the foundry`,
      detail: owned ? [] : cost ? [cost] : [],
      done: owned,
    })
  } else {
    steps.push({ id: 'get', image_url: guide.image_url, title: `Get ${guide.name}`, detail: blueprintSources(guide), done: owned })
  }

  const rank = account.ranks[guide.path] ?? 0
  const points = formatNumber((guide.max_rank - rank) * guide.rank_points)
  const detail = [rank > 0 ? `Rank ${rank} of ${guide.max_rank}. ${points} mastery points left.` : `Worth ${points} mastery points.`]
  if (account.rank !== null && guide.mastery_rank > account.rank) detail.push(`Needs Mastery Rank ${guide.mastery_rank}; you are at ${account.rank}.`)
  if (guide.max_rank > 30) detail.push('Each rank past 30 needs Forma: every one raises its cap by two, up to 40.')
  steps.push({ id: 'rank', image_url: guide.image_url, title: `Rank it up to ${guide.max_rank}`, detail: mastered ? [] : detail, done: mastered })
  return steps
}
