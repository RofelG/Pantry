/**
 * The list a shopping button adds to: the one chosen on the Shopping page if it still exists, else the first list.
 * Until the lists load, the saved choice is the best guess, and Grocy's main list is the last resort.
 */
export function pickList(lists: { id: number }[] | undefined, saved: number | null): number {
  return lists?.find((l) => l.id === saved)?.id ?? lists?.[0]?.id ?? saved ?? 1
}
