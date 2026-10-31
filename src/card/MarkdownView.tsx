import type { CSSProperties, ReactNode } from 'react'
import { memo, useMemo } from 'react'
import type {
  CardboxElement,
  CardRefElement,
  CustomText,
  LinkElement,
  ListItemElement,
  NumberedListItemElement,
  SourceElement,
  TableElement,
  TodoItemElement,
  QuestionItemElement,
  ToggleElement,
  ToggleSummaryElement,
} from './markdown'
import { computeNumberedIndex, mdToSlateReadonly, HIGHLIGHT_BG, HIGHLIGHT_MARK_STYLE } from './markdown'
import { TableView } from './TableView'
import { CardRefChip } from './CardRefChip'
import { isSafeUrl, openExternal } from './openExternal'
import { isAnsweredQuestion, questionNumber } from './questionSet'
import { answerQuestionOnCard, startQuestionLinkDraft } from './questionLinkDraft'
import { IconConnection } from './icons'

type InlineChild = CustomText | CardRefElement | LinkElement
function isCardRef(c: InlineChild): c is CardRefElement {
  return 'type' in c && c.type === 'card-ref'
}
function isLink(c: InlineChild): c is LinkElement {
  return 'type' in c && c.type === 'link'
}

// 預覽渲染:跟 Slate 編輯時用同一份結構,確保編輯/預覽 0 誤差
// 不依賴 react-markdown(放棄 table 之類複雜結構,但換來一致性)

function renderInline(child: InlineChild, key: number): ReactNode {
  if (isCardRef(child)) {
    // 跟 Slate 的 inline void 同一層 wrap,問題模組靠它把答案卡排到問題下一行
    return (
      <span key={key} className="cardbox-card-ref-wrap">
        <CardRefChip targetId={child.targetId} />
      </span>
    )
  }
  if (isLink(child)) {
    const text = child.children.map((t: CustomText) => t.text).join('')
    // M24:非 http/https/mailto(javascript:/data: 等)不進 href、不可點,降級純文字展示
    if (!isSafeUrl(child.url)) {
      return (
        <span key={key} className="cardbox-inline-link" title={child.url}>
          {text}
        </span>
      )
    }
    const onClick = (e: React.MouseEvent) => {
      // 預覽模式直接點就開,不必 Ctrl/Cmd(因為這裡不是編輯區,游標不會誤碰)
      e.preventDefault()
      e.stopPropagation()
      openExternal(child.url)
    }
    return (
      <a
        key={key}
        href={child.url}
        className="cardbox-inline-link"
        onClick={onClick}
        title={child.url}
      >
        {text}
      </a>
    )
  }
  return renderText(child, key)
}

function renderText(child: CustomText, key: number): ReactNode {
  let out: ReactNode = child.text
  if (child.code) out = <code key={`c${key}`}>{out}</code>
  if (child.italic) out = <em key={`i${key}`}>{out}</em>
  if (child.strikethrough) out = <s key={`s${key}`}>{out}</s>
  if (child.underline) out = <u key={`u${key}`}>{out}</u>
  if (child.highlight) {
    const color = child.highlightColor ?? 'green'
    out = (
      <mark
        key={`h${key}`}
        style={{ ...HIGHLIGHT_MARK_STYLE, background: HIGHLIGHT_BG[color] }}
      >
        {out}
      </mark>
    )
  }
  if (child.bold) out = <strong key={`b${key}`}>{out}</strong>
  return <span key={key}>{out}</span>
}

function isEmptyBlock(node: CardboxElement): boolean {
  if (node.type === 'toggle' || node.type === 'toggle-summary') return false
  return (
    node.children.length === 1 &&
    'text' in node.children[0] &&
    node.children[0].text === ''
  )
}

// toggle-summary 的 inline 渲染(預覽用)
function renderToggleSummary(node: ToggleSummaryElement): ReactNode {
  return node.children.map((c, i) => renderInline(c, i))
}

function renderBlock(
  node: CardboxElement,
  key: number,
  blocks: readonly CardboxElement[],
): ReactNode {
  // toggle 的 children 含 block,不可走 renderInline。提早分支
  if (node.type === 'toggle') {
    const toggle = node as ToggleElement
    const summaryNode = toggle.children[0]
    const bodyNodes = toggle.children.slice(1) as readonly CardboxElement[]
    return (
      <details
        key={key}
        className="cardbox-toggle-view"
        open={!toggle.collapsed}
        data-scroll-region={toggle.collapsed ? undefined : ''}
      >
        <summary>
          {summaryNode && summaryNode.type === 'toggle-summary'
            ? renderToggleSummary(summaryNode)
            : null}
        </summary>
        {bodyNodes.map((b, i) => renderBlock(b, i, bodyNodes))}
      </details>
    )
  }
  // 原文區:預覽用原生 <details>(不進編輯也能開合),但捲動框是 body,
  // 標題列留在框外 —— 跟編輯狀態同一組 class,兩邊視覺零誤差
  if (node.type === 'source') {
    const src = node as SourceElement
    const body = src.children as readonly CardboxElement[]
    return (
      <details key={key} className="cardbox-source cardbox-source-view" open={!src.collapsed}>
        <summary className="cardbox-source-head">
          <span className="cardbox-source-title">原文</span>
        </summary>
        <div className="cardbox-source-body" data-scroll-region="">
          {body.map((b, i) => renderBlock(b, i, body))}
        </div>
      </details>
    )
  }
  if (node.type === 'toggle-summary') return null
  if (node.type === 'divider') {
    return (
      <div key={key} className="cardbox-divider-block">
        <div className="cardbox-divider-line" />
      </div>
    )
  }
  // 空 block 用 <br> 撐起一個行高,跟 Slate 編輯器空段落視覺一致
  const inlineChildren = node.children as readonly InlineChild[]
  const children = isEmptyBlock(node)
    ? [<br key="empty" />]
    : inlineChildren.map((c, i) => renderInline(c, i))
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
    case 'question-item': {
      const q = node as QuestionItemElement
      const indent = q.indent ?? 0
      const answered = q.children.some((c) => 'type' in c && c.type === 'card-ref')
      // 跳答案卡只靠 chip 自己(CardRefChip 可點);整列不攔,點文字照常進編輯 ——
      // 不然連錯卡時點哪裡都在跳卡,改不到那條問題(多米第八輪)
      // 號碼由 CSS counter 畫(跟編輯中同一套);這裡算 n 是給拉線作答用的 ——
      // 右邊的小把手拉線到別張卡 = 把那張卡填成這題的答案(直接改 markdown)
      const n = questionNumber(blocks, key)
      const onLinkDown = (e: React.PointerEvent<HTMLSpanElement>) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        startQuestionLinkDraft(e.currentTarget, (targetId, fromCardId) =>
          answerQuestionOnCard(fromCardId, n, targetId),
        )
      }
      return (
        <div
          key={key}
          className={'cardbox-edit-li cardbox-question' + (answered ? ' is-answered' : '')}
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
        >
          <span className="cardbox-question-mark" aria-hidden />
          {children}
          {n > 0 && (
            <span
              className="cardbox-question-link"
              title="拖到一張卡上,把它當作這題的答案"
              onPointerDown={onLinkDown}
            >
              <IconConnection width={14} height={14} />
            </span>
          )}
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

// memo on `md`:拖曳那張卡其 placement 變但 md 不變,memo 跳過整個 render
// (本來每幀都要重 map 所有 block,加上 CardRefChip 子元件的 reconcile,有量)
// split:筆記卡的三格版位(標題 / 筆記 / 原文),跟編輯狀態長一樣(多米第三輪:
// 「編輯前後要一樣」)。編輯器那邊只能用定位把三格排開(一個 Slate 不能拆容器),
// 預覽的 DOM 是自己畫的,直接包成三個框,版位交給 CSS 的 flex。
// 「標題」只認第一個 block 是 H1;不是的話標題格留空,版位照樣成立。
// qa:問題集卡(多米 2026-10-31 第七輪):標題帶、開場段落、問題模組。
// 模組從第一條問題開始到卡底,順序就是 markdown 的順序(答了不換位置),
// 標頭是「問題」+ 進度條 + 「n / m」。編輯中用 CSS 在連續的問題 wrap 上拼出同一個模組
function renderQa(blocks: readonly CardboxElement[]): ReactNode {
  const rb = (i: number) => renderBlock(blocks[i], i, blocks)
  const hasTitle = blocks[0]?.type === 'heading-1'
  const firstQ = blocks.findIndex((b) => b.type === 'question-item')
  const heads = blocks.filter(
    (b) => b.type === 'question-item' && ((b as QuestionItemElement).indent ?? 0) === 0,
  )
  const done = heads.filter((b) => isAnsweredQuestion(b)).length
  const idx = blocks.map((_b, i) => i).filter((i) => !(hasTitle && i === 0))
  const intro = idx.filter((i) => firstQ < 0 || i < firstQ)
  const module = idx.filter((i) => firstQ >= 0 && i >= firstQ)
  return (
    <>
      <div className="cardbox-split-title">{hasTitle ? rb(0) : null}</div>
      <div className="cardbox-qa-body">
        {intro.map(rb)}
        {module.length > 0 && (
          <div className="cardbox-qa">
            <div className="cardbox-qa-head">
              <span>問題</span>
              <span
                className="cardbox-qa-bar"
                aria-hidden
                style={
                  {
                    '--qa-pct': `${heads.length ? Math.round((done / heads.length) * 100) : 0}%`,
                  } as CSSProperties
                }
              />
              <span className="cardbox-qa-count">{`${done} / ${heads.length}`}</span>
            </div>
            {module.map(rb)}
          </div>
        )}
      </div>
    </>
  )
}

function MarkdownViewImpl({
  md,
  split = false,
  qa = false,
}: {
  md: string
  split?: boolean
  qa?: boolean
}) {
  const blocks = useMemo(() => mdToSlateReadonly(md) as CardboxElement[], [md])
  if (qa) return renderQa(blocks)
  if (!split) return <>{blocks.map((node, i) => renderBlock(node, i, blocks))}</>
  const hasTitle = blocks[0]?.type === 'heading-1'
  const srcIdx = blocks.findIndex((b) => b.type === 'source')
  const notes = blocks.filter((_b, i) => i !== srcIdx && !(hasTitle && i === 0))
  const source = srcIdx >= 0 ? renderBlock(blocks[srcIdx], srcIdx, blocks) : null
  // 原文收合時,「▶ 原文」那條排在筆記格裡面、接在筆記後面 —— 編輯中就是這樣排的
  // (那邊它是 contenteditable 的一般子節點),兩邊位置才會對得上
  const collapsed = srcIdx >= 0 && (blocks[srcIdx] as SourceElement).collapsed === true
  return (
    <>
      <div className="cardbox-split-title">{hasTitle ? renderBlock(blocks[0], 0, blocks) : null}</div>
      <div className="cardbox-split-notes" data-scroll-region="">
        {notes.map((node, i) => renderBlock(node, i, notes))}
        {collapsed ? source : null}
      </div>
      {collapsed ? null : source}
    </>
  )
}

export const MarkdownView = memo(MarkdownViewImpl)
