import { useState } from 'react'
import {
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  format,
  parseISO,
} from 'date-fns'
import { az } from 'date-fns/locale'
import { ChevronLeft, ChevronRight, Check, Pencil, X, Clock, CalendarDays, Plus } from 'lucide-react'
import { useTranslation } from '../i18n/LanguageContext'
import { addDaysISO, dateFromISO, todayISO } from '../utils/day'
import Button from './ui/Button'
import Card from './ui/Card'
import Page from './ui/Page'
import PageHeader from './ui/PageHeader'
import TimeInput24 from './TimeInput24'
import { inputClass } from './ui/styles'

const WEEKDAY_LABELS_AZ = ['B.E', 'Ç.A', 'Ç', 'C.A', 'C', 'Ş', 'B']
const WEEKDAY_LABELS_EN = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

const SHORT_KEYS = ['planShortMon', 'planShortTue', 'planShortWed', 'planShortThu', 'planShortFri', 'planShortSat', 'planShortSun']
const shortDayKey = (date) => SHORT_KEYS[(date.getDay() + 6) % 7]
const upperFirst = (str) => str.charAt(0).toLocaleUpperCase() + str.slice(1)

const navButtonClass =
  'press flex h-10 w-10 items-center justify-center rounded-xl border-2 border-border bg-white text-textSecondary shadow-[0_3px_0_#E5E7EB] transition-colors hover:bg-surfaceAlt hover:text-blueInk'

function EventItem({ event, onToggleDone, onEdit, onDelete }) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(event.title)
  const [time, setTime] = useState(event.time || '')

  function commit() {
    const trimmed = title.trim()
    if (!trimmed) return
    onEdit({ title: trimmed, time: time || null })
    setEditing(false)
  }

  if (editing) {
    return (
      <div className="p-3 rounded-2xl border-2 border-blue bg-blueSoft/40 flex flex-col gap-2.5">
        <div className="flex flex-wrap gap-2">
          <TimeInput24 value={time} onChange={setTime} size="sm" />
          <input
            autoFocus
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && commit()}
            className="flex-1 min-w-[140px] h-9 px-3 rounded-xl border-2 border-border bg-white text-[14px] font-medium text-textPrimary outline-none transition-colors focus:border-blue"
          />
        </div>
        <div className="flex gap-2 justify-end">
          <Button size="sm" variant="secondary" onClick={() => setEditing(false)}>
            {t('cancel')}
          </Button>
          <Button size="sm" onClick={commit}>
            {t('save')}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`flex items-center gap-3 p-3 rounded-2xl border-2 transition-colors ${
        event.done ? 'border-transparent bg-surfaceAlt' : 'border-border bg-white shadow-[0_2px_0_#E5E7EB]'
      }`}
    >
      <button
        onClick={onToggleDone}
        className={`flex h-6 w-6 items-center justify-center rounded-full shrink-0 transition-all ${
          event.done ? 'bg-accent border-2 border-accentDark' : 'border-[2.5px] border-borderStrong hover:border-accent hover:scale-110'
        }`}
        aria-label={t('markDone')}
        aria-pressed={!!event.done}
      >
        {event.done && <Check size={14} strokeWidth={3.5} className="text-onAccent" />}
      </button>
      <div className="flex-1 min-w-0">
        {event.time && (
          <span
            className={`mb-1 inline-flex items-center gap-1 h-5 px-2 rounded-full text-[11px] font-bold tabular-nums ${
              event.done ? 'bg-white text-textMuted' : 'bg-orangeSoft text-orangeInk'
            }`}
          >
            <Clock size={11} strokeWidth={2.6} />
            {event.time}
          </span>
        )}
        <div className={`text-[14px] font-medium break-words [overflow-wrap:anywhere] ${event.done ? 'line-through text-textMuted' : 'text-textPrimary'}`}>
          {event.title}
        </div>
      </div>
      <div className="flex items-center shrink-0 -mr-1">
        <button
          onClick={() => setEditing(true)}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-textMuted transition-colors hover:bg-surfaceAlt hover:text-textSecondary"
          aria-label={t('editEntry')}
        >
          <Pencil size={14} strokeWidth={2.5} />
        </button>
        <button
          onClick={onDelete}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-textMuted transition-colors hover:bg-pomSoft hover:text-coralInk"
          aria-label={t('deleteEntry')}
        >
          <X size={16} strokeWidth={2.6} />
        </button>
      </div>
    </div>
  )
}

function DayPanel({ dateKey, isToday, events, locale, onAdd, onToggleDone, onEdit, onDelete }) {
  const { t } = useTranslation()
  const [title, setTitle] = useState('')
  const [time, setTime] = useState('')

  function submit(e) {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) return
    onAdd(trimmed, time || null)
    setTitle('')
    setTime('')
  }

  const sorted = [...events].sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))
  const day = parseISO(dateKey)

  return (
    <Card className="min-w-0">
      <div className="flex items-center gap-3 mb-4 min-w-0">
        <div
          className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl ${
            isToday ? 'bg-accent text-onAccent' : 'bg-blueSoft text-blueInk'
          }`}
        >
          <span className="text-[18px] font-extrabold leading-none tabular-nums">{format(day, 'd')}</span>
          <span className="text-[10px] font-extrabold uppercase leading-none mt-0.5">{format(day, 'MMM', { locale })}</span>
        </div>
        <div className="min-w-0">
          <h2 className="text-[17px] font-extrabold text-textPrimary truncate">{upperFirst(format(day, 'EEEE', { locale }))}</h2>
          <p className="text-[13px] font-bold text-textMuted">
            {isToday ? t('todayPanel') : format(day, 'd MMMM yyyy', { locale })}
            {sorted.length > 0 && ` · ${t('calendarEventCount', { n: sorted.length })}`}
          </p>
        </div>
      </div>

      {sorted.length === 0 ? (
        <div className="flex items-center gap-2 py-3 mb-3 text-textMuted">
          <CalendarDays size={18} strokeWidth={2.4} className="shrink-0 text-borderStrong" />
          <p className="text-[14px] font-bold">{t('noEvents')}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2 mb-4">
          {sorted.map((event) => (
            <EventItem
              key={event.id}
              event={event}
              onToggleDone={() => onToggleDone(event.id)}
              onEdit={(data) => onEdit(event.id, data)}
              onDelete={() => onDelete(event.id)}
            />
          ))}
        </div>
      )}

      <form onSubmit={submit} className="flex flex-col gap-2 pt-3 border-t-2 border-border">
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('eventTitlePlaceholder')}
          className={inputClass}
        />
        <div className="flex items-center gap-2">
          <TimeInput24 value={time} onChange={setTime} size="md" />
          <Button type="submit" className="flex-1 min-w-0">
            <Plus size={16} strokeWidth={3} />
            <span className="truncate">{t('add')}</span>
          </Button>
        </div>
      </form>
    </Card>
  )
}

function Upcoming({ events, todayKey, onPick }) {
  const { t } = useTranslation()
  const until = addDaysISO(todayKey, 30)
  const list = events
    .filter((e) => !e.done && e.date >= todayKey && e.date <= until)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99:99').localeCompare(b.time || '99:99'))
    .slice(0, 8)

  return (
    <Card className="min-w-0">
      <h2 className="text-[15px] font-extrabold text-textPrimary mb-3">{t('calendarUpcoming')}</h2>
      {list.length === 0 ? (
        <p className="text-[13px] font-bold text-textMuted">{t('calendarNoUpcoming')}</p>
      ) : (
        <div className="flex flex-col gap-1">
          {list.map((e) => {
            const d = parseISO(e.date)
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => onPick(e.date)}
                className="flex items-start gap-3 p-2 -mx-2 rounded-xl text-left transition-colors hover:bg-surfaceAlt min-w-0"
              >
                <span
                  className={`shrink-0 w-11 text-center rounded-lg py-1 ${
                    e.date === todayKey ? 'bg-accentSoft text-accentInk' : 'bg-surfaceAlt text-textSecondary'
                  }`}
                >
                  <span className="block text-[15px] font-extrabold leading-none tabular-nums">{format(d, 'd')}</span>
                  <span className="block text-[10px] font-extrabold leading-none mt-0.5">{t(shortDayKey(d))}</span>
                </span>
                <span className="min-w-0 flex-1 pt-0.5">
                  <span className="block text-[14px] font-semibold text-textPrimary leading-snug break-words [overflow-wrap:anywhere]">
                    {e.title}
                  </span>
                  {e.time && <span className="block text-[12px] font-bold text-orangeInk tabular-nums">{e.time}</span>}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </Card>
  )
}

export default function CalendarPage({ events, onAddEvent, onEditEvent, onDeleteEvent, onToggleEventDone }) {
  const { t, lang } = useTranslation()
  const todayKey = todayISO()
  const [cursor, setCursor] = useState(() => dateFromISO(todayKey))
  const [selectedDate, setSelectedDate] = useState(todayKey)

  const monthStart = startOfMonth(cursor)
  const monthEnd = endOfMonth(cursor)
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 })
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 })
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd })

  const eventsByDate = {}
  events.forEach((e) => {
    if (!eventsByDate[e.date]) eventsByDate[e.date] = []
    eventsByDate[e.date].push(e)
  })

  const weekdayLabels = lang === 'az' ? WEEKDAY_LABELS_AZ : WEEKDAY_LABELS_EN
  const locale = lang === 'az' ? az : undefined
  const viewingCurrentMonth = isSameMonth(cursor, dateFromISO(todayKey))

  function pick(dateKey) {
    setSelectedDate(dateKey)
    const d = dateFromISO(dateKey)
    if (!isSameMonth(d, cursor)) setCursor(d)
  }

  function goToday() {
    setCursor(dateFromISO(todayKey))
    setSelectedDate(todayKey)
  }

  return (
    <Page width="normal">
      <PageHeader title={t('calendarTitle')} />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
        <Card className="p-3 sm:p-5 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="truncate text-[18px] sm:text-[20px] font-extrabold text-textPrimary capitalize">
                {format(cursor, 'LLLL yyyy', { locale })}
              </h2>
              {(!viewingCurrentMonth || selectedDate !== todayKey) && (
                <button
                  onClick={goToday}
                  className="press shrink-0 h-8 px-3 rounded-xl bg-blueSoft text-blueInk text-[12px] font-extrabold shadow-[0_3px_0_#B5E5FB]"
                >
                  {t('todayPanel')}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button onClick={() => setCursor((c) => subMonths(c, 1))} className={navButtonClass} aria-label={t('calendarPrevMonth')}>
                <ChevronLeft size={18} strokeWidth={2.6} />
              </button>
              <button onClick={() => setCursor((c) => addMonths(c, 1))} className={navButtonClass} aria-label={t('calendarNextMonth')}>
                <ChevronRight size={18} strokeWidth={2.6} />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 mb-1.5">
            {weekdayLabels.map((label, i) => (
              <div
                key={label}
                className={`text-center text-[11px] sm:text-[12px] font-extrabold truncate ${i >= 5 ? 'text-coralInk/70' : 'text-textMuted'}`}
              >
                {label}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {days.map((day) => {
              const dateKey = format(day, 'yyyy-MM-dd')
              const dayEvents = eventsByDate[dateKey] || []
              const hasEvents = dayEvents.length > 0
              const inMonth = isSameMonth(day, cursor)
              const today = dateKey === todayKey
              const selected = dateKey === selectedDate
              const preview = [...dayEvents].sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))

              return (
                <button
                  key={dateKey}
                  onClick={() => setSelectedDate(dateKey)}
                  aria-label={format(day, 'd MMMM yyyy', { locale })}
                  aria-pressed={selected}
                  className={`relative min-w-0 h-12 sm:h-[88px] overflow-hidden rounded-xl sm:rounded-2xl border-2 p-1 sm:p-1.5 flex flex-col items-center sm:items-stretch justify-start gap-1 transition-colors ${
                    selected
                      ? 'border-blue bg-blueSoft/50'
                      : today
                        ? 'border-accent bg-accentSoft/40'
                        : inMonth
                          ? 'border-transparent bg-surfaceAlt/60 hover:border-border'
                          : 'border-transparent hover:border-border'
                  }`}
                >
                  <span
                    className={`inline-flex items-center justify-center h-6 min-w-[24px] px-1 sm:self-start rounded-full text-[13px] sm:text-[14px] tabular-nums ${
                      today
                        ? 'bg-accent text-onAccent font-extrabold'
                        : inMonth
                          ? `${selected ? 'text-blueInk' : 'text-textPrimary'} ${hasEvents ? 'font-extrabold' : 'font-semibold'}`
                          : 'text-borderStrong font-semibold'
                    }`}
                  >
                    {format(day, 'd')}
                  </span>

                  {/* phones: up to three dots, one per event */}
                  {hasEvents && (
                    <span className="sm:hidden flex items-center gap-0.5">
                      {preview.slice(0, 3).map((e) => (
                        <span key={e.id} className="h-1.5 w-1.5 rounded-full" style={{ background: e.done ? '#58CC02' : '#FF9600' }} />
                      ))}
                    </span>
                  )}

                  {/* tablet / desktop: event title previews */}
                  {hasEvents && (
                    <span className={`hidden sm:flex flex-col gap-0.5 min-w-0 w-full ${inMonth ? '' : 'opacity-50'}`}>
                      {preview.slice(0, 2).map((e) => (
                        <span
                          key={e.id}
                          className={`block truncate text-left h-[18px] leading-[18px] px-1.5 rounded-md text-[11px] font-semibold ${
                            e.done ? 'bg-accentSoft text-accentInk line-through' : 'bg-orangeSoft text-orangeInk'
                          }`}
                        >
                          {e.title}
                        </span>
                      ))}
                      {preview.length > 2 && (
                        <span className="text-left px-1.5 text-[11px] font-extrabold text-textMuted leading-none">+{preview.length - 2}</span>
                      )}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </Card>

        <div className="flex flex-col gap-4 min-w-0 lg:sticky lg:top-6">
          <DayPanel
            key={selectedDate}
            dateKey={selectedDate}
            isToday={selectedDate === todayKey}
            events={eventsByDate[selectedDate] || []}
            locale={locale}
            onAdd={(title, time) => onAddEvent(selectedDate, title, time)}
            onToggleDone={onToggleEventDone}
            onEdit={onEditEvent}
            onDelete={onDeleteEvent}
          />
          <Upcoming events={events} todayKey={todayKey} onPick={pick} />
        </div>
      </div>
    </Page>
  )
}
