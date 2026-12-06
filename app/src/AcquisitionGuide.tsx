import { useEffect, useState } from 'react'
import { openUrl } from '@tauri-apps/plugin-opener'
import type { AcquisitionGuide, GuideBuild, GuideDrops, GuidePart } from './backend'
import { blueprintSources, dropLine, familyGuide, formatDuration, formatNumber, heldOf, needsLine, resourceChecklist } from './guide'
import type { Checklist } from './guide'
import { loadGuide } from './guideCache'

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
export function GuideHoverCard({ id, held }: { id: string; held: ReadonlyMap<string, number> }) {
  const guide = useGuide(id)
  if (guide.state === 'loading') return <div className="guide-hover" aria-busy="true">Reading the catalog…</div>
  return <div className="guide-hover" role="tooltip">
    {guide.state === 'failed'
      ? <p>{guide.message}</p>
      : guide.guide === null
        ? <p>The catalog has nothing on how to get this item.</p>
        : <HoverSummary guide={guide.guide} held={held}/>}
  </div>
}

function readiness(check: Checklist): string {
  return check.ready ? 'You have everything to build it' : `Missing ${check.missing} of ${check.lines.length} materials`
}

function HoverSummary({ guide, held }: { guide: AcquisitionGuide; held: ReadonlyMap<string, number> }) {
  const needs = needsLine(guide)
  const check = guide.components.some(part => part.kind !== 'blueprint') ? resourceChecklist(guide, held) : null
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
export function GuidePage({ id, name, held, onBack, onOpen }: {
  id: string
  name: string
  held: ReadonlyMap<string, number>
  onBack: () => void
  onOpen: (id: string, name: string) => void
}) {
  const guide = useGuide(id)
  const ready = guide.state === 'ready' ? guide.guide : null
  return <section className="page guide-page" aria-labelledby="guide-title">
    <div className="mark-head guide-head">
      <button type="button" className="stamp guide-back" onClick={onBack}><span aria-hidden="true">← </span>Back to Mastery</button>
      <h1 id="guide-title" className="mark">{ready?.name ?? name}</h1>
      {ready?.about && <p className="prose">{ready.about}</p>}
      {ready && <div className="marks">
        {ready.mastery_rank > 0 && <span className="hallmark">Mastery rank {ready.mastery_rank}</span>}
        {ready.vaulted && <span className="hallmark vaulted">Vaulted</span>}
        {ready.wiki_url && <button type="button" className="stamp" onClick={() => void openUrl(ready.wiki_url!)}>Open wiki page</button>}
      </div>}
    </div>

    {guide.state === 'loading' && <p className="prose">Reading the catalog…</p>}
    {guide.state === 'failed' && <p className="prose guide-error" role="alert">{guide.message}</p>}
    {guide.state === 'ready' && guide.guide === null && <p className="prose">The catalog has nothing on how to get this item.</p>}
    {ready && <GuideBody guide={ready} held={held} onOpen={onOpen}/>}
  </section>
}

function GuideBody({ guide, held, onOpen }: { guide: AcquisitionGuide; held: ReadonlyMap<string, number>; onOpen: (id: string, name: string) => void }) {
  const blueprint = guide.components.find(part => part.kind === 'blueprint')
  const materials = guide.components.filter(part => part.kind !== 'blueprint')
  const family = familyGuide(guide.name)
  return <div className="guide-body">
    {family && <section className="guide-section guide-family" aria-labelledby="guide-family">
      <h2 id="guide-family">How to get {family.title}</h2>
      <p className="prose">{family.summary}</p>
      <ol className="guide-lines">{family.steps.map(step => <li key={step}>{step}</li>)}</ol>
    </section>}

    {materials.length > 0 && <ResourceCheck check={resourceChecklist(guide, held)}/>}

    <section className="guide-section" aria-labelledby="guide-blueprint">
      <h2 id="guide-blueprint">Blueprint</h2>
      <ul className="guide-lines">{blueprintSources(guide).map(line => <li key={line}>{line}</li>)}</ul>
      {blueprint && !blueprint.relics && blueprint.drops.total > 1 && <DropList drops={blueprint.drops} relics={false}/>}
      {guide.drops.total > 1 && <DropList drops={guide.drops} relics={false}/>}
    </section>

    {materials.length > 0 && <section className="guide-section" aria-labelledby="guide-materials">
      <h2 id="guide-materials">What the foundry takes</h2>
      <ul className="guide-parts">
        {materials.map(part => <MaterialRow key={part.path} part={part} held={held} onOpen={onOpen}/>)}
      </ul>
    </section>}

    {guide.build && <section className="guide-section" aria-labelledby="guide-foundry">
      <h2 id="guide-foundry">Foundry</h2>
      <p className="guide-build">{buildLine(guide.build)}</p>
    </section>}
  </div>
}

function ResourceCheck({ check }: { check: Checklist }) {
  return <section className="guide-section" aria-labelledby="guide-check">
    <h2 id="guide-check">Resource check</h2>
    <p className={`guide-check-summary${check.ready ? ' guide-ready' : ''}`}>
      {readiness(check)}{check.credits > 0 && ` · ${formatNumber(check.credits)} credits to build`}
    </p>
    <table className="guide-check">
      <thead><tr><th scope="col">Item</th><th scope="col">Need</th><th scope="col">Have</th><th scope="col">Status</th></tr></thead>
      <tbody>
        {check.lines.map(line => {
          const short = line.need - line.have
          return <tr key={line.path} className={short > 0 ? 'short' : 'enough'}>
            <th scope="row">{line.name}</th>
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

function MaterialRow({ part, held, onOpen }: { part: GuidePart; held: ReadonlyMap<string, number>; onOpen: (id: string, name: string) => void }) {
  const have = heldOf(part, held)
  const enough = have.built + have.blueprints >= part.count
  const nothingKnown = !part.source && part.drops.total === 0 && part.recipe.length === 0 && part.kind !== 'ingredient'
  return <li className="guide-part" aria-label={part.name}>
    <div className="guide-part-head">
      <span className="guide-count">{formatNumber(part.count)}×</span>
      <b>{part.name}</b>
      <span className="entry-cat">{kindLabel[part.kind]}</span>
      <span className={`hallmark${enough ? ' owned' : ''}`}>
        You have {formatNumber(have.built)}{have.blueprints > 0 ? ` and ${formatNumber(have.blueprints)} blueprint${have.blueprints === 1 ? '' : 's'}` : ''}
      </span>
    </div>
    {part.source && <p className="guide-source">{part.source}</p>}
    {part.drops.total > 0 && <DropList drops={part.drops} relics={part.relics}/>}
    {part.recipe.length > 0 && <div className="guide-recipe">
      <span className="guide-label">{part.kind === 'part' ? 'Built from' : part.source || part.drops.total ? 'Or craft it. Crafted from' : 'Crafted from'}</span>
      <ul>{part.recipe.map(line => <li key={line.path}>
        {formatNumber(line.count)}× {line.name}
        <span className="guide-held"> · have {formatNumber(held.get(line.path) ?? 0)}</span>
        {line.source && <span className="guide-source"> · {line.source}</span>}
      </li>)}</ul>
      {part.build && <p className="guide-build">{buildLine(part.build)}</p>}
    </div>}
    {part.kind === 'ingredient' && <button type="button" className="stamp" aria-label={`How to get ${part.name}`} onClick={() => onOpen(part.path, part.name)}>How to get it</button>}
    {nothingKnown && <p className="guide-source">The catalog lists no source for this. The wiki has the details.</p>}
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
