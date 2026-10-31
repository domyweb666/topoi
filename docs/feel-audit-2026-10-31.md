# 藕記手感微調清單(2026-10-31)

> 怎麼來的:讀完 `src/canvas/`、`src/card/`、`src/link/`、`src/section/` 的互動程式碼跟 `theme-apple*.css`,
> 再用 `npm run dev` + `?seed=40` 在 Chromium 實際操作,把懷疑的點一個一個驗。
> 每條都寫:現況在哪一行、手感為什麼差、改成什麼數值、怎麼驗收。
>
> 標記:**P0** 實測到的 bug 或明顯斷手感;**P1** 做了手感明顯升一級;**P2** 細節打磨。
> 寫「canvas/」的條目會動到 CLAUDE.md §5.2 的保護檔案,動之前要多米點頭。
>
> 進度:第一批 2026-11-01 做完(實測四件事、C2、E3、E4、F1、F2);第二批同日做完(A1、A2、A3、A4、B1、C1、D2、D3、D4、E1、E5);
> 第三批同日做完(A5、A6、B2、C3、C4、C5、D1、D5、D6、F3、G1、G2、G3、3b)。細節見 DECISIONS.md 同日三條,
> 無頭驗證在 `scripts/feel-probes/verify-batch1/2/3.mjs`、三格對照 `verify-note-tier.mjs`、幀時間 `perf-probe.mjs`。
> 零星四條 B3、C6、C7、F4 同日做完(多米親手驗完二、三批後),無頭驗證在 `verify-batch4.mjs`。清單上所有條目都做了。

---

## 先講實測到的四件事

### 1. 縮到 30% 以下,細微的縮放輸入整個被吞掉(P0,canvas/)

`src/store/cameraStore.ts:28-33` 的 `snapZoom` 把 zoom 量化成 0.01 一格,`zoomAt` 量化後跟現值一樣就 `return s`。
`src/canvas/useGestures.ts:25-33` 的 `flushZoom` 每幀把累積的 factor 交出去之後就歸 1,被退回的那一份不會留到下一幀。

實測(zoom 0.1,連送 20 個 deltaY=20 的 wheel,每個相當於縮 3%):

| 起始 zoom | 20 個 3% 的事件 | 結果 |
|---|---|---|
| 0.5 | 應該到 0.27 | 0.30(正常) |
| 0.1 | 應該到 0.055 | 0.1,一動也不動 |

3% 一格的輸入就是 mac 觸控板 pinch(k=0.01、delta 個位數)、Windows 精準觸控板的 pinch、Logitech 那種平滑滾輪。
也就是說拉到鳥瞰之後,用觸控板捏是捏不回來的,只有一格一格的滾輪(14%)過得了門檻。

量化當初是為了 canvas 文字量測的快取(DECISIONS 2026-05-11),那個快取在 2026-07-11 M1 已經改成跟 zoom 無關(`cardCanvasRenderer.ts` 檔頭註解)。理由沒了,副作用還在。

改法:`snapZoom` 拿掉,只留浮點清理 `Math.round(z * 1e4) / 1e4`;`fitCamera.ts:47-48` 那個「對齊 0.01」的四捨五入可以一起拿掉。
順便加一個「100% 磁鐵」:滾輪縮放的目標落在 0.97–1.03 之間就吸到 1.0,因為 `useWorldTransform.ts:24` 只有 zoom 剛好等於 1 才走整數平移、字才會最銳利,連續縮放永遠不會剛好停在 1。
驗收:`?seed=40` 縮到 10%,連送 3% 的 wheel 要能一路縮下去;Ctrl+0 / 點百分比回 100% 後文字銳利。

### 2. 編輯中的卡片上轉滾輪,整個白板沒反應(P0,canvas/)

`src/canvas/useGestures.ts:92-101`:滑鼠停在正在編輯的卡上,wheel 一律 `editorEl.scrollTop += dy` 然後 `return`。
可是卡片預設是自動貼合高度、`overflow: hidden`,根本捲不動,於是滾輪就這樣被吃掉。
實測:進編輯後在卡上送 wheel,zoom 不變;移到空白處送同一個 wheel,zoom 0.86。

這是打字途中最常碰到的情境:寫到一半想拉遠看旁邊那張卡,手感是「卡住」。

改法:跟上面 `scrollRegionAtPoint`(57-70 行)同一條規則,先問 editor 這個方向還有沒有捲動空間,有才吃掉,沒有就放給下面的縮放 / 平移。

```ts
if (cardId === editingId) {
  const editorEl = cardDiv.querySelector<HTMLElement>('[data-card-editor]')
  const room =
    editorEl !== null &&
    (dy > 0 ? editorEl.scrollHeight - editorEl.clientHeight - editorEl.scrollTop > 1 : editorEl.scrollTop > 1)
  if (editorEl && room) {
    editorEl.scrollTop += dy
    return
  }
  // 捲不動就交給白板
}
```

### 3. 拉遠到 40% 以下,文字會「換一種長相」(P0,canvas/)

`src/canvas/cardCanvasRenderer.ts:20-31` 的 `STYLES` 還是 2026-07-07 的字級:h1 28/36、內文 16/28、內距 20/32/24、工具列 42。
10-31 第五輪已經把白板卡改成 h1 16 / 內文 14 / 行高 1.6 / 內距 18 22 20(`theme-apple.css:94-156`),筆記卡的工具列也縮成 30px(`App.css:1961`)。

實測 zoom 45%(DOM)跟 38%(canvas)同一張卡並排看:canvas 那層標題大一號半、行距寬一截、內文往下多推 12px,跨過 0.4 那條線整張卡的字會跳一下。
多米的 51 張卡有 38 張是三格筆記卡,canvas 層也沒有畫標題色帶跟原文格,拉遠時筆記卡就變回一張平的 markdown。

改法(分兩步):
- 3a. 數字對齊,改常數就好:h1 16/25.6 粗體、底距 4;h2 15/24、h3 14/22.4、上距 6;p / list / quote 14/22.4;內距 18 / 22 / 20;`FONT_FAMILY` 換成 `--ap-font` 同一串;子彈改成 8px 圓點、圓心在 x+9 / 行中、prefix 寬 22(對齊 `.cardbox-edit-li` 的 padding-left 22 與 `::before` left 5 top 7);`CARD_HEADER_H` 對筆記卡與問題集卡用 30(`data-note-status` / `data-qa` 的工具列是 4px 10px 0)。
- 3b. 三格的樣子也畫出來:筆記卡在 canvas 層畫標題色帶(`--cb-note-band`)、原文格底色與上緣線,原文內容裁在原文格裡;這樣 0.4 上下兩邊才是同一張卡。這步要多一些程式,但 51 張卡裡 38 張都是它,這步的工該花。

驗收:同一張卡 zoom 0.41 跟 0.39 截圖疊起來,文字位置差在 1px 內。snapshot 那條路(≥300 張卡才會跑)是拍 DOM,不受影響,`CARD_STYLE_VERSION` 不用加。

### 4. 編輯中按 Ctrl+Enter 會先退出編輯再開放大編輯(P2)

`src/card/editor/CardEditor.tsx:118-122` 把 Ctrl+Enter 當「退出編輯」,只有 `preventDefault` 沒有 `stopPropagation`;
事件接著到 `src/app/appHotkeys.ts:64-78`,editing 已經被清成 null,就退而讀滑鼠下的卡(`hoveredCardId`),再把它開成放大編輯。
實測:編輯中滑鼠停在卡上按 Ctrl+Enter → 放大編輯開了;滑鼠不在卡上按 → 只退出編輯。同一個快捷鍵看滑鼠在哪而定,而且中間會閃一幀預覽。

改法:CardEditor 那段刪掉。快捷鍵表寫的就是「Ctrl+Enter = 全螢幕開卡 / 退出」,交給 appHotkeys 一處處理就好。

### 排除掉的懷疑

- 新卡建立時高度會從 320 跳到內容高:量過沒有。`createCardAt` 之後 auto-fit 在同一個 task 裡跑完,MutationObserver 看到的第一次 mount 就已經是 506px。
- 陰影、毛玻璃、三格捲動框拖慢平移:`docs/perf-audit-2026-10-31.md` 已經逐項關掉量過,沒差。

---

## 一、縮放

### A1. 滾輪縮放加平滑(P1,canvas/)

現況:`useGestures.ts:110-118` 每一格滾輪在下一幀直接套 `exp(-100 × 0.0015)` ≈ 14% 的跳變,沒有過渡。一格一格轉的時候畫面是一跳一跳的,這是 Windows 滑鼠使用者最常摸到的動作。

改法:把 `pendingFactor` 改成「目標 zoom」,每幀朝目標逼近:

```ts
// 時間基準,不吃螢幕更新率(多米是 180Hz,一般人 60Hz)
const k = 1 - Math.exp(-dt / 50)          // 時間常數 50ms,150ms 內走完 95%
current = current * Math.pow(target / current, k)
```

錨點用最後一個 wheel 事件的游標位置;差距小於 0.2% 就收尾、把目標寫死。
只對「一格一格」的輸入做平滑(`deltaMode !== 0`,或 `|deltaY| ≥ 60` 的像素模式);觸控板跟 pinch 本來就是連續的,照舊即時套。
中間幀只有合成(`will-change: transform` 期間不重光柵),多出來的幀便宜。

驗收:一格滾輪從開始到停下約 150ms,連轉三格不會回頭、不會衝過頭。

### A2. 鏡頭飛行:所有「跳到某張卡」都用同一個 300ms 動畫(P1,canvas/)

現況:全部都是瞬間切換。`canvasNav.ts:24` 的 `setCamera`、`Minimap.tsx:204`、`card/jumpToCard.ts:20`、`LibraryTile.tsx:59`、`RightSidebar.tsx:119`、`TagLibraryPane.tsx:349`、`CardInfoPanel.tsx:84`、`ai/ChatBubble.tsx:12`、`LinkSuggestPanel.tsx:44`,九個入口九次瞬移。
瞬移跟 CLAUDE.md §6 原罪 1「空間記憶」正好相反:你不知道從哪裡來、往哪裡去,只知道畫面換了。

改法:`cameraStore` 加一個 `animateTo(target, { duration, easing })`,rAF 迴圈每幀 `setCamera`,新目標進來就蓋掉舊的(可中斷),`prefers-reduced-motion` 時直接 set。

| 入口 | 時長 |
|---|---|
| 搜尋 Enter、時光機、卡片庫、側欄、card-ref chip、小地圖點一下 | 280ms,距離超過兩個視口拉到最多 420ms |
| 搜尋上下鍵預覽 | 160ms(按得快要跟得上) |
| 縮放鈕、Ctrl+0、Shift+1 | 180ms |
| 小地圖拖曳 | 不動畫(直接操作) |

曲線用 `theme-apple.css:25` 的 `--ap-spring` 那組 `cubic-bezier(0.32, 0.72, 0, 1)`,跟 UI 其他動態同一個手感。
遠距離可以加 van Wijk 式「先拉遠再拉近」,那是第二版的事。

### A3. 鍵盤縮放(P1)

現況:`ShortcutsSettings.tsx` 整張表沒有任何縮放快捷鍵,想回 100% 要去右下角找膠囊。

| 鍵 | 動作 |
|---|---|
| Ctrl+= / Ctrl+- | 以可見白板中心放大 / 縮小 1.25 倍(跟 `ZoomControl.tsx:11` 同一個 STEP) |
| Ctrl+0 | 回 100% |
| Shift+1 | 整板塞進視口(`fitCameraToAllCards` 已經有) |
| Shift+2 | 選取範圍塞進視口(`bboxOfPlacements` 已經有) |

都走 A2 的動畫。寫在 `appHotkeys.ts`,輸入框 / contenteditable 內不接管,`!altKey` 守住 AltGr。表要同步加進 `ShortcutsSettings.tsx` 跟 `GettingStartedSettings.tsx:28-34`。

### A4. 九個跳卡入口統一走 `canvasNav.jumpToCard`(P2)

現況:`canvasNav.ts:13-28` 已經會扣掉側欄與工具列把卡擺在「可見白板中心」,但上面列的另外八個入口還在用 `cameraStore.panToWorld`,以整個視窗為中心。卡片庫開著時從庫裡點一張卡,它會落在側欄底下。
改法:八處改呼叫 `canvasNav.jumpToCard`(或 A2 的 `animateTo`),`panToWorld` 只留給測試鉤子。

### A5. Windows 觸控板:雙指捲動應該是平移(P1,canvas/)

現況:`useGestures.ts:104-109` 只有 `isMac` 才把無修飾鍵的 wheel 當平移;Windows 筆電的精準觸控板雙指一滑,畫面是縮放,跟 Windows 上每一個 app 的慣例都相反。

改法:用事件本身判斷來源,不看平台。

```ts
// Chromium 滑鼠一格永遠是 wheelDeltaY = ±120 的倍數;觸控板是任意小數,而且常帶 deltaX
const fromMouseWheel =
  e.deltaMode !== 0 ||
  (e.deltaX === 0 && e.wheelDeltaY !== 0 && e.wheelDeltaY % 120 === 0)
```

滑鼠滾輪 → 縮放(現在的手感一字不動);觸控板雙指 → 平移;`ctrlKey`(pinch)→ 縮放。
平滑滾輪的滑鼠(Logitech MX 的自由滾動模式)會被當成觸控板,所以設定頁加一個「滾輪動作:自動 / 縮放 / 平移」讓人改。

### A6. 縮放手勢頭尾各付一次整層重光柵(P2,canvas/,先量再改)

`useWorldTransform.ts:15` 閒置 200ms 拿掉 `will-change`,瀏覽器重光柵一次(銳利);下一格滾輪來了又掛回去,再光柵一次。
一格一格慢慢轉的人,每一格都付兩次。perf audit 量到滾輪縮放最慢幀 23–30ms,就是這個。
可以試 `IDLE_MS` 200 → 350:慢轉時只付一次,代價是停手後晚 150ms 變銳利。要用探針量過再定,別憑感覺。
順便把 perf audit 用的探針腳本放進 repo(`scripts/perf-probe.mjs`),之後每一條手感改動都能量,上一輪的腳本留在 session scratchpad,已經不在了。

---

## 二、平移

### B1. 空白鍵 + 左鍵拖曳 = 平移(P1,canvas/)

現況:`useGestures.ts:140-142` 只接中鍵。Figma / Heptabase / Miro 都是按住空白鍵拖,沒有中鍵的人(很多筆電滑鼠、所有觸控板)在 Windows 上只剩小地圖可以移。
改法:`useGestures` 監聽 window 的 keydown / keyup 記住 space 是否按著(焦點在輸入框或 contenteditable 時不算);按著時 pointerdown 走平移,用 capture 階段擋掉框選(跟 `useCanvasTierPointer.ts:242` 同一招),壓在卡片上也平移(Figma 行為)。游標按住空白鍵就換 `grab`,拖的時候 `grabbing`。

### B2. 拖卡、框選到視口邊緣自動平移(P1,canvas/)

現況:把卡拖到畫面邊緣就只能停在那,要移到遠處得先放開、縮小、再拖。框選也一樣。
改法:拖曳中游標進到邊緣 28px 內就啟動 rAF 迴圈,每毫秒推 `min(14, (28 − 離邊距離) × 0.6) / 16` 個螢幕 px 的 `panBy`,被拖的卡同時補上同樣的世界位移,所以它一直在游標底下;框選用世界座標記起點,視口動了框自己跟著長。
放在 `useCardDrag.ts`、`useCanvasTierPointer.ts`、`useBoxSelect.ts` 三處共用一個小 helper。

### B3. 沒有選取時方向鍵平移(P2)

什麼都沒選、也沒在編輯時,方向鍵每次移 40px,Shift 一次一個視口的三分之一。跟 D3 的微移共用同一個 handler,用「有沒有選取」分流。

---

## 三、拖曳卡片

### C1. 拖起來要有「拿起來」的樣子(P1)

現況:`CardView.tsx:263-265` 只有選取 / 編輯中才掛 `is-lifted` 陰影;拖一張沒選取的卡,`useCardDrag.ts:92` 先清掉選取,整段拖曳只有 z-index 變高,陰影跟靜止時一樣。
改法:`isDragging` 在 `CardView.tsx:151` 已經拿得到,className 加 `is-dragging`:

```css
.cardbox-card.is-dragging {
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.16), 0 2px 6px rgba(0, 0, 0, 0.08);
  transition: box-shadow 160ms var(--ap-spring);
}
```

不要加 `scale()`:放大 1% 就會讓吸附線跟卡邊差 3–5px,看起來像沒對齊。

### C2. 放手時座標取整(P1)

現況:拖曳 / 吸附 / 置中對齊都會留下小數座標(`MultiSelectToolbar.tsx:112` 的水平置中算出 .5 是常態)。zoom 1 時世界層走整數平移(`useWorldTransform.ts:24-26`),可是卡片自己的 left / top 是 .5,這張卡的字就會糊一點,其他卡是銳利的。
改法:`useCardDrag.ts:228`、`useCanvasTierPointer.ts:111`、`useCardResize.ts:102`、`MultiSelectToolbar.applyMoves`、`gridDropPositions` 寫回 store 前 `Math.round`。吸附線的 EPS 0.5 照舊,取整後還是對得上。

### C3. 拖進群組時框框要亮(P1)

現況:卡片屬不屬於群組看中心點(`sectionGeometry.ts:10-24`),拖的時候完全沒有回饋,放開才知道有沒有進去。
改法:開一個跟 `linkDraft` 同款的小 store(`dropTargetSectionId`),`useCardDrag.flushDrag` 算完位置後拿被抓那張卡的中心去掃 sections(數量少,面積最小的優先),變了才 set;`SectionFrame.tsx:222` 的 outline 多一個分支:`2px solid` 該群組的顏色。放開清掉。遠景拖曳(`useCanvasTierPointer`)同一套。

### C4. 多選拖曳也要吸附(P2)

現況:`useCardDrag.ts:135-142` 多張一起拖走 `batchMove`,沒有吸附線。
改法:把整組當一個框(外包框)去 `computeSnap`,`others` 排除組員,算出的 delta 套給全組。

### C5. 群組拖曳改 rAF 合併(P2)

現況:`SectionFrame.tsx:145-166` 每個 pointermove 做兩次 store set(`shiftSection` + `batchMove`),1000Hz 回報率的滑鼠一秒打一千次。卡片拖曳早就改 rAF 合併了(`useCardDrag.ts:35-40`),群組還沒。

### C6. 拖曳中鎖住滾輪縮放(P2,canvas/)

拖到一半轉滾輪,`flushDrag` 用新的 zoom 換算從起點算起的位移,卡片會往旁邊漂。最省事的做法:`onWheel` 看到 `body.cardbox-dragging` 就 `preventDefault` 後 return。

### C7. 吸附線換成藕荷實線(P2,看多米)

`SnapGuides.tsx:21, 37` 是 `1px dashed #ef4444`,全 app 唯一一處紅色。改 `1px solid rgba(139, 90, 113, 0.85)` 跟整體一致;Heptabase 用紅是它家的設計,這是口味問題,多米決定。

---

## 四、選取與鍵盤

### D1. 框選邊拖邊亮(P1)

現況:`useBoxSelect.ts:42-53` 拖的時候只畫框,`58-64` 放開才查 rbush、才 set 選取。
改法:move 的時候每幀(rAF 合併)查一次 `queryBounds`,集合有變才 `selectionStore.set`;CardView 各自訂閱自己有沒有被選,其他卡不會重畫。放開照舊。
加一條:按著 Shift 框選 = 加選(跟現有選取取聯集)。

### D2. Esc 分兩層(P1)

現況:`useCanvasKeyboard.ts:37-46` 一個 Esc 同時清掉編輯、拖線、連線選取、多選。編輯完按 Esc 之後什麼都沒選,想刪這張卡還得再去點它的工具列。
改法:

- 正在編輯 → Esc 退出編輯,這張卡變成選取(接著 Delete 刪、方向鍵微移、Ctrl+D 複製都對得上它)
- 沒在編輯 → Esc 清選取 / 拖線 / 連線選取(現在的行為)
- 恰好選了一張卡、沒在編輯 → Enter 進編輯,游標在文末(現在只有卡片本身拿到鍵盤焦點時才有這條,`cardKeyboard.ts:34`;框選完的卡沒焦點)

這是 Figma / Heptabase / Miro 共同的分層,也是「用鍵盤一路操作」的基礎。

### D3. 方向鍵微移(P1)

現況:`cardKeyboard.ts:8` 註解寫「不接上下方向鍵」。
改法:有選取且沒在編輯時,方向鍵 1 世界 px,Shift 一次 22 px,也就是點陣底的一格(`DotGridLayer.tsx:18`),移幾下就剛好對到格線上。400ms 內連按合併成一筆 `movePlacements` history,免得 Ctrl+Z 要按 30 下。放在 `useCanvasKeyboard.ts`,inEditable 時不接管。

### D4. Ctrl+D 複製、Ctrl+A 全選視口內(P1)

- Ctrl+D:選取的卡每張複製一份,位置 +24 / +24,新 id,`metadata` 照抄但把 `aiSummaryOf` 這類溯源欄位拿掉。history 需要一個新的 `addCards`(反向就是現成的 `removeCards`),複製完選取換成新那批。
- Ctrl+A:選取視口內所有卡(`useCanvasTiers` 的 `visibleIds`),5000 張的白板「全選整板」太危險,視口內剛好。

### D5. 選中的卡露出四個角把手(P2)

現況:resize 熱區存在(`App.css:746-760`)但看不到,新使用者不知道卡可以拉大。
改法:`.cardbox-card.is-lifted:not([data-editing='true'])` 時四角畫 8px 白底藕荷邊的小圓點(`::after` 掛在 `.cardbox-resize-nw/ne/sw/se` 上)。snapshot 只拍 `.cardbox-card-body`,不受影響。

### D6. 連線 hover 與右鍵(P2)

現況:`LinkRenderer.tsx:236-253` 連線有 12px 命中區,但滑過去沒有任何變化;`InfiniteCanvas.tsx:105-112` 把 `[data-link]` 排除在白板右鍵外,LinkRenderer 自己又沒接 `onContextMenu`,所以連線上按右鍵什麼都不會發生。
改法:CSS `g[data-link]:hover path:last-child { stroke: #8b5a71; stroke-width: 2.2 }`;`g` 接 `onContextMenu` 開一個三項小選單:刪除(Del)、反轉方向、選取兩端的卡。

---

## 五、進出編輯

### E1. 聚焦模式調淡、延遲(P1,看多米)

現況:`App.css:3911-3918` 任何一張卡進編輯,其他卡全部 0.28、群組 0.4、遠景層 0.28(`CanvasLayer.tsx:277`)。單擊就是進編輯,所以每點一張卡整個白板就暗一次,快速點、看、Esc 的節奏下畫面一直閃。
改法(純 CSS):

```css
.cardbox-world.is-focus-mode .cardbox-card:not([data-editing='true']) {
  opacity: 0.55;
  transition: opacity 240ms ease 350ms;   /* 真的開始寫才暗 */
}
.cardbox-card:not([data-editing='true']) {
  transition: opacity 180ms ease;          /* 退出立刻亮回來 */
}
```

遠景層 `0.28 → 0.55` 同步,連線的 0.12 可以留(那是真的要凸顯「這張卡連出去的線」)。
聚焦模式是 2026-07-06 多米逐項回饋定的,強度跟延遲改不改,多米拍板。

### E2. 原文格的滾輪一格 100px 硬跳(P2,canvas/)

`useGestures.ts:88-91` 對 `data-scroll-region` 直接 `scrollTop += dy`,Windows 滑鼠一格就是 100px 瞬跳,跟系統其他地方的平滑捲動對不起來。
改法:一格一格的輸入(A5 的 `fromMouseWheel`)走 `region.scrollBy({ top: dy, behavior: 'smooth' })`,觸控板照舊直接加。連續幾格 Chromium 會自己接續目標,不會抖。

### E3. 滾輪的命中測試只查游標底下那張卡(P2,canvas/)

`useGestures.ts:58` 每個 wheel 事件對整個 document 的 `[data-scroll-region]` 逐一 `getBoundingClientRect`。滑鼠在預覽卡上時 `e.target` 就是那張卡的根節點(內容是 `pointer-events: none`),改成 `(cardDiv ?? document).querySelectorAll(...)` 就從幾十次 rect 變兩次。

### E4. 浮動格式列的英文標籤(P2)

`BubbleMenu.tsx:28-37` 還是 Paragraph / Heading 1 / Bullet list / Quote,10-31 的「介面文字去中英混用」漏了這裡。對齊 `slashItems.ts` 的詞:文字、標題 1、標題 2、標題 3、項目清單、編號清單、待辦清單、引言。
另外 `BubbleMenu.tsx:102` 固定放在選取上方 48px,選到卡片頂端那行時會被 clamp 到視窗上緣、蓋在工具列上;`rect.top - 48 < 60` 就改放到選取下方 8px。

### E5. 新卡入場、刪卡消失(P2)

新卡現在是「啪」一下出現。`editingStore.setEditingNewCard` 已經知道哪張是剛建的,CardView 多掛一個 `data-new`,套 `theme-apple-overlays.css:227` 現成的 `ap-pop`(160ms,0.96 → 1),一幀後拿掉。拖出文字生卡、AI 生卡、從庫拖進來的卡一起用。
刪除有 toast 可復原,不做淡出,立刻消失就是對的回饋。

---

## 六、遠近景切換

### G1. 卡片進視口先白塊再長出字(P1,canvas/)

現況:`CanvasLayer.tsx:90` 的 `tierIsContent` 只在 0.2 ≤ zoom < 0.5 畫內容;zoom ≥ 0.5 時還沒 mount 的卡(`foveaIds.ts:34` 一幀最多進兩張)在 canvas 層是純白塊,平移時邊緣進來的卡是「白塊 → 隔幾幀才有字」。60Hz 的機器一次進 18 張要 9 幀、150ms,看得到。
改法:上限拿掉,`tierIsContent = camZoom >= 0.2`。已經有 DOM 的卡在 112 行就跳過了,所以多畫的只有「排隊中」那幾張,每幀幾張而已。配合第 3 條把字對齊之後,DOM 蓋上去的瞬間就看不出切換。

### G2. 0.4 那條線加遲滯(P2,canvas/)

`foveaIds.ts:74` 用單一門檻 0.4 決定整層 DOM 要不要存在,縮放停在 0.39 ↔ 0.41 附近來回時整層一起 mount / unmount。距離有遲滯(`ENTER/EXIT_BUFFER_PX`),zoom 沒有。
改法:記住上一幀的 tier,進 DOM 用 ≥ 0.42、離開用 < 0.38。

### G3. 每幀 mount 數改用時間預算(P2,canvas/)

`MAX_MOUNT_PER_FRAME = 2` 是在 180Hz 螢幕上調的;60Hz 一幀有 16ms,可以多放幾張。改成「這幀已經花掉 < 6ms 就繼續放」,兩種螢幕都是「剛好填滿一幀」。要有 A6 的探針才調得準。

---

## 七、小動態與游標

### F1. 右鍵選單從游標那個角長出來(P2)

`theme-apple-overlays.css:22` 的 `ap-pop` 是從中心縮放;macOS 的選單是從游標那個角展開。`.cardbox-context-menu` / `.cardbox-canvas-menu` 加 `transform-origin: top left`,被視窗邊緣推回來的(`CanvasContextMenu.tsx:140-141` 的 `safeX/safeY`)就換 `bottom left` / `top right`,inline style 寫進去。

### F2. 卡片工具列按鈕的按下回饋(P2)

頂部工具列有 `:active { transform: scale(0.96) }`(`theme-apple-chrome.css:71-73`),卡片工具列的 `.cardbox-card-toolbar-btn` 沒有。補 `:active { transform: scale(0.92); transition: transform 80ms ease }`。

### F3. 摺疊 / 展開的高度動畫(P2)

現在 42px ↔ 全高是瞬間切換。CardView 在 collapsed 切換時掛 220ms 的 `is-animating-height`,CSS `transition: height 200ms var(--ap-spring)`。不能常駐 transition:編輯中 auto-fit 每打一行就改高度,常駐會讓打字跟著晃。

### F4. 小地圖視框扣掉側欄與工具列(P2)

`Minimap.tsx:161-166` 用整個 window 算視框,側欄開著時框比實際看得到的區域大一截。改用 `canvasNav.visibleRect()`。

---

## 建議的施工順序

### 第一批(半天,低風險,馬上有感)
實測四件事裡的 2(編輯中滾輪)、1(量化拿掉 + 100% 磁鐵)、3a(canvas 字級對齊)、4(Ctrl+Enter);再加 C2(取整)、E3(命中範圍)、E4(中文標籤)、F1、F2。

### 第二批(兩到三天,手感的主菜)
A2 鏡頭飛行 + A3 鍵盤縮放 + A4 入口統一(三條是一件事);A1 滾輪平滑;B1 空白鍵平移;D2 Esc 分層 + D3 微移 + D4 複製全選;C1 拖曳陰影;E1 聚焦調淡(多米先說要不要);E5 入場動畫。

### 第三批(各自要先量或先拍板)
A5 觸控板判斷 + 設定;B2 邊緣自動平移;D1 框選即時亮;C3 群組亮框;G1 / G2 / G3 遠近景;3b 筆記卡遠景三格;C4 多選吸附;C5 群組 rAF;D5 角把手;D6 連線互動;F3 摺疊動畫;A6 閒置時間(先放探針進 repo)。

每一批做完跑 `npm test`、`npx playwright test e2e/smoke.spec.ts`,再用 `?seed=40` 把這份清單上面的驗收條件手動走一遍。e2e 裡 `batch-a / batch-c / batch-d / smoke / note-template` 都有靠 wheel 或 Esc 的斷言,動到 A1、D2 時要跟著改。

## 刻意不建議動的

- 單擊進編輯:2026-07-02 拍板過,DECISIONS 有寫推翻條件(常常誤觸才退回雙擊),現在沒有那個訊號。
- 中鍵放手後的慣性滑動:Figma 沒有,觸控板的慣性是系統給的,自己加一層會跟系統的疊在一起。
- 雙擊空白建卡:拿掉是為了避免誤觸,維持。
- 聚焦模式整個拿掉:它讓「這張卡連出去的線」浮出來,是原罪 3 的一部分;只調強度跟延遲(E1)。
- `HIGH_TIER_ZOOM_THRESHOLD` 0.4 → 0.6:perf audit 列為最後一刀,中景會少掉可互動的 DOM 卡,先做 G1 看夠不夠。
