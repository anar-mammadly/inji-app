import { useEffect, useMemo, useState } from 'react'
import {
  AlarmClock,
  BookOpen,
  Check,
  ChevronDown,
  CalendarRange,
  Link2,
  Lock,
  LockOpen,
  MessageCircle,
  Settings2,
  SquareKanban,
  ChartColumn,
} from 'lucide-react'
import Page from './ui/Page'
import PageHeader from './ui/PageHeader'
import Card from './ui/Card'
import Button from './ui/Button'
import ProgressBar from './ui/ProgressBar'
import InstallHint from './coach/InstallHint'
import ChatSheet from './coach/ChatSheet'
import DisciplineSettings from './coach/DisciplineSettings'
import HabitLogModal from './coach/HabitLogModal'
import LearningLogModal from './coach/LearningLogModal'
import { PearlIcon } from '../companion/CompanionCharacter'
import { useTranslation } from '../i18n/LanguageContext'
import { formatBakuDay } from '../utils/bakuDate'
import { loadCoachMessages, loadReports, loadWeeklyReports, markCoachMessagesSeen } from '../lib/coachApi'
import { WEEKDAY_IDS, buildAgenda, habitEntry, lockStatus } from '../../supabase/functions/_shared/discipline.js'

const KIND_STYLE = {
  task: { icon: SquareKanban, color: '#58CC02', soft: '#DFFAB8', ink: '#2A6E00', key: 'kindTask' },
  todo: { icon: CalendarRange, color: '#1CB0F6', soft: '#DDF4FF', ink: '#086393', key: 'kindTodo' },
  habit: { icon: Link2, color: '#FF9600', soft: '#FFE8CC', ink: '#8F4B00', key: 'kindHabit' },
  learning: { icon: BookOpen, color: '#CE82FF', soft: '#F3E4FF', ink: '#7429C4', key: 'kindLearning' },
}

function useMinuteClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(id)
  }, [])
  return now
}

function detailText(t, item) {
  const d = item.detail || {}
  if (item.kind === 'habit' && d.times) return t('habitWeekProgress', { done: d.weekDone ?? 0, total: d.times })
  if (item.kind === 'habit' && d.minutes) return t('minutesShort', { n: d.minutes })
  if (item.kind === 'learning' && d.target) {
    return d.target.period === 'day'
      ? t('learnDayProgress', { spent: d.spent, total: d.target.minutes })
      : t('learnWeekProgress', { spent: d.spent, total: d.target.minutes })
  }
  if (d.overdueSince) return t('overdueSince', { date: d.overdueSince })
  return null
}

function AgendaRow({ item, onCheck, highlight = false }) {
  const { t } = useTranslation()
  const s = KIND_STYLE[item.kind]
  const Icon = s.icon
  const detail = detailText(t, item)
  return (
    <li
      id={`agenda-${item.key}`}
      className={`flex items-center gap-3 rounded-2xl border-2 bg-white p-3 transition-shadow ${
        item.done ? 'border-transparent bg-surfaceAlt' : item.late ? 'border-coral' : 'border-border'
      } ${highlight ? 'ring-4 ring-blue/40' : ''}`}
    >
      <button
        onClick={() => onCheck(item)}
        aria-label={item.done ? t('undo') : t('doneAction')}
        aria-pressed={item.done}
        className={`hit flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${
          item.done ? 'bg-accent border-2 border-accentDark' : 'border-[2.5px] border-borderStrong hover:border-accent hover:scale-110'
        }`}
      >
        {item.done && <Check size={16} strokeWidth={3.5} className="text-onAccent" />}
      </button>
      <div className="flex-1 min-w-0">
        <p className={`text-[15px] leading-snug font-bold break-words ${item.done ? 'line-through text-textMuted' : 'text-textPrimary'}`}>{item.title}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-extrabold" style={{ background: s.soft, color: s.ink }}>
            <Icon size={12} strokeWidth={2.6} /> {t(s.key)}
          </span>
          {item.time && (
            <span className={`inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-extrabold tabular-nums ${item.late ? 'bg-pomSoft text-coralInk' : 'bg-surfaceAlt text-textSecondary'}`}>
              <AlarmClock size={12} strokeWidth={2.6} /> {item.time}
            </span>
          )}
          {item.late && !item.time && <span className="h-6 px-2 inline-flex items-center rounded-full text-[11px] font-extrabold bg-pomSoft text-coralInk">{t('lateBadge')}</span>}
          {item.critical && !item.done && item.kind === 'task' && <Lock size={13} className="text-coralInk" aria-label={t('criticalLabel')} />}
          {detail && <span className="text-[12px] font-semibold text-textMuted">{detail}</span>}
        </div>
      </div>
    </li>
  )
}

function Report({ report }) {
  const { t, lang } = useTranslation()
  const [open, setOpen] = useState(false)
  const date = new Date(`${report.day}T12:00:00Z`)
  return (
    <li className="rounded-2xl border-2 border-border bg-white">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full flex items-center gap-3 p-3 text-left">
        <span className="flex-1 min-w-0">
          <span className="block text-[14px] font-extrabold text-textPrimary">{formatBakuDay(lang, date)}</span>
          <span className="block text-[12px] font-bold text-textMuted">
            {t('reportCounts', { done: report.done?.length || 0, missed: report.missed?.length || 0 })}
          </span>
        </span>
        <ChevronDown size={18} className={`text-textMuted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-3 pb-3 flex flex-col gap-2">
          <p className="text-[14px] text-textPrimary whitespace-pre-wrap">{report.summary}</p>
          {report.missed?.length > 0 && (
            <p className="text-[12px] font-semibold text-coralInk">✗ {report.missed.map((i) => i.title).join(', ')}</p>
          )}
          {report.done?.length > 0 && (
            <p className="text-[12px] font-semibold text-accentInk">✓ {report.done.map((i) => i.title).join(', ')}</p>
          )}
        </div>
      )}
    </li>
  )
}

// "8–14 Dec" style label for a Monday..Sunday week
function weekLabel(lang, weekStart) {
  const from = new Date(`${weekStart}T12:00:00Z`)
  const to = new Date(from.getTime() + 6 * 86_400_000)
  // Intl's Azerbaijani month names are patchy ("M12"), so they are spelled out
  const month =
    lang === 'az'
      ? ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'][to.getUTCMonth()]
      : to.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })
  return `${from.getUTCDate()}–${to.getUTCDate()} ${month}`
}

function Delta({ now, before, unit = '' }) {
  if (now == null || before == null || now === before) return null
  const up = now > before
  return (
    <span className={`ml-1 text-[11px] font-extrabold ${up ? 'text-accentInk' : 'text-coralInk'}`}>
      {up ? '▲' : '▼'} {Math.abs(now - before)}
      {unit}
    </span>
  )
}

function WeeklyReport({ report, defaultOpen = false }) {
  const { t, lang } = useTranslation()
  const [open, setOpen] = useState(defaultOpen)
  const cur = report.stats?.cur || {}
  const prev = report.stats?.prev || {}
  return (
    <li id={`weekly-${report.week_start}`} className="rounded-2xl border-2 border-blue bg-white">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full flex items-center gap-3 p-3 text-left">
        <ChartColumn size={20} strokeWidth={2.6} className="shrink-0 text-blueInk" />
        <span className="flex-1 min-w-0">
          <span className="block text-[14px] font-extrabold text-textPrimary">
            {t('weeklyTitle')} · {weekLabel(lang, report.week_start)}
          </span>
          <span className="block text-[12px] font-bold text-textMuted">
            {cur.habitRate != null && (
              <>
                {t('weeklyHabits', { n: cur.habitRate })}
                <Delta now={cur.habitRate} before={prev.habitRate} unit="%" />
                {' · '}
              </>
            )}
            {t('weeklyLearning', { n: cur.learningMinutes || 0 })}
            <Delta now={cur.learningMinutes} before={prev.learningMinutes} />
          </span>
        </span>
        <ChevronDown size={18} className={`shrink-0 text-textMuted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-3 pb-3 flex flex-col gap-2">
          <p className="text-[14px] text-textPrimary whitespace-pre-wrap">{report.summary}</p>
          <ul className="flex flex-col gap-1 text-[13px] text-textSecondary">
            {(cur.habits || []).map((h) => (
              <li key={`h-${h.id}`} className="flex justify-between gap-2">
                <span className="min-w-0 truncate">{h.title}</span>
                <span className="shrink-0 font-extrabold tabular-nums">
                  {h.done}/{h.expected}
                  {h.minutes ? ` · ${t('minutesShort', { n: h.minutes })}` : ''}
                </span>
              </li>
            ))}
            {(cur.learning || []).map((g) => (
              <li key={`l-${g.id}`} className="flex justify-between gap-2">
                <span className="min-w-0 truncate">{g.title}</span>
                <span className="shrink-0 font-extrabold tabular-nums">
                  {g.target ? `${g.spent}/${g.target}` : g.spent} {t('minUnit')}
                  {g.quizTotal ? ` · ${t('quizShort', { score: g.quizScore, total: g.quizTotal })}` : ''}
                </span>
              </li>
            ))}
            <li className="flex justify-between gap-2">
              <span>{t('weeklyTasksFocus')}</span>
              <span className="shrink-0 font-extrabold tabular-nums">
                {cur.tasksCompleted || 0} · {t('minutesShort', { n: cur.focusMinutes || 0 })}
              </span>
            </li>
            {cur.weight && (
              <li className="flex justify-between gap-2">
                <span>{t('weightTitle')}</span>
                <span className="shrink-0 font-extrabold tabular-nums">
                  {cur.weight.kg} {t('kg')}
                  {cur.weight.change != null && cur.weight.change !== 0 ? ` (${cur.weight.change > 0 ? '+' : ''}${cur.weight.change})` : ''}
                </span>
              </li>
            )}
          </ul>
        </div>
      )}
    </li>
  )
}

export default function TodayPage({
  state,
  user,
  discipline,
  onChangeDiscipline,
  onCompleteTask,
  onToggleTodo,
  onLogHabit,
  onUnlogHabit,
  onLogLearning,
  onNavigate,
  refreshKey,
  // { key: 'habit:<id>' | 'learning:<id>' | 'task:<id>' | 'todo:<id>' | 'weekly' } from a notification tap
  openRequest = null,
  onOpenHandled,
}) {
  const { t, lang } = useTranslation()
  const now = useMinuteClock()
  const agenda = useMemo(() => buildAgenda(state, now), [state, now])
  const lock = lockStatus(agenda)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [chatOpen, setChatOpen] = useState(false)
  const [habitItem, setHabitItem] = useState(null)
  const [learningItem, setLearningItem] = useState(null)
  const [messages, setMessages] = useState([])
  const [reports, setReports] = useState([])
  const [weekly, setWeekly] = useState([])
  const [highlight, setHighlight] = useState(null)
  const [openWeekly, setOpenWeekly] = useState(0)

  // a tapped notification: open that item's log window (habit / learning) or
  // point at it (task / plan item, the weekly report)
  useEffect(() => {
    if (!openRequest) return
    const key = openRequest.key
    if (key === 'weekly') {
      setOpenWeekly((n) => n + 1)
      onOpenHandled?.()
      return
    }
    const [kind, id] = key.split(/:(.*)/s)
    if (kind === 'habit') {
      if (!(state.habits || []).some((h) => h.id === id)) return // data still loading
      setHabitItem({ id })
    } else if (kind === 'learning') {
      if (!(state.learningGoals || []).some((g) => g.id === id)) return
      setLearningItem({ id })
    } else {
      setHighlight(key)
      requestAnimationFrame(() => document.getElementById(`agenda-${key}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }))
      setTimeout(() => setHighlight((h) => (h === key ? null : h)), 4000)
    }
    onOpenHandled?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest, state.habits, state.learningGoals])

  useEffect(() => {
    if (openWeekly && weekly.length) {
      requestAnimationFrame(() => document.getElementById(`weekly-${weekly[0].week_start}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
    }
  }, [openWeekly, weekly])

  useEffect(() => {
    if (!user) return
    let alive = true
    loadCoachMessages(5)
      .then((rows) => {
        if (!alive) return
        setMessages(rows)
        markCoachMessagesSeen(rows.filter((r) => !r.seen_at).map((r) => r.id)).catch(() => {})
      })
      .catch(() => {})
    loadReports(7).then((rows) => alive && setReports(rows)).catch(() => {})
    loadWeeklyReports(4).then((rows) => alive && setWeekly(rows)).catch(() => {})
    return () => {
      alive = false
    }
  }, [user, refreshKey])

  const late = agenda.items.filter((i) => !i.done && i.late)
  const upcoming = agenda.items.filter((i) => !i.done && !i.late)
  const done = agenda.items.filter((i) => i.done)
  const total = agenda.items.length
  const habit = habitItem && (state.habits || []).find((h) => h.id === habitItem.id)
  const learningGoal = learningItem && (state.learningGoals || []).find((g) => g.id === learningItem.id)
  const todayEntry = habit ? habitEntry(((state.habitLog || {})[habit.id] || {})[agenda.today]) : null
  const latest = messages[0]

  function check(item) {
    if (item.kind === 'task') {
      if (!item.done) {
        const task = (state.tasks || []).find((x) => x.id === item.id)
        if (task) onCompleteTask(task)
      }
      return
    }
    if (item.kind === 'todo') return onToggleTodo(WEEKDAY_IDS[agenda.weekday - 1], item.id)
    if (item.kind === 'habit') return setHabitItem(item)
    if (item.kind === 'learning') return setLearningItem(item)
  }

  const section = (title, list, tone) =>
    list.length > 0 && (
      <section className="flex flex-col gap-2">
        <h2 className={`text-[13px] font-extrabold uppercase tracking-wide ${tone}`}>
          {title} · {list.length}
        </h2>
        <ul className="flex flex-col gap-2">
          {list.map((item) => (
            <AgendaRow key={item.key} item={item} onCheck={check} highlight={highlight === item.key} />
          ))}
        </ul>
      </section>
    )

  return (
    <Page width="narrow">
      <PageHeader
        title={t('navToday')}
        subtitle={formatBakuDay(lang, now)}
        actions={
          <Button size="sm" variant="secondary" onClick={() => setSettingsOpen(true)}>
            <Settings2 size={16} strokeWidth={2.6} /> {t('coachSettingsShort')}
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
        <InstallHint />

        {/* the lock — what the iPhone Shortcut will see */}
        <Card className={`flex flex-col gap-3 ${lock.locked ? '!border-coral' : ''}`}>
          <div className="flex items-center gap-3">
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${lock.locked ? 'bg-pomSoft' : 'bg-accentSoft'}`}>
              {lock.locked ? <Lock size={24} strokeWidth={2.6} className="text-coralInk" /> : <LockOpen size={24} strokeWidth={2.6} className="text-accentInk" />}
            </div>
            <div className="flex-1 min-w-0">
              <p className={`text-[17px] font-extrabold ${lock.locked ? 'text-coralInk' : 'text-accentInk'}`}>
                {agenda.settings.lockMode === 'off' ? t('lockDisabled') : lock.locked ? t('lockedTitle', { n: lock.pending }) : t('unlockedTitle')}
              </p>
              <p className="text-[13px] font-semibold text-textMuted">{t('todayProgress', { done: done.length, total })}</p>
            </div>
          </div>
          {total > 0 && <ProgressBar value={done.length} max={total} color={lock.locked ? '#FF4B4B' : '#58CC02'} height={10} />}
        </Card>

        {/* what the coach said last */}
        <Card className="flex items-start gap-3">
          <span className="mt-0.5 shrink-0"><PearlIcon size={28} /></span>
          <div className="flex-1 min-w-0">
            {latest ? (
              <>
                <p className="text-[12px] font-extrabold text-textMuted">
                  {latest.title} · {new Date(latest.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
                </p>
                <p className="text-[15px] text-textPrimary whitespace-pre-wrap">{latest.body}</p>
              </>
            ) : (
              <p className="text-[14px] font-semibold text-textSecondary">{user ? t('coachNoMessages') : t('coachSignInNeeded')}</p>
            )}
            <button onClick={() => setChatOpen(true)} className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-extrabold text-blueInk hover:underline">
              <MessageCircle size={15} /> {t('coachTalk')}
            </button>
          </div>
        </Card>

        {total === 0 ? (
          <Card className="flex flex-col items-center text-center gap-3 py-8">
            <p className="text-[16px] font-bold text-textPrimary">{t('todayEmpty')}</p>
            <p className="text-[13px] font-semibold text-textMuted max-w-[40ch]">{t('todayEmptyHint')}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" onClick={() => onNavigate('plan')}>{t('navPlan')}</Button>
              <Button size="sm" variant="secondary" onClick={() => onNavigate('habits')}>{t('navHabits')}</Button>
              <Button size="sm" variant="secondary" onClick={() => onNavigate('board')}>{t('navBoard')}</Button>
            </div>
          </Card>
        ) : (
          <>
            {section(t('sectionLate'), late, 'text-coralInk')}
            {section(t('sectionUpcoming'), upcoming, 'text-textSecondary')}
            {section(t('sectionDone'), done, 'text-accentInk')}
          </>
        )}

        {(reports.length > 0 || weekly.length > 0) && (
          <section className="flex flex-col gap-2 mt-2">
            <h2 className="text-[13px] font-extrabold uppercase tracking-wide text-textSecondary">{t('reportsTitle')}</h2>
            <ul className="flex flex-col gap-2">
              {weekly.slice(0, 1).map((r) => (
                <WeeklyReport key={`${r.week_start}-${openWeekly}`} report={r} defaultOpen={openWeekly > 0} />
              ))}
              {reports.map((r) => (
                <Report key={r.day} report={r} />
              ))}
            </ul>
          </section>
        )}
      </div>

      <DisciplineSettings open={settingsOpen} onClose={() => setSettingsOpen(false)} discipline={discipline} onChange={onChangeDiscipline} user={user} />
      <ChatSheet open={chatOpen} onClose={() => setChatOpen(false)} thread="coach" title={t('coachChatTitle')} signedIn={!!user} />
      <HabitLogModal
        open={!!habit}
        onClose={() => setHabitItem(null)}
        habit={habit}
        initial={todayEntry}
        onSave={(entry) => onLogHabit(habit.id, agenda.today, entry)}
        onRemove={() => onUnlogHabit(habit.id, agenda.today)}
      />
      <LearningLogModal
        open={!!learningGoal}
        onClose={() => setLearningItem(null)}
        goal={learningGoal}
        onSave={(entry) => onLogLearning(learningGoal.id, entry)}
      />
    </Page>
  )
}
