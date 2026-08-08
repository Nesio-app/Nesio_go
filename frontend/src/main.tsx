import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'
import { flushQueuedRequests, setupOfflineQueueSync } from './api/offlineQueue'
import './styles/index.css'

const queryClient = new QueryClient()

if ('serviceWorker' in navigator) {
  void navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`)
    .then((registration) => {
      const activateWaitingWorker = () => {
        if (registration.waiting) {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' })
        }
      }

      registration.addEventListener('updatefound', () => {
        const installingWorker = registration.installing
        if (!installingWorker) {
          return
        }

        installingWorker.addEventListener('statechange', () => {
          if (installingWorker.state === 'installed' && navigator.serviceWorker.controller) {
            activateWaitingWorker()
          }
        })
      })

      void registration.update()
      activateWaitingWorker()
    })

  let reloadedForSwUpdate = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadedForSwUpdate) {
      return
    }
    reloadedForSwUpdate = true
    window.location.reload()
  })
}
setupOfflineQueueSync()
void flushQueuedRequests()
window.addEventListener('nesio:offline-queue-updated', () => {
  if (!navigator.onLine) {
    return
  }
  void Promise.all([
    queryClient.invalidateQueries({ queryKey: ['items'] }),
    queryClient.invalidateQueries({ queryKey: ['items-expiring'] }),
    queryClient.invalidateQueries({ queryKey: ['items-documents'] }),
    queryClient.invalidateQueries({ queryKey: ['today-cards'] }),
    queryClient.invalidateQueries({ queryKey: ['memories'] }),
  ])
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>,
)
