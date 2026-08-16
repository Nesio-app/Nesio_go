import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { memories, memoryNodes } from '../../api/client'
import { IconChevronRight, IconSparkles } from '../../icons'
import { PanelHeader } from './OverviewPanel'

interface Node {
  id: string
  type: string
  title: string
  body?: string
  tags?: string[]
  created_at: string
}
interface ContextData {
  node: Node
  explicit: Array<{ relation_id: string; relation: string; direction: string; node: Node }>
  related: Node[]
  provenance: { source: string; event_at: string }
}
interface Props { onBack: () => void }

const SOURCE_LABEL: Record<string, string> = {
  email: '邮件', calendar: '日历', photo: '拍照', voice: '语音', manual: '手记',
  mind: '手记', memory: '手记', system: '系统', person: '人物', thing: '物品', event: '事件',
}
const RELATION_LABEL: Record<string, string> = {
  user_linked: '手动关联', involves_person: '相关的人', part_of_plan: '所属计划',
  related_plan: '相关计划', has_checklist: '对应清单',
}

export default function MemoryContextPanel({ onBack }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const query = q.trim()

  const listQuery = useQuery<Node[]>({
    queryKey: ['memories'],
    queryFn: async () => (await memories.list()).data as Node[],
  })
  const searchQuery = useQuery<Array<Node & { score: number }>>({
    queryKey: ['memory-search', query],
    queryFn: async () => (await memoryNodes.search(query)).data as Array<Node & { score: number }>,
    enabled: query.length >= 1,
  })

  if (selectedId) return <MemoryContext id={selectedId} onOpen={setSelectedId} onBack={() => setSelectedId(null)} />

  const rows = query.length >= 1 ? (searchQuery.data ?? []) : (listQuery.data ?? [])
  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title="记忆 · 脉络" subtitle="搜一句，或点开一条看它连着什么" onBack={onBack} />
      <input
        className="ui-input"
        placeholder="搜记忆（语义 · 关键词/标签加权）"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {query.length >= 1 && (
        <div className="type-caption text-nesio-muted px-1">
          {searchQuery.isFetching ? '正在搜…' : `找到 ${rows.length} 条`}
        </div>
      )}
      <div className="space-y-2">
        {rows.map((n) => (
          <button key={n.id} onClick={() => setSelectedId(n.id)} className="ui-card-plain w-full px-3 py-2.5 flex items-center gap-3 text-left active:scale-[0.99] transition">
            <div className="w-9 h-9 rounded-xl bg-nesio-accentSoft flex items-center justify-center shrink-0">
              <IconSparkles className="w-4 h-4 text-nesio-accent" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="type-body text-nesio-ink truncate">{n.title}</div>
              <div className="type-caption text-nesio-muted truncate">{(n.tags ?? []).join(' · ') || SOURCE_LABEL[n.type] || n.type}</div>
            </div>
            <IconChevronRight className="w-4 h-4 text-nesio-muted shrink-0" />
          </button>
        ))}
        {rows.length === 0 && (
          <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">
            {query.length >= 1 ? '没搜到，换个说法或关键词再试试。' : '还没有记忆。回到今天，说一句，它就会出现在这里。'}
          </div>
        )}
      </div>
    </div>
  )
}

function MemoryContext({ id, onBack, onOpen }: { id: string; onBack: () => void; onOpen: (id: string) => void }) {
  const ctxQuery = useQuery<ContextData>({
    queryKey: ['memory-context', id],
    queryFn: async () => (await memoryNodes.context(id)).data as ContextData,
  })
  const data = ctxQuery.data
  const node = data?.node

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title={node?.title ?? '记忆'} onBack={onBack} />

      {data && (
        <div className="ui-card-plain p-4 space-y-1">
          <div className="type-caption text-nesio-muted">来自 {SOURCE_LABEL[data.provenance.source] ?? data.provenance.source}</div>
          <div className="type-caption text-nesio-muted">时间 {formatWhen(data.provenance.event_at)}</div>
          {(node?.tags ?? []).length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {node!.tags!.map((t) => <span key={t} className="ui-chip">{t}</span>)}
            </div>
          )}
        </div>
      )}

      {(data?.explicit ?? []).length > 0 && (
        <div className="space-y-2">
          <div className="type-caption text-nesio-muted px-1">明确关联</div>
          {data!.explicit.map((e) => (
            <button key={e.relation_id} onClick={() => onOpen(e.node.id)} className="ui-card-plain w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition">
              <div className="min-w-0">
                <div className="type-body text-nesio-ink truncate">{e.node.title}</div>
                <div className="type-caption text-nesio-muted">{RELATION_LABEL[e.relation] ?? '关联'}</div>
              </div>
              <IconChevronRight className="w-4 h-4 text-nesio-muted shrink-0" />
            </button>
          ))}
        </div>
      )}

      {(data?.related ?? []).length > 0 && (
        <div className="space-y-2">
          <div className="type-caption text-nesio-muted px-1">可能相关</div>
          {data!.related.map((n) => (
            <button key={n.id} onClick={() => onOpen(n.id)} className="ui-card-plain w-full px-3 py-2.5 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition">
              <div className="min-w-0">
                <div className="type-body text-nesio-ink truncate">{n.title}</div>
                <div className="type-caption text-nesio-muted truncate">{(n.tags ?? []).join(' · ')}</div>
              </div>
              <IconChevronRight className="w-4 h-4 text-nesio-muted shrink-0" />
            </button>
          ))}
        </div>
      )}

      {data && data.explicit.length === 0 && data.related.length === 0 && (
        <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">
          这条还没接上别的线头。给它加个标签或关联，脉络会慢慢显现。
        </div>
      )}
    </div>
  )
}

function formatWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: 'numeric', day: 'numeric' })
}
