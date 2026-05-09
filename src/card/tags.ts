// Tag 抽取(階段 6 chunk A4)
// 規則:`#` 後面接「中日韓字 / 拉丁字母 / 數字 / _ / -」一個以上,例如 #深度工作、#GTD-2
// 為什麼要排除 fence code block?程式碼裡的 #include / # comment 不是 tag,
// 強行抓會讓使用者貼一段 C / Bash 進來瞬間爆出十個假 tag。

const TAG_RE = /(?:^|[^\w#-])#([\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}A-Za-z0-9_-]+)/gu

// 簡易 LRU(50 筆)— md 內容沒變就直接拿快取結果
const CACHE_MAX = 50
const cache = new Map<string, string[]>()

function lruGet(key: string): string[] | undefined {
  const v = cache.get(key)
  if (v === undefined) return undefined
  // 訪問後重塞到尾端,維持 recency 順序
  cache.delete(key)
  cache.set(key, v)
  return v
}

function lruSet(key: string, value: string[]): void {
  if (cache.has(key)) cache.delete(key)
  cache.set(key, value)
  if (cache.size > CACHE_MAX) {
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

export function extractTags(md: string): string[] {
  const cached = lruGet(md)
  if (cached) return cached
  const cleaned = stripInlineNoise(stripFencedCode(md))
  const seen = new Set<string>()
  const result: string[] = []
  let m: RegExpExecArray | null
  TAG_RE.lastIndex = 0
  while ((m = TAG_RE.exec(cleaned)) !== null) {
    const tag = m[1]
    if (!tag) continue
    // 全數字不算 tag(避免抓到 #1、#2 章節編號)
    if (/^\d+$/.test(tag)) continue
    if (seen.has(tag)) continue
    seen.add(tag)
    result.push(tag)
  }
  lruSet(md, result)
  return result
}
