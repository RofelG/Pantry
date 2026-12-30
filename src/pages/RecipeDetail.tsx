import { Check, ChefHat, Copy, Pencil, Plus, ShoppingCart, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { grocy, pictureUrl, where } from '../lib/api.ts'
import { act, qty, useConversions, useG, useMaster, useMoney, useObjects, useShoppingListId } from '../lib/data.ts'
import type { MealNeedsInput } from '../lib/mealNeeds.ts'
import { shopFor } from '../lib/shopFor.ts'
import type { Fulfillment, Recipe, RecipePos, RecipePosResolved } from '../lib/types.ts'
import { Confirm, Empty, Loaded, Page, parseNum, Section, Sheet, Stepper } from '../ui/base.tsx'
import { Html, RichText } from '../ui/EntityForm.tsx'
import { IngredientWizard } from '../ui/IngredientWizard.tsx'
import { RecipeWizard } from '../ui/RecipeWizard.tsx'
import '../household.css'

export default function RecipeDetail() {
  const id = Number(useParams().id)
  const recipes = useObjects<Recipe>('recipes', `id=${id}`)
  return <Loaded q={recipes}>{([recipe]) => recipe
    ? <Detail key={recipe.id} recipe={recipe} />
    : <Page title="Recipe" back="/recipes"><Empty>This recipe no longer exists.</Empty></Page>}</Loaded>
}

function Detail({ recipe }: { recipe: Recipe }) {
  const id = recipe.id
  const navigate = useNavigate()
  const money = useMoney()
  const { products, units } = useMaster()
  const resolved = useG<RecipePosResolved[]>(`/objects/recipes_pos_resolved${where(`recipe_id=${id}`)}`)
  const positions = useObjects<RecipePos>('recipes_pos', `recipe_id=${id}`).data
  const fulfillment = useG<Fulfillment>(`/recipes/${id}/fulfillment`).data
  const conversions = useConversions(resolved.data?.map((p) => p.product_id) ?? [])
  const [edit, setEdit] = useState(false)
  const [asking, setAsking] = useState<'cook' | 'delete'>()
  const [ingredient, setIngredient] = useState<RecipePos | 'new'>()
  const [details, setDetails] = useState(false)
  const [instructions, setInstructions] = useState<string>()
  const [draft, setDraft] = useState<string>()
  const listId = useShoppingListId()
  const shopping = useRef(false)
  const pending = draft !== undefined && parseNum(draft) !== recipe.desired_servings

  // A second tap while the first is still running must not add the items twice.
  const shopMissing = () => {
    if (shopping.current) return Promise.resolve()
    shopping.current = true
    return act(async () => shopFor({
      listId,
      rows: await grocy.get<MealNeedsInput['rows']>(`/objects/recipes_pos_resolved${where(`recipe_id=${id}`)}`),
      products: [],
      stockUnit: (p) => products.get(p)?.qu_id_stock,
    }), (added) => ({ text: added ? 'Missing ingredients added to the shopping list' : 'Everything is already in stock or on the list' }))
      .finally(() => { shopping.current = false })
  }

  useEffect(() => {
    const n = parseNum(draft ?? '')
    if (!(n > 0)) return
    if (n === recipe.desired_servings) { setDraft(undefined); return }
    const t = setTimeout(() => void act(() => grocy.put(`/objects/recipes/${id}`, { desired_servings: n })), 500)
    return () => clearTimeout(t)
  }, [draft, recipe.desired_servings, id])

  // Grocy keeps a deleted recipe's ingredients, and a later recipe that gets the same id would inherit them.
  const remove = async () => {
    for (const entity of ['recipes_pos', 'recipes_nestings']) {
      for (const x of await grocy.get<{ id: number }[]>(`/objects/${entity}${where(`recipe_id=${id}`)}`)) await grocy.del(`/objects/${entity}/${x.id}`)
    }
    await grocy.del(`/objects/recipes/${id}`)
  }

  const amount = (p: RecipePosResolved, stockAmount: number) => {
    const stock = products.get(p.product_id)?.qu_id_stock ?? 0
    const f = conversions.factor(p.product_id, stock, p.qu_id)
    return qty(stockAmount * (f ?? 1), units.get(f ? p.qu_id : stock))
  }

  const row = (p: RecipePosResolved) => {
    const own = positions?.find((x) => x.id === p.recipe_pos_id)
    const nested = !!p.is_nested_recipe_pos
    const main = <>
      <span className={`have ${p.need_fulfilled ? 'ok' : 'missing'}`} role="img" aria-label={p.need_fulfilled ? 'In stock' : 'Missing'}>
        {p.need_fulfilled ? <Check size={18} /> : <X size={18} />}
      </span>
      <span className="row-main">
        <b>{p.recipe_variable_amount || amount(p, p.recipe_amount)} {p.product_name}</b>
        <small>{[p.note, !p.need_fulfilled && `missing ${amount(p, p.missing_amount)}`, nested && 'from another recipe'].filter(Boolean).join(' · ')}</small>
      </span>
    </>
    if (!edit || nested || !own) return <li key={`${p.recipe_pos_id}-${p.product_id}`} className="row">{main}</li>
    return <li key={own.id} className="row">
      <button className="row-tap" onClick={() => setIngredient(own)}>{main}</button>
      <button className="row-act" aria-label={`Remove ${p.product_name}`} onClick={() => void act(() => grocy.del(`/objects/recipes_pos/${own.id}`), () => ({
        text: 'Ingredient removed',
        undo: () => { const { id: _, ...body } = own; return grocy.post('/objects/recipes_pos', body) },
      }))}><Trash2 size={20} /></button>
    </li>
  }

  return <Page title={recipe.name} info="recipes" back="/recipes" action={
    <button className="btn small" aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? 'Done editing' : <><Pencil size={16} /> Edit</>}</button>}>
    {recipe.picture_file_name && <img className="photo" src={pictureUrl('recipepictures', recipe.picture_file_name, 800)} alt="" />}

    {edit ? <div className="edit-bar">
      <button className="btn" onClick={() => setDetails(true)}>Name, photo, servings</button>
      <button className="btn" onClick={() => setInstructions(recipe.description ?? '')}>Instructions</button>
      <button className="btn" onClick={() => void act(async () => {
        const r = await grocy.post<{ created_object_id: string }>(`/recipes/${id}/copy`)
        navigate(`/recipes/${r.created_object_id}`)
      }, 'Recipe copied')}><Copy size={18} /> Copy</button>
      <button className="btn danger-quiet" onClick={() => setAsking('delete')}><Trash2 size={18} /> Delete</button>
    </div> : <div className="actions">
      <button className="action" disabled={pending} onClick={() => setAsking('cook')}><ChefHat /><span>Cook</span></button>
      <button className="action" disabled={pending} onClick={() => void shopMissing()}>
        <ShoppingCart /><span>Shop for missing</span></button>
    </div>}

    <Section title="Servings" info="servings">
      <Stepper label="Servings" min={1} value={draft ?? String(recipe.desired_servings)} onChange={setDraft} />
    </Section>

    <Section title="Ingredients" action={edit && <button className="btn primary small" onClick={() => setIngredient('new')}><Plus size={18} /> Add</button>}>
      <Loaded q={resolved}>{(all) => {
        if (!all.length) return <Empty action={<button className="btn primary" onClick={() => { setEdit(true); setIngredient('new') }}>Add an ingredient</button>}>No ingredients yet.</Empty>
        const groups = Map.groupBy(all, (p) => p.ingredient_group ?? '')
        return <>{[...groups].map(([group, list]) => <div key={group}>
          {group && <h3 className="group-title">{group}</h3>}
          <ul className="rows">{list.map(row)}</ul>
        </div>)}</>
      }}</Loaded>
    </Section>

    {recipe.description && <Section title="Instructions"><div className="card"><Html html={recipe.description} /></div></Section>}

    {fulfillment && (fulfillment.costs_per_serving > 0 || fulfillment.calories > 0) && <dl className="kv">
      {fulfillment.costs_per_serving > 0 && <><dt>Cost per serving</dt><dd>{money(fulfillment.costs_per_serving)}</dd><dt>Cost in total</dt><dd>{money(fulfillment.costs)}</dd></>}
      {fulfillment.calories > 0 && <><dt>Calories per serving</dt><dd>{Math.round(fulfillment.calories)} kcal</dd></>}
    </dl>}

    {asking === 'cook' && <Confirm title={`Cook ${recipe.name}?`} yes="Cook" onClose={() => setAsking(undefined)}
      text={`The ingredients for ${recipe.desired_servings} servings will be removed from your stock. Anything you do not have enough of is used up as far as it goes. This cannot be undone here; the Journal can undo single items.`}
      onYes={() => act(() => grocy.post(`/recipes/${id}/consume`), 'Cooked. Stock updated.')} />}
    {asking === 'delete' && <Confirm title="Delete recipe?" text={`“${recipe.name}” will be removed from Grocy. This cannot be undone.`} yes="Delete" onClose={() => setAsking(undefined)}
      onYes={async () => { if (await act(remove, 'Recipe deleted')) navigate('/recipes') }} />}
    {ingredient && <IngredientWizard recipeId={id} pos={ingredient === 'new' ? undefined : ingredient} onClose={() => setIngredient(undefined)} />}
    {details && <RecipeWizard recipe={recipe} onClose={() => setDetails(false)} />}
    {instructions !== undefined && <Sheet title="Instructions" size="tall" onClose={() => setInstructions(undefined)} footer={
      <button className="btn primary" onClick={async () => {
        if (await act(() => grocy.put(`/objects/recipes/${id}`, { description: instructions }), 'Instructions saved')) setInstructions(undefined)
      }}>Save</button>}>
      <RichText label="Instructions" value={recipe.description ?? ''} onChange={setInstructions} />
    </Sheet>}
  </Page>
}
