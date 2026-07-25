// AI 供應商設定頁的共用行內樣式(2026-07-26 由 AiProviderSettings.tsx 抽出,
// 讓拆出去的 OpenAiSettingsPanel 跟主檔長得一樣)。

export const fieldStyle: React.CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '6px 8px',
  fontSize: 13,
  fontFamily: 'inherit',
  border: '1px solid #d8d8e0',
  borderRadius: 6,
}

export const testBtn: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '7px 16px',
  border: '1px solid #d8d5cc',
  borderRadius: 8,
  background: '#fff',
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 13,
}

export const disabledBtn: React.CSSProperties = { ...testBtn, opacity: 0.5, cursor: 'default' }
