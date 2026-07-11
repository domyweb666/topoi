// 排程整檔重寫的共用工廠(2026-07-11 從 fsAdapter.ts 拆出,§2.1 400 行上限)。
// fsAdapter 的 index.json 與 embeddings.json 各持一個實例:delayMs 內合併呼叫,
// 到點才真正寫檔。
//
// mutationGen / flushedGen(audit M9):writeTextFile 的 IPC await 期間快取可能又被改
// (背景 embedding 跟 autosave 的 savePlacements 會並行),沒補寫的話
// caller 拿到 resolve 卻沒落盤,autosave 基準一推進該筆變更就永久遺失。
// 寫完發現世代落後就立刻再寫,promise 也要等追平才 resolve。
export function createScheduledWriter(delayMs: number, write: () => Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: Promise<void> | null = null
  let mutationGen = 0
  let flushedGen = 0
  async function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    do {
      const gen = mutationGen
      await write()
      flushedGen = gen
    } while (flushedGen !== mutationGen)
  }
  function schedule(): Promise<void> {
    mutationGen++
    if (pending) return pending
    pending = new Promise<void>((resolve, reject) => {
      timer = setTimeout(() => {
        flush()
          .then(() => {
            pending = null
            resolve()
          })
          .catch((err) => {
            pending = null
            reject(err)
          })
      }, delayMs)
    })
    return pending
  }
  // 等掉還在排程 / 進行中的寫入(備份、還原、關窗前要確保磁碟已是最新)
  async function flushPending(): Promise<void> {
    if (pending) await pending
  }
  return { schedule, flushPending }
}
