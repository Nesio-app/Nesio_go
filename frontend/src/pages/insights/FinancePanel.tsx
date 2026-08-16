import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { finance } from '../../api/client'
import { IconPlus } from '../../icons'
import { PanelHeader } from './OverviewPanel'

interface Summary {
  ym: string
  income: number
  expense: number
  net: number
  count: number
  total_assets: number
  by_category: Array<{ category: string; total: number }>
}

interface Tx {
  id: string
  occurred_on: string
  name: string
  amount: number
  currency: string
  category: string
  kind: string
}

interface Props {
  onBack: () => void
}

const CATEGORIES = ['餐饮', '购物', '交通', '娱乐', '居家', '医疗', '其他']

export default function FinancePanel({ onBack }: Props) {
  const qc = useQueryClient()
  const month = new Date().toISOString().slice(0, 7)
  const [showAdd, setShowAdd] = useState(false)
  const [name, setName] = useState('')
  const [amount, setAmount] = useState('')
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [category, setCategory] = useState('餐饮')

  const summaryQuery = useQuery<Summary>({
    queryKey: ['fin-summary', month],
    queryFn: async () => (await finance.summary(month)).data as Summary,
  })
  const txQuery = useQuery<Tx[]>({
    queryKey: ['fin-tx', month],
    queryFn: async () => (await finance.transactions(month)).data as Tx[],
  })
  const budgetQuery = useQuery<{ total: number | null; categories: Record<string, number> }>({
    queryKey: ['fin-budget'],
    queryFn: async () => (await finance.budget()).data as { total: number | null; categories: Record<string, number> },
  })
  const trendQuery = useQuery<Array<{ ym: string; expense: number; income: number }>>({
    queryKey: ['fin-trend'],
    queryFn: async () => (await finance.trend()).data as Array<{ ym: string; expense: number; income: number }>,
  })

  const [showBudget, setShowBudget] = useState(false)
  const [budgetInput, setBudgetInput] = useState('')
  const [catBudgets, setCatBudgets] = useState<Record<string, string>>({})
  const budgetMutation = useMutation({
    mutationFn: async () => {
      const categories: Record<string, number> = {}
      for (const [k, v] of Object.entries(catBudgets)) {
        const n = Number(v)
        if (n > 0) categories[k] = n
      }
      await finance.setBudget({ total: Number(budgetInput) || 0, categories })
    },
    onSuccess: async () => { setShowBudget(false); await qc.invalidateQueries({ queryKey: ['fin-budget'] }) },
  })

  const addMutation = useMutation({
    mutationFn: async () => {
      const value = Math.abs(Number(amount) || 0)
      await finance.createTransaction({
        name: name.trim(),
        amount: kind === 'income' ? -value : value,
        kind,
        category: kind === 'income' ? '收入' : category,
      })
    },
    onSuccess: async () => {
      setName(''); setAmount(''); setShowAdd(false)
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['fin-summary', month] }),
        qc.invalidateQueries({ queryKey: ['fin-tx', month] }),
      ])
    },
  })

  const s = summaryQuery.data

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title="财务" subtitle={`${month} · 共 ${s?.count ?? 0} 笔`} onBack={onBack} />

      <div className="grid grid-cols-2 gap-3">
        <Kpi label="收入" value={s?.income} tone="go" />
        <Kpi label="支出" value={s?.expense} tone="gentle" />
        <Kpi label="净收支" value={s ? -s.net : undefined} tone={s && s.net <= 0 ? 'go' : 'gentle'} />
        <Kpi label="总资产" value={s?.total_assets} tone="calm" />
      </div>

      {/* Budget block */}
      <div className="ui-card-plain p-4">
        {budgetQuery.data?.total ? (
          <>
            <div className="flex items-center justify-between">
              <div className="type-caption text-nesio-muted">本月预算 ¥{budgetQuery.data.total.toFixed(0)}</div>
              <button onClick={() => { setBudgetInput(String(budgetQuery.data?.total ?? '')); setShowBudget((v) => !v) }} className="type-caption text-nesio-accent">调整</button>
            </div>
            {(() => {
              const total = budgetQuery.data!.total!
              const spent = s?.expense ?? 0
              const left = total - spent
              const pct = Math.max(0, Math.min(100, (spent / total) * 100))
              return (
                <>
                  <div className="type-h2 text-nesio-ink mt-1">还可以花 ¥{left.toFixed(0)}</div>
                  <div className="mt-2 h-2 rounded-full overflow-hidden" style={{ background: 'var(--portal-accent-soft)' }}>
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: left < 0 ? 'var(--status-risk)' : 'var(--portal-accent)' }} />
                  </div>
                </>
              )
            })()}
            {Object.keys(budgetQuery.data.categories ?? {}).length > 0 && (
              <div className="mt-3 space-y-2">
                {Object.entries(budgetQuery.data.categories).map(([cat, limit]) => {
                  const spent = (s?.by_category ?? []).find((b) => b.category === cat)?.total ?? 0
                  const pct = Math.max(0, Math.min(100, (spent / limit) * 100))
                  return (
                    <div key={cat}>
                      <div className="flex justify-between type-caption text-nesio-muted">
                        <span>{cat}</span><span>¥{spent.toFixed(0)} / ¥{limit.toFixed(0)}</span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--portal-accent-soft)' }}>
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: spent > limit ? 'var(--status-risk)' : 'var(--portal-accent)' }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        ) : (
          <button onClick={() => setShowBudget((v) => !v)} className="type-body text-nesio-accent">＋ 设本月预算</button>
        )}
        {showBudget && (
          <div className="mt-3 space-y-2">
            <input className="ui-input" inputMode="decimal" placeholder="月总预算" value={budgetInput} onChange={(e) => setBudgetInput(e.target.value)} />
            <div className="type-caption text-nesio-muted">分类预算（可选）</div>
            {CATEGORIES.slice(0, 5).map((cat) => (
              <div key={cat} className="flex items-center gap-2">
                <span className="type-caption text-nesio-ink w-14">{cat}</span>
                <input className="ui-input" inputMode="decimal" placeholder="不限" value={catBudgets[cat] ?? ''} onChange={(e) => setCatBudgets((m) => ({ ...m, [cat]: e.target.value }))} />
              </div>
            ))}
            <button onClick={() => budgetMutation.mutate()} disabled={!budgetInput || budgetMutation.isPending} className="ui-btn-primary w-full">存</button>
          </div>
        )}
      </div>

      {(trendQuery.data ?? []).length > 0 && (
        <div className="ui-card-plain p-4">
          <div className="type-caption text-nesio-muted mb-3">月度趋势</div>
          <TrendBars data={trendQuery.data!} />
        </div>
      )}

      {(s?.by_category ?? []).length > 0 && (
        <div className="ui-card-plain p-4">
          <div className="type-caption text-nesio-muted mb-3">支出构成</div>
          <div className="flex items-center gap-4">
            <Donut data={s!.by_category} />
            <div className="flex-1 flex flex-wrap gap-2">
              {s!.by_category.map((c, i) => (
                <span key={c.category} className="ui-chip">
                  <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: donutColor(i) }} />
                  {c.category} · ¥{c.total.toFixed(0)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <button onClick={() => setShowAdd((v) => !v)} className="ui-btn-primary w-full">
        <IconPlus className="w-4 h-4 mr-1" /> 记一笔
      </button>

      {showAdd && (
        <div className="ui-card p-4 space-y-3">
          <div className="flex gap-2">
            <button onClick={() => setKind('expense')} className={`ui-chip flex-1 justify-center ${kind === 'expense' ? 'ui-chip-active' : ''}`}>支出</button>
            <button onClick={() => setKind('income')} className={`ui-chip flex-1 justify-center ${kind === 'income' ? 'ui-chip-active' : ''}`}>收入</button>
          </div>
          <input className="ui-input" placeholder="记在哪（如 星巴克 / 工资）" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="ui-input" inputMode="decimal" placeholder="金额" value={amount} onChange={(e) => setAmount(e.target.value)} />
          {kind === 'expense' && (
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((cat) => (
                <button key={cat} onClick={() => setCategory(cat)} className={`ui-chip ${category === cat ? 'ui-chip-active' : ''}`}>{cat}</button>
              ))}
            </div>
          )}
          <button
            onClick={() => addMutation.mutate()}
            disabled={!name.trim() || !amount || addMutation.isPending}
            className="ui-btn-primary w-full"
          >
            {addMutation.isPending ? '记着…' : '记下'}
          </button>
        </div>
      )}

      <div className="space-y-2">
        <div className="type-caption text-nesio-muted px-1">本月明细</div>
        {(txQuery.data ?? []).map((t) => (
          <div key={t.id} className="ui-card-plain px-3 py-2 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="type-body text-nesio-ink truncate">{t.name}</div>
              <div className="type-caption text-nesio-muted">{t.occurred_on} · {t.category}</div>
            </div>
            <div className={`type-title shrink-0 ${t.amount < 0 ? 'text-status-go' : 'text-nesio-ink'}`}>
              {t.amount < 0 ? '+' : '-'}¥{Math.abs(t.amount).toFixed(2)}
            </div>
          </div>
        ))}
        {(txQuery.data ?? []).length === 0 && (
          <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">
            这个月还没记账。点「记一笔」，从一杯咖啡开始。
          </div>
        )}
      </div>
    </div>
  )
}

const DONUT_COLORS = [
  'var(--portal-accent)', 'var(--status-calm)', 'var(--status-gentle)', 'var(--status-go)',
  'var(--portal-blue-mid)', 'var(--status-risk)', 'var(--portal-blue-light)', 'var(--portal-muted)',
]
function donutColor(i: number): string {
  return DONUT_COLORS[i % DONUT_COLORS.length]
}

function TrendBars({ data }: { data: Array<{ ym: string; expense: number; income: number }> }) {
  const max = Math.max(1, ...data.map((d) => Math.max(d.expense, d.income)))
  return (
    <div className="flex items-end justify-between gap-2" style={{ height: '96px' }}>
      {data.map((d) => (
        <div key={d.ym} className="flex-1 flex flex-col items-center gap-1 justify-end">
          <div className="w-full flex items-end justify-center gap-0.5" style={{ height: '72px' }}>
            <div className="rounded-t" style={{ width: '40%', height: `${(d.income / max) * 100}%`, background: 'var(--status-go)', opacity: 0.55 }} title={`收入 ¥${d.income.toFixed(0)}`} />
            <div className="rounded-t" style={{ width: '40%', height: `${(d.expense / max) * 100}%`, background: 'var(--portal-accent)' }} title={`支出 ¥${d.expense.toFixed(0)}`} />
          </div>
          <span className="type-caption text-nesio-muted">{d.ym.slice(5)}月</span>
        </div>
      ))}
    </div>
  )
}

function Donut({ data }: { data: Array<{ category: string; total: number }> }) {
  const sum = data.reduce((acc, d) => acc + d.total, 0)
  const size = 72
  const r = 28
  const c = 2 * Math.PI * r
  let acc = 0
  return (
    <svg viewBox={`0 0 ${size} ${size}`} style={{ width: '72px', height: '72px' }}>
      <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--portal-accent-soft)' }} strokeWidth={12} />
        {sum > 0 && data.map((d, i) => {
          const seg = (d.total / sum) * c
          const el = (
            <circle
              key={d.category}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              style={{ stroke: donutColor(i) }}
              strokeWidth={12}
              strokeDasharray={`${seg} ${c - seg}`}
              strokeDashoffset={-acc}
            />
          )
          acc += seg
          return el
        })}
      </g>
    </svg>
  )
}

function Kpi({ label, value, tone }: { label: string; value?: number; tone: 'go' | 'gentle' | 'calm' }) {
  const toneClass = tone === 'go' ? 'text-status-go' : tone === 'gentle' ? 'text-status-gentle' : 'text-status-calm'
  return (
    <div className="ui-card-plain p-4">
      <div className="type-caption text-nesio-muted">{label}</div>
      <div className={`type-h2 ${toneClass}`}>¥{(value ?? 0).toFixed(0)}</div>
    </div>
  )
}
