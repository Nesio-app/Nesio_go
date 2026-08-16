import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { music } from '../../api/client'
import { IconMusic, IconPlus } from '../../icons'
import { PanelHeader } from './OverviewPanel'

interface Track {
  id: string
  title: string
  artist?: string
  playlist: string
}
interface Props { onBack: () => void }

export default function MusicPanel({ onBack }: Props) {
  const qc = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [playlist, setPlaylist] = useState('我喜欢的')

  const listQuery = useQuery<Track[]>({
    queryKey: ['music'],
    queryFn: async () => (await music.tracks()).data as Track[],
  })
  const addMutation = useMutation({
    mutationFn: async () => { await music.createTrack({ title: title.trim(), artist: artist.trim() || undefined, playlist: playlist.trim() || '我喜欢的' }) },
    onSuccess: async () => { setTitle(''); setArtist(''); setShowAdd(false); await qc.invalidateQueries({ queryKey: ['music'] }) },
  })

  const rows = listQuery.data ?? []
  const groups = new Map<string, Track[]>()
  rows.forEach((t) => { const arr = groups.get(t.playlist) ?? []; arr.push(t); groups.set(t.playlist, arr) })

  return (
    <div className="px-5 pt-6 pb-4 space-y-5">
      <PanelHeader title="音乐" subtitle={`${rows.length} 首 · ${groups.size} 个歌单`} onBack={onBack} />

      <button onClick={() => setShowAdd((v) => !v)} className="ui-btn-primary w-full">
        <IconPlus className="w-4 h-4 mr-1" /> 收一首
      </button>

      {showAdd && (
        <div className="ui-card p-4 space-y-3">
          <input className="ui-input" placeholder="歌名" value={title} onChange={(e) => setTitle(e.target.value)} />
          <input className="ui-input" placeholder="歌手" value={artist} onChange={(e) => setArtist(e.target.value)} />
          <input className="ui-input" placeholder="歌单" value={playlist} onChange={(e) => setPlaylist(e.target.value)} />
          <button onClick={() => addMutation.mutate()} disabled={!title.trim() || addMutation.isPending} className="ui-btn-secondary w-full">收下</button>
        </div>
      )}

      {[...groups.entries()].map(([name, tracks]) => (
        <div key={name} className="space-y-2">
          <div className="type-caption text-nesio-muted px-1">{name} · {tracks.length}</div>
          {tracks.map((t) => (
            <div key={t.id} className="ui-card-plain px-3 py-2 flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-nesio-accentSoft flex items-center justify-center shrink-0">
                <IconMusic className="w-4 h-4 text-nesio-accent" />
              </div>
              <div className="min-w-0">
                <div className="type-body text-nesio-ink truncate">{t.title}</div>
                <div className="type-caption text-nesio-muted truncate">{t.artist || '未知歌手'}</div>
              </div>
            </div>
          ))}
        </div>
      ))}
      {rows.length === 0 && !showAdd && (
        <div className="ui-card-plain px-3 py-6 text-center type-caption text-nesio-muted">还没有收藏的歌。收一首喜欢的进来。</div>
      )}
    </div>
  )
}
