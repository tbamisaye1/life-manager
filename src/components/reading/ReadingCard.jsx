import { BookOpenText } from 'lucide-react'
import { SectionCard } from '../shared/SectionCard'
import { ReadingRow } from './ReadingRow'
import { reading as readingResource } from '../../hooks/resources'

/** Dashboard: three things to read next. */
export function ReadingCard({ reading }) {
  const update = readingResource.useUpdate()
  return (
    <SectionCard title="Read next" icon={BookOpenText} count={reading.unread} to="/reading">
      <div className="divide-y divide-zinc-100">
        {reading.next.map((i) => <ReadingRow key={i.id} item={i} onUpdate={update.mutate} compact />)}
      </div>
    </SectionCard>
  )
}
