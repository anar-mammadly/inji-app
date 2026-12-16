import { useEffect, useState } from 'react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import { useTranslation } from '../../i18n/LanguageContext'
import { inputClass, labelClass, textareaClass } from '../ui/styles'

const QUICK_MINUTES = [15, 30, 45, 60, 90, 120]

// "I did it": how long, which kind (the habit's options) and a note.
export default function HabitLogModal({ open, onClose, habit, initial, onSave, onRemove, dateLabel }) {
  const { t } = useTranslation()
  const [minutes, setMinutes] = useState('')
  const [option, setOption] = useState(null)
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!open) return
    setMinutes(initial?.minutes ? String(initial.minutes) : habit?.minutesGoal ? String(habit.minutesGoal) : '')
    setOption(initial?.option || null)
    setNote(initial?.note || '')
  }, [open, initial, habit])

  if (!habit) return null
  const options = habit.subOptions || []

  function submit(e) {
    e.preventDefault()
    onSave({ minutes: Number(minutes) || null, option, note })
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={`${habit.name}${dateLabel ? ` · ${dateLabel}` : ''}`}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div>
          <label className={labelClass} htmlFor="habit-minutes">{t('logMinutes')}</label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {QUICK_MINUTES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMinutes(String(m))}
                aria-pressed={Number(minutes) === m}
                className={`h-8 px-3 rounded-xl border-2 text-[13px] font-extrabold tabular-nums ${Number(minutes) === m ? 'border-blue bg-blueSoft text-blueInk' : 'border-border bg-white text-textSecondary'}`}
              >
                {m >= 60 ? t('hoursShort', { n: m / 60 }) : t('minutesShort', { n: m })}
              </button>
            ))}
          </div>
          <input id="habit-minutes" type="number" min="0" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder={t('logMinutesPlaceholder')} className={`${inputClass} tabular-nums`} />
        </div>

        {options.length > 0 && (
          <div>
            <div className={labelClass}>{t('logKind')}</div>
            <div className="flex flex-wrap gap-1.5">
              {options.map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setOption(option === o ? null : o)}
                  aria-pressed={option === o}
                  className={`h-9 px-3.5 rounded-xl border-2 text-[13px] font-bold ${option === o ? 'border-accent bg-accentSoft text-accentInk' : 'border-border bg-white text-textPrimary'}`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <label className={labelClass} htmlFor="habit-note">{t('logNote')}</label>
          <textarea id="habit-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('logNotePlaceholder')} className={textareaClass} />
        </div>

        <div className="flex gap-2">
          {initial && onRemove && (
            <Button type="button" variant="secondary" onClick={() => { onRemove(); onClose() }}>
              {t('logUndo')}
            </Button>
          )}
          <Button type="submit" className="flex-1">{t('logSave')}</Button>
        </div>
      </form>
    </Modal>
  )
}
