import { useEffect, useState } from 'react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import { useTranslation } from '../../i18n/LanguageContext'
import { inputClass, labelClass, textareaClass } from '../ui/styles'

const QUICK_MINUTES = [10, 15, 20, 30, 45, 60]

// "Today I learned…": minutes spent and what it was.
export default function LearningLogModal({ open, onClose, goal, onSave }) {
  const { t } = useTranslation()
  const [minutes, setMinutes] = useState('')
  const [text, setText] = useState('')

  useEffect(() => {
    if (!open) return
    const target = goal?.target
    setMinutes(target ? String(target.period === 'day' ? target.minutes : Math.max(5, Math.round(target.minutes / 7))) : '')
    setText('')
  }, [open, goal])

  if (!goal) return null

  function submit(e) {
    e.preventDefault()
    if (!Number(minutes) && !text.trim()) return
    onSave({ minutes: Number(minutes) || 0, text })
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={goal.title}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div>
          <label className={labelClass} htmlFor="learn-text">{t('learnedTodayLabel')}</label>
          <textarea id="learn-text" autoFocus rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('learnedTodayPlaceholder')} className={textareaClass} />
        </div>
        <div>
          <label className={labelClass} htmlFor="learn-min">{t('logMinutes')}</label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {QUICK_MINUTES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMinutes(String(m))}
                aria-pressed={Number(minutes) === m}
                className={`h-8 px-3 rounded-xl border-2 text-[13px] font-extrabold tabular-nums ${Number(minutes) === m ? 'border-purple bg-purpleSoft text-purpleInk' : 'border-border bg-white text-textSecondary'}`}
              >
                {t('minutesShort', { n: m })}
              </button>
            ))}
          </div>
          <input id="learn-min" type="number" min="0" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} className={`${inputClass} tabular-nums`} />
        </div>
        <Button type="submit" disabled={!Number(minutes) && !text.trim()}>{t('logSave')}</Button>
      </form>
    </Modal>
  )
}
