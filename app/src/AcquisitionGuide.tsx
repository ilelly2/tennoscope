import { useEffect, useState } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import type { AcquisitionGuide, GuideBuild, GuideDrops, GuidePart } from './backend'
import { blueprintSources, dropLine, familyGuide, formatDuration, formatNumber, heldOf, needsLine, resourceChecklist } from './guide'
import type { Building, Checklist } from './guide'
import { loadGuide } from './guideCache'
import { ItemIcon } from './ItemIcon'
import { buildSteps, type Holdings, type Step } from './mastery'
import type { MasteryList } from './masteryList'

type GuideState =
  | { state: 'loading' }
  | { state: 'ready'; guide: AcquisitionGuide | null }
  | { state: 'failed'; message: string }

function failureText(error: unknown): string {
  if (typeof error === 'string' && error) return error
  if (error instanceof Error && error.message) return error.message
  return 'Could not read the item catalog.'
}

function useGuide(id: string): GuideState {
  const [result, setResult] = useState<{ id: string; state: GuideState } | null>(null)
  useEffect(() => {
    let live = true
    loadGuide(id).then(
      guide => { if (live) setResult({ id, state: { state: 'ready', guide } }) },
      error => { if (live) setResult({ id, state: { state: 'failed', message: failureText(error) } }) },
    )
    return () => { live = false }
  }, [id])
  return result?.id === id ? result.state : { state: 'loading' }
}

function buildLine(build: GuideBuild): string {
  const made = build.quantity > 1 ? ` · makes ${build.quantity}` : ''
  return `${formatNumber(build.credits)} credits · ${formatDuration(build.seconds)}${made}`
}

/** The short card shown while a mastery item is hovered or focused. */
export function GuideHoverCard({ id, held, building }: { id: string; held: ReadonlyMap<string, number>; building?: Building }) {
  const guide = useGuide(id)
  if (guide.state === 'loading') return <div className="guide-hover" aria-busy="true">Reading the catalog…</div>
  return <div className="guide-hover" role="tooltip">
    {guide.state === 'failed'
      ? <p>{guide.message}</p>
      : guide.guide === null
        ? <p>The catalog has nothing on how to get this item.</p>
        : <HoverSummary guide={guide.guide} held={held} building={building}/>}
  </div>
}

function readiness(check: Checklist): string {
  return check.ready ? 'You have everything to build it' : `Missing ${check.missing} of ${check.lines.length} materials`
}

function HoverSummary({ guide, held, building }: { guide: AcquisitionGuide; held: ReadonlyMap<string, number>; building?: Building }) {
  const needs = needsLine(guide)
  const check = guide.components.some(part => part.kind !== 'blueprint') ? resourceChecklist(guide, held, building) : null
  return <>
    {guide.mastery_rank > 0 && <p className="guide-hover-rank">Mastery rank {guide.mastery_rank}</p>}
    <dl>
      <dt>Blueprint</dt>
      {blueprintSources(guide).map(line => <dd key={line}>{line}</dd>)}
      {needs && <><dt>Needs</dt><dd>{needs}</dd></>}
      {guide.build && <><dt>Build</dt><dd>{buildLine(guide.build)}</dd></>}
      {check && <><dt>Resource check</dt><dd className={check.ready ? 'guide-ready' : undefined}>{readiness(check)}</dd></>}
    </dl>
    <p className="guide-hover-more">Click for the full guide</p>
  </>
}

/** The full guide, in place of the Mastery grid. */
export function GuidePage({ id, name, holdings, list, onBack, onOpen }: {
  id: string
  name: string
  holdings: Holdings
  list: MasteryList
  onBack: () => void
  onOpen: (id: string, name: string) => void
}) {
  const guide = useGuide(id)
  const ready = guide.state === 'ready' ? guide.guide : null
  const owned = holdings.held.get(id) ?? 0
  const mastered = holdings.mastered.has(id)
  const rank = holdings.account.ranks[id] ?? 0
  const listed = list.paths.includes(id)
  return <section className="page guide-page" aria-labelledby="guide-title">
    <div className="mark-head guide-head">
      <button type="button" className="stamp guide-back" onClick={onBack}><span aria-hidden="true">← </span>Back to Mastery</button>
      <div className="guide-title-row">
        <ItemIcon src={ready?.image_url ?? null} name={ready?.name ?? name} size="large" have={owned > 0} label={owned > 0 ? 'owned' : 'not owned'}/>
        <div className="guide-title-text">
          <h1 id="guide-title" className="mark">{ready?.name ?? name}</h1>
          {ready?.about && <p className="prose">{ready.about}</p>}
        </div>
      </div>
      {ready && <div className="marks">
        <span className={`hallmark${mastered ? ' mastered' : ' absent'}`}>{mastered ? 'Mastered' : 'Not mastered'}</span>
        <span className={`hallmark${owned > 0 ? ' owned' : ' absent'}`}>{owned > 0 ? `Owned ×${owned}` : 'Not owned'}</span>
        {!mastered && rank > 0 && <span className="hallmark rank">Rank {rank} of {ready.max_rank}</span>}
        {ready.mastery_rank > 0 && <span className="hallmark">Mastery rank {ready.mastery_rank}</span>}
        {ready.vaulted && <span className="hallmark vaulted">Vaulted</span>}
        <button type="button" className="stamp" aria-pressed={listed} onClick={() => list.toggle(id)}>{listed ? 'Remove from my checklist' : 'Add to my checklist'}</button>
        {ready.wiki_url && <button type="button" className="stamp" onClick={() => void openUrl(ready.wiki_url!)}>Open wiki page</button>}
      </div>}
    </div>

    {guide.state === 'loading' && <p className="prose">Reading the catalog…</p>}
    {guide.state === 'failed' && <p className="prose guide-error" role="alert">{guide.message}</p>}
    {guide.state === 'ready' && guide.guide === null && <p className="prose">The catalog has nothing on how to get this item.</p>}
    {ready && <GuideBody guide={ready} holdings={holdings} onOpen={onOpen}/>}
  </section>
}

/** What is left to do for this item, in order, with the first open step called out. */
function Steps({ steps, mastered }: { steps: Step[]; mastered: boolean }) {
  const next = steps.find(step => !step.done)
  return <section className="guide-section" aria-labelledby="guide-steps">
    <h2 id="guide-steps">{mastered ? 'Mastered' : 'What to do next'}</h2>
    {mastered && <p className="prose">This item is mastered: it has given all its mastery points, and you can sell it without losing them.</p>}
    {!mastered && <ol className="guide-steps">
      {steps.map(step => {
        const state = step.done ? 'done' : step === next ? 'next' : 'todo'
        return <li key={step.id} className={`guide-step ${state}`} aria-current={state === 'next' ? 'step' : undefined}>
          <ItemIcon src={step.image_url} name={step.title} blueprint={step.blueprint} have={step.done} label={step.done ? 'done' : 'to do'}/>
          <div>
            {state === 'next' && <span className="guide-label step-next">Next step</span>}
            <b>{step.title}</b>
            {step.detail.map(line => <p key={line}>{line}</p>)}
          </div>
        </li>
      })}
    </ol>}
  </section>
}

function GuideBody({ guide, holdings, onOpen }: { guide: AcquisitionGuide; holdings: Holdings; onOpen: (id: string, name: string) => void }) {
  const { held, account } = holdings
  const blueprint = guide.components.find(part => part.kind === 'blueprint')
  const materials = guide.components.filter(part => part.kind !== 'blueprint')
  const family = familyGuide(guide.name)
  return <div className="guide-body">
    <Steps steps={buildSteps(guide, holdings)} mastered={holdings.mastered.has(guide.path)}/>

    {family && <section className="guide-section guide-family" aria-labelledby="guide-family">
      <h2 id="guide-family">How to get {family.title}</h2>
      <p className="prose">{family.summary}</p>
      <ol className="guide-lines">{family.steps.map(step => <li key={step}>{step}</li>)}</ol>
    </section>}

    {materials.length > 0 && <ResourceCheck check={resourceChecklist(guide, held, account.building)} credits={account.credits}/>}

    <section className="guide-section" aria-labelledby="guide-blueprint">
      <h2 id="guide-blueprint">Blueprint</h2>
      <ul className="guide-lines">{blueprintSources(guide).map(line => <li key={line}>{line}</li>)}</ul>
      {blueprint && !blueprint.relics && blueprint.drops.total > 1 && <DropList drops={blueprint.drops} relics={false}/>}
      {guide.drops.total > 1 && <DropList drops={guide.drops} relics={false}/>}
    </section>

    {materials.length > 0 && <section className="guide-section" aria-labelledby="guide-materials">
      <h2 id="guide-materials">What the foundry takes</h2>
      <ul className="guide-parts">
        {materials.map(part => <MaterialRow key={part.path} part={part} family={family?.summary} held={held} building={account.building} onOpen={onOpen}/>)}
      </ul>
    </section>}

    {guide.build && <section className="guide-section" aria-labelledby="guide-foundry">
      <h2 id="guide-foundry">Foundry</h2>
      <p className="guide-build">{buildLine(guide.build)}</p>
    </section>}
  </div>
}

function ResourceCheck({ check, credits }: { check: Checklist; credits: number | null }) {
  return <section className="guide-section" aria-labelledby="guide-check">
    <h2 id="guide-check">Resource check</h2>
    <p className={`guide-check-summary${check.ready ? ' guide-ready' : ''}`}>
      {readiness(check)}{check.credits > 0 && ` · ${formatNumber(check.credits)} credits to build`}{check.credits > 0 && credits !== null && ` (you have ${formatNumber(credits)})`}
    </p>
    <table className="guide-check">
      <thead><tr><th scope="col">Item</th><th scope="col">Need</th><th scope="col">Have</th><th scope="col">Status</th></tr></thead>
      <tbody>
        {check.lines.map(line => {
          const short = line.need - line.have
          return <tr key={line.path} className={short > 0 ? 'short' : 'enough'}>
            <th scope="row"><span className="guide-check-item"><ItemIcon src={line.image_url} name={line.name} have={short <= 0} blueprint={line.kind === 'blueprint'}/>{line.name}</span></th>
            <td>{formatNumber(line.need)}</td>
            <td>{formatNumber(line.have)}</td>
            <td>{short > 0 ? `Short ${formatNumber(short)}` : 'Enough'}</td>
          </tr>
        })}
      </tbody>
    </table>
    <p className="guide-more">Counts come from your last inventory read. A part you have already built does not count the resources its blueprint takes.</p>
  </section>
}

const kindLabel: Record<GuidePart['kind'], string> = {
  blueprint: 'Blueprint',
  part: 'Part',
  resource: 'Resource',
  ingredient: 'Weapon or item',
}

function MaterialRow({ part, family, held, building, onOpen }: { part: GuidePart; family?: string; held: ReadonlyMap<string, number>; building: Building; onOpen: (id: string, name: string) => void }) {
  const have = heldOf(part, held, building)
  const enough = have.built + have.blueprints + have.building >= part.count
  const nothingKnown = !part.source && part.sources.length === 0 && part.drops.total === 0 && part.recipe.length === 0 && part.kind !== 'ingredient'
  return <li className="guide-part" aria-label={part.name}>
    <div className="guide-part-head">
      <ItemIcon src={part.image_url} name={part.name} have={enough}/>
      <span className="guide-count">{formatNumber(part.count)}×</span>
      <b>{part.name}</b>
      <span className="entry-cat">{kindLabel[part.kind]}</span>
      <span className={`hallmark${enough ? ' owned' : ''}`}>
        You have {formatNumber(have.built)}{have.blueprints > 0 ? ` and ${formatNumber(have.blueprints)} blueprint${have.blueprints === 1 ? '' : 's'}` : ''}{have.building > 0 ? `, ${formatNumber(have.building)} in the foundry` : ''}
      </span>
    </div>
    {part.sources.length > 0 && <div>
      <span className="guide-label">Blueprint from</span>
      <ul className="guide-lines">{part.sources.map(line => <li key={line}>{line}</li>)}</ul>
    </div>}
    {part.source && <p className="guide-source">{part.source}</p>}
    {part.drops.total > 0 && <DropList drops={part.drops} relics={part.relics}/>}
    {part.recipe.length > 0 && <div className="guide-recipe">
      <span className="guide-label">{part.kind === 'part' ? 'Built from' : part.source || part.drops.total ? 'Or craft it. Crafted from' : 'Crafted from'}</span>
      <ul className="recipe-lines">{part.recipe.map(line => <li key={line.path}>
        <ItemIcon src={line.image_url} name={line.name} have={(held.get(line.path) ?? 0) >= line.count}/>
        <span>
          {formatNumber(line.count)}× {line.name}
          <span className="guide-held"> · have {formatNumber(held.get(line.path) ?? 0)}</span>
          {line.source && <span className="guide-source"> · {line.source}</span>}
        </span>
      </li>)}</ul>
      {part.build && <p className="guide-build">{buildLine(part.build)}</p>}
    </div>}
    {part.kind === 'ingredient' && <button type="button" className="stamp" aria-label={`How to get ${part.name}`} onClick={() => onOpen(part.path, part.name)}>How to get it</button>}
    {nothingKnown && <p className="guide-source">{family ?? 'The catalog lists no source for this. The wiki has the details.'}</p>}
  </li>
}

function DropList({ drops, relics }: { drops: GuideDrops; relics: boolean }) {
  const more = drops.total - drops.top.length
  return <div className="guide-drops">
    <span className="guide-label">{relics ? 'Void Relics' : 'Drops from'}</span>
    <ul>{drops.top.map(drop => <li key={drop.location}>{dropLine(drop)}</li>)}</ul>
    {more > 0 && <p className="guide-more">and {more} more {relics ? 'relic' : 'place'}{more === 1 ? '' : 's'}</p>}
  </div>
}
