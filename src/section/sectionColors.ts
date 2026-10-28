// Section 色票的唯一來源:SectionEditor / SectionContextMenu / createSection 共用。
// 從 SectionEditor.tsx 拆出來:元件檔只留元件,fast refresh 才不會整頁 reload
export const SECTION_COLORS = [
  '#8b5a71', // 藕荷(預設;2026-10-29 前是墨綠 #1f8a5b,舊 section 存的色碼不受影響)
  '#3aa6ff', // 藍
  '#f5a623', // 橙
  '#e25563', // 紅
  '#5b5b6b', // 灰
] as const
