import { useEffect, useRef, useState } from 'react'
import { CardView } from '../card/CardView'
import { useCardStore } from '../store/cardStore'
import { useCameraStore } from '../store/cameraStore'
import { hasFailed, hasSnapshot, onSnapshotLoaded } from './cardSnapshotCache'
import type { SnapKey } from './cardSnapshotCache'

const PARALLEL_COUNT = 2
const TIMEOUT_MS = 30000
const IDLE_DELAY_MS = 1200
const REFILL_INTERVAL_MS = 2000

function emptySlots(): (string | null)[] {
  return new Array(PARALLEL_COUNT).fill(null)
}

function emptyStartTimes(): (number | null)[] {
  return new Array(PARALLEL_COUNT).fill(null)
}

function buildSnapKey(cardId: string): SnapKey | null {
  const card = useCardStore.getState().cards.get(cardId)
  const placement = useCardStore.getState().placements.get(cardId)
  if (!card || !placement) return null
  const color = (card.metadata['color'] as string | undefined) ?? null
  return {
    cardId,
    updatedAt: card.updatedAt,
    color,
    collapsed: false,
    width: placement.width,
    height: placement.height,
  }
}

function isCardDone(cardId: string): boolean {
  const key = buildSnapKey(cardId)
  if (!key) return true
  return hasSnapshot(key) || hasFailed(key)
}

function sortByCameraDistance(ids: string[]): string[] {
  const cam = useCameraStore.getState()
  const placements = useCardStore.getState().placements
  const screenW = typeof window !== 'undefined' ? window.innerWidth : 1280
  const screenH = typeof window !== 'undefined' ? window.innerHeight : 720
  const cx = (screenW / 2 - cam.x) / cam.zoom
  const cy = (screenH / 2 - cam.y) / cam.zoom

  return ids
    .map((id) => {
      const p = placements.get(id)
      if (!p) return { id, d2: Number.POSITIVE_INFINITY }
      const dx = p.x + p.width / 2 - cx
      const dy = p.y + p.height / 2 - cy
      return { id, d2: dx * dx + dy * dy }
    })
    .sort((a, b) => a.d2 - b.d2)
    .map((x) => x.id)
}

export function SnapshotPreloader() {
  const [queue, setQueue] = useState<string[]>([])
  const [activeSlots, setActiveSlots] = useState<(string | null)[]>(emptySlots)

  const activeSlotsRef = useRef<(string | null)[]>(activeSlots)
  activeSlotsRef.current = activeSlots

  const nextIdxRef = useRef(0)
  const slotStartTimeRef = useRef<(number | null)[]>(emptyStartTimes())
  const idleRef = useRef(false)

  const clearActiveSlots = () => {
    const empty = emptySlots()
    activeSlotsRef.current = empty
    slotStartTimeRef.current = emptyStartTimes()
    setActiveSlots(empty)
  }

  useEffect(() => {
    let idleTimer: number | null = null

    const markBusy = () => {
      const shouldClear = idleRef.current || activeSlotsRef.current.some((id) => id !== null)
      idleRef.current = false
      if (shouldClear) clearActiveSlots()
      if (idleTimer !== null) window.clearTimeout(idleTimer)
      idleTimer = window.setTimeout(() => {
        idleRef.current = true
      }, IDLE_DELAY_MS)
    }

    markBusy()
    const unsubCamera = useCameraStore.subscribe(markBusy)
    const unsubCards = useCardStore.subscribe(markBusy)
    return () => {
      if (idleTimer !== null) window.clearTimeout(idleTimer)
      unsubCamera()
      unsubCards()
    }
  }, [])

  const cardsCount = useCardStore((s) => s.cards.size)
  const placementsCount = useCardStore((s) => s.placements.size)
  useEffect(() => {
    const cards = useCardStore.getState().cards
    const placements = useCardStore.getState().placements
    const need: string[] = []
    cards.forEach((_, cardId) => {
      const p = placements.get(cardId)
      if (!p || p.collapsed) return
      const key = buildSnapKey(cardId)
      if (!key) return
      if (hasSnapshot(key) || hasFailed(key)) return
      need.push(cardId)
    })
    setQueue(sortByCameraDistance(need))
    nextIdxRef.current = 0
    clearActiveSlots()
  }, [cardsCount, placementsCount])

  useEffect(() => {
    if (queue.length === 0) return
    let cancelled = false

    const refillSlots = () => {
      if (cancelled || !idleRef.current) return
      const startTimes = slotStartTimeRef.current
      const now = Date.now()
      const cur = activeSlotsRef.current
      const next: (string | null)[] = cur.slice()
      let changed = false

      for (let i = 0; i < next.length; i++) {
        const id = next[i]

        if (id === null) {
          if (nextIdxRef.current < queue.length) {
            next[i] = queue[nextIdxRef.current]
            nextIdxRef.current++
            startTimes[i] = now
            changed = true
          }
          continue
        }

        const startTime = startTimes[i] ?? now
        const expired = now - startTime > TIMEOUT_MS
        if (isCardDone(id) || expired) {
          if (expired) console.warn('[preloader] timeout for', id)
          if (nextIdxRef.current < queue.length) {
            next[i] = queue[nextIdxRef.current]
            nextIdxRef.current++
            startTimes[i] = now
          } else {
            next[i] = null
            startTimes[i] = null
          }
          changed = true
        }
      }

      if (changed) {
        activeSlotsRef.current = next
        setActiveSlots(next)
      }
    }

    const unsub = onSnapshotLoaded(refillSlots)
    const interval = window.setInterval(refillSlots, REFILL_INTERVAL_MS)
    refillSlots()

    return () => {
      cancelled = true
      unsub()
      window.clearInterval(interval)
    }
  }, [queue])

  const hasAnyActive = activeSlots.some((id) => id !== null)
  if (!hasAnyActive) return null

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        left: -100000,
        top: 0,
        pointerEvents: 'none',
      }}
    >
      {activeSlots.map((id, i) =>
        id ? <CardView key={`slot-${i}-${id}`} cardId={id} /> : null,
      )}
    </div>
  )
}
