import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { health } from '../../api/client'
import { IconPlus } from '../../icons'
import { PanelHeader } from './OverviewPanel'

interface Metric {
  name: string
  unit: string
  latest: number
  latest_date: string
  flag?: string
  count: number
}
interface Reading {
  id: string
  name: string
  value: number
  unit: string
  low?: number
  high?: number
  flag?: string
  measured_at: string
}
interface Props { onBack: () => void }

const COMMON = ['体重', '空腹血糖', '收缩压', '舒张压', '静息心率', '睡眠']

export default function HealthPanel({ onBack }: Props) {
  const qc = useQueryClient()
  const [selected, setSelected] = useState<string | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [name, setName] = useState('')
  const [value, setValue] = useState('')
  const [unit, setUnit] = useState('')
  const [low, setLow] = useState('')
  const [high, setHigh] = useState('')

  const overviewQuery = useQuery<{ metrics: Metric[]; medications: number }>({
    queryKey: ['health-overview'],
    queryFn: async () => (await health.overview()).data as { metrics: Metric[]; medications: number },
  })

  const addMutation = useMutation({
    mutationFn: async () => {
      await health.createReading({
        name: name.trim(),
        value: Number(value) || 0,
        unit: unit.trim(),
        low: low ? Number(low) : undefined,
        high: high ? Number(high) : undefined,
      })
    },
    onSuccess: async () => {
      setName(''); setValue(''); setUnit(''); setLow(''); setHigh(''); setShowAdd(false)
      await qc.invalidateQueries({ queryKey: ['health-overview'] })
    },
  })

  if (selected) return <MetricDetail name={selected} onBack={() => setSelected(null)} />

  const metrics = overviewQuery.data?.metrics ?? []

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title="健康" subtitle={`${metrics.length} 个指标 · ${overviewQuery.data?.medications ?? 0} 种在用药`} onBack={onBack} />

      <button onClick={() => setShowAdd((v) => !v)} className="ui-btn-primary w-full">
        <IconPlus className="w-4 h-4 mr-1" /> 记一条
      </button>

      {showAdd && (
        <div className="ui-card p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            {COMMON.map((m) => (
              <button key={m} onClick={() => setName(m)} className={`ui-chip ${name === m ? 'ui-chip-active' : ''}`}>{m}</button>
            ))}
          </div>
          <input className="ui-input" placeholder="指标名" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="flex gap-2">
            <input className="ui-input" inputMode="decimal" placeholder="数值" value={value} onChange={(e) => setValue(e.target.value)} />
            <input className="ui-input" placeholder="单位" value={unit} onChange={(e) => setUnit(e.target.value)} />
          </div>
          <div className="flex gap-2">
            <input className="ui-input" inputMode="decimal" placeholder="参考下限" value={low} onChange={(e) => setLow(e.target.value)} />
            <input className="ui-input" inputMode="decimal" placeholder="参考上限" value={high} onChange={(e) => setHigh(e.target.value)} />
          </div>
          <button onClick={() => addMutation.mutate()} disabled={!name.trim() || !value || addMutation.isPending} className="ui-btn-primary w-full">
            {addMutation.isPending ? '记着…' : '记下'}
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        {metrics.map((m) => (
          <button key={m.name} onClick={() => setSelected(m.name)} className="ui-card-plain p-4 text-left active:scale-[0.98] transition">
            <div className="type-caption text-nesio-muted flex items-center justify-between">
              <span className="truncate">{m.name}</span>
              {m.flag && m.flag !== 'normal' && (
                <span style={{ color: 'var(--status-gentle)' }}>{m.flag === 'high' ? '偏高' : '偏低'}</span>
              )}
            </div>
            <div className="type-h2 text-nesio-ink">{m.latest}<span className="type-caption text-nesio-muted ml-1">{m.unit}</span></div>
            <div className="type-caption text-nesio-muted">{m.latest_date} · {m.count} 次</div>
          </button>
        ))}
      </div>

      {metrics.length === 0 && !showAdd && (
        <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">
          还没有健康记录。记一条体重或血糖，趋势就会长出来。
        </div>
      )}
      <p className="type-caption text-nesio-muted text-center">健康信息仅供参考，不作诊断。</p>
    </div>
  )
}

function MetricDetail({ name, onBack }: { name: string; onBack: () => void }) {
  const seriesQuery = useQuery<Reading[]>({
    queryKey: ['health-series', name],
    queryFn: async () => (await health.series(name)).data as Reading[],
  })
  const rows = seriesQuery.data ?? []
  const latest = rows[rows.length - 1]

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title={name} subtitle={latest ? `最近 ${latest.value} ${latest.unit}` : undefined} onBack={onBack} />
      <div className="ui-card-plain p-4">
        <div className="type-caption text-nesio-muted mb-2">趋势</div>
        <TrendChart rows={rows} />
      </div>
      <div className="space-y-2">
        <div className="type-caption text-nesio-muted px-1">每次读数</div>
        {[...rows].reverse().map((r) => (
          <div key={r.id} className="ui-card-plain px-3 py-2 flex items-center justify-between">
            <div className="type-body text-nesio-ink">{r.value} {r.unit}</div>
            <div className="type-caption text-nesio-muted">{r.measured_at}{r.flag && r.flag !== 'normal' ? ` · ${r.flag === 'high' ? '偏高' : '偏低'}` : ''}</div>
          </div>
        ))}
        {rows.length === 0 && <div className="type-caption text-nesio-muted px-1">还没有读数。</div>}
        {rows.length === 1 && <div className="type-caption text-nesio-muted px-1">只有一次记录 —— 再记一次就能看出走向。</div>}
      </div>
    </div>
  )
}

function TrendChart({ rows }: { rows: Reading[] }) {
  if (rows.length < 2) {
    return <div className="type-caption text-nesio-muted">数据不足，无法画趋势。</div>
  }
  const w = 300
  const h = 90
  const pad = 6
  const values = rows.map((r) => r.value)
  let min = Math.min(...values)
  let max = Math.max(...values)
  rows.forEach((r) => { if (r.low != null) min = Math.min(min, r.low); if (r.high != null) max = Math.max(max, r.high) })
  if (max === min) max = min + 1
  const x = (i: number) => pad + (i * (w - 2 * pad)) / (rows.length - 1)
  const y = (v: number) => h - pad - ((v - min) * (h - 2 * pad)) / (max - min)
  const points = rows.map((r, i) => `${x(i)},${y(r.value)}`).join(' ')
  const band = rows[0].low != null && rows[0].high != null
    ? { yTop: y(rows[0].high!), yBot: y(rows[0].low!) }
    : null

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height: '90px' }}>
      {band && (
        <rect x={0} y={band.yTop} width={w} height={Math.max(0, band.yBot - band.yTop)} style={{ fill: 'var(--status-go)', opacity: 0.12 }} />
      )}
      <polyline points={points} fill="none" style={{ stroke: 'var(--portal-accent)', strokeWidth: 2 }} strokeLinejoin="round" strokeLinecap="round" />
      {rows.map((r, i) => (
        <circle key={r.id} cx={x(i)} cy={y(r.value)} r={2.5} style={{ fill: 'var(--portal-accent)' }} />
      ))}
    </svg>
  )
}
