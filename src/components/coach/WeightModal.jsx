import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import { useTranslation } from '../../i18n/LanguageContext'
import { inputClass, labelClass, iconButtonClass } from '../ui/styles'
import { weightEntries } from '../../../supabase/functions/_shared/discipline.js'

// Today's weight, plus the last weigh-ins (to fix a typo).
export default function WeightModal({ open, onClose, weightLog, today, onSave, onRemove }) {
  const { t } = useTranslation()
  const [kg, setKg] = useState('')
  const [error, setError] = useState(false)
  const entries = weightEntries(weightLog).slice(-6).reverse()

  useEffect(() => {
    if (!open) return
    setKg(weightLog?.[today] ? String(weightLog[today]) : '')
    setError(false)
  }, [open, weightLog, today])

  function submit(e) {
    e.preventDefault()
    if (onSave(today, kg)) onClose()
    else setError(true)
  }

  return (
    <Modal open={open} onClose={onClose} title={t('weightTitle')}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div>
          <label className={labelClass} htmlFor="weight-kg">{t('weightToday')}</label>
          <div className="flex items-center gap-2">
            <input
              id="weight-kg"
              type="number"
              inputMode="decimal"
              step="0.1"
              min="20"
              max="400"
              value={kg}
              onChange={(e) => setKg(e.target.value)}
              placeholder="80.5"
              className={`${inputClass} flex-1 min-w-0 tabular-nums`}
              autoFocus
            />
            <span className="shrink-0 text-[15px] font-extrabold text-textSecondary">{t('kg')}</span>
          </div>
          {error && <p className="mt-1.5 text-[12px] font-bold text-coralInk">{t('weightInvalid')}</p>}
          <p className="mt-1.5 text-[12px] font-semibold text-textMuted">{t('weightHint')}</p>
        </div>

        {entries.length > 0 && (
          <ul className="flex flex-col gap-1">
            {entries.map((e) => (
              <li key={e.date} className="flex items-center justify-between rounded-xl bg-surfaceAlt pl-3 pr-1 h-9 text-[13px]">
                <span className="font-bold text-textSecondary tabular-nums">{e.date.slice(5).split('-').reverse().join('.')}</span>
                <span className="flex items-center gap-1">
                  <span className="font-extrabold text-textPrimary tabular-nums">{e.kg} {t('kg')}</span>
                  <button type="button" onClick={() => onRemove(e.date)} className={iconButtonClass} aria-label={t('delete')}>
                    <X size={14} />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <Button type="submit">{t('save')}</Button>
      </form>
    </Modal>
  )
}
