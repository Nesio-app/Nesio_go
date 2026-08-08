import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  IconSearch, IconUser, IconFileText, IconCalendar, IconArrowLeft
} from '../icons'
import { assets, memories, relations as relationsApi, search } from '../api/client'

interface Props {
  onBack: () => void
  initialDomainHint?: string | null
  onAsk?: (prompt: string) => void
}

interface MemoryItem {
  id: string
  type: string
  domain?: string
  title: string
  body?: string
  tags?: string[] | null
  created_at: string
}

interface RelationRow {
  id: string
  from_node: string
  to_node: string
  from_title: string
  to_title: string
  relation: string
}

interface NodeAsset {
  id: string
  filename: string
  content_type: string
  byte_size: number
  url: string
}

function sanitizeBodyForDisplay(body?: string): string {
  if (!body) {
    return ''
  }
  if (/AI not configured\. Add GEMINI_API_KEY/i.test(body)) {
    return ''
  }
  return body
}

function extractKeywords(item: MemoryItem): string[] {
  const tags = Array.isArray(item.tags) ? item.tags : []
  const text = `${item.title} ${sanitizeBodyForDisplay(item.body)} ${item.domain ?? ''} ${tags.join(' ')}`
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2)
  return Array.from(new Set(tokens)).slice(0, 32)
}

function buildAskPrompt(item: MemoryItem): string {
  const body = sanitizeBodyForDisplay(item.body).trim()
  const preview = body ? `\n补充内容：${body.slice(0, 240)}` : ''
  return `帮我基于这条记忆做整理和下一步建议：\n标题：${item.title}${preview}`
}

function isMemoryType(type: string): boolean {
  return type === 'memory' || type === 'mind'
}

function memoryTypeLabel(type: string): string {
  if (type === 'task') {
    return '任务'
  }
  if (isMemoryType(type)) {
    return '记忆'
  }
  return type
}

export default function MemoryPage({ onBack, initialDomainHint, onAsk }: Props) {
  const queryClient = useQueryClient()
  const [activeTag, setActiveTag] = useState('全部')
  const [query, setQuery] = useState('')
  const [activeDomain, setActiveDomain] = useState<string>('')
  const [selectedItem, setSelectedItem] = useState<MemoryItem | null>(null)
  const [readerItem, setReaderItem] = useState<MemoryItem | null>(null)
  const [relationTargetID, setRelationTargetID] = useState('')
  const [assetError, setAssetError] = useState('')

  useEffect(() => {
    setActiveDomain(initialDomainHint ?? '')
  }, [initialDomainHint])
  const { data } = useQuery({
    queryKey: ['memories', activeDomain],
    queryFn: async () => {
      const response = await memories.list({ domain: activeDomain || undefined })
      const rows = (response.data ?? []) as MemoryItem[]
      return rows.map((item) => ({
        ...item,
        tags: Array.isArray(item.tags) ? item.tags : [],
      }))
    },
  })
  const normalizedQuery = query.trim()
  const globalSearchQuery = useQuery({
    queryKey: ['memory-global-search', normalizedQuery],
    enabled: normalizedQuery.length >= 2 && !activeDomain,
    queryFn: async () => {
      const response = await search.query(normalizedQuery, 30)
      return (response.data as MemoryItem[]).map((item) => ({
        ...item,
        tags: Array.isArray(item.tags) ? item.tags : [],
      }))
    },
  })
  const relationQuery = useQuery({
    queryKey: ['relations', selectedItem?.id],
    enabled: Boolean(selectedItem?.id),
    queryFn: async () => {
      const response = await relationsApi.list(selectedItem?.id)
      return response.data as RelationRow[]
    },
  })
  const selectedAssetsQuery = useQuery({
    queryKey: ['node-assets', selectedItem?.id],
    enabled: Boolean(selectedItem?.id),
    queryFn: async () => (await assets.listForNode(selectedItem!.id)).data as NodeAsset[],
  })

  const allItems = data ?? []
  const allDomainOptions = Array.from(new Set((data ?? []).map((item) => item.domain).filter((domain): domain is string => Boolean(domain && domain.trim()))))
    .sort((a, b) => a.localeCompare(b, 'zh-CN'))
  const domainOptions = activeDomain && !allDomainOptions.includes(activeDomain)
    ? [activeDomain, ...allDomainOptions]
    : allDomainOptions
  const categories = [
    { name: '全部', count: allItems.length },
    { name: '任务', count: allItems.filter((item) => item.type === 'task').length },
    { name: '记忆', count: allItems.filter((item) => isMemoryType(item.type)).length },
    { name: '其他', count: allItems.filter((item) => item.type !== 'task' && !isMemoryType(item.type)).length },
  ]
  const usesGlobalSearch = normalizedQuery.length >= 2 && !activeDomain
  const searchableItems = usesGlobalSearch ? (globalSearchQuery.data ?? []) : allItems
  const memoryItems = searchableItems.filter((item) => {
    const tags = Array.isArray(item.tags) ? item.tags : []
    const matchesCategory = activeTag === '全部'
      || (activeTag === '任务' && item.type === 'task')
      || (activeTag === '记忆' && isMemoryType(item.type))
      || (activeTag === '其他' && item.type !== 'task' && !isMemoryType(item.type))
    const searchText = `${item.title} ${sanitizeBodyForDisplay(item.body)} ${item.domain ?? ''} ${tags.join(' ')}`.toLowerCase()
    return matchesCategory && (!usesGlobalSearch || searchText.includes(normalizedQuery.toLowerCase()))
  })
  const selectedItemTags = Array.isArray(selectedItem?.tags) ? selectedItem.tags : []
  const relatedItems = selectedItem
    ? allItems
      .filter((item) => item.id !== selectedItem.id)
      .map((item) => {
        let score = 0
        if (selectedItem.domain && item.domain && selectedItem.domain === item.domain) {
          score += 4
        }
        const currentTags = Array.isArray(item.tags) ? item.tags : []
        const overlapTags = currentTags.filter((tag) => selectedItemTags.includes(tag)).length
        score += overlapTags * 2

        const sourceKeywords = new Set(extractKeywords(selectedItem))
        const currentKeywords = extractKeywords(item)
        const overlapKeywords = currentKeywords.filter((keyword) => sourceKeywords.has(keyword)).length
        score += overlapKeywords

        return { item, score }
      })
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((row) => row.item)
      .slice(0, 5)
    : []
  const createRelationMutation = useMutation({
    mutationFn: async () => {
      if (!selectedItem || !relationTargetID) {
        return
      }
      await relationsApi.create({
        from_node: selectedItem.id,
        to_node: relationTargetID,
        relation: 'related',
      })
    },
    onSuccess: async () => {
      setRelationTargetID('')
      await queryClient.invalidateQueries({ queryKey: ['relations', selectedItem?.id] })
    },
  })
  const removeRelationMutation = useMutation({
    mutationFn: async (relationID: string) => {
      await relationsApi.remove(relationID)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['relations', selectedItem?.id] })
    },
  })
  const relationCandidates = selectedItem
    ? allItems.filter((item) => item.id !== selectedItem.id)
    : []
  const downloadNodeAsset = async (asset: NodeAsset) => {
    setAssetError('')
    try {
      const response = await assets.download(asset.url)
      const objectURL = URL.createObjectURL(response.data)
      const link = document.createElement('a')
      link.href = objectURL
      link.download = asset.filename
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(objectURL), 0)
    } catch {
      setAssetError('暂时无法下载这个附件，请稍后重试。')
    }
  }

  return (
    <div className="relative px-5 pt-6 pb-4 space-y-5">
      {/* Header with back */}
      <div className="flex items-center gap-3">
        <button
          onClick={onBack}
          className="ui-icon-btn w-8 h-8"
        >
          <IconArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="type-h2 text-nesio-ink">搜记忆</h2>
      </div>

      {/* Search */}
      <div className="relative">
        <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-nesio-muted" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜记忆"
          className="ui-input pl-10 shadow-card"
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
        <button
          onClick={() => setActiveDomain('')}
          className={`ui-chip whitespace-nowrap transition ${activeDomain === '' ? 'ui-chip-active' : ''}`}
        >
          全部领域
        </button>
        {domainOptions.map((domain) => (
          <button
            key={domain}
            onClick={() => setActiveDomain(domain)}
            className={`ui-chip whitespace-nowrap transition ${activeDomain === domain ? 'ui-chip-active' : ''}`}
          >
            {domain}
          </button>
        ))}
      </div>

      {/* All Memories */}
      <div>
        <div className="type-title text-nesio-ink mb-3">
          {usesGlobalSearch ? `全库搜索 · ${memoryItems.length} 条` : `全部记忆映射 · ${allItems.length} 条`}
        </div>

        {/* Tags */}
        <div className="flex flex-wrap gap-2 mb-4">
          {categories.map((t) => (
            <button
              key={t.name}
              onClick={() => setActiveTag(t.name)}
              className={`ui-chip transition ${
                activeTag === t.name
                  ? 'ui-chip-active'
                  : ''
              }`}
            >
              {t.name === '任务' && <IconCalendar className="w-3.5 h-3.5" />}
              {t.name === '记忆' && <IconFileText className="w-3.5 h-3.5" />}
              {t.name === '其他' && <IconUser className="w-3.5 h-3.5" />}
              <span>{t.name}</span>
              {t.count > 0 && (
                <span className={`type-caption px-1.5 py-0.5 rounded-full ${activeTag === t.name ? 'bg-white/20' : 'bg-nesio-bg'}`}>
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Memory cards */}
        <div className="space-y-3">
          {memoryItems.slice(0, 8).map((item) => {
            const tags = Array.isArray(item.tags) ? item.tags : []
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedItem(item)}
                className="ui-card-plain p-4 w-full text-left active:scale-[0.99] transition"
              >
              <div className="flex items-start justify-between gap-3">
                <div className="type-body font-medium text-nesio-ink">{item.title}</div>
                <span className="shrink-0 rounded-full bg-nesio-accentSoft px-2 py-1 type-caption text-nesio-accent">
                  {memoryTypeLabel(item.type)}
                </span>
              </div>
              {sanitizeBodyForDisplay(item.body) && <div className="type-body text-nesio-muted mt-1">{sanitizeBodyForDisplay(item.body)}</div>}
              {(item.domain || tags.length > 0) && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {item.domain && (
                    <span className="px-2 py-1 rounded-full bg-nesio-bg type-caption text-nesio-muted">
                      {item.domain}
                    </span>
                  )}
                  {tags.map((tag) => (
                    <span key={tag} className="px-2 py-1 rounded-full bg-nesio-bg type-caption text-nesio-muted">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              </button>
            )
          })}
          {memoryItems.length === 0 && (
            <div className="type-body text-nesio-muted">
              {globalSearchQuery.isLoading
                ? '正在搜索已保存内容…'
                : activeDomain
                  ? `当前领域「${activeDomain}」下还没有云端记忆映射。`
                  : usesGlobalSearch
                    ? '没有找到匹配的已保存内容。'
                    : '当前筛选下还没有云端记忆映射。'}
            </div>
          )}
        </div>
      </div>

      {selectedItem && (
        <>
          <button
            type="button"
            aria-label="关闭记忆详情"
            onClick={() => setSelectedItem(null)}
            className="fixed inset-0 z-30 bg-black/35"
          />
          <section className="fixed inset-x-0 bottom-0 z-40 max-h-[84vh] rounded-t-[28px] bg-white shadow-2xl overflow-y-auto">
            <div className="sticky top-0 z-10 bg-white rounded-t-[28px] border-b border-nesio-border">
              <div className="h-6 flex items-center justify-center">
                <span className="h-1.5 w-20 rounded-full bg-nesio-border" />
              </div>
              <div className="px-5 pb-4 flex items-center justify-between gap-4">
                <div className="type-h2 text-nesio-ink">记忆详情</div>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="w-10 h-10 rounded-2xl border border-nesio-border text-3xl leading-none text-nesio-muted"
                >
                  ×
                </button>
              </div>
            </div>

            <article className="px-5 pb-32 space-y-5">
              <div className="rounded-2xl bg-nesio-accentSoft border border-nesio-border px-4 py-3">
                <div className="type-title text-nesio-ink">
                  {memoryTypeLabel(selectedItem.type)}
                </div>
              </div>

              <div className="space-y-3">
                <h3 className="text-3xl font-semibold text-nesio-ink break-words">{selectedItem.title}</h3>
                {(selectedItem.domain || selectedItemTags.length > 0) && (
                  <div className="flex flex-wrap gap-2">
                    {selectedItem.domain && (
                      <span className="px-3 py-1.5 rounded-full bg-nesio-bg type-caption text-nesio-muted">{selectedItem.domain}</span>
                    )}
                    {selectedItemTags.map((tag) => (
                      <span key={tag} className="px-3 py-1.5 rounded-full bg-nesio-bg type-caption text-nesio-muted">{tag}</span>
                    ))}
                  </div>
                )}
              </div>

              <div className="type-body text-nesio-ink flex items-center gap-2">
                <IconCalendar className="w-5 h-5 text-nesio-muted" />
                <span>{new Date(selectedItem.created_at).toLocaleString('zh-CN', { hour12: false })}</span>
              </div>

              {sanitizeBodyForDisplay(selectedItem.body) && (
                <div className="type-body text-nesio-muted whitespace-pre-wrap break-words">{sanitizeBodyForDisplay(selectedItem.body)}</div>
              )}

              <div className="space-y-3">
                <div className="type-title text-nesio-ink">附件</div>
                {selectedAssetsQuery.isLoading && (
                  <div className="type-body text-nesio-muted">正在读取附件…</div>
                )}
                {!selectedAssetsQuery.isLoading && (selectedAssetsQuery.data ?? []).length === 0 && (
                  <div className="type-body text-nesio-muted">这条记忆还没有附件。</div>
                )}
                {(selectedAssetsQuery.data ?? []).map((asset) => (
                  <div key={asset.id} className="ui-card-plain px-4 py-3 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="type-body font-semibold text-nesio-ink truncate">{asset.filename}</div>
                      <div className="type-caption text-nesio-muted mt-1">{Math.max(1, Math.ceil(asset.byte_size / 1024))} KB</div>
                    </div>
                    <button type="button" onClick={() => void downloadNodeAsset(asset)} className="ui-btn-secondary shrink-0 px-3">
                      下载
                    </button>
                  </div>
                ))}
                {assetError && <p className="ui-state-error">{assetError}</p>}
              </div>

              <div className="space-y-3">
                <div className="type-title text-nesio-ink">已关联</div>
                {relationQuery.isLoading && (
                  <div className="type-body text-nesio-muted">正在读取关联…</div>
                )}
                {!relationQuery.isLoading && (relationQuery.data ?? []).length === 0 && (
                  <div className="type-body text-nesio-muted">还没有手动关联的记忆。</div>
                )}
                {(relationQuery.data ?? []).map((relation) => {
                  const isOutgoing = relation.from_node === selectedItem.id
                  const title = isOutgoing ? relation.to_title : relation.from_title
                  return (
                    <div key={relation.id} className="ui-card-plain px-4 py-3 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const next = allItems.find((item) => item.id === (isOutgoing ? relation.to_node : relation.from_node))
                          if (next) {
                            setSelectedItem(next)
                          }
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="type-body font-semibold text-nesio-ink truncate">{title}</div>
                        <div className="type-caption text-nesio-muted mt-1">{relation.relation}</div>
                      </button>
                      <button
                        type="button"
                        aria-label={`移除与${title}的关联`}
                        onClick={() => removeRelationMutation.mutate(relation.id)}
                        disabled={removeRelationMutation.isPending}
                        className="ui-btn-ghost shrink-0 px-3"
                      >
                        移除
                      </button>
                    </div>
                  )
                })}
                <div className="flex gap-2">
                  <select
                    value={relationTargetID}
                    onChange={(event) => setRelationTargetID(event.target.value)}
                    className="ui-input min-w-0 flex-1"
                  >
                    <option value="">关联另一条记忆…</option>
                    {relationCandidates.map((item) => (
                      <option key={item.id} value={item.id}>{item.title}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => createRelationMutation.mutate()}
                    disabled={!relationTargetID || createRelationMutation.isPending}
                    className="ui-btn-secondary shrink-0"
                  >
                    关联
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div className="type-title text-nesio-ink">相关记忆（自动关联）</div>
                {relatedItems.length === 0 && (
                  <div className="type-body text-nesio-muted">暂无自动关联记忆。</div>
                )}
                {relatedItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedItem(item)}
                    className="w-full ui-card-plain px-4 py-4 text-left active:scale-[0.99] transition"
                  >
                    <div className="type-body font-semibold text-nesio-ink truncate">{item.title}</div>
                  </button>
                ))}
              </div>
            </article>

            <div className="fixed bottom-0 inset-x-0 z-50 bg-white border-t border-nesio-border px-4 py-3">
              <div className="grid grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setReaderItem(selectedItem)}
                  className="ui-btn-primary rounded-full"
                >
                  阅读
                </button>
                <button
                  type="button"
                  onClick={() => onAsk?.(buildAskPrompt(selectedItem))}
                  className="ui-btn-secondary rounded-full"
                >
                  问念念
                </button>
                <button type="button" className="ui-btn-secondary rounded-full">编辑</button>
              </div>
            </div>
          </section>
        </>
      )}

      {readerItem && (
        <>
          <button
            type="button"
            aria-label="关闭阅读器"
            onClick={() => setReaderItem(null)}
            className="fixed inset-0 z-[60] bg-black/35"
          />
          <section className="fixed inset-0 z-[70] bg-white overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-nesio-border px-4 py-3 flex items-center justify-between">
              <div className="type-title text-nesio-ink">内置阅读器</div>
              <button
                type="button"
                onClick={() => setReaderItem(null)}
                className="ui-btn-secondary rounded-full px-4"
              >
                关闭
              </button>
            </div>
            <article className="px-5 py-6 space-y-5">
              <h3 className="text-3xl font-semibold text-nesio-ink break-words">{readerItem.title}</h3>
              <div className="type-body text-nesio-ink whitespace-pre-wrap leading-8 break-words">
                {sanitizeBodyForDisplay(readerItem.body) || '这条记忆没有正文内容。'}
              </div>
            </article>
          </section>
        </>
      )}
    </div>
  )
}
