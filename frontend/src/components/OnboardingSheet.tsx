import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { user } from '../api/client'

interface Props {
  onComplete: () => Promise<void>
}

export default function OnboardingSheet({ onComplete }: Props) {
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const completeMutation = useMutation({
    mutationFn: async () => {
      const name = displayName.trim()
      if (!name) {
        throw new Error('请输入显示名称。')
      }
      await user.update({
        display_name: name,
        onboarding_completed: true,
      })
    },
    onSuccess: async () => {
      await onComplete()
    },
    onError: (reason) => {
      setError(reason instanceof Error ? reason.message : '暂时无法保存，请稍后重试。')
    },
  })

  return (
    <div className="fixed inset-0 z-[100] flex items-center bg-nesio-bg px-5">
      <section className="ui-card mx-auto w-full max-w-sm p-6 space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-nesio-accentSoft flex items-center justify-center">
          <div className="w-6 h-6 rounded bg-nesio-accent" />
        </div>
        <div className="space-y-2">
          <h1 className="type-h1 text-nesio-ink">你好，我是 Nesio。</h1>
          <p className="type-body text-nesio-muted">先告诉我怎么称呼你。之后想到什么，随时记下，我会替你保存和回溯。</p>
        </div>
        <label className="block">
          <span className="type-caption text-nesio-muted">显示名称</span>
          <input
            autoFocus
            maxLength={80}
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value)
              setError('')
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                completeMutation.mutate()
              }
            }}
            placeholder="例如：念念"
            className="ui-input mt-1"
          />
        </label>
        {error && <p className="ui-state-error">{error}</p>}
        <button
          type="button"
          onClick={() => completeMutation.mutate()}
          disabled={completeMutation.isPending || !displayName.trim()}
          className="ui-btn-primary w-full"
        >
          {completeMutation.isPending ? '保存中...' : '开始使用'}
        </button>
      </section>
    </div>
  )
}
