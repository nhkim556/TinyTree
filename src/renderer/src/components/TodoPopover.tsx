import { useState, type FormEvent } from 'react'
import type { TodoItem } from '@shared/types'

interface TodoPopoverProps {
  todos: TodoItem[]
  onAddTodo: (text: string) => void
  onToggleTodo: (id: string) => void
  onDeleteTodo: (id: string) => void
  onClearDoneTodos: () => void
  onClose: () => void
}

export function TodoPopover({
  todos,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
  onClearDoneTodos,
  onClose
}: TodoPopoverProps) {
  const [draft, setDraft] = useState('')

  const doneCount = todos.filter((t) => t.done).length
  const remainingCount = todos.length - doneCount

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault()
    const clean = draft.trim()
    if (!clean) return
    onAddTodo(clean)
    setDraft('')
  }

  return (
    <aside className="popover-panel todo-popover" aria-label="오늘의 할 일 게시판">
      <header className="popover-header">
        <span className="popover-title">📋 할 일 게시판</span>
        <div className="popover-header-actions">
          {todos.length > 0 && (
            <span className="decor-range-badge">
              {remainingCount === 0 ? '모두 완료! ✨' : `완료 ${doneCount}/${todos.length}`}
            </span>
          )}
          <button type="button" className="mini-btn" onClick={onClose} aria-label="닫기">
            ✕
          </button>
        </div>
      </header>

      <section className="todo-panel" aria-label="오늘의 할 일 목록">
        <form className="form-row" onSubmit={handleSubmit}>
          <input
            type="text"
            className="pixel-input title-input"
            placeholder="오늘 끝낼 일 (예: 보고서 초안, 영단어 1강)"
            value={draft}
            maxLength={40}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="mini-btn primary">
            추가
          </button>
        </form>

        {doneCount > 0 && (
          <div className="todo-summary-bar">
            <span className="decor-hint">완료한 항목을 정리할 수 있어요</span>
            <button type="button" className="clear-read-btn" onClick={onClearDoneTodos}>
              완료 항목 정리
            </button>
          </div>
        )}

        <ul className="schedule-list todo-board-list">
          {todos.length === 0 ? (
            <li className="schedule-empty">
              할 일을 메모지에 붙여두세요. 완료 체크할 때마다 트리 위에서 축하 불꽃이 터져요! ✨
            </li>
          ) : (
            todos.map((todo) => (
              <li
                key={todo.id}
                className={`schedule-item todo-row ${todo.done ? 'done' : ''}`}
              >
                <label className="todo-check-label">
                  <input
                    type="checkbox"
                    checked={todo.done}
                    onChange={() => onToggleTodo(todo.id)}
                  />
                  <span className={`todo-text ${todo.done ? 'checked' : ''}`}>{todo.text}</span>
                </label>
                <button
                  type="button"
                  className="mini-btn danger"
                  onClick={() => onDeleteTodo(todo.id)}
                  aria-label="할 일 삭제"
                >
                  ×
                </button>
              </li>
            ))
          )}
        </ul>
      </section>
    </aside>
  )
}
