import { getAcquisitionGuide, getMasteryCatalog, type AcquisitionGuide, type MasteryEntry } from './backend'

// One request per item per session: hovering across a grid must not re-read the catalog for
// every card twice. A failed read is forgotten so the next hover can try again.
const guides = new Map<string, Promise<AcquisitionGuide | null>>()

export function resetGuideCacheForTests() {
  guides.clear()
  catalog = null
}

export function loadGuide(id: string): Promise<AcquisitionGuide | null> {
  let pending = guides.get(id)
  if (!pending) {
    pending = getAcquisitionGuide(id)
    guides.set(id, pending)
    pending.catch(() => guides.delete(id))
  }
  return pending
}

// One read per window: the list changes only with a new item catalog, and every count beside it is
// worked out from the inventory. Forgotten on failure too, so the page can ask again.
let catalog: Promise<MasteryEntry[]> | null = null

export function loadMasteryCatalog(): Promise<MasteryEntry[]> {
  if (!catalog) {
    const pending = getMasteryCatalog()
    catalog = pending
    pending.catch(() => { if (catalog === pending) catalog = null })
  }
  return catalog
}
