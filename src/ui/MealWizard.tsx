import { useState } from 'react'
import { grocy } from '../lib/api.ts'
import { act, useConversions, useMaster, useObjects } from '../lib/data.ts'
import type { Meal, Recipe, Section } from '../lib/types.ts'
import { Choice, parseNum, Stepper, Thumb } from './base.tsx'
import { DateField } from './DatePicker.tsx'
import { matches, ProductSearch, SearchBox } from './pickers.tsx'
import { Wizard } from './Wizard.tsx'

export function MealWizard({ day, onClose }: { day: string; onClose: () => void }) {
  const { products, units } = useMaster()
  const recipes = useObjects<Recipe>('recipes', 'type=normal').data ?? []
  const sections = useObjects<Section>('meal_plan_sections').data ?? []
  const [type, setType] = useState<Meal['type']>('recipe')
  const [recipeId, setRecipeId] = useState<number>()
  const [productId, setProductId] = useState<number>()
  const [note, setNote] = useState('')
  const [search, setSearch] = useState('')
  const [date, setDate] = useState(day)
  const [sectionId, setSectionId] = useState(-1)
  const [servings, setServings] = useState<string>()
  const [amount, setAmount] = useState('1')
  const [unit, setUnit] = useState<number>()
  const conversions = useConversions(productId ? [productId] : [])
  const product = productId ? products.get(productId) : undefined
  const stockUnit = product?.qu_id_stock ?? 0
  const quId = unit ?? stockUnit
  const factor = productId ? conversions.factor(productId, quId, stockUnit) : null
  const recipe = recipes.find((r) => r.id === recipeId)
  const servingsText = servings ?? String(recipe?.desired_servings ?? 1)

  const chosen = type === 'recipe' ? !!recipe : type === 'product' ? !!product : !!note.trim()
  const sized = type === 'recipe' ? parseNum(servingsText) > 0 : type === 'product' ? parseNum(amount) > 0 && !!factor : true

  const save = () => act(() => grocy.post('/objects/meal_plan', {
    day: date, type, section_id: sectionId,
    ...(type === 'recipe' && { recipe_id: recipeId, recipe_servings: parseNum(servingsText) }),
    ...(type === 'product' && { product_id: productId, product_amount: parseNum(amount) * factor!, product_qu_id: quId }),
    ...(type === 'note' && { note: note.trim() }),
  }), 'Added to the meal plan')

  return <Wizard title="Plan a meal" save="Add" onSave={save} onClose={onClose} steps={[
    { title: 'What do you want to plan?', info: 'mealplan', body: <Choice label="Kind of meal" value={type} onChange={setType} options={[
      { value: 'recipe', label: 'Recipe', hint: 'Something you cook' },
      { value: 'product', label: 'Product', hint: 'Something ready to eat' },
      { value: 'note', label: 'Note', hint: 'Such as “eating out”' }]} /> },
    { title: type === 'recipe' ? 'Which recipe?' : type === 'product' ? 'Which product?' : 'What is the note?', ok: chosen, body:
      type === 'note' ? <textarea aria-label="Note" rows={3} value={note} autoFocus onChange={(e) => setNote(e.target.value)} />
      : type === 'product' ? product
        ? <ul className="rows"><li className="row"><Thumb file={product.picture_file_name} name={product.name} /><span className="row-main"><b>{product.name}</b></span>
          <button type="button" className="btn small" onClick={() => { setProductId(undefined); setUnit(undefined) }}>Change</button></li></ul>
        : <ProductSearch onPick={(id) => { setProductId(id); setUnit(undefined) }} />
      : <>
        <SearchBox value={search} onChange={setSearch} placeholder="Search recipes" />
        <Choice label="Recipe" value={recipeId ?? null} onChange={(id) => { setRecipeId(id ?? undefined); setServings(undefined) }}
          options={recipes.filter((r) => !search || matches(r.name, search)).map((r) => ({ value: r.id as number | null, label: r.name }))} />
        {!recipes.length && <p className="muted">No recipes yet. Add one under Recipes first.</p>}
      </> },
    { title: 'When?', ok: !!date, body: <>
      <DateField label="Day" value={date} onChange={(d) => d && setDate(d)} />
      <Choice label="Part of the day" value={sectionId} onChange={setSectionId} options={[
        { value: -1, label: 'No section' },
        ...sections.filter((s) => s.id > 0).sort((a, b) => (a.sort_number ?? 0) - (b.sort_number ?? 0)).map((s) => ({ value: s.id, label: s.name }))]} />
    </> },
    { title: type === 'recipe' ? 'How many servings?' : 'How much?', hide: type === 'note', ok: sized, body: type === 'recipe'
      ? <Stepper label="Servings" min={1} value={servingsText} onChange={setServings} />
      : <>
        <Stepper label="Amount" value={amount} onChange={setAmount} />
        {productId && <Choice label="Unit" value={quId} onChange={setUnit} options={conversions.unitIds(productId, stockUnit).map((id) => ({ value: id, label: units.get(id)?.name ?? '' }))} />}
      </> },
  ]} />
}
