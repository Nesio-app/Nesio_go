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

      {(s?.by_category ?? []).length > 0 && (
        <div className="ui-card-plain p-4">
          <div className="type-caption text-nesio-muted mb-3">支出构成</div>
          <div className="flex flex-wrap gap-2">
            {s!.by_category.map((c) => (
              <span key={c.category} className="ui-chip">{c.category} · ¥{c.total.toFixed(0)}</span>
            ))}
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

function Kpi({ label, value, tone }: { label: string; value?: number; tone: 'go' | 'gentle' | 'calm' }) {
  const toneClass = tone === 'go' ? 'text-status-go' : tone === 'gentle' ? 'text-status-gentle' : 'text-status-calm'
  return (
    <div className="ui-card-plain p-4">
      <div className="type-caption text-nesio-muted">{label}</div>
      <div className={`type-h2 ${toneClass}`}>¥{(value ?? 0).toFixed(0)}</div>
    </div>
  )
}
