import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppView, ItemClass, MasteryEntry } from './backend'
import { clampPage, COLLECTION_PAGE_SIZE, pageCount, pageItems } from './collection'
import { formatNumber, type ChecklistLine } from './guide'
import { GuideHoverCard } from './AcquisitionGuide'
import { ItemIcon } from './ItemIcon'
import { BandCell, EmptyState, Pagination } from './Register'
import { DEFAULT_FILTERS, filterRows, masteryRow, nextAction, rankName, rankThreshold, recommended, type BuildFilter, type Holdings, type MasteredFilter, type MasteryFilters, type MasteryRow, type MasterySort, type OwnedFilter, type VariantFilter } from './mastery'
import { loadMasteryCatalog } from './guideCache'
import type { MasteryList } from './masteryList'

const RECOMMENDED = 8

const classes: Array<{ value: ItemClass; label: string }> = [
  { value: 'frame', label: 'Warframes' },
  { value: 'primary', label: 'Primary' },
  { value: 'secondary', label: 'Secondary' },
  { value: 'melee', label: 'Melee' },
  { value: 'companion', label: 'Companions' },
  { value: 'vehicle', label: 'Archwing & vehicles' },
]
const classLabel = Object.fromEntries(classes.map(entry => [entry.value, entry.label])) as Record<ItemClass, string>
const masteredOptions: Array<{ value: MasteredFilter; label: string }> = [
  { value: 'open', label: 'Not mastered' }, { value: 'mastered', label: 'Mastered' }, { value: 'all', label: 'All' },
]
const ownedOptions: Array<{ value: OwnedFilter; label: string }> = [
  { value: 'all', label: 'All' }, { value: 'owned', label: 'Owned' }, { value: 'unowned', label: 'Not owned' },
]
const buildOptions: Array<{ value: BuildFilter; label: string }> = [
  { value: 'all', label: 'All' }, { value: 'ready', label: 'Ready to build' }, { value: 'blueprint', label: 'Only blueprint missing' }, { value: 'part', label: 'A part is ready' },
]
const variantOptions: Array<{ value: VariantFilter; label: string }> = [
  { value: 'all', label: 'All' }, { value: 'normal', label: 'Normal' }, { value: 'prime', label: 'Prime' },
]
const sortOptions: Array<{ value: MasterySort; label: string }> = [
  { value: 'ease', label: 'Easiest first' }, { value: 'points', label: 'Most points' }, { value: 'name', label: 'Name A–Z' },
]

type CatalogState = { state: 'loading' } | { state: 'ready'; entries: MasteryEntry[] } | { state: 'failed'; message: string }

function useCatalog(wanted: boolean): [CatalogState, () => void] {
  const [state, setState] = useState<CatalogState>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!wanted) return
    let live = true
    loadMasteryCatalog().then(
      entries => { if (live) setState({ state: 'ready', entries }) },
      error => { if (live) setState({ state: 'failed', message: typeof error === 'string' && error ? error : 'Could not read the item catalog.' }) },
    )
    return () => { live = false }
  }, [wanted, attempt])
  return [state, () => { setState({ state: 'loading' }); setAttempt(value => value + 1) }]
}

export function MasteryPage({ view, holdings, list, filters, onFilters, onOpen }: {
  view: AppView
  holdings: Holdings
  list: MasteryList
  filters: MasteryFilters
  onFilters: (filters: MasteryFilters) => void
  onOpen: (id: string, name: string) => void
}) {
  const { available } = view.mastery
  const [state, retry] = useCatalog(available)
  const rows = useMemo(
    () => state.state === 'ready' ? state.entries.map(entry => masteryRow(entry, holdings)) : [],
    [state, holdings],
  )
  return <section className="page mastery-page" aria-labelledby="mastery-title">
    <div className="mark-head">
      <h1 id="mastery-title" className="mark">Mastery</h1>
      <p className="prose">What is mastered, what you can build right now, and the quickest way to your next rank. Pick any item to see what to do next.</p>
    </div>
    {!available
      ? <EmptyState title="Mastery needs an inventory read under Full access" detail="Refresh the inventory once under Full access. Companion and Overlay show the saved snapshot only."/>
      : state.state === 'loading' ? <p className="prose" role="status">Reading the item catalog…</p>
      : state.state === 'failed' ? <div className="mastery-failed" role="alert"><p className="prose guide-error">{state.message}</p><button type="button" className="stamp" onClick={retry}>Try again</button></div>
      : <MasteryBody rows={rows} holdings={holdings} list={list} filters={filters} onFilters={onFilters} onOpen={onOpen}/>}
  </section>
}

function MasteryBody({ rows, holdings, list, filters, onFilters, onOpen }: {
  rows: MasteryRow[]
  holdings: Holdings
  list: MasteryList
  filters: MasteryFilters
  onFilters: (filters: MasteryFilters) => void
  onOpen: (id: string, name: string) => void
}) {
  const mastered = rows.filter(row => row.mastered).length
  const toLevel = rows.filter(row => row.state === 'level').length
  const ready = rows.filter(row => row.state === 'ready').length
  const next = useMemo(() => recommended(rows, RECOMMENDED), [rows])
  const chosen = list.paths.map(path => rows.find(row => row.entry.path === path)).filter(row => row !== undefined)
  // Every filter change starts from the first page; the page number alone is what a page turn sets.
  const set = (change: Partial<MasteryFilters>) => onFilters({ ...filters, page: 1, ...change })
  const found = useMemo(() => filterRows(rows, filters), [rows, filters])
  const filtered = filters.search !== '' || (['class', 'mastered', 'owned', 'build', 'variant'] as const).some(key => filters[key] !== DEFAULT_FILTERS[key])

  return <>
    <div className="assay-band">
      <BandCell kind="mastered" value={mastered} label="Mastered" note={`${Math.round(mastered / Math.max(rows.length, 1) * 100)}% of ${rows.length} items`}/>
      <BandCell kind="arsenal" value={toLevel} label="Ready to rank up" note="Owned, not at max rank yet"/>
      <BandCell kind="items" value={ready} label="Ready to build" note="You hold every material"/>
      <BandCell kind="missing" value={rows.length - mastered - toLevel - ready} label="Still to get"/>
    </div>

    <RankPath rank={holdings.account.rank} next={next} list={list} onOpen={onOpen}/>

    <section className="mastery-section" aria-labelledby="mastery-list">
      <div className="mastery-section-head">
        <h2 id="mastery-list">My checklist</h2>
        {chosen.length > 0 && <span className="register-line">{chosen.length} {chosen.length === 1 ? 'item' : 'items'}</span>}
      </div>
      {chosen.length
        ? <ul className="path-list">{chosen.map(row => <PathRow key={row.entry.path} row={row} listed onToggle={list.toggle} onOpen={onOpen}/>)}</ul>
        : <p className="prose">Nothing here yet. Add any item you want to work on, and it stays here with its next step.</p>}
    </section>

    <section className="mastery-section register" aria-labelledby="mastery-all">
      <div className="mastery-section-head"><h2 id="mastery-all">All equipment</h2></div>
      <div className="shield-strip" role="group" aria-label="Equipment types">
        <button type="button" className="shield" aria-label="All types" aria-pressed={filters.class === 'all'} onClick={() => set({ class: 'all' })}>
          <span className="shield-face"><b aria-hidden="true">{mastered}/{rows.length}</b>All types</span>
        </button>
        {classes.map(({ value, label }) => {
          const all = rows.filter(row => row.entry.class === value)
          const done = all.filter(row => row.mastered).length
          return <button key={value} type="button" className="shield" aria-label={`${label} ${done}/${all.length}`} aria-pressed={filters.class === value} onClick={() => set({ class: value })}>
            <span className="shield-face"><b aria-hidden="true">{done}/{all.length}</b>{label}</span>
          </button>
        })}
      </div>
      <div className="register-controls">
        <label className="search-slot mastery-search">
          <span className="sr-only">Search mastery</span>
          <input type="search" aria-label="Search mastery" placeholder="Search by name…" value={filters.search} onChange={event => set({ search: event.target.value })}/>
        </label>
        <Choice label="Sort" options={sortOptions} value={filters.sort} onChange={sort => set({ sort })}/>
      </div>
      <div className="mastery-filters">
        <Choice label="Mastery" options={masteredOptions} value={filters.mastered} onChange={value => set({ mastered: value })}/>
        <Choice label="Owned" options={ownedOptions} value={filters.owned} onChange={owned => set({ owned })}/>
        <Choice label="Build" options={buildOptions} value={filters.build} onChange={build => set({ build })}/>
        <Choice label="Version" options={variantOptions} value={filters.variant} onChange={variant => set({ variant })}/>
        {filtered && <button type="button" className="stamp" onClick={() => onFilters({ ...DEFAULT_FILTERS, sort: filters.sort })}>Clear filters</button>}
      </div>
      {found.length === 0
        ? <EmptyState title="Nothing matches" detail="Try another search or clear a filter."/>
        : filters.class === 'frame'
          ? <FrameSections rows={found} holdings={holdings} onOpen={onOpen}/>
          : <PagedGrid rows={found} page={filters.page} onPage={page => onFilters({ ...filters, page })} holdings={holdings} onOpen={onOpen}/>}
    </section>
  </>
}

function Choice<Value extends string>({ label, options, value, onChange }: { label: string; options: ReadonlyArray<{ value: Value; label: string }>; value: Value; onChange: (value: Value) => void }) {
  return <div className="sort-slot" role="group" aria-label={label}>
    <span aria-hidden="true">{label}</span>
    <div className="tally">
      {options.map(option => <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}>{option.label}</button>)}
    </div>
  </div>
}

/** The account's rank, what the next one asks for, and the quickest things that count towards it. */
function RankPath({ rank, next, list, onOpen }: { rank: number | null; next: MasteryRow[]; list: MasteryList; onOpen: (id: string, name: string) => void }) {
  const points = next.reduce((sum, row) => sum + row.pointsLeft, 0)
  const gap = rank === null ? null : rankThreshold(rank + 1) - rankThreshold(rank)
  return <section className="mastery-section" aria-labelledby="mastery-next">
    <div className="mastery-section-head">
      <h2 id="mastery-next">Quickest mastery for you</h2>
      {next.length > 0 && <span className="register-line">{formatNumber(points)} points in these {next.length}</span>}
    </div>
    {rank !== null && gap !== null
      ? <p className="prose">You are {rankName(rank)}. Going from there to {rankName(rank + 1)} takes {formatNumber(gap)} points in all: about {Math.ceil(gap / 3000)} weapons or {Math.ceil(gap / 6000)} Warframes. The game shows how many of those you already have.</p>
      : <p className="prose">Refresh the inventory to see your Mastery Rank and what is in your foundry.</p>}
    {next.length
      ? <ol className="path-list">{next.map(row => <PathRow key={row.entry.path} row={row} listed={list.paths.includes(row.entry.path)} onToggle={list.toggle} onOpen={onOpen}/>)}</ol>
      : <p className="prose">Nothing is close to done. Pick an item below to see how to get it.</p>}
  </section>
}

function PathRow({ row, listed, onToggle, onOpen }: { row: MasteryRow; listed: boolean; onToggle: (path: string) => void; onOpen: (id: string, name: string) => void }) {
  const { entry } = row
  return <li className={`path-row state-${row.state}`}>
    <button type="button" className="path-open" aria-label={`${entry.name}: ${nextAction(row)}`} onClick={() => onOpen(entry.path, entry.name)}>
      <ItemIcon src={entry.image_url} name={entry.name} have={row.owned > 0} label={row.owned > 0 ? 'owned' : 'not owned'}/>
      <span className="path-text">
        <b>{entry.name}</b>
        <span className="path-next">{nextAction(row)}</span>
        {row.state === 'blueprint' && entry.source && <span className="path-source">{entry.source}</span>}
      </span>
      <span className="path-points">{row.mastered ? 'Done' : `+${formatNumber(row.pointsLeft)}`}</span>
    </button>
    <button type="button" className="path-pin" aria-pressed={listed} aria-label={listed ? `Remove ${entry.name} from my checklist` : `Add ${entry.name} to my checklist`} title={listed ? 'Remove from my checklist' : 'Add to my checklist'} onClick={() => onToggle(entry.path)}>{listed ? '−' : '+'}</button>
  </li>
}

/** Warframes in two sections, the ordinary ones and the Primes, each shown whole. */
function FrameSections({ rows, holdings, onOpen }: { rows: MasteryRow[]; holdings: Holdings; onOpen: (id: string, name: string) => void }) {
  const sections = [
    { title: 'Warframes', rows: rows.filter(row => !row.entry.prime) },
    { title: 'Prime Warframes', rows: rows.filter(row => row.entry.prime) },
  ]
  return <>{sections.filter(section => section.rows.length > 0).map(section => <section key={section.title} className="frame-section" aria-label={section.title}>
    <div className="mastery-section-head"><h3>{section.title}</h3><span className="register-line">{section.rows.length}</span></div>
    <Grid label={section.title} rows={section.rows} holdings={holdings} onOpen={onOpen}/>
  </section>)}</>
}

function PagedGrid({ rows, page, onPage, holdings, onOpen }: { rows: MasteryRow[]; page: number; onPage: (page: number) => void; holdings: Holdings; onOpen: (id: string, name: string) => void }) {
  const current = clampPage(page, rows.length)
  const first = (current - 1) * COLLECTION_PAGE_SIZE + 1
  return <>
    <p className="register-line">{first}–{Math.min(current * COLLECTION_PAGE_SIZE, rows.length)} of {rows.length}</p>
    <Grid label="Mastery items" rows={pageItems(rows, current)} holdings={holdings} onOpen={onOpen}/>
    <Pagination current={current} total={pageCount(rows.length)} onChange={onPage}/>
  </>
}

function Grid({ label, rows, holdings, onOpen }: { label: string; rows: MasteryRow[]; holdings: Holdings; onOpen: (id: string, name: string) => void }) {
  return <ul className="collection-grid mastery-grid" aria-label={label}>
    {rows.map(row => <HoverCard key={row.entry.path} id={row.entry.path} holdings={holdings}><MasteryCard row={row} onOpen={onOpen}/></HoverCard>)}
  </ul>
}

function MasteryCard({ row, onOpen }: { row: MasteryRow; onOpen: (id: string, name: string) => void }) {
  const { entry, check } = row
  const showParts = !row.mastered && row.owned === 0 && check !== null
  return <article className={`mastery-card state-${row.state}`} aria-label={entry.name}>
    <button type="button" className="mastery-open" aria-label={`Open ${entry.name}`} onClick={() => onOpen(entry.path, entry.name)}>
      <ItemIcon src={entry.image_url} name={entry.name} have={row.owned > 0} label={row.owned > 0 ? 'owned' : 'not owned'}/>
      <span className="mastery-text">
        <span className="entry-cat">{classLabel[entry.class]}{entry.mastery_rank > 0 ? ` · MR ${entry.mastery_rank}` : ''}</span>
        <span className="entry-name">{entry.name}</span>
        {row.mastered
          ? <span className="mastery-state done">Mastered{row.owned > 0 ? '' : ' · not owned now'}</span>
          : <span className="mastery-state">{nextAction(row)}</span>}
        {row.state === 'level' && <span className="rank-gauge" aria-hidden="true"><i style={{ width: `${row.rank / entry.max_rank * 100}%` }}/></span>}
        {row.state === 'blueprint' && entry.source && <span className="path-source">{entry.source}</span>}
        {showParts && <PartStrip lines={check.lines}/>}
        {row.locked && !row.mastered && <span className="mastery-locked">Needs Mastery Rank {entry.mastery_rank}</span>}
      </span>
    </button>
  </article>
}

const STRIP = 6
/** What the item takes, on one line: its parts, then the resources that are short, then the rest. */
function PartStrip({ lines }: { lines: readonly ChecklistLine[] }): ReactNode {
  const place = (line: ChecklistLine) => line.kind !== 'resource' ? 0 : line.have < line.need ? 1 : 2
  const shown = lines.toSorted((left, right) => place(left) - place(right)).slice(0, lines.length > STRIP ? STRIP - 1 : STRIP)
  return <span className="part-strip">
    {shown.map(line => <ItemIcon key={line.path} size="tiny" src={line.image_url} name={line.name} have={line.have >= line.need} blueprint={line.kind === 'blueprint'}/>)}
    {lines.length > shown.length && <span className="part-more">+{lines.length - shown.length}</span>}
  </span>
}

/** A card that shows how to get its item while hovered or focused. */
function HoverCard({ id, holdings, children }: { id: string; holdings: Holdings; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  // A short delay, so sweeping the pointer across the grid does not read every card it crosses.
  const show = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setOpen(true), 350) }
  const hide = () => { window.clearTimeout(timer.current); setOpen(false) }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return <li className={`guide-card${open ? ' guide-card-open' : ''}`} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
    {children}
    {open && <GuideHoverCard id={id} held={holdings.held} building={holdings.account.building}/>}
  </li>
}
