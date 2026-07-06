// Tag 抽取(階段 6 chunk A4)
// 規則:`#` 後面接「中日韓字 / 拉丁字母 / 數字 / _ / -」一個以上,例如 #深度工作、#GTD-2
// 為什麼要排除 fence code block?程式碼裡的 #include / # comment 不是 tag,
// 強行抓會讓使用者貼一段 C / Bash 進來瞬間爆出十個假 tag。

import { useTagStore } from '../tag/tagStore'

const TAG_RE = /(?:^|[^\w#-])#([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9_-]+)/gu

// 兩層快取,各自獨立:
// - mdCache:key = 整段 md。給「只有 md、沒有卡片身分」的呼叫端(清單/側欄聚合)。
// - cardCache:key = `cardId@updatedAt`。給熱路徑(CanvasLayer 繪圖迴圈、CardView 渲染)。
//   為什麼熱路徑要用 cardId 而非 md:開 tag 篩選時,canvas 迴圈每幀對視口內每張卡呼叫;
//   用 md 當 key 要每次 hash 整段長字串,且視口卡片數 > mdCache 上限時會互相洗掉,等於沒快取。
//   cardId@updatedAt 是短而穩定的 key,內容沒變 → 命中;編輯後 updatedAt 跳動 → 自動失效重算。
const MD_CACHE_MAX = 2000
const mdCache = new Map<string, string[]>()
// 一張卡同時只有一個有效 key(當前 updatedAt),上限抓在目標規模 10000 卡之上,
// 留餘裕給編輯時短暫殘留的舊 key,實際每筆是極小的 string[],記憶體可忽略
const CARD_CACHE_MAX = 12000
const cardCache = new Map<string, string[]>()

function lruGet(cache: Map<string, string[]>, key: string): string[] | undefined {
  const v = cache.get(key)
  if (v === undefined) return undefined
  // 訪問後重塞到尾端,維持 recency 順序
  cache.delete(key)
  cache.set(key, v)
  return v
}

function lruSet(cache: Map<string, string[]>, key: string, value: string[], max: number): void {
  if (cache.has(key)) cache.delete(key)
  cache.set(key, value)
  if (cache.size > max) {
    const oldest = cache.keys().next().value
    if (oldest !== undefined) cache.delete(oldest)
  }
}

// 把 ``` ... ``` 圍住的 fence code block 整段挖掉,避免從程式碼內抓出假 tag
function stripFencedCode(md: string): string {
  // 用最簡 state machine 跨越 ``` 區塊
  const lines = md.split('\n')
  let inFence = false
  const out: string[] = []
  for (const line of lines) {
    const isFence = /^\s*```/.test(line)
    if (isFence) {
      inFence = !inFence
      out.push('') // 保留行數一致,但內容空掉
      continue
    }
    out.push(inFence ? '' : line)
  }
  return out.join('\n')
}

// 把行內 `code` 與 markdown link 的 url 部分挖掉
// 為什麼:`#include` 或 [link](http://x.com#anchor) 的 # 不是 tag,
// 留著會讓使用者貼程式碼或附連結時冒出假 chip
function stripInlineNoise(md: string): string {
  // 行內 code:單一對 backtick(GFM 多 backtick 罕見,先放過)
  let s = md.replace(/`[^`\n]*`/g, '')
  // markdown link 的 url 部分:[text](url) → 只保留 text
  s = s.replace(/\[([^\]\n]+)\]\([^)\n]*\)/g, '$1')
  return s
}

// 純解析,無快取。兩個 export 入口各自包一層快取後呼叫它。
function parseTags(md: string): string[] {
  const cleaned = stripInlineNoise(stripFencedCode(md))
  const seen = new Set<string>()
  const result: string[] = []
  let m: RegExpExecArray | null
  TAG_RE.lastIndex = 0
  while ((m = TAG_RE.exec(cleaned)) !== null) {
    const tag = m[1]
    if (!tag) continue
    // 純數字 tag(#1、#123)只認「手動建立過的」(在 tagStore 註冊過),
    // 內文裡順手寫的 #1、#2 章節編號不自動變 tag(2026-07-06 多米指定)。
    // 非數字 tag 不受影響,照抓。
    if (/^\d+$/.test(tag) && !useTagStore.getState().registeredTags.has(tag)) continue
    if (seen.has(tag)) continue
    seen.add(tag)
    result.push(tag)
  }
  return result
}

// md 為 key:給沒有卡片身分的呼叫端(清單/側欄聚合)。
export function extractTags(md: string): string[] {
  const cached = lruGet(mdCache, md)
  if (cached) return cached
  const result = parseTags(md)
  lruSet(mdCache, md, result, MD_CACHE_MAX)
  return result
}

// cardId@updatedAt 為 key:給熱路徑(canvas 繪圖迴圈、卡片渲染)。
// 同內容穩定命中、編輯後 updatedAt 跳動自動失效,且 key 短、不受 mdCache 容量互洗。
export function extractCardTags(card: { id: string; updatedAt: number; md: string }): string[] {
  const key = `${card.id}@${card.updatedAt}`
  const cached = lruGet(cardCache, key)
  if (cached) return cached
  const result = parseTags(card.md)
  lruSet(cardCache, key, result, CARD_CACHE_MAX)
  return result
}

// 抽取結果只會受「註冊過的數字 tag」影響(見 parseTags):非數字 tag 不論有沒有
// 註冊都照抓,所以註冊一般 tag 不必清快取。只有數字 tag 的註冊狀態變動才清,
// 避免每次加 tag 都全清快取、害整批卡片重算(2026-07-06 多米回報加 tag lag)。
// 單向依賴(tags → tagStore),不造成循環:tagStore 不 import 這裡。
function clearTagCaches(): void {
  mdCache.clear()
  cardCache.clear()
}
function numericRegistrationChanged(a: Set<string>, b: Set<string>): boolean {
  const isNum = (t: string) => /^\d+$/.test(t)
  for (const t of a) if (isNum(t) && !b.has(t)) return true
  for (const t of b) if (isNum(t) && !a.has(t)) return true
  return false
}
useTagStore.subscribe((state, prev) => {
  if (numericRegistrationChanged(prev.registeredTags, state.registeredTags)) clearTagCaches()
})
