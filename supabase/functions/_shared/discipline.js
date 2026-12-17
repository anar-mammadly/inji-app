// The rules of Inji's discipline system, in one place.
//
// "What is on my plate today, what is overdue, should social apps be locked,
// how is an item marked done" — answered from the synced app state alone.
// Pure JavaScript with no imports, so the very same file runs in the browser
// (Vite imports it), in Supabase Edge Functions (Deno) and in unit tests.
//
// Every date here is Baku calendar time, like the rest of the app.

export const DISCIPLINE_VERSION = 1

export const DEFAULT_DISCIPLINE = {
  tone: 'strict', // 'gentle' | 'strict' | 'brutal'
  morningTime: '08:00', // daily plan push
  eveningTime: '21:00', // evening report push
  untimedDeadline: '20:00', // when an item without its own time counts as late
  remindEveryMin: 90, // gap between escalating reminders for a late item
  quietStart: '23:00', // no pushes from…
  quietEnd: '08:00', // …until
  maxPushesPerDay: 12,
  lockMode: 'overdue', // 'off' | 'overdue' (late items lock) | 'allToday' (locked until today is done)
  coachLang: null, // 'az' | 'en' | null = follow the app's language
}

const TONES = ['gentle', 'strict', 'brutal']
const LOCK_MODES = ['off', 'overdue', 'allToday']
const HM = /^([01]\d|2[0-3]):[0-5]\d$/

export const WEEKDAY_IDS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] // index + 1 = ISO weekday

export function normalizeDiscipline(raw) {
  const d = { ...DEFAULT_DISCIPLINE, ...(raw && typeof raw === 'object' ? raw : {}) }
  for (const key of ['morningTime', 'eveningTime', 'untimedDeadline', 'quietStart', 'quietEnd']) {
    if (!HM.test(d[key] || '')) d[key] = DEFAULT_DISCIPLINE[key]
  }
  if (!TONES.includes(d.tone)) d.tone = DEFAULT_DISCIPLINE.tone
  if (!LOCK_MODES.includes(d.lockMode)) d.lockMode = DEFAULT_DISCIPLINE.lockMode
  d.remindEveryMin = clampInt(d.remindEveryMin, 15, 600, DEFAULT_DISCIPLINE.remindEveryMin)
  d.maxPushesPerDay = clampInt(d.maxPushesPerDay, 1, 50, DEFAULT_DISCIPLINE.maxPushesPerDay)
  if (d.coachLang !== 'az' && d.coachLang !== 'en') d.coachLang = null
  return d
}

// The language the coach writes in: its own setting, else the app's.
export function coachLangOf(settings) {
  if (settings?.coachLang === 'az' || settings?.coachLang === 'en') return settings.coachLang
  return settings?.lang === 'en' ? 'en' : 'az'
}

// Guess whether a chat message is Azerbaijani or English, so the coach answers
// in the language the user actually writes in (many people keep the app in
// English but talk in Azerbaijani). null = can't tell (e.g. "ok", "👍").
const AZ_WORDS = new Set(
  ('salam sağol sagol təşəkkür tesekkur necə nece nə ne niyə niye bəli beli hə he yox var yoxdu mən men sən sen biz siz ' +
    'mənə mene sənə sene mənim menim bu gün bugün bugun bu gun indi sabah dünən dunen etdim etmədim etmedim edim edirəm edirem ' +
    'yaxşı yaxsi pis çox cox az olar olmaz deyil deyiləm amma ancaq və ve ilə ile üçün ucun kimi necəsən necesen başla basla ' +
    'getdim getmədim getmedim öyrəndim oyrendim saat dəqiqə deqiqe kq boyum çəkim cekim yeyirəm yeyirem test').split(' '),
)
const EN_WORDS = new Set(
  ('the and you your i i\'m im my me is are was were what why how when hello hi hey thanks thank yes no today tomorrow yesterday ' +
    'did didn\'t do don\'t done went learned learnt minutes hours weight height eat ate please help can could should would will ' +
    'not but with for this that just').split(' '),
)
export function detectLang(text) {
  const s = String(text || '').toLowerCase()
  if (!s.trim()) return null
  if (/[əğı]/.test(s)) return 'az'
  let az = 0
  let en = 0
  for (const word of s.split(/[^a-zəğıöüşç']+/)) {
    if (!word) continue
    if (AZ_WORDS.has(word)) az++
    if (EN_WORDS.has(word)) en++
  }
  if (/[öüşç]/.test(s)) az += 2
  if (az > en) return 'az'
  if (en > az) return 'en'
  return null
}

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value))
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback
}

// ── Baku time ──────────────────────────────────────────────────────────────

const BAKU = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Baku',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  weekday: 'short',
})
const SHORT_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

// → { iso: 'YYYY-MM-DD', minutes: since Baku midnight, weekday: 1 (Mon) … 7 (Sun) }
export function bakuClock(date = new Date()) {
  const p = Object.fromEntries(BAKU.formatToParts(date).map((x) => [x.type, x.value]))
  return {
    iso: `${p.year}-${p.month}-${p.day}`,
    minutes: Number(p.hour) * 60 + Number(p.minute),
    weekday: SHORT_WEEKDAYS.indexOf(p.weekday) + 1,
  }
}

export function hmToMinutes(hm) {
  if (!HM.test(hm || '')) return null
  const [h, m] = hm.split(':').map(Number)
  return h * 60 + m
}

export function minutesToHm(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

export function addDaysISO(iso, days) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

// ISO weekday (1 = Monday) of a YYYY-MM-DD key
export function weekdayOf(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay() // 0 = Sunday
  return js === 0 ? 7 : js
}

export function weekStartISO(iso) {
  return addDaysISO(iso, 1 - weekdayOf(iso))
}

// Baku has no DST (UTC+4 all year), so a Baku day + "HH:MM" maps to one instant.
export function bakuInstant(iso, hm) {
  const min = hmToMinutes(hm) ?? 0
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 0, min) - 4 * 3600_000)
}

// Quiet hours may wrap past midnight (23:00 → 08:00).
export function isQuiet(settings, minutes) {
  const start = hmToMinutes(settings.quietStart)
  const end = hmToMinutes(settings.quietEnd)
  if (start === null || end === null || start === end) return false
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end
}

// ── habits ─────────────────────────────────────────────────────────────────

// schedule: { type: 'daily' } | { type: 'weekdays', days: [1..7] } | { type: 'timesPerWeek', times: n }
export function normalizeSchedule(raw) {
  if (raw && raw.type === 'weekdays') {
    const days = [...new Set((raw.days || []).map(Number).filter((d) => d >= 1 && d <= 7))].sort()
    return days.length ? { type: 'weekdays', days } : { type: 'daily' }
  }
  if (raw && raw.type === 'timesPerWeek') {
    return { type: 'timesPerWeek', times: clampInt(raw.times, 1, 7, 3) }
  }
  return { type: 'daily' }
}

// A habit's log value for one day, whatever shape older versions wrote:
// `true`, a string (the chosen option / a note), or the current object.
export function habitEntry(value) {
  if (!value) return null
  if (value === true) return { done: true }
  if (typeof value === 'string') return { done: true, option: value }
  if (typeof value === 'object') return value.done === false ? null : { ...value, done: true }
  return null
}

export function habitWeekCount(log = {}, iso) {
  const start = weekStartISO(iso)
  let count = 0
  for (let i = 0; i < 7; i++) {
    const day = addDaysISO(start, i)
    if (day > iso) break
    if (habitEntry(log[day])) count++
  }
  return count
}

// Is this habit expected on `iso`? For "N times a week" the answer is yes
// until the week's quota is met — and it is *urgent* once the days left in
// the week are no more than the sessions still owed.
export function habitDueOn(habit, log = {}, iso) {
  const schedule = normalizeSchedule(habit.schedule)
  if (schedule.type === 'weekdays') return { due: schedule.days.includes(weekdayOf(iso)), urgent: true }
  if (schedule.type === 'timesPerWeek') {
    const before = habitWeekCount(log, addDaysISO(iso, -1)) * (weekdayOf(iso) === 1 ? 0 : 1)
    const doneToday = !!habitEntry(log[iso])
    const owed = schedule.times - before
    if (owed <= 0 && !doneToday) return { due: false, urgent: false, weekDone: before, times: schedule.times }
    const daysLeft = 8 - weekdayOf(iso) // today included
    return { due: true, urgent: owed >= daysLeft, weekDone: before + (doneToday ? 1 : 0), times: schedule.times }
  }
  return { due: true, urgent: true }
}

// ── learning ───────────────────────────────────────────────────────────────

// target: { minutes, period: 'day' | 'week' } — time to spend learning
export function normalizeLearningTarget(raw) {
  if (!raw || typeof raw !== 'object') return null
  const minutes = clampInt(raw.minutes, 1, 1440, 0)
  if (!minutes) return null
  return { minutes, period: raw.period === 'day' ? 'day' : 'week' }
}

export function learningMinutes(journalEntries = [], goalId, fromISO, toISO) {
  return journalEntries
    .filter((e) => e && e.goalId === goalId && e.date >= fromISO && e.date <= toISO)
    .reduce((sum, e) => sum + (Number(e.minutes) || 0), 0)
}

// "What I learned" notes a quiz can be built from: the last week's entries
// for this goal that have text, newest first. Today's count only when
// there is nothing older (a quiz is about what should have stuck).
export function quizNotes(journalEntries = [], goalId, today) {
  const withText = journalEntries.filter((e) => e && e.goalId === goalId && String(e.text || '').trim() && e.date <= today && e.date >= addDaysISO(today, -7))
  const older = withText.filter((e) => e.date < today)
  return (older.length ? older : withText).slice(-8).reverse()
}

// quizzes: [{ date, score, total }] on the learning goal
export function quizOn(goal, iso) {
  return (goal?.quizzes || []).find((q) => q && q.date === iso) || null
}

// ── body weight ────────────────────────────────────────────────────────────

// weightLog: { 'YYYY-MM-DD': kg } — one weight per day, shared by every habit
// that tracks it (it is the same body).
export function tracksWeight(habit) {
  if (!habit) return false
  if (typeof habit.trackWeight === 'boolean') return habit.trackWeight
  return habit.kind === 'sport' || /idman|zal\b|gym|sport|m[əe][sş]q|fitness|workout|qaç|run/i.test(habit.name || '')
}

export function weightEntries(weightLog = {}) {
  return Object.entries(weightLog || {})
    .map(([date, kg]) => ({ date, kg: Number(kg) }))
    .filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date) && Number.isFinite(e.kg) && e.kg >= 20 && e.kg <= 400)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
}

const round1 = (n) => Math.round(n * 10) / 10
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

// → null, or { latest, first, totalChange, change14, daysSinceLast, due, entries }
//   change14: kg since the last weigh-in at least two weeks back (null = too new)
//   due: a week or more without a weigh-in
export function weightTrend(weightLog, today) {
  const list = weightEntries(weightLog).filter((e) => e.date <= today)
  if (!list.length) return null
  const latest = list[list.length - 1]
  const first = list[0]
  const ref = [...list].reverse().find((e) => e.date <= addDaysISO(today, -14))
  const daysSinceLast = daysBetween(latest.date, today)
  return {
    latest,
    first,
    totalChange: round1(latest.kg - first.kg),
    change14: ref && ref !== latest ? round1(latest.kg - ref.kg) : null,
    daysSinceLast,
    due: daysSinceLast >= 7,
    entries: list.slice(-12),
  }
}

// ── the week in review ─────────────────────────────────────────────────────

// Monday..Sunday starting at `weekStart`. Compared with the week before by
// the Sunday report.
export function weekSummary(state, weekStart) {
  const end = addDaysISO(weekStart, 6)
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i))
  const inWeek = (iso) => iso >= weekStart && iso <= end
  const bakuDay = (stamp) => (stamp ? bakuClock(new Date(stamp)).iso : '')

  const habits = (state?.habits || [])
    .map((h) => {
      const schedule = normalizeSchedule(h.schedule)
      const log = (state.habitLog || {})[h.id] || {}
      const since = h.startDate || String(h.createdAt || '').slice(0, 10) || weekStart
      let done = 0
      let minutes = 0
      for (const d of days) {
        const e = habitEntry(log[d])
        if (e) {
          done++
          minutes += Number(e.minutes) || 0
        }
      }
      const active = days.filter((d) => d >= since)
      let expected = 0
      if (schedule.type === 'daily') expected = active.length
      else if (schedule.type === 'weekdays') expected = active.filter((d) => schedule.days.includes(weekdayOf(d))).length
      else expected = active.length ? schedule.times : 0
      return { id: h.id, title: h.name, done, expected, minutes }
    })
    .filter((h) => h.expected > 0 || h.done > 0)
  const habitExpected = habits.reduce((n, h) => n + h.expected, 0)
  const habitDone = habits.reduce((n, h) => n + Math.min(h.done, h.expected), 0)

  const learning = (state?.learningGoals || [])
    .map((g) => {
      const target = normalizeLearningTarget(g.target)
      const spent = learningMinutes(state.journalEntries, g.id, weekStart, end)
      const quizzes = (g.quizzes || []).filter((q) => q && inWeek(q.date))
      return {
        id: g.id,
        title: g.title,
        spent,
        target: target ? (target.period === 'day' ? target.minutes * 7 : target.minutes) : null,
        quizScore: quizzes.reduce((n, q) => n + (Number(q.score) || 0), 0),
        quizTotal: quizzes.reduce((n, q) => n + (Number(q.total) || 0), 0),
      }
    })
    .filter((g) => g.target || g.spent > 0 || g.quizTotal > 0)

  const weights = weightEntries(state?.weightLog)
  const before = [...weights].reverse().find((e) => e.date < weekStart)
  const last = [...weights].reverse().find((e) => inWeek(e.date))
  const weight = last ? { kg: last.kg, change: before ? round1(last.kg - before.kg) : null } : null

  return {
    weekStart,
    weekEnd: end,
    habits,
    habitRate: habitExpected ? Math.round((100 * habitDone) / habitExpected) : null,
    learning,
    learningMinutes: learning.reduce((n, g) => n + g.spent, 0),
    tasksCompleted: (state?.completedTasks || []).filter((c) => inWeek(bakuDay(c.completedAt))).length,
    focusMinutes: Math.round(
      (state?.pomodoroHistory || []).filter((p) => p && p.mode === 'focus' && inWeek(bakuDay(p.endedAt))).reduce((n, p) => n + (Number(p.minutes) || 0), 0),
    ),
    weight,
  }
}

// ── today's agenda ─────────────────────────────────────────────────────────

function compactWeight(trend) {
  return trend ? { kg: trend.latest.kg, change14: trend.change14, totalChange: trend.totalChange, daysSinceLast: trend.daysSinceLast } : null
}

function taskDueDay(task) {
  return task.dueAt ? bakuClock(new Date(task.dueAt)) : null
}

// Everything the user committed to for `now`'s Baku day, each with a
// deadline and whether it is done. Overdue tasks from earlier days come along.
//
// item: { key, kind: 'task'|'todo'|'habit'|'learning', id, title, time ('HH:MM'|null),
//         deadlineMin (minutes since midnight; -1 = an earlier day), done, late,
//         critical, detail }
export function buildAgenda(state, now = new Date()) {
  const settings = normalizeDiscipline(state?.discipline)
  const clock = bakuClock(now)
  const today = clock.iso
  const untimed = hmToMinutes(settings.untimedDeadline)
  const items = []

  function push(item) {
    const deadlineMin = item.deadlineMin ?? (item.time ? hmToMinutes(item.time) : untimed)
    // a flexible habit ("3 times a week") with days to spare is never late today
    const flexible = item.kind === 'habit' && !item.critical
    // a title can be missing in hand-edited or very old data: never let one
    // bad item take the whole agenda (and the lock API) down
    const title = String(item.title ?? '').trim() || '—'
    items.push({ critical: false, detail: null, ...item, title, deadlineMin, late: !item.done && !flexible && clock.minutes >= deadlineMin })
  }

  // board tasks with a due date: today's, and earlier ones never finished
  for (const task of state?.tasks || []) {
    const due = taskDueDay(task)
    if (!due) continue
    const done = task.col === 'done'
    if (due.iso === today) {
      push({ key: `task:${task.id}`, kind: 'task', id: task.id, title: task.name, time: minutesToHm(due.minutes), deadlineMin: due.minutes, done, critical: !!task.critical })
    } else if (due.iso < today && !done) {
      push({ key: `task:${task.id}`, kind: 'task', id: task.id, title: task.name, time: null, deadlineMin: -1, done: false, critical: !!task.critical, detail: { overdueSince: due.iso } })
    }
  }

  // this weekday's plan
  const planDay = (state?.planDays || []).find((d) => d.id === WEEKDAY_IDS[clock.weekday - 1])
  for (const todo of planDay?.todos || []) {
    push({ key: `todo:${todo.id}`, kind: 'todo', id: todo.id, title: todo.text, time: todo.time || null, done: !!todo.done })
  }

  // habits expected today
  const habitLog = state?.habitLog || {}
  for (const habit of state?.habits || []) {
    const log = habitLog[habit.id] || {}
    const due = habitDueOn(habit, log, today)
    if (!due.due) continue
    const entry = habitEntry(log[today])
    push({
      key: `habit:${habit.id}`,
      kind: 'habit',
      id: habit.id,
      title: habit.name,
      time: habit.reminderTime || null,
      done: !!entry,
      // flexible habits only nag once skipping would break the weekly quota
      critical: due.urgent,
      detail: {
        schedule: normalizeSchedule(habit.schedule),
        weekDone: due.weekDone,
        times: due.times,
        minutes: entry?.minutes || null,
        weight: tracksWeight(habit) ? compactWeight(weightTrend(state?.weightLog, today)) : null,
      },
    })
  }

  // learning goals with a time target
  for (const goal of state?.learningGoals || []) {
    const target = normalizeLearningTarget(goal.target)
    if (!target) continue
    const from = target.period === 'day' ? today : weekStartISO(today)
    const spent = learningMinutes(state?.journalEntries, goal.id, from, today)
    const todaySpent = learningMinutes(state?.journalEntries, goal.id, today, today)
    let done
    let needToday
    if (target.period === 'day') {
      done = spent >= target.minutes
      needToday = target.minutes - spent
    } else {
      // spread the weekly target evenly: by today you should have reached
      // the share of the days elapsed (a week goal is never "late" mid-week
      // if you are on pace)
      const pace = Math.ceil((target.minutes * clock.weekday) / 7)
      done = spent >= pace || spent >= target.minutes
      needToday = Math.max(0, pace - spent)
      if (todaySpent > 0 && spent < pace) needToday = pace - spent
    }
    push({
      key: `learning:${goal.id}`,
      kind: 'learning',
      id: goal.id,
      title: goal.title,
      time: goal.reminderTime || null,
      done,
      critical: true,
      detail: { target, spent, needToday: Math.max(0, needToday) },
    })
  }

  items.sort((a, b) => Number(a.done) - Number(b.done) || a.deadlineMin - b.deadlineMin || a.title.localeCompare(b.title))
  return { today, nowMin: clock.minutes, weekday: clock.weekday, settings, items }
}

// ── lock status (for the iPhone Shortcuts automation) ──────────────────────

export function lockStatus(agenda) {
  const { settings, items } = agenda
  const open = items.filter((i) => !i.done && (i.kind !== 'habit' || i.critical))
  const late = open.filter((i) => i.late)
  const blocking = settings.lockMode === 'off' ? [] : settings.lockMode === 'allToday' ? open : late
  return { locked: blocking.length > 0, pending: blocking.length, open: open.length, late: late.length, blocking }
}

// ── the day rollover of the pearl jar (shared with the app's useStreak) ────

// the jar's "week" is today plus the six days before it
const WEEK_SPAN_DAYS = 6

// Entries of the per-day history that still fall inside the rolling week.
// History is appended once per *active* day, so after a break the last six
// entries can reach back for weeks — filter by date, never by position.
export function historyInWeek(history = [], today = bakuClock().iso) {
  const oldest = addDaysISO(today, -WEEK_SPAN_DAYS)
  return history.filter((h) => h && h.date >= oldest && h.date < today)
}

export function weeklyBeadCount(state, today = bakuClock().iso) {
  return (state.beadCount || 0) + historyInWeek(state.history, today).reduce((sum, h) => sum + (h.count || 0), 0)
}

export function applyDateRollover(
  { beadCount, lastActiveDate, streakDays, history = [], todayBeadCategories = [] },
  today = bakuClock().iso,
) {
  if (lastActiveDate === today) {
    return { beadCount, lastActiveDate, streakDays, history, todayBeadCategories }
  }

  const yesterday = addDaysISO(today, -1)
  let nextStreak = streakDays
  let nextHistory = history

  if (lastActiveDate) {
    nextHistory = historyInWeek([...history, { date: lastActiveDate, count: beadCount }], today)
  }

  if (lastActiveDate === yesterday && beadCount > 0) {
    nextStreak = streakDays + 1
  } else if (lastActiveDate === yesterday && beadCount === 0) {
    nextStreak = 0
  } else if (lastActiveDate && lastActiveDate < yesterday) {
    nextStreak = 0
  }

  return {
    beadCount: 0,
    lastActiveDate: today,
    streakDays: nextStreak,
    history: nextHistory,
    todayBeadCategories: [],
  }
}

// ── marking an item done (used by the status API's "complete") ─────────────

// → the new state, or null when there is nothing to change.
// Mirrors what the app's own buttons do, so a pearl earned from a Shortcut
// is the same pearl as one earned in the app.
export function completeItem(state, key, now = new Date(), extra = {}) {
  const [kind, id] = String(key).split(/:(.*)/s)
  const stamp = now.toISOString()
  const today = bakuClock(now).iso

  if (state.lastActiveDate && state.lastActiveDate !== today) {
    // the blob was last touched on an earlier day: roll it over first, so a
    // pearl earned now counts for today, exactly as the app would do it
    state = { ...state, ...applyDateRollover(state, today) }
  }

  if (kind === 'task') {
    const task = (state.tasks || []).find((t) => t.id === id)
    if (!task || task.col === 'done') return null
    const counted = task.counted || (state.completedTasks || []).some((c) => c.id === id)
    const tasks = state.tasks.map((t) => (t.id === id ? { ...t, col: 'done', completedAt: stamp, counted: true } : t))
    if (counted) return { ...state, tasks }
    return {
      ...state,
      tasks,
      beadCount: (state.beadCount || 0) + 1,
      categoryCounts: { ...(state.categoryCounts || {}), [task.category]: ((state.categoryCounts || {})[task.category] || 0) + 1 },
      todayBeadCategories: [...(state.todayBeadCategories || []), task.category],
      completedTasks: [
        ...(state.completedTasks || []),
        { id: task.id, name: task.name, category: task.category, boardId: task.boardId, completedAt: stamp },
      ].slice(-300),
    }
  }

  if (kind === 'todo') {
    let changed = false
    const planDays = (state.planDays || []).map((d) => ({
      ...d,
      todos: (d.todos || []).map((t) => {
        if (t.id !== id || t.done) return t
        changed = true
        return { ...t, done: true, doneOn: today }
      }),
    }))
    return changed ? { ...state, planDays } : null
  }

  if (kind === 'habit') {
    if (!(state.habits || []).some((h) => h.id === id)) return null
    const log = { ...((state.habitLog || {})[id] || {}) }
    if (habitEntry(log[today])) return null
    log[today] = { done: true, at: stamp, ...(extra.minutes ? { minutes: Number(extra.minutes) } : {}), ...(extra.note ? { note: String(extra.note) } : {}) }
    return { ...state, habitLog: { ...(state.habitLog || {}), [id]: log } }
  }

  if (kind === 'learning') {
    const goal = (state.learningGoals || []).find((g) => g.id === id)
    if (!goal) return null
    const target = normalizeLearningTarget(goal.target)
    const minutes = Number(extra.minutes) || (target ? Math.max(1, target.period === 'day' ? target.minutes : Math.ceil(target.minutes / 7)) : 10)
    return {
      ...state,
      journalEntries: [
        ...(state.journalEntries || []),
        { id: `srv-${now.getTime().toString(36)}`, goalId: id, date: today, minutes, text: String(extra.note || '').trim(), createdAt: stamp },
      ],
    }
  }

  return null
}

// ── the day in review ──────────────────────────────────────────────────────

export function daySummary(state, now = new Date()) {
  const agenda = buildAgenda(state, now)
  const done = agenda.items.filter((i) => i.done)
  const missed = agenda.items.filter((i) => !i.done)
  const tasksDoneToday = (state?.completedTasks || []).filter((c) => c.completedAt && bakuClock(new Date(c.completedAt)).iso === agenda.today)
  const focusMinutes = (state?.pomodoroHistory || [])
    .filter((p) => p && p.endedAt && p.mode === 'focus' && bakuClock(new Date(p.endedAt)).iso === agenda.today)
    .reduce((sum, p) => sum + (Number(p.minutes) || 0), 0)
  return {
    day: agenda.today,
    done: done.map(brief),
    missed: missed.map(brief),
    tasksCompleted: tasksDoneToday.map((c) => c.name),
    beads: state?.beadCount || 0,
    streakDays: state?.streakDays || 0,
    focusMinutes,
  }
}

function brief(item) {
  return { key: item.key, kind: item.kind, title: item.title, time: item.time, critical: item.critical, detail: item.detail }
}
