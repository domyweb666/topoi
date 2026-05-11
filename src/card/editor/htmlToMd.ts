// 把貼上來的 HTML 轉成我們的 markdown 子集,再讓既有 mdToSlate 接手。
//
// 為什麼不用 turndown:多一個 50KB+ 依賴只為了貼上,不值得。
// 我們的 markdown 本來就是窄子集(heading/list/quote/code/bold/italic/link/strike),
// 自己寫一個 200 行的 walker 比較可控,也好調自家 quirk。
//
// 規則:
// - <h1>…<h3> → `# / ## / ###`
// - <h4-h6> → 退到 ### (我們沒更深 heading)
// - <p>、<div>、<br> → 段落分行
// - <strong>/<b> → **;<em>/<i> → *;<s>/<del> → ~~;<code> 行內 → `;<u> 我們沒對應,降級純文字
// - <ul><li> / <ol><li> → `- ` / `1. `(numbered 序號讀回時重算)
// - <blockquote> → `> `
// - <pre><code> → 三反引號 fence
// - <a href> → `[text](url)`(text 預設 textContent)
// - <img> 暫不支援,塞 alt 當文字
// - <table> 嘗試走 GFM table;失敗就純文字
// - 巢狀 list 用 2 空白縮排(我們的 indent 規則)
//
// 不做的:RGB color、font、margin 之類視覺屬性,通通丟掉。
// 這是 feature 不是 bug — 貼進來就乾淨。

function escapeMd(text: string): string {
  // 只 escape 會被當 markdown 控制字元的:**  ==  ~~ ` [ ] ( ) > # *
  // 過度 escape 反而難讀,折衷:只 escape 行首敏感字元和反引號
  return text
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
}

function isBlockElement(el: Element): boolean {
  const tag = el.tagName.toLowerCase()
  return [
    'p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'tr', 'br',
    'section', 'article', 'header', 'footer', 'aside', 'main', 'figure',
  ].includes(tag)
}

// 走 DOM 算「行內 markdown」(回傳純文字,不含 block 控制)。
// 處理 strong/em/code/a/strikethrough 等行內語意
function inlineToMd(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    // 折疊連續空白(HTML 預設行為),但保留至少一個空格
    return escapeMd((node.textContent ?? '').replace(/\s+/g, ' '))
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return ''
  const el = node as Element
  const tag = el.tagName.toLowerCase()

  if (tag === 'br') return '\n'
  if (tag === 'img') {
    const alt = el.getAttribute('alt') ?? ''
    return alt // 圖片不支援,只留 alt
  }
  if (tag === 'a') {
    const href = el.getAttribute('href') ?? ''
    const inner = childrenInlineMd(el).trim()
    if (!href) return inner
    // 我們的 link inline 不支援 children 帶 mark,所以 inner 取純文字
    const text = (el.textContent ?? '').trim() || href
    return `[${text}](${href})`
  }
  if (tag === 'strong' || tag === 'b') return `**${childrenInlineMd(el)}**`
  if (tag === 'em' || tag === 'i') return `*${childrenInlineMd(el)}*`
  if (tag === 's' || tag === 'del' || tag === 'strike') return `~~${childrenInlineMd(el)}~~`
  if (tag === 'code') {
    // 行內 code(parent 不是 pre)
    if (el.parentElement?.tagName.toLowerCase() === 'pre') {
      return el.textContent ?? '' // pre 處理時會接管
    }
    return `\`${el.textContent ?? ''}\``
  }
  if (tag === 'mark') return `==${childrenInlineMd(el)}==`
  // 預設:遞迴走 children
  return childrenInlineMd(el)
}

function childrenInlineMd(el: Element): string {
  let out = ''
  el.childNodes.forEach((c) => {
    out += inlineToMd(c)
  })
  return out
}

// 走 block 層,回傳 markdown(可能含換行)
function blockToMd(el: Element, listIndent = 0, listType: 'ul' | 'ol' | null = null): string {
  const tag = el.tagName.toLowerCase()

  if (tag === 'h1' || tag === 'h2' || tag === 'h3') {
    return `${'#'.repeat(parseInt(tag[1]))} ${childrenInlineMd(el)}`
  }
  if (tag === 'h4' || tag === 'h5' || tag === 'h6') {
    return `### ${childrenInlineMd(el)}` // 退到 ###
  }
  if (tag === 'blockquote') {
    // quote 內容可能含 p / 直接文字 → 全部當一行
    return `> ${childrenInlineMd(el).trim().replace(/\n+/g, ' ')}`
  }
  if (tag === 'pre') {
    // pre > code → fence;pre 純文字也用 fence
    const codeEl = el.querySelector('code')
    const text = codeEl ? (codeEl.textContent ?? '') : (el.textContent ?? '')
    return '```\n' + text.replace(/\n$/, '') + '\n```'
  }
  if (tag === 'ul' || tag === 'ol') {
    const items: string[] = []
    el.childNodes.forEach((c) => {
      if (c.nodeType === Node.ELEMENT_NODE && (c as Element).tagName.toLowerCase() === 'li') {
        items.push(blockToMd(c as Element, listIndent, tag as 'ul' | 'ol'))
      }
    })
    return items.join('\n')
  }
  if (tag === 'li') {
    const indent = '  '.repeat(listIndent)
    const prefix = listType === 'ol' ? '1.' : '-'
    // 區分 li 內的 inline 與巢狀 list
    let inline = ''
    const nestedBlocks: string[] = []
    el.childNodes.forEach((c) => {
      if (c.nodeType === Node.ELEMENT_NODE) {
        const ce = c as Element
        const ct = ce.tagName.toLowerCase()
        if (ct === 'ul' || ct === 'ol') {
          nestedBlocks.push(blockToMd(ce, listIndent + 1, ct as 'ul' | 'ol'))
        } else if (isBlockElement(ce) && ct !== 'br') {
          // 巢狀 block(罕見;通常 li 就是平的)
          nestedBlocks.push(blockToMd(ce, listIndent))
        } else {
          inline += inlineToMd(ce)
        }
      } else {
        inline += inlineToMd(c)
      }
    })
    inline = inline.trim().replace(/\n+/g, ' ')
    let out = `${indent}${prefix} ${inline}`
    if (nestedBlocks.length > 0) out += '\n' + nestedBlocks.join('\n')
    return out
  }
  // 預設:當段落處理。先抓出 inline 部分,巢狀 block 各自走遞迴
  const inlineParts: string[] = []
  const blockParts: string[] = []
  let buf = ''
  el.childNodes.forEach((c) => {
    if (c.nodeType === Node.ELEMENT_NODE && isBlockElement(c as Element)) {
      if (buf.trim()) {
        inlineParts.push(buf.trim())
        buf = ''
      }
      blockParts.push(blockToMd(c as Element, listIndent))
    } else {
      buf += inlineToMd(c)
    }
  })
  if (buf.trim()) inlineParts.push(buf.trim())
  return [...inlineParts, ...blockParts].filter((s) => s.length > 0).join('\n')
}

export function htmlToMd(html: string): string {
  // 用 DOMParser 解析(瀏覽器原生,不用依賴)
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const body = doc.body
  if (!body) return ''
  // body 直接走 blockToMd(會把所有 child 走過一遍)
  const md = blockToMd(body)
  // 清掉多餘空行,壓成最多兩個換行
  return md.replace(/\n{3,}/g, '\n\n').trim()
}
