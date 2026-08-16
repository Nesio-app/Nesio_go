import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { contacts, memoryNodes } from '../../api/client'
import { IconPlus, IconUser } from '../../icons'
import { PanelHeader } from './OverviewPanel'

interface Contact {
  id: string
  name: string
  relation: string
  closeness: string
  birthday?: string
  note?: string
  last_contacted?: string
  days_since?: number
  reach_out: boolean
}

interface PersonRecord {
  id: string
  category: string
  title: string
  detail?: string
  event_date?: string
  amount?: number
  created_at: string
}

interface Props {
  onBack: () => void
}

const RELATIONS = ['伴侣', '父母', '子女', '家人', '朋友', '同事', '同学', '客户']
const CLOSENESS: Array<{ key: string; label: string }> = [
  { key: 'core', label: '核心' },
  { key: 'close', label: '亲近' },
  { key: 'acquaintance', label: '一般' },
]
const CATEGORIES = ['achievement', 'spending', 'location', 'health']
const CATEGORY_LABEL: Record<string, string> = { achievement: '成绩', spending: '消费', location: '位置', health: '健康' }

export default function RelationshipsPanel({ onBack }: Props) {
  const qc = useQueryClient()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [name, setName] = useState('')
  const [relation, setRelation] = useState('朋友')
  const [closeness, setCloseness] = useState('close')

  const listQuery = useQuery<Contact[]>({
    queryKey: ['contacts'],
    queryFn: async () => (await contacts.list()).data as Contact[],
  })

  const addMutation = useMutation({
    mutationFn: async () => { await contacts.create({ name: name.trim(), relation, closeness }) },
    onSuccess: async () => { setName(''); setShowAdd(false); await qc.invalidateQueries({ queryKey: ['contacts'] }) },
  })

  if (selectedId) {
    return <ContactDetail id={selectedId} onBack={() => setSelectedId(null)} />
  }

  const all = listQuery.data ?? []
  const reachOut = all.filter((c) => c.reach_out)
  const birthdays = all
    .map((c) => ({ c, days: daysUntilBirthday(c.birthday) }))
    .filter((b) => b.days != null && b.days! <= 14)
    .sort((a, b) => (a.days! - b.days!))
  const grouped = CLOSENESS.map((tier) => ({
    ...tier,
    people: all.filter((c) => (c.closeness || 'acquaintance') === tier.key),
  }))

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title="关系" subtitle={`${listQuery.data?.length ?? 0} 位联系人`} onBack={onBack} />

      <button onClick={() => setShowAdd((v) => !v)} className="ui-btn-primary w-full">
        <IconPlus className="w-4 h-4 mr-1" /> 加人
      </button>

      {showAdd && (
        <div className="ui-card p-4 space-y-3">
          <input className="ui-input" placeholder="怎么称呼 TA" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            {RELATIONS.map((r) => (
              <button key={r} onClick={() => setRelation(r)} className={`ui-chip ${relation === r ? 'ui-chip-active' : ''}`}>{r}</button>
            ))}
          </div>
          <div className="flex gap-2">
            {CLOSENESS.map((c) => (
              <button key={c.key} onClick={() => setCloseness(c.key)} className={`ui-chip flex-1 justify-center ${closeness === c.key ? 'ui-chip-active' : ''}`}>{c.label}</button>
            ))}
          </div>
          <button onClick={() => addMutation.mutate()} disabled={!name.trim() || addMutation.isPending} className="ui-btn-primary w-full">
            {addMutation.isPending ? '存着…' : '保存'}
          </button>
        </div>
      )}

      {birthdays.length > 0 && (
        <div className="ui-card p-4 space-y-2">
          <div className="type-caption text-nesio-muted">近期生日</div>
          {birthdays.map((b) => (
            <button key={b.c.id} onClick={() => setSelectedId(b.c.id)} className="w-full flex items-center justify-between text-left">
              <span className="type-body text-nesio-ink">{b.c.name}</span>
              <span className="ui-chip" style={{ color: 'var(--status-gentle)' }}>{b.days === 0 ? '就是今天' : `还有 ${b.days} 天`}</span>
            </button>
          ))}
        </div>
      )}

      {reachOut.length > 0 && (
        <div className="ui-card-plain p-4">
          <div className="type-body text-nesio-ink">有 {reachOut.length} 位可以轻轻问候一下</div>
          <div className="flex flex-wrap gap-2 mt-2">
            {reachOut.slice(0, 6).map((c) => (
              <button key={c.id} onClick={() => setSelectedId(c.id)} className="ui-chip">{c.name}</button>
            ))}
          </div>
        </div>
      )}

      {grouped.map((tier) => tier.people.length > 0 && (
        <div key={tier.key} className="space-y-2">
          <div className="type-caption text-nesio-muted px-1">{tier.label} · {tier.people.length}</div>
          {tier.people.map((c) => (
            <button key={c.id} onClick={() => setSelectedId(c.id)} className="ui-card-plain w-full px-3 py-2.5 flex items-center gap-3 text-left active:scale-[0.99] transition">
              <div className="w-9 h-9 rounded-full bg-nesio-accentSoft flex items-center justify-center shrink-0">
                <IconUser className="w-4 h-4 text-nesio-accent" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="type-body text-nesio-ink truncate">{c.name}</div>
                <div className="type-caption text-nesio-muted">{c.relation || '未设关系'}</div>
              </div>
              {c.reach_out && <span className="ui-chip shrink-0" style={{ color: 'var(--status-gentle)' }}>该联系了</span>}
            </button>
          ))}
        </div>
      ))}

      {(listQuery.data ?? []).length === 0 && !showAdd && (
        <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">
          还没有联系人。把重要的人先加进来，Nesio 会替你记得该联系谁。
        </div>
      )}
    </div>
  )
}

function ContactDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient()
  const [recTitle, setRecTitle] = useState('')
  const [recCategory, setRecCategory] = useState('achievement')

  const detailQuery = useQuery<{ contact: Contact; records: PersonRecord[] }>({
    queryKey: ['contact', id],
    queryFn: async () => (await contacts.get(id)).data as { contact: Contact; records: PersonRecord[] },
  })

  const contactedMutation = useMutation({
    mutationFn: async () => { await contacts.markContacted(id) },
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['contact', id] }),
        qc.invalidateQueries({ queryKey: ['contacts'] }),
      ])
    },
  })
  const recordMutation = useMutation({
    mutationFn: async () => { await contacts.addRecord(id, { category: recCategory, title: recTitle.trim() }) },
    onSuccess: async () => { setRecTitle(''); await qc.invalidateQueries({ queryKey: ['contact', id] }) },
  })

  const egoQuery = useQuery<{ explicit: Array<{ node: { id: string; title: string } }>; related: Array<{ id: string; title: string }> }>({
    queryKey: ['contact-ego', id],
    queryFn: async () => (await memoryNodes.context(id)).data as { explicit: Array<{ node: { id: string; title: string } }>; related: Array<{ id: string; title: string }> },
  })

  const c = detailQuery.data?.contact
  const records = detailQuery.data?.records ?? []
  const neighbors = [
    ...(egoQuery.data?.explicit ?? []).map((e) => e.node.title),
    ...(egoQuery.data?.related ?? []).map((n) => n.title),
  ].slice(0, 6)

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title={c?.name ?? '联系人'} subtitle={c?.relation || undefined} onBack={onBack} />

      {neighbors.length > 0 && (
        <div className="ui-card-plain p-4">
          <div className="type-caption text-nesio-muted mb-2">关系网</div>
          <EgoGraph center={c?.name ?? 'TA'} neighbors={neighbors} />
        </div>
      )}

      <div className="ui-card-plain p-4 flex items-center justify-around text-center">
        <div>
          <div className="type-caption text-nesio-muted">上次联系</div>
          <div className="type-title text-nesio-ink">{c?.days_since != null ? `${c.days_since} 天前` : '还没记'}</div>
        </div>
        <div>
          <div className="type-caption text-nesio-muted">关系</div>
          <div className="type-title text-nesio-ink">{closenessLabel(c?.closeness)}</div>
        </div>
        <div>
          <div className="type-caption text-nesio-muted">生日</div>
          <div className="type-title text-nesio-ink">{c?.birthday || '—'}</div>
        </div>
      </div>

      {c?.reach_out && (
        <button onClick={() => contactedMutation.mutate()} disabled={contactedMutation.isPending} className="ui-btn-primary w-full">
          {contactedMutation.isPending ? '记着…' : '联系过了'}
        </button>
      )}

      <div className="ui-card p-4 space-y-3">
        <div className="type-caption text-nesio-muted">挂一条在 TA 身上</div>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((cat) => (
            <button key={cat} onClick={() => setRecCategory(cat)} className={`ui-chip ${recCategory === cat ? 'ui-chip-active' : ''}`}>{CATEGORY_LABEL[cat]}</button>
          ))}
        </div>
        <input className="ui-input" placeholder="记一条" value={recTitle} onChange={(e) => setRecTitle(e.target.value)} />
        <button onClick={() => recordMutation.mutate()} disabled={!recTitle.trim() || recordMutation.isPending} className="ui-btn-secondary w-full">
          {recordMutation.isPending ? '记着…' : '记下'}
        </button>
      </div>

      <div className="space-y-2">
        <div className="type-caption text-nesio-muted px-1">往来</div>
        {records.map((r) => (
          <div key={r.id} className="ui-card-plain px-3 py-2">
            <div className="type-body text-nesio-ink">{r.title}</div>
            <div className="type-caption text-nesio-muted">{CATEGORY_LABEL[r.category] ?? r.category}{r.event_date ? ` · ${r.event_date}` : ''}</div>
          </div>
        ))}
        {records.length === 0 && <div className="type-caption text-nesio-muted px-1">还没有往来记录。</div>}
      </div>
    </div>
  )
}

function EgoGraph({ center, neighbors }: { center: string; neighbors: string[] }) {
  const w = 300
  const h = 160
  const cx = w / 2
  const cy = h / 2
  const r = 58
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height: '160px' }}>
      {neighbors.map((_, i) => {
        const angle = (i / neighbors.length) * Math.PI * 2 - Math.PI / 2
        const nx = cx + r * Math.cos(angle)
        const ny = cy + r * Math.sin(angle)
        return <line key={`l${i}`} x1={cx} y1={cy} x2={nx} y2={ny} style={{ stroke: 'var(--portal-line)', strokeWidth: 1 }} />
      })}
      {neighbors.map((name, i) => {
        const angle = (i / neighbors.length) * Math.PI * 2 - Math.PI / 2
        const nx = cx + r * Math.cos(angle)
        const ny = cy + r * Math.sin(angle)
        return (
          <g key={`n${i}`}>
            <circle cx={nx} cy={ny} r={5} style={{ fill: 'var(--portal-accent-soft-md)', stroke: 'var(--portal-accent)' }} />
            <text x={nx} y={ny + (Math.sin(angle) >= 0 ? 16 : -10)} textAnchor="middle" style={{ fill: 'var(--portal-muted)', fontSize: '9px' }}>
              {name.length > 6 ? name.slice(0, 6) + '…' : name}
            </text>
          </g>
        )
      })}
      <circle cx={cx} cy={cy} r={16} style={{ fill: 'var(--portal-accent)' }} />
      <text x={cx} y={cy + 3} textAnchor="middle" style={{ fill: 'white', fontSize: '9px' }}>{center.length > 4 ? center.slice(0, 4) : center}</text>
    </svg>
  )
}

function closenessLabel(k?: string): string {
  return k === 'core' ? '核心' : k === 'close' ? '亲近' : '一般'
}

function daysUntilBirthday(birthday?: string): number | null {
  if (!birthday) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthday.trim())
  if (!m) return null
  const month = Number(m[2]) - 1
  const day = Number(m[3])
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let next = new Date(now.getFullYear(), month, day)
  if (next < today) next = new Date(now.getFullYear() + 1, month, day)
  return Math.round((next.getTime() - today.getTime()) / 86400000)
}
