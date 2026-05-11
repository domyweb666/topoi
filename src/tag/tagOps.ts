// Tag 改寫純函式(2026-05-10)
// 為什麼跟 src/card/tags.ts 分檔:
// tags.ts 是「讀」(extractTags),這裡是「寫」— 兩種職責分開比較清楚
//
// 共用同一條 boundary regex,確保抓到的範圍跟 extractTags 一致,
// 不會出現「列表上看到 #foo,改名後找不到」的鬼故事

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
// 規則跟 extractTags 對齊:1+ 個合法字元、不可全數字
const TAG_VALID = new RegExp(`^[${TAG_CHAR}]+$`, 'u')
export function isValidTag(tag: string): boolean {
  if (!tag) return false
  if (!TAG_VALID.test(tag)) return false
  if (/^\d+$/.test(tag)) return false
  return true
}

// 改名:每個 #oldTag → #newTag,維持前置字元
export function renameTagInMd(md: string, oldTag: string, newTag: string): string {
  if (oldTag === newTag) return md
  if (!isValidTag(newTag)) return md
  const re = buildTagRegex(oldTag)
  return md.replace(re, (_m, before: string) => `${before}#${newTag}`)
}

// 刪除:#tag 整段抹掉
// 為什麼吃掉後面一個空白:#foo 後面通常有空白,不吃會留兩個連空白
// 但若 #foo 在行末或後面是換行,就不動
export function removeTagFromMd(md: string, tag: string): string {
  const re = new RegExp(
    `(^|[^\\w#-])#${tag.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}(?![${TAG_CHAR}])[ \\t]?`,
    'gu',
  )
  return md.replace(re, (_m, before: string) => before)
}
