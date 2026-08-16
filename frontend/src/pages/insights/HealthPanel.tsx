import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { health, medications } from '../../api/client'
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

      <MedicationsSection />

      <p className="type-caption text-nesio-muted text-center">健康信息仅供参考，不作诊断。</p>
    </div>
  )
}

interface Medication { id: string; name: string; dosage?: string; frequency?: string }

function MedicationsSection() {
  const qc = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [name, setName] = useState('')
  const [dosage, setDosage] = useState('')
  const [frequency, setFrequency] = useState('')

  const medsQuery = useQuery<Medication[]>({
    queryKey: ['medications'],
    queryFn: async () => (await medications.list()).data as Medication[],
  })
  const logQuery = useQuery<{ day: string; taken: string[] }>({
    queryKey: ['med-log'],
    queryFn: async () => (await medications.log()).data as { day: string; taken: string[] },
  })

  const addMutation = useMutation({
    mutationFn: async () => { await medications.create({ name: name.trim(), dosage: dosage.trim() || undefined, frequency: frequency.trim() || undefined }) },
    onSuccess: async () => {
      setName(''); setDosage(''); setFrequency(''); setShowAdd(false)
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['medications'] }),
        qc.invalidateQueries({ queryKey: ['health-overview'] }),
      ])
    },
  })
  const toggleMutation = useMutation({
    mutationFn: async ({ medName, taken }: { medName: string; taken: boolean }) => {
      if (taken) await medications.uncheck(medName)
      else await medications.checkin(medName)
    },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['med-log'] }) },
  })

  const meds = medsQuery.data ?? []
  const taken = new Set(logQuery.data?.taken ?? [])

  return (
    <div className="ui-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="type-title text-nesio-ink">用药</div>
        <button onClick={() => setShowAdd((v) => !v)} className="type-caption text-nesio-accent flex items-center gap-1">
          <IconPlus className="w-3.5 h-3.5" /> 记一种药
        </button>
      </div>

      {showAdd && (
        <div className="space-y-2">
          <input className="ui-input" placeholder="药名" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="flex gap-2">
            <input className="ui-input" placeholder="剂量" value={dosage} onChange={(e) => setDosage(e.target.value)} />
            <input className="ui-input" placeholder="频次" value={frequency} onChange={(e) => setFrequency(e.target.value)} />
          </div>
          <button onClick={() => addMutation.mutate()} disabled={!name.trim() || addMutation.isPending} className="ui-btn-secondary w-full">
            {addMutation.isPending ? '记着…' : '记下'}
          </button>
        </div>
      )}

      {meds.map((m) => {
        const isTaken = taken.has(m.name)
        return (
          <div key={m.id} className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="type-body text-nesio-ink truncate">{m.name}</div>
              <div className="type-caption text-nesio-muted truncate">{[m.dosage, m.frequency].filter(Boolean).join(' · ') || '按需'}</div>
            </div>
            <button
              onClick={() => toggleMutation.mutate({ medName: m.name, taken: isTaken })}
              className={`ui-chip shrink-0 ${isTaken ? 'ui-chip-active' : ''}`}
            >
              {isTaken ? '已服' : '今天吃了'}
            </button>
          </div>
        )
      })}
      {meds.length === 0 && !showAdd && (
        <div className="type-caption text-nesio-muted">还没有在用药。点「记一种药」加一个，每天来打个卡。</div>
      )}
    </div>
  )
}

interface MedStart { name: string; start_date?: string }

function MetricDetail({ name, onBack }: { name: string; onBack: () => void }) {
  const seriesQuery = useQuery<Reading[]>({
    queryKey: ['health-series', name],
    queryFn: async () => (await health.series(name)).data as Reading[],
  })
  const medsQuery = useQuery<MedStart[]>({
    queryKey: ['medications'],
    queryFn: async () => (await medications.list()).data as MedStart[],
  })
  const rows = seriesQuery.data ?? []
  const latest = rows[rows.length - 1]
  const meds = (medsQuery.data ?? []).filter((m) => m.start_date)

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title={name} subtitle={latest ? `最近 ${latest.value} ${latest.unit}` : undefined} onBack={onBack} />
      <div className="ui-card-plain p-4">
        <div className="type-caption text-nesio-muted mb-2">趋势{meds.length > 0 ? ' · 竖虚线是开始吃药的日子' : ''}</div>
        <TrendChart rows={rows} meds={meds} />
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

function TrendChart({ rows, meds = [] }: { rows: Reading[]; meds?: MedStart[] }) {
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
  const ts = (d: string) => new Date(d).getTime()
  const tMin = ts(rows[0].measured_at)
  const tMax = ts(rows[rows.length - 1].measured_at)
  const span = tMax - tMin || 1
  const xForTime = (t: number) => pad + ((t - tMin) / span) * (w - 2 * pad)
  const x = (i: number) => xForTime(ts(rows[i].measured_at))
  const y = (v: number) => h - pad - ((v - min) * (h - 2 * pad)) / (max - min)
  const points = rows.map((r, i) => `${x(i)},${y(r.value)}`).join(' ')
  const band = rows[0].low != null && rows[0].high != null
    ? { yTop: y(rows[0].high!), yBot: y(rows[0].low!) }
    : null
  const medLines = meds
    .map((m) => ({ name: m.name, t: ts(String(m.start_date).slice(0, 10)) }))
    .filter((m) => !Number.isNaN(m.t) && m.t >= tMin && m.t <= tMax)

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" style={{ height: '90px' }}>
      {band && (
        <rect x={0} y={band.yTop} width={w} height={Math.max(0, band.yBot - band.yTop)} style={{ fill: 'var(--status-go)', opacity: 0.12 }} />
      )}
      {medLines.map((m, i) => (
        <line key={i} x1={xForTime(m.t)} y1={0} x2={xForTime(m.t)} y2={h} style={{ stroke: 'var(--status-gentle)', strokeWidth: 1 }} strokeDasharray="3 3" />
      ))}
      <polyline points={points} fill="none" style={{ stroke: 'var(--portal-accent)', strokeWidth: 2 }} strokeLinejoin="round" strokeLinecap="round" />
      {rows.map((r, i) => (
        <circle key={r.id} cx={x(i)} cy={y(r.value)} r={2.5} style={{ fill: 'var(--portal-accent)' }} />
      ))}
    </svg>
  )
}
