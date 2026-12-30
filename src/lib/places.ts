/** Whether a typed place name is already there, and if so whether it is in use or hidden. */
export type PlaceMatch = { kind: 'new' } | { kind: 'active' | 'hidden'; id: number }

/**
 * Places are matched ignoring case and surrounding spaces, and hidden places count too: creating a second copy
 * of a hidden place would split the stock between two names.
 */
export function matchPlace(typed: string, places: { id: number; name: string; active?: 0 | 1 }[]): PlaceMatch {
  const key = typed.trim().toLowerCase()
  const hit = key ? places.find((p) => p.name.trim().toLowerCase() === key) : undefined
  if (!hit) return { kind: 'new' }
  return { kind: hit.active === 0 ? 'hidden' : 'active', id: hit.id }
}
