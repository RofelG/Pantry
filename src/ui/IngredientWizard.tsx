import { useState } from 'react'
import { grocy } from '../lib/api.ts'
import { act, useConversions, useMaster } from '../lib/data.ts'
import type { RecipePos } from '../lib/types.ts'
import { Choice, parseNum, Stepper, Switch, Thumb } from './base.tsx'
import { ProductSearch } from './pickers.tsx'
import { Wizard } from './Wizard.tsx'

export function IngredientWizard({ recipeId, pos, onClose }: { recipeId: number; pos?: RecipePos; onClose: () => void }) {
  const { products, units } = useMaster()
  const [productId, setProductId] = useState(pos?.product_id)
  const [unit, setUnit] = useState(pos?.qu_id)
  const [typed, setTyped] = useState<string>()
  const [note, setNote] = useState(pos?.note ?? '')
  const [group, setGroup] = useState(pos?.ingredient_group ?? '')
  const [words, setWords] = useState(pos?.variable_amount ?? '')
  const [anyAmount, setAnyAmount] = useState(!!pos?.only_check_single_unit_in_stock)
  const conversions = useConversions(productId ? [productId] : [])
  const product = productId ? products.get(productId) : undefined
  const stockUnit = product?.qu_id_stock ?? 0
  const quId = unit ?? stockUnit
  const toStock = productId ? conversions.factor(productId, quId, stockUnit) : null
  // An existing amount is stored in the stock unit; show it in the unit it was entered in.
  const stored = pos && toStock ? String(Math.round((pos.amount / toStock) * 1000) / 1000) : ''
  const amount = typed ?? (pos ? stored : '1')
  const n = parseNum(amount)
  const unitIds = productId ? [...new Set([...conversions.unitIds(productId, stockUnit), quId])] : []

  const save = () => act(() => {
    const body = {
      recipe_id: recipeId, product_id: productId, amount: n * toStock!, qu_id: quId, note: note.trim() || null,
      ingredient_group: group.trim() || null, variable_amount: words.trim() || null, only_check_single_unit_in_stock: anyAmount ? 1 : 0,
    }
    return pos ? grocy.put(`/objects/recipes_pos/${pos.id}`, body) : grocy.post('/objects/recipes_pos', body)
  }, pos ? 'Ingredient saved' : 'Ingredient added')

  return <Wizard title={pos ? 'Edit ingredient' : 'Add ingredient'} onSave={save} onClose={onClose} steps={[
    { title: 'Which product?', ok: !!product, body: product
      ? <ul className="rows"><li className="row">
        <Thumb file={product.picture_file_name} name={product.name} />
        <span className="row-main"><b>{product.name}</b></span>
        <button type="button" className="btn small" onClick={() => { setProductId(undefined); setUnit(undefined); setTyped('1') }}>Change</button>
      </li></ul>
      : <ProductSearch onPick={(id) => { setProductId(id); setUnit(undefined) }} /> },
    { title: 'How much?', info: 'amount', ok: n > 0 && !!toStock, body: <>
      <Stepper label="Amount" value={amount} onChange={setTyped} />
      <Choice label="Unit" value={quId} onChange={setUnit} options={unitIds.map((id) => ({ value: id, label: units.get(id)?.name ?? '' }))} />
    </> },
    { title: 'Anything else? (optional)', body: <div className="form">
      <label className="field">Note<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example finely chopped" /></label>
      <label className="field">Group<input value={group} onChange={(e) => setGroup(e.target.value)} placeholder="For example Sauce" /></label>
      <label className="field">Amount in words<input value={words} onChange={(e) => setWords(e.target.value)} placeholder="For example a pinch" /></label>
      <Switch label="Only check that some is in stock" hint="Good for spices and oil" checked={anyAmount} onChange={setAnyAmount} />
    </div> },
  ]} />
}
