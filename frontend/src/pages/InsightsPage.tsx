import { useState } from 'react'
import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { insights } from '../api/client'
import {
  IconActivity, IconBox, IconBookmark, IconChevronRight, IconClock, IconCreditCard, IconHeart,
  IconHome, IconMusic, IconSparkles, IconTarget, IconTrendingUp, IconUsers,
} from '../icons'
import OverviewPanel from './insights/OverviewPanel'
import FinancePanel from './insights/FinancePanel'
import RelationshipsPanel from './insights/RelationshipsPanel'
import HealthPanel from './insights/HealthPanel'
import MemoryContextPanel from './insights/MemoryContextPanel'
import FitnessPanel from './insights/FitnessPanel'
import MusicPanel from './insights/MusicPanel'
import DictionaryPanel from './insights/DictionaryPanel'
import ChoresPanel from './insights/ChoresPanel'
import TimelinePanel from './insights/TimelinePanel'

type View = 'hub' | 'overview' | 'finance' | 'relationships' | 'health' | 'memory'
  | 'timeline' | 'fitness' | 'music' | 'dictionary' | 'chores'

interface InsightsOverview {
  total: number
  rhythm: string
  by_type: Array<{ type: string; count: number }>
}

interface Tile {
  key: View
  label: string
  desc: string
  icon: (props: { className?: string }) => ReactNode
}

const TILES: Tile[] = [
  { key: 'overview', label: '目标', desc: '节律与全景', icon: IconTarget },
  { key: 'timeline', label: '足迹', desc: '时间线', icon: IconClock },
  { key: 'finance', label: '财务', desc: '收支与资产', icon: IconCreditCard },
  { key: 'relationships', label: '关系', desc: '联系人与往来', icon: IconUsers },
  { key: 'health', label: '健康', desc: '指标与用药', icon: IconHeart },
  { key: 'memory', label: '记忆', desc: '脉络与还原', icon: IconSparkles },
  { key: 'fitness', label: '健身', desc: '训练记录', icon: IconTrendingUp },
  { key: 'music', label: '音乐', desc: '歌单收藏', icon: IconMusic },
  { key: 'dictionary', label: '词典', desc: '生词与稍后读', icon: IconBookmark },
  { key: 'chores', label: '家务', desc: '分派与打卡', icon: IconHome },
]

interface PageProps {
  onOpenDomains?: () => void
}

export default function InsightsPage({ onOpenDomains }: PageProps) {
  const [view, setView] = useState<View>('hub')

  const { data } = useQuery<InsightsOverview>({
    queryKey: ['insights-overview'],
    queryFn: async () => (await insights.overview()).data as InsightsOverview,
  })

  if (view === 'overview') return <OverviewPanel onBack={() => setView('hub')} />
  if (view === 'finance') return <FinancePanel onBack={() => setView('hub')} />
  if (view === 'relationships') return <RelationshipsPanel onBack={() => setView('hub')} />
  if (view === 'health') return <HealthPanel onBack={() => setView('hub')} />
  if (view === 'memory') return <MemoryContextPanel onBack={() => setView('hub')} />
  if (view === 'timeline') return <TimelinePanel onBack={() => setView('hub')} />
  if (view === 'fitness') return <FitnessPanel onBack={() => setView('hub')} />
  if (view === 'music') return <MusicPanel onBack={() => setView('hub')} />
  if (view === 'dictionary') return <DictionaryPanel onBack={() => setView('hub')} />
  if (view === 'chores') return <ChoresPanel onBack={() => setView('hub')} />

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <div className="flex items-center gap-3">
        <div className="ui-icon-btn">
          <IconActivity className="w-5 h-5 text-nesio-accent" />
        </div>
        <div className="min-w-0">
          <h1 className="type-h1 font-serif text-nesio-ink">洞察</h1>
          <p className="type-caption text-nesio-muted">{data?.rhythm ?? '把散落的记录，收成能看懂的样子。'}</p>
        </div>
      </div>

      <div className="ui-card-plain p-4 flex items-center justify-between">
        <div>
          <div className="type-caption text-nesio-muted">全部记忆</div>
          <div className="type-display text-nesio-ink">{data?.total ?? 0}</div>
        </div>
        <div className="flex flex-wrap gap-1.5 justify-end max-w-[60%]">
          {(data?.by_type ?? []).slice(0, 4).map((t) => (
            <span key={t.type} className="ui-chip">{typeLabel(t.type)} {t.count}</span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {TILES.map((tile) => {
          const Icon = tile.icon
          return (
            <button
              key={tile.key}
              onClick={() => setView(tile.key)}
              className="ui-card-plain p-4 text-left flex flex-col gap-3 active:scale-[0.98] transition"
            >
              <div className="w-10 h-10 rounded-xl bg-nesio-accentSoft flex items-center justify-center">
                <Icon className="w-5 h-5 text-nesio-accent" />
              </div>
              <div>
                <div className="type-title text-nesio-ink flex items-center gap-1">
                  {tile.label}
                  <IconChevronRight className="w-4 h-4 text-nesio-muted" />
                </div>
                <div className="type-caption text-nesio-muted">{tile.desc}</div>
              </div>
            </button>
          )
        })}
        {onOpenDomains && (
          <button
            onClick={onOpenDomains}
            className="ui-card-plain p-4 text-left flex flex-col gap-3 active:scale-[0.98] transition"
          >
            <div className="w-10 h-10 rounded-xl bg-nesio-accentSoft flex items-center justify-center">
              <IconBox className="w-5 h-5 text-nesio-accent" />
            </div>
            <div>
              <div className="type-title text-nesio-ink flex items-center gap-1">
                领域
                <IconChevronRight className="w-4 h-4 text-nesio-muted" />
              </div>
              <div className="type-caption text-nesio-muted">分区与物品</div>
            </div>
          </button>
        )}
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
