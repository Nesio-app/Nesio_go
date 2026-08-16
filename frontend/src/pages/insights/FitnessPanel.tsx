import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fitness } from '../../api/client'
import { IconPlus } from '../../icons'
import { PanelHeader } from './OverviewPanel'

interface Workout {
  id: string
  name: string
  workout_date: string
  duration_min: number
  notes?: string
}
interface Props { onBack: () => void }

const PRESETS = ['跑步', '力量', '瑜伽', '骑行', '游泳', '拉伸']

export default function FitnessPanel({ onBack }: Props) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [duration, setDuration] = useState('')

  const listQuery = useQuery<Workout[]>({
    queryKey: ['workouts'],
    queryFn: async () => (await fitness.workouts()).data as Workout[],
  })
  const addMutation = useMutation({
    mutationFn: async () => { await fitness.createWorkout({ name: name.trim(), duration_min: Number(duration) || 0 }) },
    onSuccess: async () => { setName(''); setDuration(''); await qc.invalidateQueries({ queryKey: ['workouts'] }) },
  })

  const rows = listQuery.data ?? []
  const totalMin = rows.reduce((a, w) => a + w.duration_min, 0)

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title="健身" subtitle={`${rows.length} 次 · 累计 ${totalMin} 分钟`} onBack={onBack} />

      <div className="ui-card p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button key={p} onClick={() => setName(p)} className={`ui-chip ${name === p ? 'ui-chip-active' : ''}`}>{p}</button>
          ))}
        </div>
        <div className="flex gap-2">
          <input className="ui-input" placeholder="练了什么" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="ui-input" inputMode="numeric" placeholder="分钟" value={duration} onChange={(e) => setDuration(e.target.value)} />
        </div>
        <button onClick={() => addMutation.mutate()} disabled={!name.trim() || addMutation.isPending} className="ui-btn-primary w-full">
          <IconPlus className="w-4 h-4 mr-1" /> 记一次训练
        </button>
      </div>

      <div className="space-y-2">
        {rows.map((w) => (
          <div key={w.id} className="ui-card-plain px-3 py-2 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="type-body text-nesio-ink truncate">{w.name}</div>
              <div className="type-caption text-nesio-muted">{w.workout_date}</div>
            </div>
            <span className="ui-chip shrink-0">{w.duration_min} 分钟</span>
          </div>
        ))}
        {rows.length === 0 && (
          <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">还没有训练记录。动一动，记一次。</div>
        )}
      </div>
    </div>
  )
}
