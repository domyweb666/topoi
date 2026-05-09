import { Element as SlateElement, Node } from 'slate'
import type { Descendant } from 'slate'
import type { CardboxElement, CardRefElement, CustomText } from './types'

type InlineChild = CustomText | CardRefElement

function isCardRef(c: InlineChild): c is CardRefElement {
  return 'type' in c && c.type === 'card-ref'
}

export function serializeInlineText(children: InlineChild[]): string {
  return children
    .map((c) => {
      if (isCardRef(c)) return `[[${c.targetId}]]`
      let t = c.text
      // 內到外:code → italic → strikethrough → highlight → bold
      // underline 不在 Markdown 標準內,序列化會丟失(編輯期才有)
      if (c.code) t = '`' + t + '`'
      if (c.italic) t = '*' + t + '*'
      if (c.strikethrough) t = '~~' + t + '~~'
      if (c.highlight) t = '==' + t + '=='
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
    case 'block-quote':
      return `> ${serializeInlineText(node.children)}`
    case 'code-block':
      // code-block 不處理 inline marks(原樣 round-trip)
      return `\`\`\`\n${node.children.map((c) => c.text).join('')}\n\`\`\``
    case 'table':
      // void block,內容直接輸出 raw GFM 段
      return node.raw
    case 'card-ref':
      // card-ref 是 inline,理論不會走 serializeBlock。但 union 含它,做個 safety
      return `[[${node.targetId}]]`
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
