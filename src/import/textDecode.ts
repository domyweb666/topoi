// 匯入檔案的編碼偵測 + 亂碼修復。
// Cardbox 純前端無後端,直接用瀏覽器內建 TextDecoder(Chromium / Node 全 ICU 都支援 big5 / gb18030)。
//
// 為什麼要這層:舊筆記常是 Big5 / GB 編碼,用預設 UTF-8 讀會整篇亂碼。
// 先試嚴格 UTF-8,失敗才退 Big5 / GB18030,並用「可讀 CJK 多、控制字元少」挑最像對的那個。
//
// 字元範圍全用 charCodeAt 數值比對(不寫任何字面控制/高位字元或難讀的 regex 字元類)。

const REPLACEMENT_CP = 0xfffd

// CJK 統一(4e00-9fff)+ 擴充 A(3400-4dbf)+ 相容(f900-faff)+ 假名(3040-30ff)
function isCJK(cp: number): boolean {
  return (
    (cp >= 0x3040 && cp <= 0x30ff) ||
    (cp >= 0x3400 && cp <= 0x9fff) ||
    (cp >= 0xf900 && cp <= 0xfaff)
  )
}

// C0 控制字元(排除 \t=09 \n=0a \r=0d):解錯編碼常噴一堆這種
function isCtrl(cp: number): boolean {
  return (cp >= 0x00 && cp <= 0x08) || (cp >= 0x0e && cp <= 0x1f)
}

// 打分:可讀中日韓字加分,亂碼記號 / 控制字元扣分。分數高 = 比較像正確編碼。
function score(s: string): number {
  let cjk = 0
  let bad = 0
  for (let i = 0; i < s.length; i++) {
    const cp = s.charCodeAt(i)
    if (isCJK(cp)) cjk++
    else if (cp === REPLACEMENT_CP || isCtrl(cp)) bad++
  }
  return cjk - bad * 5
}

// UTF-8 被當 latin-1 誤解的雙重編碼訊號:一個「lead 位元組範圍」字元(c0-ef,含中文 3 位元組 lead)
// 緊接一個「續接位元組範圍」字元(80-bf)。歐語(Ã©)與中日文(你好→ä½ å¥½)都涵蓋。
function hasMojibakeSig(s: string): boolean {
  for (let i = 0; i < s.length - 1; i++) {
    const a = s.charCodeAt(i)
    const b = s.charCodeAt(i + 1)
    if (a >= 0xc0 && a <= 0xef && b >= 0x80 && b <= 0xbf) return true
  }
  return false
}

// 保守:只有出現明確亂碼序列、且修完分數變高才採用,避免誤傷正常含 é 的外文。
export function fixMojibake(text: string): string {
  if (!hasMojibakeSig(text)) return text
  try {
    const bytes = new Uint8Array(text.length)
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i)
      if (c > 0xff) return text // 有非 latin-1 字元 → 不是單純雙重編碼,放棄
      bytes[i] = c
    }
    const repaired = new TextDecoder('utf-8').decode(bytes)
    if (score(repaired) > score(text)) return repaired
  } catch {
    // ignore
  }
  return text
}

// CRLF → LF。少這步,Windows 產的檔匯入後 \r 永久落盤:同一張卡的 LF / CRLF
// 兩版內容 hash 不同 → 跨機器同步時去重失效、embedding 全量重算,
// split('\n') 取的標題 / RAG context 也帶著看不見的 \r(2026-07-17 mac 相容掃描)。
export function normalizeEol(text: string): string {
  return text.replace(/\r\n?/g, '\n')
}

// 回傳 { text, lossy }。lossy = true 代表偵測不到乾淨編碼,內容可能有損,UI 該示警。
export async function decodeFile(file: File): Promise<{ text: string; lossy: boolean }> {
  const buf = new Uint8Array(await file.arrayBuffer())
  return decodeBytes(buf)
}

export function decodeBytes(buf: Uint8Array): { text: string; lossy: boolean } {
  const r = decodeBytesRaw(buf)
  return { text: normalizeEol(r.text), lossy: r.lossy }
}

function decodeBytesRaw(buf: Uint8Array): { text: string; lossy: boolean } {
  // 1) 嚴格 UTF-8:過了就是 UTF-8(BOM 由 TextDecoder 處理)
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buf)
    return { text: fixMojibake(text), lossy: false }
  } catch {
    // 不是合法 UTF-8 → 往下試其他編碼
  }
  const candidates: { text: string; sc: number }[] = []
  for (const enc of ['big5', 'gb18030']) {
    try {
      const text = new TextDecoder(enc).decode(buf)
      candidates.push({ text, sc: score(text) })
    } catch {
      // 該編碼在此環境不支援就跳過
    }
  }
  candidates.sort((a, b) => b.sc - a.sc)
  if (candidates.length > 0 && candidates[0].sc >= 0) {
    return { text: candidates[0].text, lossy: false }
  }
  // 都不理想:能挑就挑最高分並標 lossy;真的都沒有退回 UTF-8 非嚴格
  if (candidates.length > 0) {
    return { text: candidates[0].text, lossy: true }
  }
  return { text: new TextDecoder('utf-8').decode(buf), lossy: true }
}
