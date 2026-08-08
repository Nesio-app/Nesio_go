type OfflineQueueEntry = {
  url: string
  method: string
  body?: string
  headers: Record<string, string>
}

type OfflineItemCaptureInput = {
  apiBaseURL: string
  file: File
  item: Record<string, unknown>
  duplicateTargetItemID?: string
}

type OfflineItemCapture = {
  id: string
  ownerID: string
  apiBaseURL: string
  file: Blob
  fileName: string
  item: Record<string, unknown>
  duplicateTargetItemID?: string
  createdAt: string
  attempts: number
  lastError?: string
}

const QUEUE_KEY = 'nesio-offline-write-queue'
const CAPTURE_DB_NAME = 'nesio-offline-capture-v1'
const CAPTURE_STORE = 'item-captures'
const CAPTURE_DB_VERSION = 1

let flushInFlight: Promise<void> | null = null
let onlineListenerInstalled = false

function readQueue(): OfflineQueueEntry[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY)
    return raw ? (JSON.parse(raw) as OfflineQueueEntry[]) : []
  } catch {
    return []
  }
}

function writeQueue(entries: OfflineQueueEntry[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(entries))
  } catch {
    // A later successful online write is still preferable to blocking capture.
  }
}

function getCurrentOwnerID(): string | null {
  const token = localStorage.getItem('token')
  const payload = token?.split('.')[1]
  if (!payload) {
    return null
  }

  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const claims = JSON.parse(atob(padded)) as { user_id?: unknown }
    return typeof claims.user_id === 'string' && claims.user_id ? claims.user_id : null
  } catch {
    return null
  }
}

function createQueueID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `capture-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function openCaptureDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable on this device.'))
      return
    }

    const request = indexedDB.open(CAPTURE_DB_NAME, CAPTURE_DB_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(CAPTURE_STORE)) {
        const store = database.createObjectStore(CAPTURE_STORE, { keyPath: 'id' })
        store.createIndex('by-owner', 'ownerID', { unique: false })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Unable to open offline capture storage.'))
  })
}

async function saveItemCapture(entry: OfflineItemCapture): Promise<void> {
  const database = await openCaptureDatabase()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(CAPTURE_STORE, 'readwrite')
    transaction.objectStore(CAPTURE_STORE).put(entry)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('Unable to save offline capture.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('Offline capture write aborted.'))
  }).finally(() => database.close())
}

async function listItemCaptures(ownerID: string): Promise<OfflineItemCapture[]> {
  const database = await openCaptureDatabase()
  return new Promise<OfflineItemCapture[]>((resolve, reject) => {
    const transaction = database.transaction(CAPTURE_STORE, 'readonly')
    const index = transaction.objectStore(CAPTURE_STORE).index('by-owner')
    const request = index.getAll(ownerID)
    request.onsuccess = () => resolve(request.result as OfflineItemCapture[])
    request.onerror = () => reject(request.error ?? new Error('Unable to read offline captures.'))
  }).finally(() => database.close())
}

async function deleteItemCapture(id: string): Promise<void> {
  const database = await openCaptureDatabase()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(CAPTURE_STORE, 'readwrite')
    transaction.objectStore(CAPTURE_STORE).delete(id)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('Unable to remove synced capture.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('Offline capture deletion aborted.'))
  }).finally(() => database.close())
}

function announceQueueUpdate() {
  window.dispatchEvent(new Event('nesio:offline-queue-updated'))
}

export function enqueueWriteRequest(entry: OfflineQueueEntry) {
  const entries = readQueue()
  entries.push(entry)
  writeQueue(entries)
  announceQueueUpdate()
}

export async function enqueueItemCapture(input: OfflineItemCaptureInput): Promise<void> {
  const ownerID = getCurrentOwnerID()
  if (!ownerID) {
    throw new Error('Sign in before storing an offline capture.')
  }

  await saveItemCapture({
    id: createQueueID(),
    ownerID,
    apiBaseURL: input.apiBaseURL.replace(/\/$/, ''),
    file: input.file,
    fileName: input.file.name || 'capture',
    item: input.item,
    duplicateTargetItemID: input.duplicateTargetItemID,
    createdAt: new Date().toISOString(),
    attempts: 0,
  })
  announceQueueUpdate()
}

export async function getPendingItemCaptureCount(): Promise<number> {
  const ownerID = getCurrentOwnerID()
  if (!ownerID) {
    return 0
  }
  try {
    return (await listItemCaptures(ownerID)).length
  } catch {
    return 0
  }
}

export async function clearOfflineDataForCurrentUser(): Promise<void> {
  writeQueue([])

  const ownerID = getCurrentOwnerID()
  if (!ownerID) {
    announceQueueUpdate()
    return
  }

  try {
    const captures = await listItemCaptures(ownerID)
    for (const capture of captures) {
      await deleteItemCapture(capture.id)
    }
  } catch {
    // The next browser cleanup can retry; never block a logout or account deletion.
  }
  announceQueueUpdate()
}

async function flushJSONWriteQueue() {
  const entries = readQueue()
  if (entries.length === 0) {
    return
  }

  const remaining: OfflineQueueEntry[] = []
  for (const entry of entries) {
    try {
      const response = await fetch(entry.url, {
        method: entry.method,
        headers: entry.headers,
        body: entry.body,
      })
      if (!response.ok) {
        remaining.push(entry)
      }
    } catch {
      remaining.push(entry)
    }
  }
  writeQueue(remaining)
}

async function syncItemCapture(entry: OfflineItemCapture, token: string): Promise<string | null> {
  const headers = { Authorization: `Bearer ${token}` }
  const fileData = new FormData()
  fileData.append('file', entry.file, entry.fileName)

  const assetResponse = await fetch(`${entry.apiBaseURL}/assets`, {
    method: 'POST',
    headers,
    body: fileData,
  })
  if (!assetResponse.ok) {
    return `asset upload failed (${assetResponse.status})`
  }

  const asset = await assetResponse.json() as { url?: unknown }
  if (typeof asset.url !== 'string' || !asset.url) {
    return 'asset upload returned no URL'
  }

  const itemResponse = await fetch(`${entry.apiBaseURL}/items/create`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...entry.item,
      primary_image_url: asset.url,
    }),
  })
  if (!itemResponse.ok) {
    return `item creation failed (${itemResponse.status})`
  }

  if (!entry.duplicateTargetItemID) {
    return null
  }
  const created = await itemResponse.json() as { id?: unknown }
  if (typeof created.id !== 'string' || !created.id) {
    return 'item creation returned no id for duplicate merge'
  }

  const mergeResponse = await fetch(`${entry.apiBaseURL}/items/${created.id}/duplicate`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ target_item_id: entry.duplicateTargetItemID, increment: 1 }),
  })
  return mergeResponse.ok ? null : `duplicate merge failed (${mergeResponse.status})`
}

async function flushItemCaptureQueue() {
  const ownerID = getCurrentOwnerID()
  const token = localStorage.getItem('token')
  if (!ownerID || !token) {
    return
  }

  const captures = await listItemCaptures(ownerID)
  captures.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  for (const capture of captures) {
    try {
      const error = await syncItemCapture(capture, token)
      if (!error) {
        await deleteItemCapture(capture.id)
        continue
      }
      await saveItemCapture({
        ...capture,
        attempts: capture.attempts + 1,
        lastError: error,
      })
    } catch {
      await saveItemCapture({
        ...capture,
        attempts: capture.attempts + 1,
        lastError: 'network error',
      })
    }
  }
  announceQueueUpdate()
}

async function flushAllQueuedRequests() {
  if (!navigator.onLine) {
    return
  }
  await flushJSONWriteQueue()
  await flushItemCaptureQueue()
}

export function flushQueuedRequests(): Promise<void> {
  if (flushInFlight) {
    return flushInFlight
  }
  flushInFlight = flushAllQueuedRequests().finally(() => {
    flushInFlight = null
  })
  return flushInFlight
}

export function setupOfflineQueueSync() {
  if (onlineListenerInstalled) {
    return
  }
  onlineListenerInstalled = true
  window.addEventListener('online', () => {
    void flushQueuedRequests()
  })
}
