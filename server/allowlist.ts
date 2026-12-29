/** Which Grocy API calls the browser may make. Everything else is refused. */
const editable = [
  'products', 'product_barcodes', 'product_groups', 'locations', 'shopping_locations', 'quantity_units',
  'quantity_unit_conversions', 'shopping_list', 'shopping_lists', 'recipes', 'recipes_pos', 'recipes_nestings',
  'chores', 'batteries', 'tasks', 'task_categories', 'equipment', 'meal_plan', 'meal_plan_sections',
].join('|')
const readable = `${editable}|stock_log|chores_log|quantity_unit_conversions_resolved|recipes_pos_resolved`
const pictures = 'productpictures|recipepictures'
const id = '-?\\d+'
const seg = '[^/]+'

const patterns: Record<string, string[]> = {
  GET: [
    '/system/(info|db-changed-time)',
    `/objects/(${readable})(/${id})?`,
    '/stock', '/stock/volatile',
    `/stock/products/${id}(/(entries|locations|price-history))?`,
    `/stock/products/by-barcode/${seg}`,
    `/stock/barcodes/external-lookup/${seg}`,
    '/recipes/fulfillment', `/recipes/${id}/fulfillment`,
    '/chores', `/chores/${id}`, '/batteries', `/batteries/${id}`, '/tasks',
    '/users', '/user', '/user/settings',
    `/files/(${pictures}|equipmentmanuals)/${seg}`,
  ],
  POST: [
    `/objects/(${editable})`,
    `/stock/products/${id}/(add|consume|transfer|inventory|open)`,
    `/stock/transactions/${seg}/undo`, `/stock/bookings/${id}/undo`,
    '/stock/shoppinglist/(add-missing-products|add-overdue-products|add-expired-products|clear|add-product|remove-product)',
    `/recipes/${id}/(add-not-fulfilled-products-to-shoppinglist|consume|copy)`,
    `/chores/${id}/execute`, `/chores/executions/${id}/undo`, '/chores/executions/calculate-next-assignments',
    `/batteries/${id}/charge`, `/batteries/charge-cycles/${id}/undo`,
    `/tasks/${id}/(complete|undo)`,
  ],
  PUT: [`/objects/(${editable})/${id}`, `/stock/entry/${id}`, `/files/(${pictures})/${seg}`],
  DELETE: [`/objects/(${editable})/${id}`, `/files/(${pictures})/${seg}`],
}
const rules = Object.fromEntries(
  Object.entries(patterns).map(([method, list]) => [method, list.map((r) => new RegExp(`^(?:${r})$`))]),
)

/** `path` is the still-encoded path below /api, e.g. /stock/products/1. */
export function isAllowed(method: string, path: string): boolean {
  if (!/^[A-Za-z0-9/_.~%+=:@,!$'()*-]+$/.test(path)) return false
  for (const s of path.split('/')) {
    let decoded: string
    try { decoded = decodeURIComponent(s) } catch { return false }
    // Only base64 picture names may contain an encoded slash; nothing may climb directories.
    if (decoded.split(/[/\\]/).some((p) => p === '..' || p === '.')) return false
    if (/[/\\]/.test(decoded) && !path.startsWith('/files/')) return false
  }
  return rules[method]?.some((r) => r.test(path)) ?? false
}
