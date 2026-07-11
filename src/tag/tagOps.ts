// Tag 改寫純函式(2026-05-10)
// 為什麼跟 src/card/tags.ts 分檔:
// tags.ts 是「讀」(extractTags),這裡是「寫」— 兩種職責分開比較清楚
//
// 共用同一條 boundary regex,確保抓到的範圍跟 extractTags 一致,
// 不會出現「列表上看到 #foo,改名後找不到」的鬼故事

import { extractTags } from '../card/tags'

// 跟 extractTags 的字元集一致:CJK / 拉丁 / 數字 / _ / -
const TAG_CHAR = '\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}A-Za-z0-9_-'

// boundary:前面不可以是 word char / # / -(避免吃到 ##tag、abc#tag)
// 後面用 lookahead 確保 tag 結束處不再是 tag char
function buildTagRegex(tag: string): RegExp {
  // tag 內容裡的 - 在 character class 中無害,但保險起見 escape
  const esc = tag.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')
  return new RegExp(`(^|[^\\w#-])#${esc}(?![${TAG_CHAR}])`, 'gu')
}

// 驗證新 tag 名是否合法
// 規則跟 extractTags 對齊:1+ 個合法字元(CJK / 拉丁 / 數字 / _ / -)
// 2026-07-06:多米要求「123」這類純數字也能當標籤,拿掉全數字擋阻
// (代價:內文若出現 #1、#2 也會被當 tag,見 tags.ts 的對應說明)
const TAG_VALID = new RegExp(`^[${TAG_CHAR}]+$`, 'u')
export function isValidTag(tag: string): boolean {
  if (!tag) return false
  if (!TAG_VALID.test(tag)) return false
  return true
}

// 改名:每個 #oldTag → #newTag,維持前置字元
export function renameTagInMd(md: string, oldTag: string, newTag: string): string {
  if (oldTag === newTag) return md
  if (!isValidTag(newTag)) return md
  const re = buildTagRegex(oldTag)
  return md.replace(re, (_m, before: string) => `${before}#${newTag}`)
}

// M15:偵測(extractTags)有 stripFencedCode / stripInlineNoise 保護,剝除必須對稱 —
// 否則 code fence 裡的 `#api`、連結 `https://x.com/#api` 的 fragment 會被連坐刪掉。
// 回傳「不可剝除」的 [start, end) 字元區間:fence code(含 fence 行)、行內 code、
// [text](url) 的 url 部分(text 部分照剝)。
function protectedRanges(md: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  // fence code block:逐行掃,累計字元 offset(對齊 tags.ts stripFencedCode 的判定)
  let offset = 0
  let fenceStart = -1
  for (const line of md.split('\n')) {
    if (/^\s*```/.test(line)) {
      if (fenceStart < 0) fenceStart = offset
      else {
        ranges.push([fenceStart, offset + line.length])
        fenceStart = -1
      }
    }
    offset += line.length + 1
  }
  // 沒關欄:保護到結尾(parser 也是把剩餘內容全吞進 code block)
  if (fenceStart >= 0) ranges.push([fenceStart, md.length])
  // 行內 `code`(對齊 stripInlineNoise:單一對 backtick)
  let m: RegExpExecArray | null
  const inlineCode = /`[^`\n]*`/g
  while ((m = inlineCode.exec(md)) !== null) ranges.push([m.index, m.index + m[0].length])
  // [text](url) 的 url 部分
  const mdLink = /\[([^\]\n]+)\]\([^)\n]*\)/g
  while ((m = mdLink.exec(md)) !== null) {
    const urlStart = m.index + 1 + m[1].length // `]` 的位置,從這裡到 `)` 都不動
    ranges.push([urlStart, m.index + m[0].length])
  }
  return ranges
}

// 刪除:#tag 整段抹掉
// 為什麼吃掉後面一個空白:#foo 後面通常有空白,不吃會留兩個連空白
// 但若 #foo 在行末或後面是換行,就不動
export function removeTagFromMd(md: string, tag: string): string {
  // 每次呼叫重算保護區:consumeInlineTags 逐 tag 剝除,前一輪剝完 offset 會位移,
  // 快取一份原始 md 的區間反而會錯位。md 是卡片大小,重算成本可忽略
  const protect = protectedRanges(md)
  const re = new RegExp(
    `(^|[^\\w#-])#${tag.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}(?![${TAG_CHAR}])[ \\t]?`,
    'gu',
  )
  return md.replace(re, (m, before: string, offset: number) => {
    const tagPos = offset + before.length // `#` 的位置
    for (const [s, e] of protect) {
      if (tagPos >= s && tagPos < e) return m // 落在保護區:原樣保留
    }
    return before
  })
}

// 2026-07-06:tag 改存在卡片 metadata,不再留在內文。
// 這支把 md 裡的 inline #tag 抽出來(用跟顯示一致的規則:數字要註冊過)、
// 並從 md 剝掉,回傳乾淨的 md + 抽到的 tag 陣列。存檔與載入遷移共用。
export function consumeInlineTags(md: string): { md: string; tags: string[] } {
  const tags = extractTags(md)
  if (tags.length === 0) return { md, tags }
  let out = md
  for (const t of tags) out = removeTagFromMd(out, t)
  // 收尾:剝完 tag 後行尾可能留下多餘空白 / 整行變空
  out = out.replace(/[ \t]+$/gm, '')
  return { md: out, tags }
}
