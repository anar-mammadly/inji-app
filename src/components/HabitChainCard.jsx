import { useEffect, useMemo, useState } from 'react'
import { AlarmClock, CalendarCheck, Compass, Flame, MessageCircle, PartyPopper, Pencil, Plus, Settings2, Weight, X } from 'lucide-react'
import { todayISO } from '../utils/day'
import { useTranslation } from '../i18n/LanguageContext'
import HabitChainLinks from './HabitChainLinks'
import HabitLogModal from './coach/HabitLogModal'
import ChatSheet from './coach/ChatSheet'
import WeightModal from './coach/WeightModal'
import SchedulePicker, { WEEKDAY_KEYS, scheduleLabel } from './coach/SchedulePicker'
import Modal from './ui/Modal'
import TimeInput24 from './TimeInput24'
import Card from './ui/Card'
import Button from './ui/Button'
import ProgressBar from './ui/ProgressBar'
import { chainLinks, habitStreak } from '../utils/habitDates'
import { habitDueOn, habitEntry, habitWeekCount, normalizeSchedule, tracksWeight, weekStartISO, weekdayOf, weightTrend } from '../../supabase/functions/_shared/discipline.js'
import { inputClass, chipClass, iconButtonClass, labelClass } from './ui/styles'

// soft tint of the habit's own color for badges / chips
function tint(color, alpha = '22') {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}${alpha}` : '#F1F4F9'
}

function HabitSettingsModal({ open, onClose, habit, onSave, onAddOption, onDeleteOption }) {
  const { t } = useTranslation()
  const [name, setName] = useState(habit.name)
  const [schedule, setSchedule] = useState(normalizeSchedule(habit.schedule))
  const [time, setTime] = useState(habit.reminderTime || '')
  const [minutesGoal, setMinutesGoal] = useState(habit.minutesGoal ? String(habit.minutesGoal) : '')
  const [targetDays, setTargetDays] = useState(String(habit.targetDays || 30))
  const [newOption, setNewOption] = useState('')
  const [trackWeight, setTrackWeight] = useState(tracksWeight(habit))

  function save(e) {
    e.preventDefault()
    onSave({
      name,
      schedule,
      reminderTime: time || null,
      minutesGoal: Number(minutesGoal) > 0 ? Number(minutesGoal) : null,
      targetDays: Math.max(1, parseInt(targetDays, 10) || habit.targetDays || 30),
      trackWeight,
    })
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={t('habitSettings')}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <div>
          <label className={labelClass} htmlFor="hs-name">{t('habitNamePlaceholder')}</label>
          <input id="hs-name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </div>
        <div>
          <div className={labelClass}>{t('scheduleLabel')}</div>
          <SchedulePicker value={schedule} onChange={setSchedule} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className={labelClass}>{t('habitTime')}</div>
            <div className="flex items-center gap-2">
              <TimeInput24 size="sm" value={time} onChange={setTime} />
              {time && (
                <button type="button" onClick={() => setTime('')} className={iconButtonClass} aria-label={t('remindNone')}>
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
          <div>
            <label className={labelClass} htmlFor="hs-min">{t('habitMinutesGoal')}</label>
            <input id="hs-min" type="number" min="0" value={minutesGoal} onChange={(e) => setMinutesGoal(e.target.value)} className={`${inputClass} !h-9 tabular-nums`} />
          </div>
        </div>
        <div>
          <label className={labelClass} htmlFor="hs-target">{t('challengeLength')}</label>
          <input id="hs-target" type="number" min="1" value={targetDays} onChange={(e) => setTargetDays(e.target.value)} className={`${inputClass} tabular-nums`} />
        </div>
        <label className="flex items-start gap-3 rounded-2xl border-2 border-border p-3 cursor-pointer">
          <input type="checkbox" checked={trackWeight} onChange={(e) => setTrackWeight(e.target.checked)} className="mt-1 h-5 w-5 accent-[#58CC02]" />
          <span className="min-w-0">
            <span className="flex items-center gap-1.5 text-[14px] font-extrabold text-textPrimary">
              <Weight size={15} strokeWidth={2.6} /> {t('weightTrack')}
            </span>
            <span className="block text-[12px] font-semibold text-textMuted">{t('weightTrackHint')}</span>
          </span>
        </label>
        <div>
          <div className={labelClass}>{t('subOptionsLabel')}</div>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {(habit.subOptions || []).map((o) => (
              <span key={o} className={`${chipClass} h-8 pl-3 pr-1 bg-accentSoft text-accentInk`}>
                {o}
                <button type="button" onClick={() => onDeleteOption(o)} className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-white/60" aria-label={t('deleteOption')}>
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newOption}
              onChange={(e) => setNewOption(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (newOption.trim()) onAddOption(newOption)
                  setNewOption('')
                }
              }}
              placeholder={t('newOptionPlaceholder')}
              className={`${inputClass} flex-1 min-w-0`}
            />
            <Button type="button" variant="secondary" onClick={() => { if (newOption.trim()) onAddOption(newOption); setNewOption('') }}>
              <Plus size={16} />
            </Button>
          </div>
        </div>
        <Button type="submit">{t('save')}</Button>
      </form>
    </Modal>
  )
}

// a tiny line of the last weigh-ins
function Sparkline({ values, color }) {
  if (values.length < 2) return null
  const w = 84
  const h = 28
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const points = values.map((v, i) => `${((i / (values.length - 1)) * (w - 4) + 2).toFixed(1)},${(h - 3 - ((v - min) / span) * (h - 6)).toFixed(1)}`)
  const [lx, ly] = points[points.length - 1].split(',')
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0" aria-hidden="true">
      <polyline points={points.join(' ')} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={lx} cy={ly} r="3" fill={color} />
    </svg>
  )
}

function WeightPanel({ weightLog, today, color, onOpen }) {
  const { t } = useTranslation()
  const trend = weightTrend(weightLog, today)
  if (!trend) {
    return (
      <button
        onClick={onOpen}
        className="flex items-center gap-2 rounded-2xl border-2 border-dashed border-border px-3 py-2 text-left text-[13px] font-extrabold text-textSecondary hover:border-borderStrong"
      >
        <Weight size={16} strokeWidth={2.6} className="shrink-0" />
        <span className="min-w-0">{t('weightFirst')}</span>
      </button>
    )
  }
  const change = trend.change14 ?? (trend.entries.length > 1 ? trend.totalChange : null)
  return (
    <button onClick={onOpen} className="flex items-center gap-3 rounded-2xl border-2 border-border px-3 py-2 text-left hover:border-borderStrong">
      <Weight size={18} strokeWidth={2.6} className="shrink-0 text-textSecondary" />
      <span className="flex-1 min-w-0">
        <span className="flex flex-wrap items-baseline gap-x-1.5 tabular-nums">
          <span className="text-[15px] font-extrabold text-textPrimary whitespace-nowrap">
            {trend.latest.kg} {t('kg')}
          </span>
          {change != null && change !== 0 && (
            <span className="text-[12px] font-extrabold whitespace-nowrap text-textSecondary">
              {change > 0 ? '+' : ''}
              {change} {t('kg')}
              <span className="font-bold text-textMuted"> · {trend.change14 != null ? t('weightIn2Weeks') : t('weightSinceStart')}</span>
            </span>
          )}
        </span>
        <span className={`block text-[12px] font-semibold ${trend.due ? 'text-coralInk' : 'text-textMuted'}`}>
          {trend.due ? t('weightDue', { n: trend.daysSinceLast }) : t('weightLogged', { date: trend.latest.date.slice(5).split('-').reverse().join('.') })}
        </span>
      </span>
      <Sparkline values={trend.entries.map((e) => e.kg)} color={color} />
    </button>
  )
}

export default function HabitChainCard({
  habit,
  log,
  onDelete,
  onAddOption,
  onDeleteOption,
  onUpdate,
  onLog,
  onUnlog,
  signedIn,
  profile = null,
  onProfileChange,
  autoChat = false,
  weightLog = {},
  onLogWeight,
  onRemoveWeight,
}) {
  const { t } = useTranslation()
  const todayKey = todayISO()
  const [weightOpen, setWeightOpen] = useState(false)
  const [logDate, setLogDate] = useState(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(autoChat && signedIn)
  useEffect(() => {
    if (autoChat && signedIn) setChatOpen(true)
  }, [autoChat, signedIn])

  const schedule = normalizeSchedule(habit.schedule)
  const color = habit.color || '#FF4B4B'
  const targetDays = habit.targetDays || 30
  const links = useMemo(() => chainLinks(habit, log, todayKey), [habit, log, todayKey])
  const filledCount = links.filter((l) => l.filled).length
  const isComplete = filledCount >= targetDays
  const streak = habitStreak(habit, log, todayKey)
  const todayEntry = habitEntry(log[todayKey])
  const dueToday = habitDueOn(habit, log, todayKey).due
  const weekCount = habitWeekCount(log, todayKey)
  const displayName = habit.kind === 'sport' && habit.name === 'Sport' ? t('habitSportName') : habit.name
  const weekdayLabel = (iso) => t(WEEKDAY_KEYS[weekdayOf(iso) - 1])

  // total minutes logged this week
  const weekStart = weekStartISO(todayKey)
  const weekMinutes = Object.entries(log)
    .filter(([d]) => d >= weekStart && d <= todayKey)
    .reduce((sum, [, v]) => sum + (habitEntry(v)?.minutes || 0), 0)

  function selectLink(link) {
    setLogDate(link.date || todayKey)
  }

  return (
    <Card className="min-w-0 flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div
          className="shrink-0 flex flex-col items-center justify-center h-12 w-12 rounded-2xl"
          style={{ background: isComplete ? '#DFFAB8' : streak.value > 0 ? '#FFE8CC' : '#F1F4F9' }}
          title={streak.unit === 'weeks' ? t('streakWeeks', { n: streak.value }) : t('streak', { n: streak.value })}
        >
          {isComplete ? (
            <PartyPopper size={20} strokeWidth={2.5} className="text-accentInk" />
          ) : (
            <Flame size={20} strokeWidth={2.5} className={streak.value > 0 ? 'text-orange' : 'text-borderStrong'} fill={streak.value > 0 ? '#FFC800' : 'none'} />
          )}
          <span className={`text-[12px] leading-none font-extrabold tabular-nums mt-0.5 ${isComplete ? 'text-accentInk' : streak.value > 0 ? 'text-orangeInk' : 'text-textMuted'}`}>
            {isComplete ? filledCount : streak.value}
          </span>
        </div>

        <div className="flex-1 min-w-0">
          <h2 className="text-[17px] leading-6 py-1 font-extrabold text-textPrimary line-clamp-2 break-words [overflow-wrap:anywhere]" title={displayName}>{displayName}</h2>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <span className={chipClass} style={{ background: tint(color), color: '#3C3C3C' }}>
              <CalendarCheck size={12} strokeWidth={2.6} /> {scheduleLabel(t, schedule)}
            </span>
            {habit.reminderTime && (
              <span className={`${chipClass} bg-surfaceAlt text-textSecondary tabular-nums`}>
                <AlarmClock size={12} strokeWidth={2.6} /> {habit.reminderTime}
              </span>
            )}
            <span className={chipClass} style={isComplete ? { background: '#DFFAB8', color: '#2A6E00' } : { background: '#F1F4F9', color: '#4B5563' }}>
              {isComplete ? t('challengeComplete') : t('challengeProgress', { done: filledCount, total: targetDays })}
            </span>
          </div>
        </div>

        <div className="flex shrink-0 -mr-1">
          <button onClick={() => setSettingsOpen(true)} className={iconButtonClass} aria-label={t('habitSettings')}>
            <Settings2 size={16} strokeWidth={2.5} />
          </button>
          <button onClick={onDelete} className={`${iconButtonClass} hover:!bg-pomSoft hover:!text-coralInk`} aria-label={t('deleteHabit')}>
            <X size={16} strokeWidth={2.5} />
          </button>
        </div>
      </div>

      {signedIn && !profile && (
        <button
          onClick={() => setChatOpen(true)}
          className="flex items-center gap-2 rounded-2xl border-2 border-dashed border-blue bg-blueSoft px-3 py-2 text-left text-[13px] font-extrabold text-blueInk"
        >
          <Compass size={16} strokeWidth={2.6} className="shrink-0" />
          <span className="min-w-0">{t('intakeStart')}</span>
        </button>
      )}

      {schedule.type === 'timesPerWeek' ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between text-[12px] font-extrabold text-textSecondary">
            <span>{t('habitWeekProgress', { done: weekCount, total: schedule.times })}</span>
            {weekMinutes > 0 && <span className="tabular-nums">{t('minutesShort', { n: weekMinutes })}</span>}
          </div>
          <ProgressBar value={Math.min(weekCount, schedule.times)} max={schedule.times} color={weekCount >= schedule.times ? '#58CC02' : color} height={10} />
        </div>
      ) : (
        <ProgressBar value={filledCount} max={targetDays} color={isComplete ? '#58CC02' : color} height={10} />
      )}

      {/* today */}
      <div className="flex flex-wrap items-center gap-2">
        {todayEntry ? (
          <button onClick={() => setLogDate(todayKey)} className="flex-1 min-w-0 text-left rounded-2xl bg-accentSoft px-3 py-2">
            <span className="flex items-center gap-1.5 text-[13px] font-extrabold text-accentInk">
              <Pencil size={12} /> {t('habitDoneToday')}
              {todayEntry.minutes ? ` · ${t('minutesShort', { n: todayEntry.minutes })}` : ''}
              {todayEntry.option ? ` · ${todayEntry.option}` : ''}
            </span>
            {todayEntry.note && <span className="block text-[13px] text-textSecondary truncate">{todayEntry.note}</span>}
          </button>
        ) : (
          <Button onClick={() => setLogDate(todayKey)} className="flex-1" variant={dueToday ? 'primary' : 'secondary'}>
            {dueToday ? t('habitLogToday') : t('habitLogExtra')}
          </Button>
        )}
        <Button variant="secondary" onClick={() => setChatOpen(true)} aria-label={t('coachTalk')}>
          <MessageCircle size={16} strokeWidth={2.6} />
          <span className="hidden sm:inline">{t('coachTalkShort')}</span>
        </Button>
      </div>

      {tracksWeight(habit) && onLogWeight && <WeightPanel weightLog={weightLog} today={todayKey} color={color} onOpen={() => setWeightOpen(true)} />}

      <HabitChainLinks links={links} color={color} onSelect={selectLink} weekdayLabel={schedule.type === 'daily' ? null : weekdayLabel} />

      <HabitLogModal
        open={!!logDate}
        onClose={() => setLogDate(null)}
        habit={habit}
        dateLabel={logDate && logDate !== todayKey ? `${weekdayLabel(logDate)} ${Number(logDate.slice(8))}.${logDate.slice(5, 7)}` : ''}
        initial={logDate ? habitEntry(log[logDate]) : null}
        onSave={(entry) => onLog(logDate, entry)}
        onRemove={() => onUnlog(logDate)}
      />
      {onLogWeight && (
        <WeightModal open={weightOpen} onClose={() => setWeightOpen(false)} weightLog={weightLog} today={todayKey} onSave={onLogWeight} onRemove={onRemoveWeight} />
      )}
      {settingsOpen && (
        <HabitSettingsModal
          open
          onClose={() => setSettingsOpen(false)}
          habit={habit}
          onSave={onUpdate}
          onAddOption={onAddOption}
          onDeleteOption={onDeleteOption}
        />
      )}
      <ChatSheet
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        thread={`habit:${habit.id}`}
        title={displayName}
        signedIn={signedIn}
        starter={t('habitChatStarter')}
        intakeCapable
        profile={profile}
        onProfileChange={onProfileChange}
      />
    </Card>
  )
}
