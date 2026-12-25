import { useState } from 'react'

/**
 * An item's picture with a corner mark: a check when the account has it, a cross when it does not.
 * The mark is also said in words, since a picture's corner is not readable to everyone.
 */
export function ItemIcon({ src, name, have, size = 'small', label, blueprint = false }: {
  src: string | null
  name: string
  /** Leave out for a picture that makes no claim about ownership. */
  have?: boolean
  size?: 'tiny' | 'small' | 'large'
  /** Words for the mark, when "have" and "missing" are not the right ones. */
  label?: string
  /** Draws the picture on drafting paper: this is the item's blueprint, not the item. */
  blueprint?: boolean
}) {
  const [failed, setFailed] = useState<string | null>(null)
  return <span className={`item-icon ${size}${have === undefined ? '' : have ? ' have' : ' missing'}${blueprint ? ' blueprint' : ''}`} title={size === 'tiny' ? `${name}: ${label ?? (have ? 'have' : 'missing')}` : undefined}>
    {src && failed !== src
      ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)}/>
      : <span className="well-mark" aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>}
    {have !== undefined && <>
      <span className="item-mark" aria-hidden="true">{have ? '✓' : '✕'}</span>
      <span className="sr-only">{size === 'tiny' ? `${name}: ` : ''}{label ?? (have ? 'have' : 'missing')}</span>
    </>}
  </span>
}
