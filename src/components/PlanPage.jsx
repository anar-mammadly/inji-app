import { useState } from 'react'
import { Plus, Target, CalendarCheck } from 'lucide-react'
import { useTranslation } from '../i18n/LanguageContext'
import { addDaysISO, todayISO } from '../utils/day'
import PlanDayCard, { DAY_ACCENTS } from './PlanDayCard'
import ProgressBar from './ui/ProgressBar'
import Segmented from './ui/Segmented'
import PlanGoalCard from './PlanGoalCard'
import Button from './ui/Button'
import Card from './ui/Card'
import Page from './ui/Page'
import PageHeader from './ui/PageHeader'
import { inputClass, labelClass } from './ui/styles'

const DAY_IDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const SHORT_KEYS = {
  mon: 'planShortMon',
  tue: 'planShortTue',
  wed: 'planShortWed',
  thu: 'planShortThu',
  fri: 'planShortFri',
  sat: 'planShortSat',
  sun: 'planShortSun',
}
const VIEW_KEY = 'inji_plan_view'

// Monday-first index of a YYYY-MM-DD key (0 = Monday), independent of time zone.
function weekdayIndex(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
}

// The seven days of the current week: id, date key and day-of-month.
function currentWeek(today) {
  const monday = addDaysISO(today, -weekdayIndex(today))
  return DAY_IDS.map((id, i) => {
    const date = addDaysISO(monday, i)
    return { id, date, dayOfMonth: Number(date.slice(8)) }
  })
}

function WeekStrip({ week, planDays, today, selected, onSelect }) {
  const { t } = useTranslation()
  const byId = Object.fromEntries(planDays.map((d) => [d.id, d]))
  const all = planDays.flatMap((d) => d.todos || [])
  const done = all.filter((td) => td.done).length

  return (
    <Card className="mb-4 sm:mb-5">
      <div className="flex items-center justify-between gap-3 mb-2">
        <span className="flex items-center gap-2 text-[15px] font-extrabold text-textPrimary min-w-0">
          <CalendarCheck size={18} strokeWidth={2.6} className="text-blue shrink-0" />
          <span className="truncate">{t('planThisWeek')}</span>
        </span>
        <span className="shrink-0 text-[13px] font-extrabold tabular-nums text-textSecondary">
          {t('planWeekDone', { done, total: all.length })}
        </span>
      </div>
      <ProgressBar value={done} max={all.length} height={10} />

      <div className="grid grid-cols-7 gap-1 sm:gap-2 mt-4">
        {week.map((w) => {
          const todos = byId[w.id]?.todos || []
          const total = todos.length
          const doneCount = todos.filter((td) => td.done).length
          const isToday = w.date === today
          const isSelected = w.id === selected
          const accent = DAY_ACCENTS[w.id]
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => onSelect(w.id)}
              aria-pressed={isSelected}
              aria-label={t(`planDay${w.id[0].toUpperCase()}${w.id.slice(1)}`)}
              className={`press min-w-0 flex flex-col items-center gap-1 py-2 rounded-2xl border-2 transition-colors ${
                isSelected
                  ? 'border-blue bg-blueSoft'
                  : isToday
                    ? 'border-accent bg-accentSoft/50'
                    : 'border-border bg-white hover:border-borderStrong'
              }`}
            >
              <span className={`text-[11px] sm:text-[12px] font-extrabold truncate max-w-full px-0.5 ${isSelected ? 'text-blueInk' : 'text-textMuted'}`}>
                {t(SHORT_KEYS[w.id])}
              </span>
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-[14px] font-extrabold tabular-nums ${
                  isToday ? 'bg-accent text-onAccent' : 'text-textPrimary'
                }`}
              >
                {w.dayOfMonth}
              </span>
              <span className="h-1.5 w-[70%] max-w-[44px] rounded-full bg-surfaceAlt overflow-hidden">
                <span
                  className="block h-full rounded-full"
                  style={{ width: total ? `${(doneCount / total) * 100}%` : 0, background: accent.main }}
                />
              </span>
              <span className="text-[10px] sm:text-[11px] font-bold tabular-nums text-textMuted">
                {total ? `${doneCount}/${total}` : '–'}
              </span>
            </button>
          )
        })}
      </div>
    </Card>
  )
}

function AddGoalForm({ onAdd, onCancel }) {
  const { t } = useTranslation()
  const [title, setTitle] = useState('')
  const [targetProgress, setTargetProgress] = useState(100)
  const [unit, setUnit] = useState('%')
  const [targetDate, setTargetDate] = useState('')

  function handleSubmit(e) {
    e.preventDefault()
    if (!title.trim()) return
    onAdd({ title, targetProgress, unit, targetDate: targetDate || null })
  }

  return (
    <Card as="form" onSubmit={handleSubmit} className="flex flex-col gap-3 mb-4">
      <input
        autoFocus
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={t('goalTitlePlaceholder')}
        className={inputClass}
      />
      <div className="grid grid-cols-[96px_minmax(0,1fr)] sm:grid-cols-[110px_minmax(0,1fr)_180px] gap-2">
        <input
          type="number"
          min="1"
          value={targetProgress}
          onChange={(e) => setTargetProgress(e.target.value)}
          className={`${inputClass} tabular-nums`}
        />
        <input
          type="text"
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          placeholder={t('unitPlaceholder')}
          className={inputClass}
        />
        <div className="col-span-2 sm:col-span-1">
          <label className={`${labelClass} sm:sr-only`}>{t('goalsDeadline')}</label>
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            aria-label={t('goalsDeadline')}
            className={inputClass}
          />
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" className="flex-1 sm:flex-none sm:min-w-[120px]">
          {t('add')}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={onCancel} className="flex-1 sm:flex-none sm:min-w-[120px]">
          {t('cancel')}
        </Button>
      </div>
    </Card>
  )
}

export default function PlanPage({
  planDays,
  planGoals,
  onSetDayTitle,
  onAddTodo,
  onToggleTodo,
  onEditTodo,
  onSetTodoTime,
  onDeleteTodo,
  onAddGoal,
  onUpdateGoalProgress,
  onDeleteGoal,
}) {
  const { t } = useTranslation()
  const [addingGoal, setAddingGoal] = useState(false)
  const today = todayISO()
  const week = currentWeek(today)
  const todayId = DAY_IDS[weekdayIndex(today)]
  const [selected, setSelected] = useState(todayId)
  const [view, setView] = useState(() => (localStorage.getItem(VIEW_KEY) === 'week' ? 'week' : 'day'))
  const dateOf = Object.fromEntries(week.map((w) => [w.id, w.date]))
  const shortDate = (id) => `${dateOf[id].slice(8)}.${dateOf[id].slice(5, 7)}`

  function changeView(v) {
    setView(v)
    localStorage.setItem(VIEW_KEY, v)
  }

  function selectDay(id) {
    setSelected(id)
    if (view === 'week') {
      document.getElementById(`plan-day-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }

  const shownDays = view === 'day' ? planDays.filter((d) => d.id === selected) : planDays

  return (
    <Page width="normal">
      <PageHeader
        title={t('planWeekTitle')}
        subtitle={t('planWeekSubtitle')}
        actions={
          <Segmented
            size="sm"
            value={view}
            onChange={changeView}
            options={[
              { value: 'day', label: t('planViewDay') },
              { value: 'week', label: t('planViewWeek') },
            ]}
          />
        }
      />

      <WeekStrip week={week} planDays={planDays} today={today} selected={selected} onSelect={selectDay} />

      <div className={view === 'day' ? '' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4'}>
        {shownDays.map((day) => (
          <div key={day.id} id={`plan-day-${day.id}`} className="min-w-0 scroll-mt-24">
            <PlanDayCard
              day={day}
              isToday={dateOf[day.id] === today}
              dateLabel={shortDate(day.id)}
              onSetTitle={(title) => onSetDayTitle(day.id, title)}
              onAddTodo={(text, time) => onAddTodo(day.id, text, time)}
              onToggleTodo={(todoId) => onToggleTodo(day.id, todoId)}
              onEditTodo={(todoId, text) => onEditTodo(day.id, todoId, text)}
              onSetTodoTime={(todoId, time) => onSetTodoTime(day.id, todoId, time)}
              onDeleteTodo={(todoId) => onDeleteTodo(day.id, todoId)}
            />
          </div>
        ))}
      </div>

      <section className="mt-10">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="flex items-center gap-2 text-[20px] font-extrabold text-textPrimary">
            <Target size={20} strokeWidth={2.6} className="text-purple" />
            {t('planGoalsTitle')}
          </h2>
          {!addingGoal && (
            <Button size="sm" onClick={() => setAddingGoal(true)}>
              <Plus size={16} strokeWidth={3} />
              {t('addGoal')}
            </Button>
          )}
        </div>

        {addingGoal && (
          <AddGoalForm
            onAdd={(data) => {
              onAddGoal(data)
              setAddingGoal(false)
            }}
            onCancel={() => setAddingGoal(false)}
          />
        )}

        {planGoals.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
            {planGoals.map((goal) => (
              <PlanGoalCard
                key={goal.id}
                goal={goal}
                onUpdateProgress={(v) => onUpdateGoalProgress(goal.id, v)}
                onDelete={() => onDeleteGoal(goal.id)}
              />
            ))}
          </div>
        ) : (
          !addingGoal && (
            <Card className="flex flex-col items-center justify-center gap-3 py-10 text-center">
              <Target size={34} strokeWidth={2.2} className="text-purple" />
              <p className="text-[15px] font-bold text-textSecondary">{t('planNoGoals')}</p>
              <Button size="sm" variant="soft" onClick={() => setAddingGoal(true)}>
                <Plus size={16} strokeWidth={3} />
                {t('addGoal')}
              </Button>
            </Card>
          )
        )}
      </section>
    </Page>
  )
}
