import { Element as SlateElement, Node } from 'slate'
import type { Descendant } from 'slate'
import type {
  CardRefElement,
  CardboxElement,
  CustomText,
  LinkElement,
} from './types'
import { HIGHLIGHT_CODE } from './highlightColors'

type InlineChild = CustomText | CardRefElement | LinkElement

function isCardRef(c: InlineChild): c is CardRefElement {
  return 'type' in c && c.type === 'card-ref'
}

function isLink(c: InlineChild): c is LinkElement {
  return 'type' in c && c.type === 'link'
}

export function serializeInlineText(children: InlineChild[]): string {
  return children
    .map((c) => {
      if (isCardRef(c)) return `[[${c.targetId}]]`
      if (isLink(c)) {
        // link 內文 = children 的純文字拼接(link 內理論上不該有 nested link / card-ref,
        // 真出現也只取 text 部分,避免序列化炸開)
        const text = c.children.map((t) => t.text).join('')
        // text === url:寫成 autolink `<url>`,round-trip 比較精簡
        if (text === c.url) return `<${c.url}>`
        return `[${text}](${c.url})`
      }
      let t = c.text
      // 內到外:code → italic → strikethrough → highlight → bold
      // underline 不在 Markdown 標準內,序列化會丟失(編輯期才有)
      if (c.code) t = '`' + t + '`'
      if (c.italic) t = '*' + t + '*'
      if (c.strikethrough) t = '~~' + t + '~~'
      if (c.highlight) {
        // 預設 green 不寫前綴(讓 round-trip 對舊資料相容);其他 4 色才寫 [c]
        const color = c.highlightColor ?? 'green'
        const prefix = color === 'green' ? '' : `[${HIGHLIGHT_CODE[color]}]`
        t = '==' + prefix + t + '=='
      }
      if (c.bold) t = '**' + t + '**'
      return t
    })
    .join('')
}

export function serializeBlock(node: CardboxElement): string {
  switch (node.type) {
    case 'heading-1':
      return `# ${serializeInlineText(node.children)}`
    case 'heading-2':
      return `## ${serializeInlineText(node.children)}`
    case 'heading-3':
      return `### ${serializeInlineText(node.children)}`
    case 'list-item': {
      const indent = node.indent ?? 0
      return `${'  '.repeat(indent)}- ${serializeInlineText(node.children)}`
    }
    case 'numbered-list-item': {
      // 一律寫 `1.`,讀回時重算序號(連續 numbered-list-item 計數)
      // 寫死 1. 是因為不想在 Slate 同步維護序號狀態(改 indent / 增刪都要重算成本太高)
      const indent = node.indent ?? 0
      return `${'  '.repeat(indent)}1. ${serializeInlineText(node.children)}`
    }
    case 'todo-item': {
      const indent = node.indent ?? 0
      const mark = node.checked ? 'x' : ' '
      return `${'  '.repeat(indent)}- [${mark}] ${serializeInlineText(node.children)}`
    }
    case 'question-item': {
      // 問題集的一條問題。答了沒看行內有沒有 card-ref,不另外寫狀態
      const indent = node.indent ?? 0
      return `${'  '.repeat(indent)}- [?] ${serializeInlineText(node.children)}`
    }
    case 'question-set':
      // 問題模組容器沒有自己的語法:children 攤平寫回去,parser 讀回時再收進容器
      return node.children.map((b) => serializeBlock(b)).join('\n')
    case 'block-quote':
      return `> ${serializeInlineText(node.children)}`
    case 'code-block':
      // code-block 不處理 inline marks(原樣 round-trip);lang 是開欄的 info string(```js)
      return `\`\`\`${node.lang ?? ''}\n${node.children.map((c) => c.text).join('')}\n\`\`\``
    case 'table':
      // void block,內容直接輸出 raw GFM 段
      return node.raw
    case 'card-ref':
      // card-ref 是 inline,理論不會走 serializeBlock。但 union 含它,做個 safety
      return `[[${node.targetId}]]`
    case 'link':
      // link 是 inline,理論不會走 serializeBlock。同上做個 safety
      return `[${node.children.map((t) => t.text).join('')}](${node.url})`
    case 'divider':
      // 三個減號:CommonMark 的 thematic break,外部 markdown 工具都認得
      return '---'
    case 'source': {
      // 原文區:落地成帶 data-topoi 標記的 <details>,外部 markdown 工具照樣認得,
      // 讀回來時靠這個屬性(或 summary 就是「原文」)還原成固定區塊
      const tag = node.collapsed
        ? '<details data-topoi="source">'
        : '<details open data-topoi="source">'
      const bodyMd = node.children
        .map((b) =>
          b.type === 'toggle' || b.type === 'source'
            ? `（原文區不支援巢狀,內容已展平）`
            : serializeBlock(b),
        )
        .join('\n')
      return `${tag}
<summary>原文</summary>

${bodyMd}

</details>`
    }
    case 'toggle': {
      // <details open> = 展開, <details> = 折疊
      // summary 是第一個 child(toggle-summary),其他都是 block
      const tag = node.collapsed ? '<details>' : '<details open>'
      const [summaryNode, ...bodyNodes] = node.children
      const summaryMd =
        summaryNode && summaryNode.type === 'toggle-summary'
          ? serializeInlineText(summaryNode.children)
          : ''
      // 巢狀防護:內層 toggle 降級成 paragraph 序列化
      const bodyMd = bodyNodes
        .map((b) =>
          b.type === 'toggle'
            ? `（toggle 不支援巢狀,內容已展平）`
            : serializeBlock(b),
        )
        .join('\n')
      // 前後加空行讓外部 markdown parser 也能正確認 details 內的 markdown
      return `${tag}\n<summary>${summaryMd}</summary>\n\n${bodyMd}\n\n</details>`
    }
    case 'toggle-summary':
      // toggle-summary 理論不會在頂層出現(它是 toggle 的第一個 child),safety
      return serializeInlineText(node.children)
    default:
      return serializeInlineText(node.children)
  }
}

export function serialize(nodes: Descendant[]): string {
  return nodes
    .map((n) => {
      if (SlateElement.isElement(n)) return serializeBlock(n as CardboxElement)
      return Node.string(n)
    })
    .join('\n')
}
