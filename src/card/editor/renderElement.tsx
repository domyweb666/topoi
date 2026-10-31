import { memo } from 'react'
import { Editor, Node as SlateNode, Transforms } from 'slate'
import { ReactEditor, useComposing, type RenderElementProps } from 'slate-react'
import {
  computeNumberedIndex,
} from '../markdown'
import { getNumberedIndex } from './numberedIndexCache'
import type {
  CardRefElement,
  CardboxElement,
  LinkElement,
  ListItemElement,
  NumberedListItemElement,
  TableElement,
  TodoItemElement,
  QuestionItemElement,
  SourceElement,
  ToggleElement,
} from '../markdown'
import { CardRefChip } from '../CardRefChip'
import { TableVoid } from './TableVoid'
import { DraggableBlock } from './DraggableBlock'
import { SourcePaneHead } from './SourcePaneHead'
import { isSafeUrl, openExternal } from '../openExternal'
import { questionNumber } from '../questionSet'
import { startQuestionLinkDraft } from '../questionLinkDraft'
import { IconConnection } from '../icons'

// 為什麼要傳 editor:numbered-list-item 序號是「同卡內前面連續同 indent 數第幾個」,
// 必須讀 editor.children 重算,沒法從 element 自己得到。
//
// 為什麼包成 memo:Slate 內部會把 renderElement 的回傳當成 ElementComponent 的子樹,
// 用 React.memo 比對 props。如果上層每次傳新的 inline function 進 renderElement,
// 整個 element 樹會無條件重 render — 這是打字延遲的主因之一。
// 改成 memoized component 後,只要 element / children / attributes 引用沒變就跳過。

type ElementRendererProps = RenderElementProps & { editor: Editor }

function ElementRendererInner({
  editor,
  attributes,
  children,
  element,
}: ElementRendererProps) {
  // IME 組字中,Slate 的資料模型還是空的(字要到 compositionend 才寫進去),
  // 但瀏覽器已經把組字中的字畫在 DOM 上 —— 這時候「空區塊提示字」得先讓開,
  // 不然「標題」兩個字會疊在正在打的字上面(多米 2026-09-11 回報)。
  // 這是 context,memo 攔不住,組字開始 / 結束都會重 render 一次。
  const composing = useComposing()
  switch (element.type) {
    case 'heading-1': {
      // 空標題給提示字(模板卡一開就是空 H1,不給提示會看起來像壞掉的空白卡)
      const emptyTitle =
        !composing &&
        element.children.length === 1 &&
        'text' in element.children[0] &&
        element.children[0].text === ''
      return (
        <h1 data-empty={emptyTitle ? 'true' : undefined} {...attributes}>
          {children}
        </h1>
      )
    }
    case 'heading-2':
      return <h2 {...attributes}>{children}</h2>
    case 'heading-3':
      return <h3 {...attributes}>{children}</h3>
    case 'list-item': {
      const indent = (element as ListItemElement).indent ?? 0
      return (
        <div
          className="cardbox-edit-li"
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
          {...attributes}
        >
          {children}
        </div>
      )
    }
    case 'todo-item': {
      const todo = element as TodoItemElement
      const indent = todo.indent ?? 0
      const onCheckboxChange = () => {
        try {
          const path = ReactEditor.findPath(editor, element)
          Transforms.setNodes(editor, { checked: !todo.checked }, { at: path })
        } catch {
          // findPath 偶爾在 unmount 期間失敗,忽略
        }
      }
      return (
        <div
          className={`cardbox-edit-li cardbox-edit-todo${todo.checked ? ' is-checked' : ''}`}
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
          {...attributes}
        >
          <span contentEditable={false} className="cardbox-todo-checkbox">
            <input
              type="checkbox"
              checked={todo.checked}
              onChange={onCheckboxChange}
              // 禁止點擊冒泡到 wrap 觸發拖曳 / 進入編輯
              onMouseDown={(e) => e.preventDefault()}
            />
          </span>
          {children}
        </div>
      )
    }
    case 'question-item': {
      // 問題集的一條問題。左邊的號碼章是 chrome 不是內容:編號照順序(順序就是結構,
      // 答了也不換位置),行內有指向某張卡的 card-ref 就是「答了」,章變實心(號碼留著)。
      // 右邊的小把手可以拉一條線到白板上的卡,把那張卡當答案(多米 2026-10-31 第七輪)
      const q = element as QuestionItemElement
      const indent = q.indent ?? 0
      const answered = q.children.some((c) => 'type' in c && c.type === 'card-ref')
      const emptyQ =
        !composing &&
        q.children.length === 1 &&
        'text' in q.children[0] &&
        q.children[0].text === ''
      let n = 0
      try {
        const path = ReactEditor.findPath(editor, element)
        const parent = SlateNode.parent(editor, path)
        n = getNumberedIndex(
          parent.children as readonly CardboxElement[],
          path[path.length - 1],
          questionNumber,
        )
      } catch {
        // findPath 在 element unmount 期間偶爾會丟,沒編號就顯示問號
      }
      const onLinkDown = (e: React.PointerEvent<HTMLSpanElement>) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        startQuestionLinkDraft(e.currentTarget, (targetId) => {
          try {
            const path = ReactEditor.findPath(editor, element)
            const node = SlateNode.get(editor, path) as QuestionItemElement
            const already = node.children.some(
              (c) => 'type' in c && c.type === 'card-ref' && c.targetId === targetId,
            )
            if (already) return
            Transforms.insertText(editor, ' ', { at: Editor.end(editor, path) })
            Transforms.insertNodes(
              editor,
              { type: 'card-ref', targetId, children: [{ text: '' }] },
              { at: Editor.end(editor, path) },
            )
          } catch {
            // 卡片可能已離開編輯,忽略
          }
        })
      }
      return (
        <div
          className={'cardbox-edit-li cardbox-question' + (answered ? ' is-answered' : '')}
          data-empty={emptyQ ? 'true' : undefined}
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
          {...attributes}
        >
          <span contentEditable={false} className="cardbox-question-mark" aria-hidden>
            {n > 0 ? n : '?'}
          </span>
          {children}
          <span
            contentEditable={false}
            className="cardbox-question-link"
            title="拖到一張卡上,把它當作這題的答案"
            onPointerDown={onLinkDown}
          >
            <IconConnection width={14} height={14} />
          </span>
        </div>
      )
    }
    case 'numbered-list-item': {
      const indent = (element as NumberedListItemElement).indent ?? 0
      let n = 1
      try {
        const path = ReactEditor.findPath(editor, element)
        // 序號是「同一層前面連續幾個 numbered」,所以看的是父節點的 children:
        // 頂層是 editor.children,原文區 / toggle 裡是那個容器的 children
        // (之前只算頂層,原文區裡貼進來的編號清單全部顯示 1. —— 多米 2026-09-12)。
        // 父節點的 children 引用沒變就走 WeakMap 快取,避免每次 render 重算
        const parent = SlateNode.parent(editor, path)
        n = getNumberedIndex(
          parent.children as readonly CardboxElement[],
          path[path.length - 1],
          computeNumberedIndex,
        )
      } catch {
        // findPath 在 element unmount 期間偶爾會丟,fallback 到 1
      }
      return (
        <div
          className="cardbox-edit-li cardbox-edit-numbered"
          style={indent > 0 ? { marginLeft: `${indent * 1.4}em` } : undefined}
          {...attributes}
        >
          <span contentEditable={false} className="cardbox-numbered-marker">
            {n}.
          </span>
          {children}
        </div>
      )
    }
    case 'table':
      return (
        <TableVoid
          editor={editor}
          element={element as TableElement}
          attributes={attributes}
        >
          {children}
        </TableVoid>
      )
    case 'card-ref': {
      // inline void:外層 span 帶 attributes(Slate 要求),
      // 內層 chip 用 contentEditable={false} 避免被當成可編輯文字
      const ref = element as CardRefElement
      return (
        <span {...attributes} className="cardbox-card-ref-wrap">
          <span contentEditable={false}>
            <CardRefChip targetId={ref.targetId} />
          </span>
          {children}
        </span>
      )
    }
    case 'link': {
      // inline 非 void:children 是可見文字,Slate 自己渲染。
      // 編輯期 a 標籤本身要可選中,所以不 contentEditable={false}。
      // Cmd/Ctrl+click 才開外部連結,避免打字游標移過去時誤觸。
      const link = element as LinkElement
      // M24:非 http/https/mailto 不進 href、Ctrl+Click 也不開(文字仍可編輯/刪改)
      const safe = isSafeUrl(link.url)
      const onClick = (e: React.MouseEvent) => {
        if (!safe) return
        if (!(e.metaKey || e.ctrlKey)) return
        e.preventDefault()
        e.stopPropagation()
        openExternal(link.url)
      }
      return (
        <a
          {...attributes}
          href={safe ? link.url : undefined}
          className="cardbox-inline-link"
          onClick={onClick}
          title={safe ? `Ctrl/Cmd+Click 開啟:${link.url}` : `已封鎖不安全連結:${link.url}`}
        >
          {children}
        </a>
      )
    }
    case 'source': {
      // 原文區(卡片模板下半部):標題列是固定 chrome,不是可編輯內容 ——
      // 使用者改不掉也刪不掉,結構永遠認得出來。body 自己捲動,
      // 標題留在捲動框外面,所以捲原文時標題不會跑掉、上半部筆記也不動。
      const src = element as SourceElement
      const collapsed = src.collapsed === true
      const isBodyEmpty =
        !composing &&
        src.children.length === 1 &&
        src.children[0].type === 'paragraph' &&
        src.children[0].children.length === 1 &&
        'text' in src.children[0].children[0] &&
        src.children[0].children[0].text === ''
      const onChevron = () => {
        try {
          const path = ReactEditor.findPath(editor, element)
          Transforms.setNodes(editor, { collapsed: !collapsed }, { at: path })
        } catch {
          // 元素可能在這一幀被卸載,忽略
        }
      }
      return (
        <div
          className={'cardbox-source' + (collapsed ? ' is-collapsed' : '')}
          data-empty-body={isBodyEmpty && !collapsed ? 'true' : undefined}
          {...attributes}
        >
          <SourcePaneHead collapsed={collapsed} onToggle={onChevron} />
          <div className="cardbox-source-body" data-scroll-region={collapsed ? undefined : ''}>
            {children}
          </div>
        </div>
      )
    }
    case 'toggle': {
      const toggle = element as ToggleElement
      const collapsed = toggle.collapsed === true
      // body 是否「實質為空」(只剩一個空 paragraph)→ 顯示 placeholder
      const bodyChildren = toggle.children.slice(1)
      const isBodyEmpty =
        !composing &&
        bodyChildren.length === 1 &&
        bodyChildren[0].type === 'paragraph' &&
        bodyChildren[0].children.length === 1 &&
        'text' in bodyChildren[0].children[0] &&
        bodyChildren[0].children[0].text === ''
      const onChevron = (e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        try {
          const path = ReactEditor.findPath(editor, element)
          Transforms.setNodes(editor, { collapsed: !collapsed }, { at: path })
        } catch {
          // ignore
        }
      }
      return (
        <div
          className={'cardbox-toggle' + (collapsed ? ' is-collapsed' : '')}
          data-empty-body={isBodyEmpty && !collapsed ? 'true' : undefined}
          {...attributes}
        >
          <span
            contentEditable={false}
            className="cardbox-toggle-chevron"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onChevron}
            aria-label={collapsed ? 'expand' : 'collapse'}
            title={collapsed ? '展開' : '折疊'}
          >
            {collapsed ? '▶' : '▼'}
          </span>
          <div
            className="cardbox-toggle-body"
            data-scroll-region={collapsed ? undefined : ''}
          >
            {children}
          </div>
        </div>
      )
    }
    case 'toggle-summary': {
      // summary 內容為空時顯示提示字(用 CSS ::before + data-empty 屬性,Slate 仍管 children DOM)
      const isEmpty =
        !composing &&
        element.children.length === 1 &&
        'text' in element.children[0] &&
        element.children[0].text === ''
      return (
        <div
          className="cardbox-toggle-summary"
          data-empty={isEmpty ? 'true' : undefined}
          {...attributes}
        >
          {children}
        </div>
      )
    }
    case 'divider':
      // void block:內容不可編輯,children 仍要渲染(Slate 對 void 的要求)
      return (
        <div className="cardbox-divider-block" {...attributes}>
          <div contentEditable={false} className="cardbox-divider-line" />
          {children}
        </div>
      )
    case 'block-quote':
      return <blockquote {...attributes}>{children}</blockquote>
    case 'code-block':
      return (
        <pre {...attributes}>
          <code>{children}</code>
        </pre>
      )
    default: {
      // 空段落標起來給 CSS 放提示字(目前只有問題集卡標題下那一段用到)
      const emptyP =
        !composing &&
        element.children.length === 1 &&
        'text' in element.children[0] &&
        element.children[0].text === ''
      return (
        <p data-empty={emptyP ? 'true' : undefined} {...attributes}>
          {children}
        </p>
      )
    }
  }
}

// 外面包 DraggableBlock(A2):頂層 block 加 .cardbox-block-wrap + hover 把手,
// inline / 非頂層在 DraggableBlock 內部直接原樣返回,不多包 DOM
function ElementRendererDraggable(props: ElementRendererProps) {
  return (
    <DraggableBlock editor={props.editor} element={props.element}>
      <ElementRendererInner {...props} />
    </DraggableBlock>
  )
}

export const ElementRenderer = memo(ElementRendererDraggable)
