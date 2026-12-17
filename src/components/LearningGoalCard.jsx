import { useEffect, useState } from 'react'
import { format, parseISO } from 'date-fns'
import { X, BookOpen, Brain, GraduationCap, Sparkles, Bell, CalendarDays, Timer, MessageCircle, PenLine, Compass } from 'lucide-react'
import Button from './ui/Button'
import Modal from './ui/Modal'
import Segmented from './ui/Segmented'
import TimeInput24 from './TimeInput24'
import ChatSheet from './coach/ChatSheet'
import LearningLogModal from './coach/LearningLogModal'
import { todayISO } from '../utils/day'
import { learningMinutes, normalizeLearningTarget, quizNotes, quizOn, weekStartISO } from '../../supabase/functions/_shared/discipline.js'
import { inputClass, labelClass } from './ui/styles'
import { useTranslation } from '../i18n/LanguageContext'
import { requestNotificationPermission } from '../hooks/useReminders'
import ProgressBar from './ui/ProgressBar'
import { chipClass, iconButtonClass } from './ui/styles'

// each learning sub-category gets its own candy color + icon
export const SUB_CATEGORY_STYLES = {
  books: { icon: BookOpen, color: '#FF9600', dark: '#8F4B00', soft: '#FFE8CC' },
  courses: { icon: GraduationCap, color: '#1CB0F6', dark: '#086393', soft: '#DDF4FF' },
  skills: { icon: Sparkles, color: '#CE82FF', dark: '#7429C4', soft: '#F3E4FF' },
}

const REMINDER_OPTIONS = [
  { minutes: null },
  { minutes: 60 },
  { minutes: 180 },
  { minutes: 360 },
  { minutes: 1440 },
]

function TargetModal({ open, onClose, goal, onSave }) {
  const { t } = useTranslation()
  const target = normalizeLearningTarget(goal.target)
  const [minutes, setMinutes] = useState(target ? String(target.minutes) : '10')
  const [period, setPeriod] = useState(target?.period || 'day')
  const [time, setTime] = useState(goal.reminderTime || '')

  function save(e) {
    e.preventDefault()
    const m = parseInt(minutes, 10)
    onSave({ target: m > 0 ? { minutes: m, period } : null, reminderTime: time || null })
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title={t('learnTargetTitle')}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="grid grid-cols-[110px_1fr] gap-3 items-end">
          <div>
            <label className={labelClass} htmlFor="lt-min">{t('learnTargetMinutes')}</label>
            <input id="lt-min" type="number" min="0" value={minutes} onChange={(e) => setMinutes(e.target.value)} className={`${inputClass} tabular-nums`} />
          </div>
          <Segmented
            value={period}
            onChange={setPeriod}
            options={[
              { value: 'day', label: t('perDay') },
              { value: 'week', label: t('perWeek') },
            ]}
          />
        </div>
        <div>
          <div className={labelClass}>{t('learnReminderTime')}</div>
          <TimeInput24 size="sm" value={time} onChange={setTime} />
        </div>
        <p className="text-[12px] font-semibold text-textMuted">{t('learnTargetHint')}</p>
        <div className="flex gap-2">
          {target && (
            <Button type="button" variant="secondary" onClick={() => { onSave({ target: null, reminderTime: null }); onClose() }}>
              {t('remove')}
            </Button>
          )}
          <Button type="submit" className="flex-1">{t('save')}</Button>
        </div>
      </form>
    </Modal>
  )
}

export default function LearningGoalCard({ goal, onUpdateProgress, onSetReminder, onDelete, journalEntries = [], onLog, onUpdateGoal, signedIn, profile = null, onProfileChange, autoChat = false }) {
  const { t } = useTranslation()
  const [logOpen, setLogOpen] = useState(false)
  const [targetOpen, setTargetOpen] = useState(false)
  const [quizOpen, setQuizOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(autoChat && signedIn)
  useEffect(() => {
    if (autoChat && signedIn) setChatOpen(true)
  }, [autoChat, signedIn])
  const today = todayISO()
  const target = normalizeLearningTarget(goal.target)
  const spent = target ? learningMinutes(journalEntries, goal.id, target.period === 'day' ? today : weekStartISO(today), today) : 0
  const recent = journalEntries.filter((e) => e.goalId === goal.id).slice(-3).reverse()
  const canQuiz = quizNotes(journalEntries, goal.id, today).length > 0
  const todayQuiz = quizOn(goal, today)
  const lastQuiz = (goal.quizzes || []).at(-1)

  function saveQuiz(result) {
    const rest = (goal.quizzes || []).filter((q) => q.date !== today)
    onUpdateGoal(goal.id, { quizzes: [...rest, { date: today, score: result.score, total: result.total }].slice(-60) })
  }
  const [value, setValue] = useState(goal.currentProgress)
  const s = SUB_CATEGORY_STYLES[goal.subCategory] ?? SUB_CATEGORY_STYLES.skills
  const Icon = s.icon
  const isComplete = goal.targetProgress > 0 && goal.currentProgress >= goal.targetProgress

  function commitProgress() {
    const n = parseInt(value, 10)
    if (!Number.isNaN(n)) onUpdateProgress(n)
  }

  async function handleReminderChange(minutes) {
    if (minutes) {
      const granted = await requestNotificationPermission()
      if (!granted) return
    }
    onSetReminder(minutes)
  }

  return (
    <article className="rounded-3xl border-2 border-border bg-surface p-4 sm:p-5 flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl" style={{ background: s.soft }}>
          <Icon size={22} strokeWidth={2.5} style={{ color: s.color }} />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-[17px] leading-snug font-extrabold text-textPrimary break-words">{goal.title}</h3>
          <div className="mt-1 flex items-center gap-1.5 text-[12px] font-semibold text-textMuted">
            <CalendarDays size={13} strokeWidth={2.5} className="shrink-0" />
            <span className="tabular-nums">
              {format(parseISO(goal.startDate), 'd MMM')}
              {goal.targetDate && ` → ${format(parseISO(goal.targetDate), 'd MMM yyyy')}`}
            </span>
          </div>
        </div>
        <button
          onClick={onDelete}
          className={`${iconButtonClass} -mr-1.5 -mt-1 shrink-0 hover:!bg-pomSoft hover:!text-coralInk`}
          aria-label={t('delete')}
        >
          <X size={16} strokeWidth={2.6} />
        </button>
      </div>

      <div className="rounded-2xl bg-surfaceAlt p-3 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <input
            type="number"
            min="0"
            max={goal.targetProgress}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onBlur={commitProgress}
            onKeyDown={(e) => e.key === 'Enter' && commitProgress()}
            className="w-20 h-9 px-2.5 rounded-xl border-2 border-border bg-white text-right text-[14px] font-bold tabular-nums text-textPrimary outline-none transition-colors focus:border-blue"
          />
          <span className="min-w-0 truncate text-[14px] font-semibold text-textSecondary">
            / <span className="tabular-nums">{goal.targetProgress}</span> {goal.unit}
          </span>
          {isComplete && (
            <span className={`${chipClass} ml-auto shrink-0 bg-accentSoft text-accentInk`}>{t('goalsDone')}</span>
          )}
        </div>
        <ProgressBar
          value={goal.currentProgress}
          max={goal.targetProgress}
          color={isComplete ? '#58CC02' : s.color}
          trackClassName="bg-white"
          showLabel
        />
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

      {/* time on it: "10 min a day of English" */}
      <div className="rounded-2xl border-2 border-border p-3 flex flex-col gap-2.5">
        {target ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <button onClick={() => setTargetOpen(true)} className="flex items-center gap-1.5 text-[13px] font-extrabold text-textSecondary hover:text-textPrimary">
                <Timer size={14} strokeWidth={2.6} style={{ color: s.color }} />
                {t(target.period === 'day' ? 'learnDayProgress' : 'learnWeekProgress', { spent, total: target.minutes })}
                {goal.reminderTime ? ` · ${goal.reminderTime}` : ''}
              </button>
              {spent >= target.minutes && <span className={`${chipClass} bg-accentSoft text-accentInk`}>✓</span>}
            </div>
            <ProgressBar value={Math.min(spent, target.minutes)} max={target.minutes} color={spent >= target.minutes ? '#58CC02' : s.color} height={8} />
          </>
        ) : (
          <button onClick={() => setTargetOpen(true)} className="flex items-center gap-1.5 text-[13px] font-extrabold text-blueInk hover:underline self-start">
            <Timer size={14} strokeWidth={2.6} /> {t('learnSetTarget')}
          </button>
        )}
        <div className="flex gap-2">
          <Button size="sm" className="flex-1" onClick={() => setLogOpen(true)}>
            <PenLine size={14} strokeWidth={2.6} /> {t('learnedTodayButton')}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setChatOpen(true)} aria-label={t('coachTalk')}>
            <MessageCircle size={14} strokeWidth={2.6} />
          </Button>
        </div>
        {signedIn && (canQuiz || lastQuiz) && (
          <button
            onClick={() => canQuiz && setQuizOpen(true)}
            disabled={!canQuiz}
            className="flex items-center gap-2 rounded-xl bg-surfaceAlt px-3 py-2 text-left text-[13px] font-extrabold text-textSecondary enabled:hover:text-textPrimary disabled:opacity-70"
          >
            <Brain size={15} strokeWidth={2.6} className="shrink-0" style={{ color: s.color }} />
            <span className="flex-1 min-w-0">
              {todayQuiz ? t('quizDoneToday', { score: todayQuiz.score, total: todayQuiz.total }) : canQuiz ? t('quizStart') : t('quizNeedNotes')}
            </span>
            {!todayQuiz && lastQuiz && <span className="shrink-0 text-[12px] font-bold text-textMuted tabular-nums">{t('quizLast', { score: lastQuiz.score, total: lastQuiz.total })}</span>}
          </button>
        )}
        {recent.length > 0 && (
          <ul className="flex flex-col gap-1">
            {recent.map((e) => (
              <li key={e.id} className="text-[12px] text-textSecondary truncate">
                <span className="font-extrabold tabular-nums">{e.date.slice(5).split('-').reverse().join('.')}</span>
                {e.minutes ? ` · ${t('minutesShort', { n: e.minutes })}` : ''}
                {e.text ? ` · ${e.text}` : e.source === 'focus' ? ` · ${t('learnFromFocus')}` : ''}
              </li>
            ))}
          </ul>
        )}
      </div>

      <LearningLogModal open={logOpen} onClose={() => setLogOpen(false)} goal={goal} onSave={(entry) => onLog(goal.id, entry)} />
      {targetOpen && <TargetModal open onClose={() => setTargetOpen(false)} goal={goal} onSave={(patch) => onUpdateGoal(goal.id, patch)} />}
      {quizOpen && (
        <ChatSheet
          open
          onClose={() => setQuizOpen(false)}
          thread={`quiz:${goal.id}:${today}`}
          title={`${t('quizTitle')} · ${goal.title}`}
          signedIn={signedIn}
          starter={t('quizStarter')}
          autoStart
          onQuizResult={saveQuiz}
        />
      )}
      <ChatSheet open={chatOpen} onClose={() => setChatOpen(false)} thread={`learning:${goal.id}`} title={goal.title} signedIn={signedIn} starter={t('learnChatStarter')} intakeCapable profile={profile} onProfileChange={onProfileChange} />

      <div>
        <div className="flex items-center gap-1.5 text-[13px] font-bold text-textSecondary mb-2">
          <Bell size={14} strokeWidth={2.5} className="text-yellowInk" />
          {t('reminderEvery')}
        </div>
        <div className="flex flex-wrap gap-2">
          {REMINDER_OPTIONS.map((opt) => {
            const active = (goal.reminderIntervalMinutes || null) === opt.minutes
            return (
              <button
                key={opt.minutes ?? 'off'}
                type="button"
                onClick={() => handleReminderChange(opt.minutes)}
                aria-pressed={active}
                className={`h-9 min-w-[48px] px-3 rounded-xl border-2 text-[13px] font-bold tabular-nums transition-colors ${
                  active
                    ? 'bg-yellowSoft border-yellow text-[#9A6B00]'
                    : 'bg-white border-border text-textMuted hover:text-textSecondary hover:border-borderStrong'
                }`}
              >
                {opt.minutes ? t('reminderHours', { n: opt.minutes / 60 }) : t('reminderNone')}
              </button>
            )
          })}
        </div>
      </div>
    </article>
  )
}
