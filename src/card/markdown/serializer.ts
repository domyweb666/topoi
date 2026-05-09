import { Element as SlateElement, Node } from 'slate'
import type { Descendant } from 'slate'
import type { CardboxElement, CustomText } from './types'

export function serializeInlineText(children: CustomText[]): string {
  return children
    .map((c) => {
      let t = c.text
      // 內到外:code → italic → bold
      if (c.code) t = '`' + t + '`'
      if (c.italic) t = '*' + t + '*'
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
    case 'block-quote':
      return `> ${serializeInlineText(node.children)}`
    case 'code-block':
      // code-block 不處理 inline marks(原樣 round-trip)
      return `\`\`\`\n${node.children.map((c) => c.text).join('')}\n\`\`\``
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
