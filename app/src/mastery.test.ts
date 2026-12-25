import { describe, expect, it } from 'vitest'
import type { AcquisitionGuide, GuidePart, MasteryAccount, MasteryEntry, MasteryPart } from './backend'
import { buildSteps, DEFAULT_FILTERS, filterRows, masteryRow, nextAction, rankName, rankThreshold, recommended, type Holdings } from './mastery'

const none = { top: [], total: 0 }
const account: MasteryAccount = { rank: 10, credits: 5000, ranks: {}, building: {} }
function part(overrides: Partial<MasteryPart>): MasteryPart {
  return { path: '/p', name: 'Part', image_url: null, count: 1, kind: 'part', blueprint: null, recipe: [], build: null, ...overrides }
}
function entry(overrides: Partial<MasteryEntry>): MasteryEntry {
  return {
    path: '/Gun', name: 'Gun', image_url: 'gun.png', class: 'primary', prime: false, mastery_rank: 0, max_rank: 30, rank_points: 100,
    vaulted: false, source: null, build: { credits: 1000, seconds: 3600, quantity: 1 },
    components: [part({ path: '/GunBlueprint', name: 'Blueprint', kind: 'blueprint' }), part({ path: '/Ferrite', name: 'Ferrite', kind: 'resource', count: 100 })],
    ...overrides,
  }
}
function holdings(held: Record<string, number> = {}, overrides: Partial<Omit<Holdings, 'held'>> = {}): Holdings {
  return { held: new Map(Object.entries(held)), mastered: new Set(), account, ...overrides }
}
const chassis = part({
  path: '/ChassisComponent', name: 'Chassis', blueprint: '/ChassisBlueprint', build: { credits: 15000, seconds: 43200, quantity: 1 },
  recipe: [{ path: '/Rubedo', name: 'Rubedo', image_url: null, count: 300, source: null }],
})
const frame = entry({
  path: '/Frame', name: 'Frame', class: 'frame', rank_points: 200,
  components: [part({ path: '/FrameBlueprint', name: 'Blueprint', kind: 'blueprint' }), chassis, part({ path: '/Cell', name: 'Orokin Cell', kind: 'resource', count: 1 })],
})

describe('masteryRow', () => {
  it('tells how far each item is from being mastered', () => {
    const state = (held: Record<string, number>, more: Partial<Omit<Holdings, 'held'>> = {}) => masteryRow(entry({}), holdings(held, more)).state
    expect(state({}, { mastered: new Set(['/Gun']) })).toBe('mastered')
    expect(state({ '/Gun': 1 })).toBe('level')
    expect(state({}, { account: { ...account, building: { '/GunBlueprint': 1 } } })).toBe('building')
    expect(state({ '/GunBlueprint': 1, '/Ferrite': 100 })).toBe('ready')
    expect(state({ '/Ferrite': 100 })).toBe('blueprint')
    expect(state({ '/GunBlueprint': 1 })).toBe('partial')
    expect(state({})).toBe('none')
  })

  it('counts an item mastered and since sold as mastered, though it is not owned', () => {
    const row = masteryRow(entry({}), holdings({}, { mastered: new Set(['/Gun']) }))
    expect([row.mastered, row.owned, row.pointsLeft]).toEqual([true, 0, 0])
  })

  it('counts only the points a part-ranked item has left', () => {
    const row = masteryRow(entry({}), holdings({ '/Gun': 1 }, { account: { ...account, ranks: { '/Gun': 12 } } }))
    expect(row.pointsLeft).toBe(1800)
    expect(nextAction(row)).toBe('Rank it up: 12 of 30')
  })

  it('names the parts the foundry can start now', () => {
    const row = masteryRow(frame, holdings({ '/ChassisBlueprint': 1, '/Rubedo': 300 }))
    expect(row.readyParts).toEqual(['Chassis'])
    expect(nextAction(row)).toBe('Build the Chassis')
    expect(masteryRow(frame, holdings({ '/ChassisBlueprint': 1, '/Rubedo': 299 })).readyParts).toEqual([])
    expect(masteryRow(frame, holdings({ '/ChassisComponent': 1, '/ChassisBlueprint': 1, '/Rubedo': 300 })).readyParts).toEqual([])
  })

  it('names the first two things missing and counts the rest', () => {
    const several = entry({ components: ['One', 'Two', 'Three', 'Four'].map(name => part({ path: `/${name}`, name })) })
    expect(nextAction(masteryRow(several, holdings({ '/One': 1 })))).toBe('Missing Two, Three and 1 more')
    expect(nextAction(masteryRow(several, holdings({ '/One': 1, '/Two': 1 })))).toBe('Missing Three and Four')
  })

  it('never calls a Lich weapon one blueprint away, since no one sells that blueprint', () => {
    const row = masteryRow(entry({ name: 'Kuva Bramma', components: [part({ path: '/bp', name: 'Blueprint', kind: 'blueprint' })] }), holdings())
    expect(row.state).toBe('none')
    expect(nextAction(row)).toBe('Vanquish a Kuva Lich carrying it.')
  })
})

describe('recommended', () => {
  const row = (name: string, held: Record<string, number>, overrides: Partial<MasteryEntry> = {}) =>
    masteryRow(entry({ path: `/${name}`, name, ...overrides }), holdings(held))

  it('puts owned items first, then ready builds, then a lone missing blueprint', () => {
    const rows = [
      row('Blueprint', { '/Ferrite': 100 }), row('Ready', { '/GunBlueprint': 1, '/Ferrite': 100 }), row('Owned', { '/Owned': 1 }), row('Nothing', {}),
    ]
    expect(recommended(rows, 5).map(found => found.entry.name)).toEqual(['Owned', 'Ready', 'Blueprint'])
    expect(recommended(rows, 1)).toHaveLength(1)
  })

  it('leaves out builds above the account rank, but not items it already owns', () => {
    const ready = { '/GunBlueprint': 1, '/Ferrite': 100 }
    expect(recommended([row('High', ready, { mastery_rank: 11 }), row('Level', ready, { mastery_rank: 10 })], 5).map(found => found.entry.name)).toEqual(['Level'])
    expect(recommended([row('High', { '/High': 1 }, { mastery_rank: 11 })], 5)).toHaveLength(1)
  })

  it('does not send anyone after vaulted parts', () => {
    expect(recommended([row('Vaulted', { '/GunBlueprint': 1 }, { vaulted: true })], 5)).toEqual([])
    expect(recommended([row('Vaulted', { '/GunBlueprint': 1, '/Ferrite': 100 }, { vaulted: true })], 5)).toHaveLength(1)
  })

  it('offers the bigger reward first among equals', () => {
    const ready = { '/GunBlueprint': 1, '/Ferrite': 100 }
    expect(recommended([row('Small', ready), row('Big', ready, { rank_points: 200 })], 5).map(found => found.entry.name)).toEqual(['Big', 'Small'])
  })
})

describe('filterRows', () => {
  const rows = [
    masteryRow(entry({ path: '/A', name: 'Braton', class: 'primary' }), holdings({ '/A': 1 })),
    masteryRow(entry({ path: '/B', name: 'Lex', class: 'secondary' }), holdings({}, { mastered: new Set(['/B']) })),
    masteryRow(entry({ path: '/C', name: 'Skana Prime', class: 'melee', prime: true }), holdings({ '/GunBlueprint': 1, '/Ferrite': 100 })),
  ]
  const names = (change: Partial<typeof DEFAULT_FILTERS>) => filterRows(rows, { ...DEFAULT_FILTERS, ...change }).map(row => row.entry.name)

  it('hides mastered items unless asked', () => {
    expect(names({})).toEqual(['Braton', 'Skana Prime'])
    expect(names({ mastered: 'mastered' })).toEqual(['Lex'])
    expect(names({ mastered: 'all', sort: 'name' })).toEqual(['Braton', 'Lex', 'Skana Prime'])
  })

  it('narrows by type, version, ownership, readiness and name', () => {
    expect(names({ class: 'melee' })).toEqual(['Skana Prime'])
    expect(names({ variant: 'normal' })).toEqual(['Braton'])
    expect(names({ owned: 'owned' })).toEqual(['Braton'])
    expect(names({ owned: 'unowned' })).toEqual(['Skana Prime'])
    expect(names({ build: 'ready' })).toEqual(['Skana Prime'])
    expect(names({ search: ' brat ' })).toEqual(['Braton'])
  })
})

describe('mastery ranks', () => {
  it('follows the game\'s thresholds, through Legendary', () => {
    expect([1, 10, 30, 31].map(rankThreshold)).toEqual([2500, 250_000, 2_250_000, 2_397_500])
    expect([rankName(30), rankName(31)]).toEqual(['Mastery Rank 30', 'Legendary 1'])
  })
})

describe('buildSteps', () => {
  const full = (from: MasteryPart): GuidePart => ({ ...from, sources: [], source: null, drops: none, relics: false })
  const guide: AcquisitionGuide = {
    ...frame, about: null, blueprint_credits: null, platinum: null, drops: none, wiki_url: null,
    sources: ['In-game Market: blueprint for 35,000 credits'],
    components: [full(frame.components[0]), { ...full(chassis), sources: ['Clan Dojo: Tenno Lab research'] }, { ...full(frame.components[2]), source: 'Location: Lua' }],
  }
  const steps = (held: Record<string, number>, more: Partial<Omit<Holdings, 'held'>> = {}) =>
    buildSteps(guide, holdings(held, more)).map(step => [step.title, step.done, step.detail[0] ?? null])

  it('starts with where the blueprint and each part come from', () => {
    expect(steps({})).toEqual([
      ['Get the Frame blueprint', false, 'In-game Market: blueprint for 35,000 credits'],
      ['Get the Chassis', false, 'Clan Dojo: Tenno Lab research'],
      ['Gather the resources for Frame', false, '1 more Orokin Cell. Location: Lua'],
      ['Build Frame in the foundry', false, '1,000 credits · 1 hour'],
      ['Rank it up to 30', false, 'Worth 6,000 mastery points.'],
    ])
  })

  it('asks for a part to be built once its blueprint is held, and says what is short', () => {
    expect(steps({ '/ChassisBlueprint': 1, '/Rubedo': 100 })[1]).toEqual(['Build the Chassis in the foundry', false, 'You have the blueprint. Still short: 200 more Rubedo'])
    expect(steps({ '/ChassisBlueprint': 1, '/Rubedo': 300 })[1][2]).toBe('You have the blueprint and the resources.')
  })

  it('follows a part and the item through the foundry', () => {
    expect(steps({}, { account: { ...account, building: { '/ChassisBlueprint': 1 } } })[1]).toEqual(['Claim the Chassis from the foundry', false, 'It is being built.'])
    const claimed = steps({}, { account: { ...account, building: { '/FrameBlueprint': 1 } } })
    expect(claimed.map(([, done]) => done)).toEqual([true, true, true, false, false])
    expect(claimed[3][0]).toBe('Claim Frame from the foundry')
  })

  it('leaves only the ranking for an owned item, and nothing for a mastered one', () => {
    expect(steps({ '/Frame': 1 }).filter(([, done]) => !done).map(([title]) => title)).toEqual(['Rank it up to 30'])
    expect(buildSteps(guide, holdings({}, { mastered: new Set(['/Frame']) })).at(-1)?.done).toBe(true)
  })

  it('tells an event weapon\'s parts the way to the weapon when nothing lists them', () => {
    const [, barrel] = buildSteps({ ...guide, name: 'Latron Wraith', sources: [], components: [full(frame.components[0]), full(chassis)] }, holdings())
    expect(barrel.detail).toEqual(['Event rewards. Some return through Baro Ki\'Teer.'])
  })

  it('says when the item is above the account rank', () => {
    const last = buildSteps({ ...guide, mastery_rank: 12 }, holdings()).at(-1)
    expect(last?.detail).toContain('Needs Mastery Rank 12; you are at 10.')
  })

  it('gives an item the foundry does not make one step: where to get it', () => {
    const found = buildSteps({ ...guide, name: 'Kuva Bramma', sources: [], components: [full(frame.components[0])] }, holdings())
    expect(found.map(step => step.title)).toEqual(['Get Kuva Bramma', 'Rank it up to 30'])
    expect(found[0].detail).toEqual(['Vanquish a Kuva Lich carrying it.'])
  })
})
