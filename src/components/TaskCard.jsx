import { forwardRef, useEffect, useRef, useState } from 'react'
import { useDraggable } from '@dnd-kit/core'
import { AlarmClock, Check, Lock, X, Pencil } from 'lucide-react'
import { bakuClock, minutesToHm } from '../../supabase/functions/_shared/discipline.js'
import { todayISO } from '../utils/day'
import { useTranslation } from '../i18n/LanguageContext'
import { CATEGORY_LABEL_KEYS, categoryStyles } from '../utils/categories'

function mergeRefs(refs) {
  return (node) => {
    refs.forEach((ref) => {
      if (!ref) return
      if (typeof ref === 'function') ref(node)
      else ref.current = node
    })
  }
}

// `overlay` renders the floating copy shown under the pointer while dragging
// (see KanbanBoard's DragOverlay); the original stays in place as a ghost.
// "today 18:00", "Dec 20 09:30" — Baku time
function dueLabel(t, dueAt) {
  const c = bakuClock(new Date(dueAt))
  const time = minutesToHm(c.minutes)
  if (c.iso === todayISO()) return t('dueToday', { time })
  const [, m, d] = c.iso.split('-')
  return `${Number(d)}.${m} ${time}`
}

const TaskCard = forwardRef(function TaskCard({ task, onStart, onBack, onComplete, onDelete, onEdit, onDetails, overlay = false }, forwardedRef) {
  const { t } = useTranslation()
  const isDone = task.col === 'done'
  const cat = categoryStyles[task.category] ?? categoryStyles.personal
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: overlay ? `overlay-${task.id}` : task.id,
    disabled: overlay,
  })
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState(task.name)
  const inputRef = useRef(null)

  useEffect(() => {
    if (editing && inputRef.current) inputRef.current.select()
  }, [editing])

  function commitEdit() {
    onEdit(task.id, editValue)
    setEditing(false)
  }

  const stateClass = overlay
    ? 'border-blue shadow-[0_10px_24px_rgba(0,0,0,0.18)] rotate-2 cursor-grabbing'
    : isDragging
      ? 'border-dashed border-borderStrong opacity-40'
      : `border-border shadow-[0_2px_0_#E5E7EB] hover:border-borderStrong ${isDone ? 'opacity-80' : ''}`

  return (
    <article
      ref={overlay ? forwardedRef : mergeRefs([forwardedRef, setNodeRef])}
      className={`group rounded-2xl border-2 bg-white p-3 transition-colors ${stateClass}`}
    >
      <div className="flex items-start gap-2.5">
        <button
          onClick={() => !isDone && onComplete(task)}
          disabled={isDone}
          aria-label={t('doneAction')}
          className={`hit mt-0.5 flex h-6 w-6 items-center justify-center rounded-full shrink-0 transition-all ${
            isDone ? 'bg-accent border-2 border-accentDark' : 'border-[2.5px] border-borderStrong hover:border-accent hover:scale-110'
          }`}
        >
          {isDone && <Check size={14} strokeWidth={3.5} className="text-onAccent" />}
        </button>

        <div className="flex-1 min-w-0">
          {editing ? (
            <input
              ref={inputRef}
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitEdit()
                else if (e.key === 'Escape') {
                  setEditValue(task.name)
                  setEditing(false)
                }
              }}
              onBlur={commitEdit}
              className="w-full text-[15px] font-bold outline-none bg-transparent border-b-2 border-blue"
            />
          ) : (
            <div
              {...listeners}
              {...attributes}
              aria-label={task.name}
              className="drag-handle cursor-grab rounded-md active:cursor-grabbing"
            >
              <p className={`text-[15px] leading-snug font-bold break-words ${isDone ? 'text-textMuted line-through' : 'text-textPrimary'}`}>
                {task.name}
              </p>
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold" style={{ background: cat.bg, color: cat.text }}>
              {t(CATEGORY_LABEL_KEYS[task.category])}
            </span>
            {task.dueAt && !overlay && (
              <button
                onClick={() => onDetails?.(task)}
                className={`inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-extrabold tabular-nums whitespace-nowrap ${
                  !isDone && Date.parse(task.dueAt) < Date.now() ? 'bg-pomSoft text-coralInk' : 'bg-surfaceAlt text-textSecondary'
                }`}
              >
                <AlarmClock size={12} strokeWidth={2.6} />
                {dueLabel(t, task.dueAt)}
                {task.critical && <Lock size={11} strokeWidth={2.8} />}
              </button>
            )}
            {task.col === 'todo' && (
              <button
                onClick={() => onStart(task.id)}
                className="press whitespace-nowrap h-7 px-3 rounded-xl bg-blue text-onBlue text-[12px] font-extrabold shadow-[0_3px_0_#0E8FCE]"
              >
                {t('start')}
              </button>
            )}
            {task.col === 'inprog' && (
              <>
                <button
                  onClick={() => onComplete(task)}
                  className="press whitespace-nowrap h-7 px-3 rounded-xl bg-accent text-onAccent text-[12px] font-extrabold shadow-[0_3px_0_#46A302]"
                >
                  {t('doneAction')}
                </button>
                <button onClick={() => onBack(task.id)} className="h-7 px-1.5 text-[12px] font-extrabold text-textMuted hover:text-textSecondary whitespace-nowrap">
                  {t('back')}
                </button>
              </>
            )}
            <span className="ml-auto flex items-center -mr-1">
                {!isDone && !editing && onDetails && (
                  <button
                    onClick={() => onDetails(task)}
                    className="hit flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-textMuted transition-colors hover:bg-surfaceAlt hover:text-textSecondary"
                    aria-label={t('taskDetails')}
                    title={t('taskDetails')}
                  >
                    <AlarmClock size={14} strokeWidth={2.5} />
                  </button>
                )}
                {!isDone && !editing && (
                  <button
                    onClick={() => {
                      setEditValue(task.name)
                      setEditing(true)
                    }}
                    className="hit flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-textMuted transition-colors hover:bg-surfaceAlt hover:text-textSecondary"
                    aria-label={t('edit')}
                  >
                    <Pencil size={13} strokeWidth={2.5} />
                  </button>
                )}
            </span>
          </div>
        </div>

        <div className="flex items-center shrink-0 -mr-1 -mt-1">
          <button
            onClick={() => onDelete(task.id)}
            className="hit flex h-7 w-7 items-center justify-center rounded-lg text-textMuted transition-colors hover:bg-pomSoft hover:text-coralInk"
            aria-label={t('delete')}
          >
            <X size={15} strokeWidth={2.5} />
          </button>
        </div>
      </div>
    </article>
  )
})

export default TaskCard
