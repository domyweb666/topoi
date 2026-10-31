import type { ReactNode } from 'react'
import type { RenderElementProps } from 'slate-react'
import type { QuestionItemElement, QuestionSetElement } from '../markdown'
import { QaHead } from '../QaHead'
import { isAnsweredQuestion } from '../questionSet'
import { usePaneDrag } from './usePaneDrag'

// 問題模組(question-set 容器)在編輯中的樣子:標頭 + 自己捲的問題清單。
// 容器本身是 chrome(標頭 contentEditable=false),問題是它的 children,Slate 照常編輯。
// 標頭在三格版位下兼第三格的拖桿(跟原文標題列同一套 usePaneDrag);卡片有原文區時模組
// 排在筆記格裡,拖也只是改同一個旋鈕,沒有壞處,所以不分狀態
export function QuestionSetBlock({
  element,
  attributes,
  children,
}: {
  element: QuestionSetElement
  attributes: RenderElementProps['attributes']
  children: ReactNode
}) {
  const heads = element.children.filter(
    (c): c is QuestionItemElement => c.type === 'question-item' && (c.indent ?? 0) === 0,
  )
  const done = heads.filter(isAnsweredQuestion).length
  const drag = usePaneDrag(true)
  return (
    <div className="cardbox-qa" {...attributes}>
      <QaHead
        total={heads.length}
        done={done}
        resizing={drag.resizing}
        grip
        contentEditable={false}
        onMouseDown={(e) => e.preventDefault()}
        title="上下拖調整開場與問題模組的比例"
        {...drag.handlers}
      />
      <div className="cardbox-qa-list" data-scroll-region="">
        {children}
      </div>
    </div>
  )
}
