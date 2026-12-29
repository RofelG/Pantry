import { useState } from 'react'
import { help, type Topic } from '../lib/help.ts'
import { Empty, HelpBody, Page } from '../ui/base.tsx'
import { matches, SearchBox } from '../ui/pickers.tsx'

export default function Help() {
  const [q, setQ] = useState('')
  const found = (Object.keys(help) as Topic[]).filter((k) => !q.trim() || matches(`${help[k].title} ${help[k].body.join(' ')}`, q.trim()))
  return <Page title="Help">
    <SearchBox value={q} onChange={setQ} placeholder="Search help" />
    {found.length
      ? <div className="topics">{found.map((k) => <details key={k} className="card"><summary>{help[k].title}</summary><HelpBody topic={k} /></details>)}</div>
      : <Empty action={<button className="btn" onClick={() => setQ('')}>Show all topics</button>}>Nothing matches “{q}”.</Empty>}
  </Page>
}
