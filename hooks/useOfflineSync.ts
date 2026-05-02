'use client'

import { useState, useEffect, useCallback } from 'react'

interface SyncItem {
  id: string
  action: 'create' | 'update' | 'delete'
  entity: 'actionPlan' | 'routine'
  data: any
  timestamp: number
}

export function useOfflineSync(onSyncSuccess?: () => void) {
  const [isOnline, setIsOnline] = useState(true)
  const [pendingCount, setPendingCount] = useState(0)

  // Atualiza status de conexão
  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    setIsOnline(navigator.onLine)
    updatePendingCount()

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const updatePendingCount = () => {
    const queue = JSON.parse(localStorage.getItem('offline_sync_queue') || '[]')
    setPendingCount(queue.length)
  }

  // Adiciona item à fila
  const addToQueue = useCallback((item: Omit<SyncItem, 'id' | 'timestamp'>) => {
    const queue = JSON.parse(localStorage.getItem('offline_sync_queue') || '[]')
    const newItem: SyncItem = {
      ...item,
      id: Math.random().toString(36).substr(2, 9),
      timestamp: Date.now()
    }
    queue.push(newItem)
    localStorage.setItem('offline_sync_queue', JSON.stringify(queue))
    updatePendingCount()
    return newItem
  }, [])

  // Processa a fila quando volta online
  const processQueue = useCallback(async (syncHandlers: Record<string, (data: any) => Promise<any>>) => {
    if (!navigator.onLine) return

    const queue: SyncItem[] = JSON.parse(localStorage.getItem('offline_sync_queue') || '[]')
    if (queue.length === 0) return

    console.log(`🔄 Sincronizando ${queue.length} itens pendentes...`)
    
    const remainingQueue: SyncItem[] = []

    for (const item of queue) {
      try {
        const handler = syncHandlers[item.action]
        if (handler) {
          await handler(item.data)
        }
      } catch (error) {
        console.error(`❌ Erro ao sincronizar item ${item.id}:`, error)
        remainingQueue.push(item) // Mantém na fila se falhar
      }
    }

    localStorage.setItem('offline_sync_queue', JSON.stringify(remainingQueue))
    updatePendingCount()
    
    if (remainingQueue.length === 0 && onSyncSuccess) {
      onSyncSuccess()
    }
  }, [onSyncSuccess])

  // Monitora volta da internet para processar
  useEffect(() => {
    if (isOnline && pendingCount > 0) {
      // O processamento real deve ser chamado pelo componente que tem os handlers
    }
  }, [isOnline, pendingCount])

  return { isOnline, pendingCount, addToQueue, processQueue, updatePendingCount }
}
