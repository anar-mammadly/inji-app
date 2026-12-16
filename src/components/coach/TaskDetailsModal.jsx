import { useEffect, useState } from 'react'
import { Lock, Sparkles } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import TimeInput24 from '../TimeInput24'
import { useTranslation } from '../../i18n/LanguageContext'
import { askConsequence } from '../../lib/coachApi'
import { bakuClock, bakuInstant, minutesToHm } from '../../../supabase/functions/_shared/discipline.js'
import { todayISO } from '../../utils/day'
import { inputClass, labelClass } from '../ui/styles'

const REMIND_BEFORE = [0, 10, 30, 60, 120]

// When a board task is due, when to remind ahead, whether it holds the lock,
// and what putting it off would cost (asked of the AI, kept on the task).
export default function TaskDetailsModal({ open, onClose, task, onSave, signedIn }) {
  const { t, lang } = useTranslation()
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [before, setBefore] = useState(0)
  const [critical, setCritical] = useState(false)
  const [consequence, setConsequence] = useState('')
  const [asking, setAsking] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!open || !task) return
    if (task.dueAt) {
      const c = bakuClock(new Date(task.dueAt))
      setDate(c.iso)
      setTime(minutesToHm(c.minutes))
      const gap = task.remindAt ? Math.round((Date.parse(task.dueAt) - Date.parse(task.remindAt)) / 60000) : 0
      setBefore(REMIND_BEFORE.includes(gap) ? gap : 0)
    } else {
      setDate('')
      setTime('')
      setBefore(0)
    }
    setCritical(!!task.critical)
    setConsequence(task.consequence || '')
    setError(null)
  }, [open, task])

  if (!task) return null

  function save(e) {
    e.preventDefault()
    let dueAt = null
    let remindAt = null
    if (date) {
      const due = bakuInstant(date, time || '23:59')
      dueAt = due.toISOString()
      if (before) remindAt = new Date(due.getTime() - before * 60000).toISOString()
    }
    onSave({ dueAt, remindAt, critical, consequence: consequence || null })
    onClose()
  }

  async function ask() {
    setAsking(true)
    setError(null)
    try {
      const { text } = await askConsequence({ title: task.name, kind: 'task', lang })
      setConsequence(text)
    } catch {
      setError(t('coachUnavailable'))
    } finally {
      setAsking(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={task.name}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="grid grid-cols-[1fr_auto] gap-3 items-end">
          <div className="min-w-0">
            <label className={labelClass} htmlFor="task-due-date">{t('dueDate')}</label>
            <input id="task-due-date" type="date" value={date} min={todayISO()} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </div>
          <div>
            <div className={labelClass}>{t('dueTime')}</div>
            <TimeInput24 value={time} onChange={setTime} />
          </div>
        </div>
        {!date && (
          <div className="flex gap-2">
            <button type="button" onClick={() => { setDate(todayISO()); if (!time) setTime('18:00') }} className="h-8 px-3 rounded-xl border-2 border-border text-[13px] font-bold text-textSecondary">{t('today')}</button>
          </div>
        )}

        {date && (
          <div>
            <div className={labelClass}>{t('remindBefore')}</div>
            <div className="flex flex-wrap gap-1.5">
              {REMIND_BEFORE.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setBefore(m)}
                  aria-pressed={before === m}
                  className={`h-8 px-3 rounded-xl border-2 text-[13px] font-extrabold ${before === m ? 'border-blue bg-blueSoft text-blueInk' : 'border-border bg-white text-textSecondary'}`}
                >
                  {m === 0 ? t('remindNone') : m >= 60 ? t('hoursShort', { n: m / 60 }) : t('minutesShort', { n: m })}
                </button>
              ))}
            </div>
          </div>
        )}

        <label className="flex items-start gap-3 rounded-2xl border-2 border-border p-3 cursor-pointer">
          <input type="checkbox" checked={critical} onChange={(e) => setCritical(e.target.checked)} className="mt-1 h-4 w-4 accent-[#FF4B4B]" />
          <span>
            <span className="flex items-center gap-1.5 text-[14px] font-extrabold text-textPrimary"><Lock size={14} /> {t('criticalLabel')}</span>
            <span className="block text-[12px] font-semibold text-textMuted">{t('criticalHint')}</span>
          </span>
        </label>

        <div className="rounded-2xl bg-surfaceAlt p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-extrabold text-textSecondary">{t('consequenceTitle')}</span>
            {signedIn && (
              <button type="button" onClick={ask} disabled={asking} className="inline-flex items-center gap-1 h-8 px-3 rounded-xl bg-purple text-white text-[12px] font-extrabold disabled:opacity-50">
                <Sparkles size={14} /> {asking ? t('coachThinking') : consequence ? t('consequenceAgain') : t('consequenceAsk')}
              </button>
            )}
          </div>
          {consequence ? <p className="text-[14px] text-textPrimary whitespace-pre-wrap">{consequence}</p> : <p className="text-[13px] text-textMuted">{signedIn ? t('consequenceEmpty') : t('coachSignInNeeded')}</p>}
          {error && <p className="text-[12px] font-bold text-coralInk">{error}</p>}
        </div>

        <div className="flex gap-2">
          {task.dueAt && (
            <Button type="button" variant="secondary" onClick={() => { onSave({ dueAt: null, remindAt: null }); onClose() }}>
              {t('dueClear')}
            </Button>
          )}
          <Button type="submit" className="flex-1">{t('save')}</Button>
        </div>
      </form>
    </Modal>
  )
}
