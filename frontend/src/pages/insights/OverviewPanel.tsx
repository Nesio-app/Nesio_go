import { useQuery } from '@tanstack/react-query'
import { insights } from '../../api/client'
import { IconArrowLeft } from '../../icons'

interface OverviewData {
  total: number
  rhythm: string
  by_type: Array<{ type: string; count: number }>
  heatmap: Array<{ day: string; count: number }>
  top_tags: Array<{ tag: string; count: number }>
  recent: Array<{ id: string; type: string; title: string; created_at: string }>
}

interface Props {
  onBack: () => void
}

export default function OverviewPanel({ onBack }: Props) {
  const { data, isLoading } = useQuery<OverviewData>({
    queryKey: ['insights-overview-full'],
    queryFn: async () => (await insights.overview()).data as OverviewData,
  })

  const heatmapByDay = new Map<string, number>()
  ;(data?.heatmap ?? []).forEach((d) => heatmapByDay.set(d.day, d.count))
  const maxCount = Math.max(1, ...(data?.heatmap ?? []).map((d) => d.count))

  // Build 70 days (10 weeks) ending today, oldest first.
  const days: Array<{ day: string; count: number }> = []
  const today = new Date()
  for (let i = 69; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(today.getDate() - i)
    const key = d.toISOString().slice(0, 10)
    days.push({ day: key, count: heatmapByDay.get(key) ?? 0 })
  }
  const weeks: Array<Array<{ day: string; count: number }>> = []
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7))

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title="目标 · 节律" subtitle={data?.rhythm} onBack={onBack} />

      <div className="ui-card-plain p-4">
        <div className="type-caption text-nesio-muted mb-3">近 10 周节律</div>
        <div className="flex gap-1">
          {weeks.map((week, wi) => (
            <div key={wi} className="flex flex-col gap-1">
              {week.map((cell) => (
                <div
                  key={cell.day}
                  title={`${cell.day} · ${cell.count}`}
                  className="w-3.5 h-3.5 rounded-sm"
                  style={{
                    background: 'var(--portal-accent)',
                    opacity: cell.count === 0 ? 0.08 : 0.25 + 0.75 * (cell.count / maxCount),
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>

      {(data?.top_tags ?? []).length > 0 && (
        <div className="ui-card-plain p-4">
          <div className="type-caption text-nesio-muted mb-3">反复在想的</div>
          <div className="flex flex-wrap gap-2">
            {data!.top_tags.map((t) => (
              <span key={t.tag} className="ui-chip">{t.tag} · {t.count}</span>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2">
        <div className="type-caption text-nesio-muted px-1">最近记录</div>
        {isLoading && <div className="type-caption text-nesio-muted px-1">正在读取…</div>}
        {(data?.recent ?? []).map((n) => (
          <div key={n.id} className="ui-card-plain px-3 py-2 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="type-body text-nesio-ink truncate">{n.title}</div>
              <div className="type-caption text-nesio-muted">{relativeDay(n.created_at)}</div>
            </div>
            <span className="ui-chip shrink-0">{typeLabel(n.type)}</span>
          </div>
        ))}
        {!isLoading && (data?.recent ?? []).length === 0 && (
          <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">
            还没有记录。回到今天，说一句或拍一张，这里就会慢慢长出来。
          </div>
        )}
      </div>
    </div>
  )
}

export function PanelHeader({ title, subtitle, onBack }: { title: string; subtitle?: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-3">
      <button onClick={onBack} className="ui-icon-btn" aria-label="返回">
        <IconArrowLeft className="w-5 h-5" />
      </button>
      <div className="min-w-0">
        <h1 className="type-h1 font-serif text-nesio-ink">{title}</h1>
        {subtitle && <p className="type-caption text-nesio-muted truncate">{subtitle}</p>}
      </div>
    </div>
  )
}

function typeLabel(type: string): string {
  const map: Record<string, string> = {
    person: '人物', mind: '心念', memory: '记忆', task: '待办',
    thing: '物品', event: '事件', collection: '集合',
  }
  return map[type] ?? type
}

function relativeDay(iso: string): string {
  const d = new Date(iso)
  const now = new Date()
  const days = Math.floor((now.getTime() - d.getTime()) / 86400000)
  if (days <= 0) return '今天'
  if (days === 1) return '昨天'
  if (days < 7) return `${days} 天前`
  return d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}
