import type { Card, CardPlacement } from '../store/cardStore'
import type { Link } from '../link/linkStore'

const SAMPLE_TITLES = [
  '第一性原理',
  '複利效應',
  '慢思考 vs 快思考',
  '心流',
  '輸入決定輸出',
  '寫作即思考',
  '反脆弱',
  '安全邊際',
  '好奇心驅動',
  '邊界條件',
  '逆向工程',
  '減法設計',
]

// 壓測卡片內文池。每段含標題 + 段落 + bullet/quote,模擬真實卡片重量。
// 每張卡輪流挑一段(i % SAMPLE_BODIES.length),避免 markdown parser 快取作弊。
const SAMPLE_BODIES = [
  `把問題拆到不能再拆,只剩下物理定律和最基本的事實。\n\n大多數人推理時是用「類比」:別人怎麼做,我就怎麼做。這在熟悉的領域有效率,但在陌生領域會把你帶到平庸的答案。\n\n- 馬斯克造火箭時問的是「火箭的原料成本是多少」,而不是「現有火箭多少錢」\n- 這個問句把答案從幾千萬美元降到幾十萬美元\n\n> 推理要從**第一性原理**出發,不是從類比出發。`,
  `**慢就是快。**\n\n複利的關鍵不在於每天的回報多大,而在於連續性不被打斷。中斷一年,接下來要花三年才能補回來。\n\n1. 找一件你願意做 10 年的事\n2. 把它做到每天可重複\n3. 不要為了短期收益跳船\n\n大多數人高估自己一年能做的,低估自己十年能做的。`,
  `# 心流發生的條件\n\n心流不是隨時可以進入的狀態,需要三個條件同時成立:\n\n- 任務難度略高於當前能力(挑戰)\n- 即時回饋(知道做對做錯)\n- 明確目標(知道下一步是什麼)\n\n寫作時最容易進心流,因為文字本身就是即時回饋——句子順不順、邏輯通不通,讀一遍就知道。`,
  `## 反脆弱\n\nTaleb 提出的概念:有些系統在受到壓力時不只是「不會崩潰」,反而會**變得更強**。\n\n例子:\n\n- 肌肉:撕裂後重建會更壯\n- 免疫系統:接觸病原體後產生抗體\n- 創業家:被市場打臉後修正模型\n\n相反,**脆弱**的系統(玻璃、計畫經濟、過度優化的供應鏈)在壓力下會放大損失。`,
  `**寫作即思考。**\n\n如果你寫不出來,通常不是表達能力差,是你根本沒想清楚。\n\n寫作強迫你把模糊的直覺翻成句子,翻譯過程中會發現:\n\n- 哪些前提其實沒成立\n- 哪些步驟跳了邏輯\n- 哪些詞自己也說不清楚意思\n\n所以盧曼一輩子寫了 9 萬張卡片,不是為了「保存資訊」,是為了**強迫自己想清楚**。`,
  `# 安全邊際\n\nGraham 投資哲學的核心:估算內在價值之後,**再打七折買入**。\n\n為什麼?\n\n1. 你的估算本身可能錯\n2. 未來有黑天鵝\n3. 七折給你犯錯的空間\n\n這個概念不只用於投資。寫程式時預留 buffer、規劃時間時加 30% 緩衝、做承諾時報多一點交期,都是同一件事。`,
  `## 邊界條件\n\n判斷一個方案好不好,不要只看「正常情況」會發生什麼,要看**極端情況**會發生什麼。\n\n- 使用者一秒按 100 次按鈕會怎樣?\n- 網路斷掉會怎樣?\n- 資料庫 5000 筆變 5000 萬筆會怎樣?\n\n好的工程師花一半時間想邊界條件。差的工程師只想 happy path。`,
  `# 減法設計\n\n大多數產品的問題不是功能不夠,是功能太多。\n\n每加一個功能,你就同時:\n\n- 增加使用者學習成本\n- 增加 bug 表面積\n- 增加未來重構成本\n- 稀釋產品定位\n\n好的 PM 大部分時間在拒絕功能,不是在加功能。\n\n> 完美不是無可增加,而是**無可刪減**。`,
  `**輸入決定輸出。**\n\n你產出的東西,本質上是你大腦處理過的所有輸入的混合。\n\n如果你只看短影片,你寫出來的東西就會像短影片。如果你只看 Twitter,你的論證能力就會降到一句話。\n\n想產出長文與深度思考,就要持續輸入長文與深度思考——書、論文、長 podcast。\n\n沒有別的捷徑。`,
  `## 逆向工程\n\n看到一個你欣賞的作品,不要只是讚嘆,**拆它**。\n\n步驟:\n\n1. 先列出你被打動的點(具體到句子或畫面)\n2. 問:作者為了做到這點,做了什麼結構決策?\n3. 問:這個結構決策的背後是什麼世界觀?\n\n第三步最難,但也最值錢。學技巧只能模仿,學世界觀才能超越。`,
  `# 好奇心驅動\n\n強迫自己學的東西,通常學不深。被好奇心拉著學的東西,會自然而然鑽到底。\n\n所以寫卡片時不要強迫自己「補完某個主題」,順著當下感興趣的脈絡寫就好。\n\n- 今天好奇 A,寫 A\n- 明天 A 引出 B,寫 B\n- 一年後回頭看,你會發現 A→B→...→Z 自己長出一張完整的網`,
  `## 慢思考 vs 快思考\n\nKahneman 把大腦分成兩個系統:\n\n- **System 1**:快、自動、情緒化、靠直覺\n- **System 2**:慢、費力、邏輯、靠推理\n\n大部分時候我們以為自己在用 S2,其實是 S1 給答案、S2 編理由。\n\n知道這件事的價值不是「永遠用 S2」(會累死),而是在重大決策時**強迫自己切到 S2**——寫下來、問為什麼、過 24 小時再看。`,
  `# 第二大腦\n\n卡片盒筆記的本質不是「資訊收納」,是**思考的外部化**。\n\n大腦的工作記憶只有 7±2 個單位,沒辦法同時思考太多事情。把想法寫成卡片,等於把這些單位卸載到外部,大腦就能專心處理當下的單一問題。\n\n寫得越多,你的「外接記憶體」越大,你能處理的問題就越複雜。\n\n這就是為什麼盧曼能一個人寫 70 本書。`,
  `**先求不敗,再求勝。**\n\n孫子兵法的核心思想之一:打仗不是先想怎麼贏,是先確保自己不會輸。\n\n- 不會輸 = 你的下檔風險被控制住\n- 會贏 = 對手犯錯
\n\n投資、創業、人生都一樣。先把「最壞情況下我能活下來」設計好,剩下的才是上檔。\n\n大多數人輸在沒下檔保護,不是輸在沒上檔機會。`,
  `## 選擇 > 努力\n\n在錯的賽道上跑得再快,也只是更快撞牆。\n\n所以決策的順序應該是:\n\n1. **這個方向對嗎?**(可以花一年想)\n2. 如果對,投入做(剩下九年執行)\n\n大多數人花十分鐘決定方向,花十年硬撐執行。`,
]

// 開發用壓力測試:N 張假卡片均勻撒在格線 + jitter
// 用於驗收效能(階段 1 的 5000 張 60fps 關卡)
// 走 ?seed=N URL flag 觸發;withLinks(?links=1)另外生連線負載。
// 連線不預設開:連線的隱形命中區(20px 粗,LinkRenderer)會攔截點擊,
// 既有 e2e 的「點空白處」操作會被誤中,所以只有明確要壓連線的測試才開。
export function generateFakeData(n: number, withLinks = false): {
  cards: Card[]
  placements: CardPlacement[]
  links: Link[]
} {
  const cards: Card[] = []
  const placements: CardPlacement[] = []
  const cols = Math.ceil(Math.sqrt(n))
  const stride = 320
  const now = Date.now()
  for (let i = 0; i < n; i++) {
    const col = i % cols
    const row = Math.floor(i / cols)
    const jitterX = (Math.random() - 0.5) * 60
    const jitterY = (Math.random() - 0.5) * 60
    const title = SAMPLE_TITLES[i % SAMPLE_TITLES.length]
    const body = SAMPLE_BODIES[i % SAMPLE_BODIES.length]
    const id = `seed-${i}`
    cards.push({
      id,
      md: `# #${i} ${title}\n\n${body}`,
      metadata: {},
      createdAt: now,
      updatedAt: now,
    })
    // 高度隨內文長度浮動,接近真實使用情境
    const h = 200 + ((i * 37) % 161) // 200..360
    placements.push({
      cardId: id,
      x: col * stride + jitterX,
      y: row * stride + jitterY,
      width: 280,
      height: h,
    })
  }
  // 連線負載:約 1.5 條/卡 + 少數樞紐卡,讓壓測涵蓋 LinkRenderer 與 linkStore。
  // 真實使用長這樣:大多數連線發生在空間上相鄰的卡(右鄰 / 下鄰),
  // 少量跨區長距離連線,以及極少數「什麼都連」的樞紐卡。
  const links: Link[] = []
  if (!withLinks) return { cards, placements, links }
  const addLink = (fromIdx: number, toIdx: number) => {
    links.push({
      id: `seed-link-${links.length}`,
      fromId: `seed-${fromIdx}`,
      toId: `seed-${toIdx}`,
      type: 'manual',
      createdAt: now,
    })
  }
  for (let i = 0; i < n; i++) {
    const col = i % cols
    // 右鄰 80%(不跨行)
    if (col < cols - 1 && i + 1 < n && Math.random() < 0.8) addLink(i, i + 1)
    // 下鄰 50%
    if (i + cols < n && Math.random() < 0.5) addLink(i, i + cols)
    // 跨區長距離 20%
    if (n > 1 && Math.random() < 0.2) {
      const j = Math.floor(Math.random() * n)
      if (j !== i) addLink(i, j)
    }
  }
  // 樞紐卡:5 張、各連 220 條,壓「單卡進視口就要畫幾百條線」的極端情況
  const hubCount = Math.min(5, n)
  const hubDegree = 220
  for (let h = 0; h < hubCount; h++) {
    const hubIdx = Math.floor((n / hubCount) * h + n / (hubCount * 2))
    for (let k = 0; k < hubDegree && n > 1; k++) {
      const j = Math.floor(Math.random() * n)
      if (j !== hubIdx) addLink(hubIdx, j)
    }
  }
  return { cards, placements, links }
}

// 第一次開 app(DB 空)的歡迎卡片
// 尺寸對齊「新增卡片」的預設 480×320(見 CanvasContextMenu / InfiniteCanvas 的 NEW_CARD_*),
// 讓歡迎卡跟使用者自己建的卡看起來一致
export function generateWelcomeData(): { cards: Card[]; placements: CardPlacement[]; links: Link[] } {
  const now = Date.now()
  const make = (md: string, x: number, y: number, w = 480, h = 320): [Card, CardPlacement] => {
    const id = crypto.randomUUID()
    return [
      { id, md, metadata: {}, createdAt: now, updatedAt: now },
      { cardId: id, x, y, width: w, height: h },
    ]
  }
  const cards: Card[] = []
  const placements: CardPlacement[] = []
  // 標題跟子彈之間不留空行:parser 逐行解析,空行會變成真的空段落,標題後面多一格(同 cardTemplate.ts)
  const samples: [string, number, number][] = [
    [
      '# 歡迎使用藕記\n- 右鍵白板空白處 = 新增卡片\n- 點一下卡片 = 進入編輯\n- Esc 或點空白 = 退出編輯\n- 按 `?` 看完整快捷鍵表',
      0,
      0,
    ],
    [
      '# 手勢\n- 中鍵拖曳 = 平移白板\n- 滾輪 = 縮放(以游標為錨)\n- 左鍵拖空白 = 框選多張卡\n- 左鍵拖卡片 = 移動卡片',
      700,
      0,
    ],
    [
      '# 連線與整理\n- 拖卡片工具列的連線鈕到另一張卡 = 建連線\n- 編輯中打 `[[` = 引用其他卡片\n- 內文打 `#標籤` = 自動變成標籤\n- 框選多卡按 Ctrl+G = 包成群組',
      0,
      400,
    ],
    [
      '# 搜尋與儲存\n- Ctrl+K = 搜尋(全文 / 語意)\n- Ctrl+Z = 復原任何白板操作\n- 所有變更自動儲存成本機 markdown 檔,不用按存檔',
      700,
      400,
    ],
  ]
  for (const [md, x, y] of samples) {
    const [c, p] = make(md, x, y)
    cards.push(c)
    placements.push(p)
  }
  // 歡迎卡之間串示範連結:卡 1 → 卡 2 → 卡 3 → 卡 4
  const links: Link[] = cards.slice(0, -1).map((c, i) => ({
    id: crypto.randomUUID(),
    fromId: c.id,
    toId: cards[i + 1].id,
    type: 'manual' as const,
    createdAt: now,
  }))
  return { cards, placements, links }
}
