import type { ReactNode } from 'react'
import { useMemo } from 'react'
import type {
  CardboxElement,
  CardRefElement,
  CustomText,
  ListItemElement,
  NumberedListItemElement,
  TableElement,
  TodoItemElement,
} from './markdown'
import { computeNumberedIndex, mdToSlate } from './markdown'
import { TableView } from './TableView'
import { CardRefChip } from './CardRefChip'

type InlineChild = CustomText | CardRefElement
function isCardRef(c: InlineChild): c is CardRefElement {
  return 'type' in c && c.type === 'card-ref'
}

// 預覽渲染:跟 Slate 編輯時用同一份結構,確保編輯/預覽 0 誤差
// 不依賴 react-markdown(放棄 table 之類複雜結構,但換來一致性)

function renderInline(child: InlineChild, key: number): ReactNode {
  if (isCardRef(child)) {
    return <CardRefChip key={key} targetId={child.targetId} />
  }
  return renderText(child, key)
}

function renderText(child: CustomText, key: number): ReactNode {
  let out: ReactNode = child.text
  if (child.code) out = <code key={`c${key}`}>{out}</code>
  if (child.italic) out = <em key={`i${key}`}>{out}</em>
  if (child.strikethrough) out = <s key={`s${key}`}>{out}</s>
  if (child.underline) out = <u key={`u${key}`}>{out}</u>
  if (child.highlight)
    out = (
      <mark
        key={`h${key}`}
        style={{ background: '#fff59d', padding: '0 2px', borderRadius: 2 }}
      >
        {out}
      </mark>
    )
  if (child.bold) out = <strong key={`b${key}`}>{out}</strong>
  return <span key={key}>{out}</span>
}

function isEmptyBlock(node: CardboxElement): boolean {
  return (
    node.children.length === 1 &&
    'text' in node.children[0] &&
    node.children[0].text === ''
  )
}

function renderBlock(
  node: CardboxElement,
  key: number,
  blocks: readonly CardboxElement[],
): ReactNode {
  // 空 block 用 <br> 撐起一個行高,跟 Slate 編輯器空段落視覺一致
  const children = isEmptyBlock(node)
    ? [<br key="empty" />]
    : node.children.map((c, i) => renderInline(c, i))
  switch (node.type) {
    case 'heading-1':
      return <h1 key={key}>{children}</h1>
    case 'heading-2':
      return <h2 key={key}>{children}</h2>
    case 'heading-3':
      return <h3 key={key}>{children}</h3>
    case 'list-item': {
      const indent = (node as ListItemElement).indent ?? 0
      return (
        <div
          key={key}
          className="cardbox-edit-li"
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
        >
          {children}
        </div>
      )
    }
    case 'todo-item': {
      const todo = node as TodoItemElement
      const indent = todo.indent ?? 0
      return (
        <div
          key={key}
          className={`cardbox-edit-li cardbox-edit-todo${todo.checked ? ' is-checked' : ''}`}
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
        >
          <span className="cardbox-todo-checkbox">
            <input type="checkbox" checked={todo.checked} readOnly />
          </span>
          {children}
        </div>
      )
    }
    case 'numbered-list-item': {
      const indent = (node as NumberedListItemElement).indent ?? 0
      const n = computeNumberedIndex(blocks, key)
      return (
        <div
          key={key}
          className="cardbox-edit-li cardbox-edit-numbered"
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
        >
          <span className="cardbox-numbered-marker">{n}.</span>
          {children}
        </div>
      )
    }
    case 'table':
      return <TableView key={key} raw={(node as TableElement).raw} />
    case 'block-quote':
      return <blockquote key={key}>{children}</blockquote>
    case 'code-block':
      // code-block 的內容在我們的 markdown.ts 是純文字(沒做 inline mark),直接 render
      return (
        <pre key={key}>
          <code>{node.children.map((c) => c.text).join('')}</code>
        </pre>
      )
    default:
      return <p key={key}>{children}</p>
  }
}

export function MarkdownView({ md }: { md: string }) {
  const blocks = useMemo(() => mdToSlate(md) as CardboxElement[], [md])
  return <>{blocks.map((node, i) => renderBlock(node, i, blocks))}</>
}
