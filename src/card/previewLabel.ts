// 卡片預覽標籤:md 第一個非空行,去 heading 前綴,截 20 字。
// CardRefChip(chip 顯示)與 cardRefSearch(選單清單)共用。
// 從 CardRefChip.tsx 拆出來:元件檔只留元件,fast refresh 才不會整頁 reload

const MAX_LEN = 20

export function previewLabel(md: string | undefined): string {
  if (!md) return '未知卡片'
  const firstLine = (md.split('\n').find((l) => l.trim().length > 0) ?? '').trim()
  // 去掉 markdown heading 前綴 #/##/### + 空白
  const stripped = firstLine.replace(/^#+\s*/, '')
  if (stripped.length === 0) return '空白卡片'
  if (stripped.length > MAX_LEN) return stripped.slice(0, MAX_LEN) + '…'
  return stripped
}
