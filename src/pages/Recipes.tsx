import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { pictureUrl } from '../lib/api.ts'
import { useG, useObjects } from '../lib/data.ts'
import type { Fulfillment, Recipe } from '../lib/types.ts'
import { Empty, Loaded, Page } from '../ui/base.tsx'
import { matches, SearchBox } from '../ui/pickers.tsx'
import { RecipeWizard } from '../ui/RecipeWizard.tsx'
import '../household.css'

const filters = [['all', 'All'], ['ready', 'Can cook now'], ['missing', 'Missing some']] as const

export default function Recipes() {
  const recipes = useObjects<Recipe>('recipes', 'type=normal')
  const fulfillment = useG<Fulfillment[]>('/recipes/fulfillment').data
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<(typeof filters)[number][0]>('all')
  const [adding, setAdding] = useState(false)
  const navigate = useNavigate()
  const state = new Map(fulfillment?.map((f) => [f.recipe_id, f]))
  const add = <button className="btn primary small" onClick={() => setAdding(true)}><Plus size={18} /> New recipe</button>

  return <Page title="Recipes" info="recipes" back="/more" action={add}>
    <SearchBox value={q} onChange={setQ} placeholder="Search recipes" />
    <div className="chips">{filters.map(([key, label]) => <button key={key} className="chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>)}</div>
    <Loaded q={recipes}>{(all) => {
      const list = all
        .filter((r) => (!q || matches(r.name, q)) && (filter === 'all' || state.get(r.id)?.need_fulfilled === (filter === 'ready' ? 1 : 0)))
        .sort((a, b) => a.name.localeCompare(b.name))
      if (!list.length) return <Empty action={!all.length && add}>{all.length ? 'No recipe matches.' : 'No recipes yet. Add your first one.'}</Empty>
      return <ul className="recipe-grid">{list.map((r) => {
        const f = state.get(r.id)
        return <li key={r.id}><Link to={`/recipes/${r.id}`} className="card recipe-card">
          {r.picture_file_name
            ? <img src={pictureUrl('recipepictures', r.picture_file_name, 400)} alt="" loading="lazy" />
            : <span className="recipe-letter" aria-hidden>{r.name.slice(0, 1).toUpperCase()}</span>}
          <b>{r.name}</b>
          {f && <span className={`badge ${f.need_fulfilled ? 'ok' : 'warn'}`}>{f.need_fulfilled ? 'Ready' : `Missing ${f.missing_products_count}`}</span>}
        </Link></li>
      })}</ul>
    }}</Loaded>
    {adding && <RecipeWizard onClose={() => setAdding(false)} onCreated={(id) => navigate(`/recipes/${id}`)} />}
  </Page>
}
