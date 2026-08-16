import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { chores } from '../../api/client'
import { IconPlus } from '../../icons'
import { PanelHeader } from './OverviewPanel'

interface Chore {
  id: string
  title: string
  assignee?: string
  due_date?: string
  state: string
}
interface Props { onBack: () => void }

export default function ChoresPanel({ onBack }: Props) {
  const qc = useQueryClient()
  const [title, setTitle] = useState('')
  const [assignee, setAssignee] = useState('')

  const listQuery = useQuery<Chore[]>({
    queryKey: ['chores'],
    queryFn: async () => (await chores.list()).data as Chore[],
  })
  const addMutation = useMutation({
    mutationFn: async () => { await chores.create({ title: title.trim(), assignee: assignee.trim() || undefined }) },
    onSuccess: async () => { setTitle(''); setAssignee(''); await qc.invalidateQueries({ queryKey: ['chores'] }) },
  })
  const toggleMutation = useMutation({
    mutationFn: async (id: string) => { await chores.toggle(id) },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['chores'] }) },
  })

  const rows = listQuery.data ?? []
  const todo = rows.filter((c) => c.state !== 'done')
  const done = rows.filter((c) => c.state === 'done')

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title="家务" subtitle={`待完成 ${todo.length} · 已完成 ${done.length}`} onBack={onBack} />

      <div className="ui-card p-4 space-y-3">
        <input className="ui-input" placeholder="要做什么" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="ui-input" placeholder="分派给谁（可选）" value={assignee} onChange={(e) => setAssignee(e.target.value)} />
        <button onClick={() => addMutation.mutate()} disabled={!title.trim() || addMutation.isPending} className="ui-btn-primary w-full">
          <IconPlus className="w-4 h-4 mr-1" /> 加一件家务
        </button>
      </div>

      <div className="space-y-2">
        {todo.map((c) => (
          <div key={c.id} className="ui-card-plain px-3 py-2 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="type-body text-nesio-ink truncate">{c.title}</div>
              {c.assignee && <div className="type-caption text-nesio-muted">{c.assignee}</div>}
            </div>
            <button onClick={() => toggleMutation.mutate(c.id)} className="ui-chip shrink-0">完成</button>
          </div>
        ))}
        {done.length > 0 && <div className="type-caption text-nesio-muted px-1 pt-2">已完成</div>}
        {done.map((c) => (
          <div key={c.id} className="ui-card-plain px-3 py-2 flex items-center justify-between gap-3 opacity-70">
            <div className="type-body text-nesio-muted truncate line-through">{c.title}</div>
            <button onClick={() => toggleMutation.mutate(c.id)} className="ui-chip ui-chip-active shrink-0">已完成</button>
          </div>
        ))}
        {rows.length === 0 && (
          <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">还没有家务。加一件，做完打个勾。</div>
        )}
      </div>
    </div>
  )
}
