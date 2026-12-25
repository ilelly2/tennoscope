import type { ReactNode } from 'react'
import { figure, pageNumbers } from './collection'

// The worth cell sits in a row of plain counts, where a bare number reads as one more count.
// `aside` takes the slot the other cells put their note in, so four labels still strike one line
// across the band: a second figure wedged between mark and label would drop this label alone.
export function BandCell({ kind, value, unit, aside, label, note }: { kind: string; value: number; unit?: ReactNode; aside?: ReactNode; label: string; note?: string }) {
  return <div className={`band-cell ${kind}`} data-summary={kind} data-testid={`band-${kind}`}>
    <span className="band-figure">{figure(value)}{unit}</span>
    <span className="band-label">{label}</span>
    {aside && <span className="band-aside">{aside}</span>}
    {note && <p className="band-note">{note}</p>}
  </div>
}

export function Pagination({ current, total, onChange }: { current: number; total: number; onChange: (page: number) => void }) {
  if (total <= 1) return null
  const pages = pageNumbers(current, total)
  return <nav className="pagination" aria-label="Collection pages">
    <button type="button" disabled={current === 1} aria-label="Previous page" onClick={() => onChange(current - 1)}>←</button>
    {pages.map((page, index) => <span key={page} className="page-slot">
      {index > 0 && page - pages[index - 1] > 1 ? <i aria-hidden="true">…</i> : null}
      <button type="button" className={page === current ? 'current' : ''} aria-current={page === current ? 'page' : undefined} aria-label={`Go to page ${page}`} onClick={() => onChange(page)}>{page}</button>
    </span>)}
    <button type="button" disabled={current === total} aria-label="Next page" onClick={() => onChange(current + 1)}>→</button>
  </nav>
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state">
    <span className="void-mark" aria-hidden="true"/>
    <h2>{title}</h2>
    <p>{detail}</p>
  </div>
}
