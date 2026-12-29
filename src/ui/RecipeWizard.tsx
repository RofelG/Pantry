import { useState } from 'react'
import { grocy } from '../lib/api.ts'
import { act } from '../lib/data.ts'
import type { Recipe } from '../lib/types.ts'
import { parseNum, Stepper } from './base.tsx'
import { PictureField } from './EntityForm.tsx'
import { Wizard } from './Wizard.tsx'

export function RecipeWizard({ recipe, onClose, onCreated }: { recipe?: Recipe; onClose: () => void; onCreated?: (id: number) => void }) {
  const [name, setName] = useState(recipe?.name ?? '')
  const [photo, setPhoto] = useState(recipe?.picture_file_name ?? null)
  const [servings, setServings] = useState(String(recipe?.base_servings ?? 4))
  const n = parseNum(servings)
  const save = () => act(async () => {
    const body = { name: name.trim(), picture_file_name: photo, base_servings: n }
    if (recipe) return grocy.put(`/objects/recipes/${recipe.id}`, body)
    const r = await grocy.post<{ created_object_id: string }>('/objects/recipes', { ...body, desired_servings: n })
    onCreated?.(Number(r.created_object_id))
  }, recipe ? 'Recipe saved' : 'Recipe created. Now add the ingredients.')
  return <Wizard title={recipe ? 'Edit recipe' : 'New recipe'} save={recipe ? 'Save' : 'Create'} onSave={save} onClose={onClose} steps={[
    { title: 'What is it called?', info: 'recipes', ok: !!name.trim(), body: <>
      <input className="field-input" aria-label="Recipe name" value={name} autoFocus onChange={(e) => setName(e.target.value)} autoComplete="off" />
      <PictureField group="recipepictures" label="Add photo" value={photo} onChange={setPhoto} />
    </> },
    { title: 'How many servings does it make?', info: 'servings', ok: n > 0, body: <Stepper label="Servings" value={servings} onChange={setServings} min={1} /> },
  ]} />
}
