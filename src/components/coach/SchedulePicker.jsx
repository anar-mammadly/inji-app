import { useTranslation } from '../../i18n/LanguageContext'
import Segmented from '../ui/Segmented'

export const WEEKDAY_KEYS = ['wdMon', 'wdTue', 'wdWed', 'wdThu', 'wdFri', 'wdSat', 'wdSun']

// every day · these weekdays · N times a week
export default function SchedulePicker({ value, onChange }) {
  const { t } = useTranslation()
  const schedule = value || { type: 'daily' }
  const days = schedule.days || []

  return (
    <div className="flex flex-col gap-2">
      <Segmented
        className="w-full"
        size="sm"
        value={schedule.type}
        onChange={(type) =>
          onChange(type === 'weekdays' ? { type, days: days.length ? days : [1, 3, 5] } : type === 'timesPerWeek' ? { type, times: schedule.times || 3 } : { type })
        }
        options={[
          { value: 'daily', label: t('scheduleDaily') },
          { value: 'weekdays', label: t('scheduleWeekdays') },
          { value: 'timesPerWeek', label: t('scheduleTimes') },
        ]}
      />
      {schedule.type === 'weekdays' && (
        <div className="grid grid-cols-7 gap-1">
          {WEEKDAY_KEYS.map((key, i) => {
            const day = i + 1
            const on = days.includes(day)
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ type: 'weekdays', days: on ? days.filter((d) => d !== day) : [...days, day].sort() })}
                className={`h-10 rounded-xl border-2 text-[12px] font-extrabold ${on ? 'border-orange bg-orangeSoft text-orangeInk' : 'border-border bg-white text-textMuted'}`}
              >
                {t(key)}
              </button>
            )
          })}
        </div>
      )}
      {schedule.type === 'timesPerWeek' && (
        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={schedule.times === n}
              onClick={() => onChange({ type: 'timesPerWeek', times: n })}
              className={`h-10 w-10 rounded-xl border-2 text-[14px] font-extrabold tabular-nums ${schedule.times === n ? 'border-orange bg-orangeSoft text-orangeInk' : 'border-border bg-white text-textMuted'}`}
            >
              {n}
            </button>
          ))}
          <span className="text-[13px] font-bold text-textSecondary">{t('timesPerWeekSuffix')}</span>
        </div>
      )}
    </div>
  )
}

export function scheduleLabel(t, schedule) {
  if (!schedule || schedule.type === 'daily') return t('scheduleDaily')
  if (schedule.type === 'timesPerWeek') return t('scheduleTimesN', { n: schedule.times })
  return (schedule.days || []).map((d) => t(WEEKDAY_KEYS[d - 1])).join(', ')
}
