// 全域 snap 排程:concurrency 1,避免 50 張卡同時 mount 時各自的
// requestIdleCallback 在 ~2 秒後一起轟炸主執行緒。
// 任務本身在 CardView 那邊管 cancelled flag;這裡只負責「一次跑一個」。

type Task = () => Promise<void> | void

const queue: Task[] = []
let running = false

export function enqueueSnap(task: Task): void {
  queue.push(task)
  pump()
}

async function pump(): Promise<void> {
  if (running) return
  running = true
  while (queue.length) {
    const t = queue.shift()!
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
  }
  running = false
}

export function clearSnapQueue(): void {
  queue.length = 0
}
