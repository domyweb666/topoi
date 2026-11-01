// 失敗訊息的固定三段(2026-11-01 第三次審查第 3 條,W2-17):發生什麼、你的東西怎麼了、下一步。
// 原始錯誤字串放進括號當線索,不當主句;不出現 console、index.json 這類內部名詞
export function failMessage(action: string, reason?: string, next = '再試一次。'): string {
  return `${action}沒有完成${reason ? `(${reason})` : ''},卡片都沒有變動。${next}`
}
