// 線框共用:白板假內容、面板內容、開關面板。三個方向共用同一份,差別只在各自的版面 CSS 與入口位置。
const T = {
  canvas: `
    <div class="section" style="left:calc(50% - 300px);top:calc(50% - 150px);width:560px;height:230px"><span>定價這件事</span></div>
    <div class="card" style="left:calc(50% - 280px);top:calc(50% - 130px)"><h4>第一性原理</h4><p>把問題拆到不能再拆,從那裡重新往上推。</p></div>
    <div class="card sel" style="left:calc(50% - 10px);top:calc(50% - 110px)"><h4>成本最底層是什麼</h4><p>原料、工時、運費,哪一項降不下來。</p>
      <div class="cardbar">
        <button class="btn" title="拖到別張卡建立連線"><span class="ic">線</span></button>
        <button class="btn" title="問 AI"><span class="ic">AI</span></button>
        <button class="btn" title="開啟為全螢幕(Ctrl+Enter)"><span class="ic">全</span></button>
        <button class="btn" title="更多動作"><span class="ic">…</span></button>
      </div></div>
    <div class="card" style="left:calc(50% - 280px);top:calc(50% + 120px)"><h4>盧曼編號怎麼長出分支</h4><p>21/3d1 接在 21/3d 後面,插隊不用重排。</p></div>
    <div class="card" style="left:calc(50% + 290px);top:calc(50% + 40px)"><h4>卡片盒的偶然性</h4><p>翻找的時候順帶看到旁邊那張。</p></div>`,
  lib: `
    <header><span>卡片庫</span><span class="sp"></span><button class="btn" data-close title="收合卡片庫(Esc)"><span class="ic">×</span></button></header>
    <div class="tabs"><button class="tab on">所有卡片</button><button class="tab">標籤</button></div>
    <div class="body">
      <div class="tile"><b>成本最底層是什麼</b><small>今天 14:20 · #定價</small></div>
      <div class="tile"><b>第一性原理</b><small>昨天 · #思考方法</small></div>
      <div class="tile"><b>盧曼編號怎麼長出分支</b><small>11 月 9 日 · 21/3d1</small></div>
      <div class="tile"><b>卡片盒的偶然性</b><small>11 月 2 日 · #卡片盒筆記法</small></div>
      <div class="tile"><b>沒放上白板的卡:讀書會逐字稿第三段</b><small>10 月 28 日 · 還沒擺</small></div>
    </div>
    <div class="foot"><button class="btn action">問題集</button><button class="btn action">匯入</button><span class="sp"></span><button class="btn action">選取</button></div>`,
  info: `
    <h6>反向連結(2)</h6>
    <div class="row">第一性原理</div><div class="row">定價不要從競品開始看</div>
    <h6>連出去(1)</h6>
    <div class="row">盧曼編號怎麼長出分支</div>
    <h6>標籤</h6>
    <div class="row">#定價 <small>12 張</small></div>
    <h6>這附近還有</h6>
    <div class="row">運費怎麼算進售價 <small>往右 320</small></div>`,
  ai: `
    <div class="bubble me">這張卡跟「第一性原理」差在哪?</div>
    <div class="bubble">「第一性原理」講方法,這張把方法用在成本上。兩張可以連起來。</div>
    <div style="display:flex;gap:8px"><button class="btn action">存成新卡片</button><button class="btn action">複製</button></div>`,
  aiFoot: `<div class="field">問這張卡,或問整張白板</div><button class="btn primary" title="送出(Enter)">送出</button>`,
  more: `
    <button class="row only-s" data-toggle="right-open" data-side="ai">問 AI<kbd>Ctrl Shift L</kbd></button>
    <button class="row only-s">時光機</button>
    <button class="row only-s" data-toggle="right-open" data-side="info">卡片資訊<kbd>Ctrl \\</kbd></button>
    <button class="row">問題集</button><button class="row">群組<kbd>Ctrl G</kbd></button>
    <button class="row">空白卡片</button><button class="row">語音輸入<kbd>Ctrl Shift M</kbd></button>
    <button class="row">整板塞進畫面<kbd>Shift 1</kbd></button>
    <button class="row">復原<kbd>Ctrl Z</kbd></button>
    <button class="row">設定</button>`,
  search: `
    <header><span>搜尋</span><span class="sp"></span><button class="btn" data-close title="關閉(Esc)"><span class="ic">×</span></button></header>
    <div style="padding:12px 12px 0;display:flex"><div class="field">成本</div></div>
    <div class="tabs"><button class="tab on">全文</button><button class="tab">語意</button></div>
    <div class="body">
      <div class="row">成本最底層是什麼</div><div class="row">運費怎麼算進售價</div>
      <div class="row">定價不要從競品開始看</div>
    </div>`,
  // 方向 B 用:導覽軌旁邊同一格,一次放一種內容
  fly: (k) => k === 'lib' ? T.lib : k === 'search' ? T.search : `
    <header><span>${k === 'ai' ? 'AI 助理' : '卡片資訊'}</span><span class="sp"></span>
      <button class="btn" data-close title="關閉(Esc)"><span class="ic">×</span></button></header>
    <div class="body">${k === 'ai' ? T.ai : T.info}</div>${k === 'ai' ? `<div class="foot">${T.aiFoot}</div>` : ''}`,
  side: (which) => `
    <header><span>${which === 'ai' ? 'AI 助理' : '卡片資訊'}</span><span class="sp"></span>
      <button class="btn" data-close title="關閉(Esc)"><span class="ic">×</span></button></header>
    <div class="tabs"><button class="tab ${which === 'ai' ? '' : 'on'}" data-side="info">資訊</button>
      <button class="tab ${which === 'ai' ? 'on' : ''}" data-side="ai">AI 助理</button></div>
    <div class="body">${which === 'ai' ? T.ai : T.info}</div>
    ${which === 'ai' ? `<div class="foot">${T.aiFoot}</div>` : ''}`,
}

const $ = (s) => document.querySelector(s)
const B = document.body
function fill() {
  document.querySelectorAll('[data-tpl]').forEach((el) => {
    const k = el.dataset.tpl
    el.innerHTML = typeof T[k] === 'function' ? T[k](B.dataset.side || 'info') : T[k]
  })
}
const narrow = () => innerWidth <= 1007
// 中、小寬度一開始不開面板,白板先露出來
if (narrow()) B.classList.remove('left-open', 'right-open')
// 總覽頁用 #open 開:寬視窗時把面板都打開,三個方向才比得到面板怎麼放
else if (location.hash === '#open') {
  B.classList.add('left-open')
  if (document.querySelector('.right')) B.classList.add('right-open')
}
fill()

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-toggle],[data-close],[data-side],.scrim')
  if (!t) { B.classList.remove('menu-open'); return }
  const prevSide = B.dataset.side
  if (t.dataset.side) { B.dataset.side = t.dataset.side; fill() }
  if (t.dataset.toggle) {
    const c = t.dataset.toggle
    const was = B.classList.contains(c)
    // 帶 data-side 的鈕:同一塊再按一次才關,換另一塊就直接換內容
    const on = t.dataset.side ? !(was && prevSide === t.dataset.side) : !was
    // 中、小寬度一次只開一塊面板,不然白板被蓋光
    if (narrow() || c === 'menu-open') B.classList.remove('left-open', 'right-open', 'nav-open', 'menu-open')
    else B.classList.remove('menu-open')
    B.classList.toggle(c, on)
  } else if (!t.dataset.side) {
    B.classList.remove('left-open', 'right-open', 'nav-open', 'menu-open')
  }
})
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') B.classList.remove('left-open', 'right-open', 'nav-open', 'menu-open')
})

// 目前寬度與落在哪一段
const tag = Object.assign(document.createElement('div'), { className: 'wtag' })
B.appendChild(tag)
const show = () => {
  const w = innerWidth
  tag.textContent = `${w} · ${w <= 640 ? '小' : w <= 1007 ? '中' : '大'}`
}
addEventListener('resize', show)
show()
