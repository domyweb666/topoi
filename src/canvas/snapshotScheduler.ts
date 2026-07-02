// 全域 snap 排程:concurrency = 2(2026-05-11 從 1 提到 2)。
// 為什麼是 2:
// - 1 太慢,5000 張預生半小時
// - 4 race CPU 反而拖累使用者互動(modern-screenshot 不算輕量)
// - 2 是甜點:速度 ~2 倍、互動感受幾乎無感
// 任務本身在 useCardSnapshot 那邊管 cancelled flag;這裡只負責「在限額內並行」。

import { useEditingStore } from '../store/editingStore'

type Task = () => Promise<void> | void

const CONCURRENCY = 2

const queue: Task[] = []
let runningCount = 0

// 使用者互動優先(2026-07-02):單張快照的 DOM→SVG→點陣化是同步大塊工作
// (實測 100~700ms),打字/拖卡時在背景 drain 會直接吃掉 frame budget。
// 編輯中、拖卡中暫停 pump,結束再繼續 —— 佇列照常累積,只是不開工。
// 用 boolean 而非計數器:呼叫端 idempotent,不怕 unmount 漏配對造成永久卡死。
let editBusy = false
let dragBusy = false

export function setSnapEditBusy(busy: boolean): void {
  editBusy = busy
  if (!busy) pump()
}

export function setSnapDragBusy(busy: boolean): void {
  dragBusy = busy
  if (!busy) pump()
}

export function enqueueSnap(task: Task): void {
  queue.push(task)
  pump()
}

function pump(): void {
  while (!editBusy && !dragBusy && runningCount < CONCURRENCY && queue.length > 0) {
    const t = queue.shift()!
    runningCount++
    void runOne(t)
  }
}

async function runOne(t: Task): Promise<void> {
  try {
    await t()
  } catch {
    // 任務自己會 console.warn,排程器吞掉錯誤繼續跑下一個
  }
  // yield 給瀏覽器:idle 可用就用 idle,沒有 idle API 退而求其次 setTimeout 0
  await new Promise<void>((resolve) => {
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback
    if (typeof ric === 'function') ric(() => resolve())
    else setTimeout(resolve, 0)
  })
  runningCount--
  pump()
}

export function clearSnapQueue(): void {
  queue.length = 0
}

// 編輯狀態直接在這裡訂閱(module 級,一次接線):有卡在編輯 → 暫停。
// 拖曳沒有全域 store,由 useCardDrag 在越過 threshold / 放開時呼叫 setSnapDragBusy。
useEditingStore.subscribe((s) => {
  setSnapEditBusy(s.editingCardId !== null)
})
