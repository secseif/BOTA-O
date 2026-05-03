'use client'

import { useState, useEffect, useCallback, useRef } from 'react'

// ─── Types ────────────────────────────────────────────────────────────────────

type EntityType = 'actionPlan' | 'routine' | 'routineExecution' | 'member'
type ActionType = 'create' | 'update' | 'delete'
type SyncStatus = 'online' | 'offline' | 'syncing' | 'error'

interface SyncItem {
  id:        string
  action:    ActionType
  entity:    EntityType
  data:      unknown
  timestamp: number
  retries:   number
}

interface SyncResult {
  synced:  number
  failed:  number
  pending: number
}

export interface OfflineSyncState {
  status:       SyncStatus
  pendingCount: number
  lastSyncedAt: Date | null
  lastError:    string | null
}

export interface OfflineSyncActions {
  addToQueue:     (item: Omit<SyncItem, 'id' | 'timestamp' | 'retries'>) => SyncItem
  processQueue:   (handlers: SyncHandlers) => Promise<SyncResult>
  clearQueue:     () => void
  retryFailed:    (handlers: SyncHandlers) => Promise<SyncResult>
}

export type SyncHandlers = Partial<Record<ActionType, (data: unknown) => Promise<unknown>>>

// ─── Constants ────────────────────────────────────────────────────────────────

const STORAGE_KEY    = 'offlinesync:queue'
const MAX_RETRIES    = 3
const RETRY_DELAY_MS = 2_000

// ─── Helpers ─────────────────────────────────────────────────────────────────

function readQueue(): SyncItem[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
  } catch {
    return []
  }
}

function writeQueue(queue: SyncItem[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(queue))
}

function generateId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useOfflineSync(
  onSyncComplete?: (result: SyncResult) => void
): OfflineSyncState & OfflineSyncActions {

  const [status, setStatus]           = useState<SyncStatus>('online')
  const [pendingCount, setPendingCount] = useState(0)
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null)
  const [lastError, setLastError]       = useState<string | null>(null)

  const onSyncCompleteRef = useRef(onSyncComplete)
  useEffect(() => {
    onSyncCompleteRef.current = onSyncComplete
  }, [onSyncComplete])

  // ── Sync pending count from storage ────────────────────────────────────────
  const refreshCount = useCallback(() => {
    setPendingCount(readQueue().length)
  }, [])

  // ── Online / offline detection ──────────────────────────────────────────────
  useEffect(() => {
    setStatus(navigator.onLine ? 'online' : 'offline')
    refreshCount()

    const handleOnline  = () => { setStatus('online');  setLastError(null) }
    const handleOffline = () => { setStatus('offline') }

    window.addEventListener('online',  handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online',  handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [refreshCount])

  // ── Add item to queue ───────────────────────────────────────────────────────
  const addToQueue = useCallback(
    (item: Omit<SyncItem, 'id' | 'timestamp' | 'retries'>): SyncItem => {
      const newItem: SyncItem = {
        ...item,
        id:        generateId(),
        timestamp: Date.now(),
        retries:   0,
      }
      const queue = readQueue()
      writeQueue([...queue, newItem])
      refreshCount()
      return newItem
    },
    [refreshCount]
  )

  // ── Core sync logic ─────────────────────────────────────────────────────────
  const runSync = useCallback(
    async (handlers: SyncHandlers, onlyFailed = false): Promise<SyncResult> => {
      if (!navigator.onLine) return { synced: 0, failed: 0, pending: readQueue().length }

      setStatus('syncing')
      setLastError(null)

      const queue  = readQueue()
      const toSync = onlyFailed
        ? queue.filter(i => i.retries >= MAX_RETRIES)
        : queue

      if (toSync.length === 0) {
        setStatus('online')
        return { synced: 0, failed: 0, pending: queue.length }
      }

      const failed:  SyncItem[] = []
      const skipped: SyncItem[] = queue.filter(i => !toSync.includes(i))
      let synced = 0

      for (const item of toSync) {
        const handler = handlers[item.action]

        if (!handler) {
          // No handler registered — keep item, don't count as failure
          skipped.push(item)
          continue
        }

        try {
          await handler(item.data)
          synced++
        } catch (err) {
          const updatedItem: SyncItem = { ...item, retries: item.retries + 1 }

          if (updatedItem.retries < MAX_RETRIES) {
            await sleep(RETRY_DELAY_MS)
            failed.push(updatedItem)
          } else {
            // Exhausted retries — keep in queue marked
            failed.push(updatedItem)
            console.error(`[OfflineSync] Item ${item.id} exhausted retries:`, err)
          }
        }
      }

      const remaining = [...skipped, ...failed]
      writeQueue(remaining)
      setPendingCount(remaining.length)

      const result: SyncResult = {
        synced,
        failed:  failed.length,
        pending: remaining.length,
      }

      if (remaining.length === 0) {
        setStatus('online')
        setLastSyncedAt(new Date())
        onSyncCompleteRef.current?.(result)
      } else if (failed.length > 0) {
        setStatus('error')
        setLastError(`${failed.length} item(s) não puderam ser sincronizados.`)
      } else {
        setStatus('online')
      }

      return result
    },
    []
  )

  // ── Public process / retry ──────────────────────────────────────────────────
  const processQueue = useCallback(
    (handlers: SyncHandlers) => runSync(handlers, false),
    [runSync]
  )

  const retryFailed = useCallback(
    (handlers: SyncHandlers) => runSync(handlers, true),
    [runSync]
  )

  // ── Auto-sync when coming back online ──────────────────────────────────────
  useEffect(() => {
    if (status === 'online' && pendingCount > 0) {
      // Signal only — caller must call processQueue with their handlers.
      // Avoids coupling the hook to specific business logic.
      console.info(`[OfflineSync] Back online — ${pendingCount} item(s) pending. Call processQueue() to sync.`)
    }
  }, [status, pendingCount])

  // ── Clear queue (e.g., after logout) ───────────────────────────────────────
  const clearQueue = useCallback(() => {
    writeQueue([])
    setPendingCount(0)
  }, [])

  return {
    // state
    status,
    pendingCount,
    lastSyncedAt,
    lastError,
    // actions
    addToQueue,
    processQueue,
    retryFailed,
    clearQueue,
  }
}
