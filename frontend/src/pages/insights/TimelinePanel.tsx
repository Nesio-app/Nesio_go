import { useQuery } from '@tanstack/react-query'
import { timeline } from '../../api/client'
import { PanelHeader } from './OverviewPanel'

interface Item { id: string; type: string; title: string; day: string }
interface Props { onBack: () => void }

const TYPE_LABEL: Record<string, string> = {
  person: '人物', mind: '心念', memory: '记忆', task: '待办', thing: '物品', event: '事件', collection: '集合',
}

export default function TimelinePanel({ onBack }: Props) {
  const listQuery = useQuery<Item[]>({
    queryKey: ['timeline'],
    queryFn: async () => (await timeline.list()).data as Item[],
  })
  const rows = listQuery.data ?? []
  const groups = new Map<string, Item[]>()
  rows.forEach((it) => { const arr = groups.get(it.day) ?? []; arr.push(it); groups.set(it.day, arr) })

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title="足迹" subtitle={`${rows.length} 条足迹`} onBack={onBack} />
      {[...groups.entries()].map(([day, items]) => (
        <div key={day} className="flex gap-3">
          <div className="flex flex-col items-center">
            <div className="w-3 h-3 rounded-full mt-1.5" style={{ background: 'var(--portal-accent)' }} />
            <div className="w-0.5 flex-1" style={{ background: 'var(--portal-line)' }} />
          </div>
          <div className="flex-1 pb-2">
            <div className="type-caption text-nesio-accent font-medium mb-2">{friendlyDay(day)}</div>
            <div className="space-y-2">
              {items.map((it) => (
                <div key={it.id} className="ui-card-plain px-3 py-2 flex items-center justify-between gap-3">
                  <div className="type-body text-nesio-ink truncate">{it.title}</div>
                  <span className="ui-chip shrink-0">{TYPE_LABEL[it.type] ?? it.type}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
      {rows.length === 0 && (
        <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">还没有足迹。你留下的每条记录，都会串成一条时间线。</div>
      )}
    </div>
  )
}

function friendlyDay(day: string): string {
  const d = new Date(day)
  const now = new Date()
  const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const diff = Math.round((t0 - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000)
  if (diff === 0) return '今天'
  if (diff === 1) return '昨天'
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric' })
}
