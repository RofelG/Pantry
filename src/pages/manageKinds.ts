import { grocy, where } from '../lib/api.ts'
import { today } from '../lib/dates.ts'
import { act, num, useG, useMaster, useObjects } from '../lib/data.ts'
import type { Named, User } from '../lib/types.ts'
import type { Field, Row } from '../ui/EntityForm.tsx'

export interface Kind {
  entity: string
  noun: string
  title: string
  fields: Field[]
  label: (r: Row) => string
  sub?: (r: Row) => string | undefined
  filter?: (r: Row) => boolean
  /** Why this record should not be deleted, or null when it is safe. */
  inUse?: (id: number) => Promise<string | null>
  onSaved?: (id: number) => void
}

const exists = async (entity: string, ...query: string[]) =>
  (await grocy.get<unknown[]>(`/objects/${entity}${where(...query)}&limit=1`)).length > 0

async function firstUse(checks: [string, string, string][]) {
  for (const [entity, query, why] of checks) if (await exists(entity, query)) return why
  return null
}

const options = (list: Iterable<Named>) => [...list]
  .sort((a, b) => a.name.localeCompare(b.name))
  .map((x) => ({ value: x.id, label: x.active === 0 ? `${x.name} (hidden)` : x.name }))

const name: Field = { key: 'name', label: 'Name', required: true }
const description: Field = { key: 'description', label: 'Description', type: 'long' }
const activeField: Field = { key: 'active', label: 'In use', type: 'switch', initial: 1, hint: 'Turn off to hide it without losing history' }
const byName = (r: Row) => String(r.name ?? '')
const about = (r: Row) => (r.description ? String(r.description).replace(/<[^>]*>/g, ' ').trim() : undefined)
const count = (key: string, label: string, initial: number, extra: Partial<Field> = {}): Field =>
  ({ key, label, type: 'number', required: true, initial, ...extra })
const toggle = (key: string, label: string, initial = 0, extra: Partial<Field> = {}): Field =>
  ({ key, label, type: 'switch', initial, ...extra })

/** Every set of two or more people is one option, so nobody has to type user numbers. */
function assignmentField(users: User[]): Field {
  const base: Field = {
    key: 'assignment_config', label: 'People who take turns', required: true,
    show: (v) => !!v.assignment_type && v.assignment_type !== 'no-assignment',
  }
  const sorted = [...users].sort((a, b) => a.id - b.id)
  if (!sorted.length || sorted.length > 5) {
    return { ...base, hint: `Numbers separated by commas: ${sorted.map((u) => `${u.id} = ${u.display_name}`).join(', ')}` }
  }
  let sets: User[][] = [[]]
  for (const u of sorted) sets = [...sets, ...sets.map((s) => [...s, u])]
  return {
    ...base, type: 'select',
    options: sets.slice(1).sort((a, b) => b.length - a.length)
      .map((s) => ({ value: s.map((u) => u.id).join(','), label: s.map((u) => u.display_name).join(', ') })),
  }
}

export function useKinds(): Record<string, Kind> {
  const { products, units, locations, groups, stores } = useMaster()
  const users = useG<User[]>('/users').data ?? []
  const lists = useObjects<Named>('shopping_lists').data
  const productName = (id: unknown) => products.get(Number(id))?.name ?? 'Unknown product'
  const unitName = (id: unknown) => units.get(Number(id))?.name ?? '?'
  const productOptions = options(products.values())
  const unitOptions = options(units.values())
  const placeOptions = options(locations.values())
  const storeOptions = options(stores.values())
  const unitSelect = (key: string, label: string, extra: Partial<Field> = {}): Field =>
    ({ key, label, type: 'select', options: unitOptions, required: true, info: 'units', ...extra })

  return {
    products: {
      entity: 'products', noun: 'product', title: 'Products', label: byName,
      sub: (r) => locations.get(Number(r.location_id))?.name,
      inUse: (id) => firstUse([
        ['stock_log', `product_id=${id}`, 'It has stock history.'],
        ['recipes_pos', `product_id=${id}`, 'A recipe uses it.'],
        ['products', `parent_product_id=${id}`, 'It is the parent of other products.'],
        ['shopping_list', `product_id=${id}`, 'It is on a shopping list.'],
        ['meal_plan', `product_id=${id}`, 'It is in the meal plan.'],
        ['chores', `product_id=${id}`, 'A chore uses it up.'],
      ]),
      fields: [
        { key: 'h-basics', label: 'Basics', type: 'heading' },
        name,
        { key: 'picture_file_name', label: 'Photo', type: 'picture' },
        { key: 'location_id', label: 'Usual place', type: 'select', options: placeOptions, required: true, info: 'place' },
        { key: 'product_group_id', label: 'Group', type: 'select', options: options(groups.values()) },
        { key: 'shopping_location_id', label: 'Usual store', type: 'select', options: storeOptions },
        description,
        { key: 'h-units', label: 'Units', type: 'heading' },
        unitSelect('qu_id_stock', 'Stock unit'),
        unitSelect('qu_id_purchase', 'Purchase unit'),
        // Grocy fills these two from the stock unit on new products and rejects an explicit empty value.
        unitSelect('qu_id_consume', 'Usual unit when using', { show: (v) => v.qu_id_consume != null }),
        unitSelect('qu_id_price', 'Unit for prices', { show: (v) => v.qu_id_price != null }),
        { key: 'h-dates', label: 'Dates', type: 'heading' },
        count('default_best_before_days', 'Usual shelf life in days', 0, { info: 'defaultDays' }),
        { key: 'due_type', label: 'Kind of date', type: 'select', required: true, initial: 1, info: 'dueType', options: [{ value: 1, label: 'Best before' }, { value: 2, label: 'Expiration date' }] },
        { key: 'h-stock', label: 'Stock', type: 'heading' },
        count('min_stock_amount', 'Minimum in stock', 0, { info: 'low' }),
        count('quick_consume_amount', 'Quick use amount', 1),
        count('quick_open_amount', 'Quick open amount', 1),
        { key: 'h-advanced', label: 'Advanced', type: 'heading' },
        { key: 'parent_product_id', label: 'Parent product', type: 'select', options: productOptions, info: 'parent' },
        count('default_best_before_days_after_open', 'Days it keeps once opened', 0),
        count('default_best_before_days_after_freezing', 'Days it keeps when frozen', 0),
        count('default_best_before_days_after_thawing', 'Days it keeps after thawing', 0),
        toggle('enable_tare_weight_handling', 'Weigh with its container', 0, { info: 'tare' }),
        count('tare_weight', 'Weight of the empty container', 0, { show: (v) => !!v.enable_tare_weight_handling }),
        { key: 'calories', label: 'Calories per stock unit', type: 'number' },
        toggle('treat_opened_as_out_of_stock', 'Opened packages count as used up for the minimum', 1),
        toggle('no_own_stock', 'No stock of its own (only a parent)'),
        toggle('disable_open', 'Cannot be opened'),
        toggle('hide_on_stock_overview', 'Hide from the stock list'),
        toggle('should_not_be_frozen', 'Should not be frozen'),
        toggle('not_check_stock_fulfillment_for_recipes', 'Ignore when checking recipes'),
        toggle('cumulate_min_stock_amount_of_sub_products', 'Minimum counts all sub products together'),
        toggle('move_on_open', 'Move to the usual place for using when opened'),
        { key: 'default_consume_location_id', label: 'Usual place for using', type: 'select', options: placeOptions },
        activeField,
      ],
    },
    places: {
      entity: 'locations', noun: 'place', title: 'Places', label: byName, sub: (r) => (r.is_freezer ? 'Freezer' : about(r)),
      inUse: (id) => firstUse([
        ['products', `location_id=${id}`, 'Products are kept here.'],
        ['products', `default_consume_location_id=${id}`, 'Products are used from here.'],
        ['stock_log', `location_id=${id}`, 'Your stock history refers to it.'],
      ]),
      fields: [name, description, toggle('is_freezer', 'This is a freezer', 0, { info: 'place' }), activeField],
    },
    stores: { entity: 'shopping_locations', noun: 'store', title: 'Stores', label: byName, sub: about, fields: [name, description, activeField] },
    units: {
      entity: 'quantity_units', noun: 'unit', title: 'Units', label: byName, sub: about,
      inUse: (id) => firstUse([
        ['products', `qu_id_stock=${id}`, 'Products are counted in it.'],
        ['products', `qu_id_purchase=${id}`, 'Products are bought in it.'],
        ['products', `qu_id_consume=${id}`, 'Products are used in it.'],
        ['products', `qu_id_price=${id}`, 'Product prices use it.'],
        ['recipes_pos', `qu_id=${id}`, 'A recipe uses it.'],
        ['quantity_unit_conversions', `from_qu_id=${id}`, 'A unit conversion uses it.'],
      ]),
      fields: [name, { key: 'name_plural', label: 'Name for more than one' }, description, activeField],
    },
    conversions: {
      entity: 'quantity_unit_conversions', noun: 'unit conversion', title: 'Unit conversions',
      label: (r) => `1 ${unitName(r.from_qu_id)} = ${num(Number(r.factor))} ${unitName(r.to_qu_id)}`,
      sub: (r) => (r.product_id ? productName(r.product_id) : 'All products'),
      fields: [
        unitSelect('from_qu_id', '1 of this unit', { info: 'conversion' }),
        { key: 'factor', label: 'Equals this many', type: 'number', required: true },
        unitSelect('to_qu_id', 'Of this unit', { info: undefined }),
        { key: 'product_id', label: 'Only for product', type: 'select', options: productOptions },
      ],
    },
    groups: { entity: 'product_groups', noun: 'product group', title: 'Product groups', label: byName, sub: about, fields: [name, description, activeField] },
    barcodes: {
      entity: 'product_barcodes', noun: 'barcode', title: 'Barcodes', label: (r) => String(r.barcode ?? ''), sub: (r) => productName(r.product_id),
      fields: [
        { key: 'barcode', label: 'Barcode', required: true },
        { key: 'product_id', label: 'Product', type: 'select', options: productOptions, required: true },
        { key: 'qu_id', label: 'Unit', type: 'select', options: unitOptions },
        { key: 'amount', label: 'Amount in one package', type: 'number' },
        { key: 'shopping_location_id', label: 'Store', type: 'select', options: storeOptions },
        { key: 'note', label: 'Note' },
      ],
    },
    chores: {
      entity: 'chores', noun: 'chore', title: 'Chores', label: byName, sub: about,
      onSaved: (id) => void act(() => grocy.post('/chores/executions/calculate-next-assignments', { chore_id: id })),
      fields: [
        name,
        description,
        { key: 'period_type', label: 'Repeats', type: 'select', required: true, initial: 'manually', info: 'period',
          options: ['manually', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'adaptive'].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) })) },
        count('period_interval', 'Every', 1, { info: 'period', show: (v) => !['manually', 'adaptive'].includes(String(v.period_type)) }),
        { key: 'period_config', label: 'Weekdays', required: true, hint: 'For example monday,thursday', show: (v) => v.period_type === 'weekly' },
        { key: 'period_days', label: 'Day of the month', type: 'number', required: true, initial: 1, show: (v) => v.period_type === 'monthly' },
        { key: 'start_date', label: 'Starting', type: 'date', required: true, initial: today() },
        toggle('track_date_only', 'Record the date only, not the time'),
        toggle('rollover', 'If missed, move it to today'),
        { key: 'assignment_type', label: 'Who does it', type: 'select', required: true, initial: 'no-assignment', options: [
          { value: 'no-assignment', label: 'Nobody in particular' }, { value: 'who-least-did-first', label: 'Whoever did it least' },
          { value: 'random', label: 'Random' }, { value: 'in-alphabetical-order', label: 'Take turns by name' }] },
        assignmentField(users),
        toggle('consume_product_on_execution', 'Uses up a product each time'),
        { key: 'product_id', label: 'Product', type: 'select', options: productOptions, required: true, show: (v) => !!v.consume_product_on_execution },
        count('product_amount', 'Amount used (stock unit)', 1, { show: (v) => !!v.consume_product_on_execution }),
        activeField,
      ],
    },
    batteries: {
      entity: 'batteries', noun: 'battery', title: 'Batteries', label: byName, sub: (r) => (r.used_in ? String(r.used_in) : undefined),
      fields: [name, { key: 'used_in', label: 'Used in' }, description, count('charge_interval_days', 'Charge every (days)', 0, { info: 'batteries', hint: '0 means no schedule' }), activeField],
    },
    taskcategories: { entity: 'task_categories', noun: 'task category', title: 'Task categories', label: byName, sub: about, fields: [name, description, activeField] },
    equipment: {
      entity: 'equipment', noun: 'equipment', title: 'Equipment', label: byName,
      fields: [name, { key: 'description', label: 'Notes', type: 'rich', info: 'equipment' }],
    },
    mealsections: {
      entity: 'meal_plan_sections', noun: 'meal section', title: 'Meal sections', label: byName, filter: (r) => Number(r.id) > 0,
      sub: (r) => (r.time_info ? String(r.time_info) : undefined),
      fields: [name, { key: 'sort_number', label: 'Order', type: 'number', hint: 'Lower numbers come first' }, { key: 'time_info', label: 'Time', hint: 'For example 18:30' }],
    },
    shoppinglists: {
      entity: 'shopping_lists', noun: 'shopping list', title: 'Shopping lists', label: byName, sub: about,
      inUse: async (id) => (id === lists?.[0]?.id ? 'It is your main list.' : firstUse([['shopping_list', `shopping_list_id=${id}`, 'It still has items on it.']])),
      fields: [name, description],
    },
  }
}
