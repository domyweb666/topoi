// 全域 snap 排程:concurrency = 2(2026-05-11 從 1 提到 2)。
// 為什麼是 2:
// - 1 太慢,5000 張預生半小時
// - 4 race CPU 反而拖累使用者互動(modern-screenshot 不算輕量)
// - 2 是甜點:速度 ~2 倍、互動感受幾乎無感
// 任務本身在 useCardSnapshot 那邊管 cancelled flag;這裡只負責「在限額內並行」。

type Task = () => Promise<void> | void

const CONCURRENCY = 2

const queue: Task[] = []
let runningCount = 0

export function enqueueSnap(task: Task): void {
  queue.push(task)
  pump()
}

function pump(): void {
  while (runningCount < CONCURRENCY && queue.length > 0) {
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
