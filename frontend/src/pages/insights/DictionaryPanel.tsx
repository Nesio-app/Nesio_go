import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { dictionary, reading } from '../../api/client'
import { IconPlus } from '../../icons'
import { PanelHeader } from './OverviewPanel'

interface Word { id: string; word: string; reading?: string; definition?: string }
interface ReadingItem { id: string; title: string; url?: string; status: string }
interface Props { onBack: () => void }

export default function DictionaryPanel({ onBack }: Props) {
  const [tab, setTab] = useState<'words' | 'reading'>('words')
  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title="词典 · 阅读" onBack={onBack} />
      <div className="flex gap-2">
        <button onClick={() => setTab('words')} className={`ui-chip flex-1 justify-center ${tab === 'words' ? 'ui-chip-active' : ''}`}>生词本</button>
        <button onClick={() => setTab('reading')} className={`ui-chip flex-1 justify-center ${tab === 'reading' ? 'ui-chip-active' : ''}`}>稍后读</button>
      </div>
      {tab === 'words' ? <WordsTab /> : <ReadingTab />}
    </div>
  )
}

function WordsTab() {
  const qc = useQueryClient()
  const [word, setWord] = useState('')
  const [definition, setDefinition] = useState('')
  const listQuery = useQuery<Word[]>({ queryKey: ['dict-words'], queryFn: async () => (await dictionary.words()).data as Word[] })
  const addMutation = useMutation({
    mutationFn: async () => { await dictionary.createWord({ word: word.trim(), definition: definition.trim() || undefined }) },
    onSuccess: async () => { setWord(''); setDefinition(''); await qc.invalidateQueries({ queryKey: ['dict-words'] }) },
  })
  const rows = listQuery.data ?? []
  return (
    <>
      <div className="ui-card p-4 space-y-3">
        <input className="ui-input" placeholder="词" value={word} onChange={(e) => setWord(e.target.value)} />
        <input className="ui-input" placeholder="释义" value={definition} onChange={(e) => setDefinition(e.target.value)} />
        <button onClick={() => addMutation.mutate()} disabled={!word.trim() || addMutation.isPending} className="ui-btn-primary w-full">
          <IconPlus className="w-4 h-4 mr-1" /> 收进生词本
        </button>
      </div>
      <div className="space-y-2">
        {rows.map((w) => (
          <div key={w.id} className="ui-card-plain px-3 py-2">
            <div className="type-body text-nesio-ink">{w.word}</div>
            {w.definition && <div className="type-caption text-nesio-muted">{w.definition}</div>}
          </div>
        ))}
        {rows.length === 0 && <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">生词本是空的。遇到不认识的词，收一个。</div>}
      </div>
    </>
  )
}

function ReadingTab() {
  const qc = useQueryClient()
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const listQuery = useQuery<ReadingItem[]>({ queryKey: ['reading'], queryFn: async () => (await reading.items()).data as ReadingItem[] })
  const addMutation = useMutation({
    mutationFn: async () => { await reading.createItem({ title: title.trim(), url: url.trim() || undefined }) },
    onSuccess: async () => { setTitle(''); setUrl(''); await qc.invalidateQueries({ queryKey: ['reading'] }) },
  })
  const toggleMutation = useMutation({
    mutationFn: async (id: string) => { await reading.toggle(id) },
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['reading'] }) },
  })
  const rows = listQuery.data ?? []
  return (
    <>
      <div className="ui-card p-4 space-y-3">
        <input className="ui-input" placeholder="标题" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input className="ui-input" placeholder="链接（可选）" value={url} onChange={(e) => setUrl(e.target.value)} />
        <button onClick={() => addMutation.mutate()} disabled={!title.trim() || addMutation.isPending} className="ui-btn-primary w-full">
          <IconPlus className="w-4 h-4 mr-1" /> 加入稍后读
        </button>
      </div>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="ui-card-plain px-3 py-2 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className={`type-body truncate ${r.status === 'read' ? 'text-nesio-muted' : 'text-nesio-ink'}`}>{r.title}</div>
              {r.url && <div className="type-caption text-nesio-muted truncate">{r.url}</div>}
            </div>
            <button onClick={() => toggleMutation.mutate(r.id)} className={`ui-chip shrink-0 ${r.status === 'read' ? 'ui-chip-active' : ''}`}>
              {r.status === 'read' ? '已读' : '读完了'}
            </button>
          </div>
        ))}
        {rows.length === 0 && <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">没有稍后读。存一篇想读的。</div>}
      </div>
    </>
  )
}
