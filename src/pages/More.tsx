import { ExternalLink } from 'lucide-react'
import { Link } from 'react-router'
import { useDestinations } from '../App.tsx'
import { useConfig } from '../lib/data.ts'
import { Page, Section } from '../ui/base.tsx'

export default function More() {
  const groups = useDestinations()
  const url = useConfig().data?.grocyUrl
  return <Page title="More">
    {groups.map((g) => <Section key={g.title} title={g.title}>
      <div className="actions">
        {g.items.map((d) => <Link key={d.to} className="action" to={d.to}><d.icon />{d.label}</Link>)}
      </div>
    </Section>)}
    {url && <a className="btn wide" href={url} target="_blank" rel="noreferrer"><ExternalLink size={20} /> Open classic Grocy</a>}
  </Page>
}
