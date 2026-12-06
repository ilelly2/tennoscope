import { getAcquisitionGuide, type AcquisitionGuide } from './backend'

// One request per item per session: hovering across a grid must not re-read the catalog for
// every card twice. A failed read is forgotten so the next hover can try again.
const guides = new Map<string, Promise<AcquisitionGuide | null>>()

export function resetGuideCacheForTests() {
  guides.clear()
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
