import { describe, expect, it } from 'vitest'
import {
  bakuClock,
  bakuInstant,
  buildAgenda,
  coachLangOf,
  detectLang,
  quizNotes,
  tracksWeight,
  weekSummary,
  weightTrend,
  completeItem,
  daySummary,
  habitDueOn,
  habitEntry,
  isQuiet,
  lockStatus,
  normalizeDiscipline,
  weekStartISO,
} from '../../supabase/functions/_shared/discipline.js'
import { buildState, migrateData, resetPlanWeek } from './appState'

// 2026-12-15 is a Tuesday. Baku is UTC+4.
const at = (iso, hm) => bakuInstant(iso, hm)

describe('Baku time', () => {
  it('reads the Baku calendar day and weekday', () => {
    const c = bakuClock(new Date('2026-12-14T21:30:00Z')) // 01:30 Tue in Baku
    expect(c).toEqual({ iso: '2026-12-15', minutes: 90, weekday: 2 })
    expect(weekStartISO('2026-12-20')).toBe('2026-12-14')
  })

  it('handles quiet hours that wrap midnight', () => {
    const s = normalizeDiscipline({ quietStart: '23:00', quietEnd: '08:00' })
    expect(isQuiet(s, 23 * 60 + 30)).toBe(true)
    expect(isQuiet(s, 7 * 60)).toBe(true)
    expect(isQuiet(s, 12 * 60)).toBe(false)
  })

  it('falls back to defaults for broken settings', () => {
    const s = normalizeDiscipline({ tone: 'nope', morningTime: '25:00', remindEveryMin: 1 })
    expect(s.tone).toBe('strict')
    expect(s.morningTime).toBe('08:00')
    expect(s.remindEveryMin).toBe(15)
  })
})

describe('habits', () => {
  it('reads every log shape older versions wrote', () => {
    expect(habitEntry(true)).toEqual({ done: true })
    expect(habitEntry('Qaçış')).toEqual({ done: true, option: 'Qaçış' })
    expect(habitEntry({ done: true, minutes: 120 })).toEqual({ done: true, minutes: 120 })
    expect(habitEntry(undefined)).toBeNull()
  })

  it('is due on its chosen weekdays only (Tue, Thu, Sat)', () => {
    const gym = { id: 'g', schedule: { type: 'weekdays', days: [2, 4, 6] } }
    expect(habitDueOn(gym, {}, '2026-12-15').due).toBe(true) // Tue
    expect(habitDueOn(gym, {}, '2026-12-16').due).toBe(false) // Wed
    expect(habitDueOn(gym, {}, '2026-12-19').due).toBe(true) // Sat
  })

  it('3 times a week: relaxed early in the week, urgent when days run out', () => {
    const gym = { id: 'g', schedule: { type: 'timesPerWeek', times: 3 } }
    expect(habitDueOn(gym, {}, '2026-12-14')).toMatchObject({ due: true, urgent: false }) // Mon, 7 days left
    expect(habitDueOn(gym, {}, '2026-12-18')).toMatchObject({ due: true, urgent: true }) // Fri, 3 days left, 3 owed
    const log = { '2026-12-14': true, '2026-12-15': { done: true }, '2026-12-16': 'Zal' }
    expect(habitDueOn(gym, log, '2026-12-17').due).toBe(false) // quota met
  })
})

describe('agenda and lock', () => {
  const base = buildState({
    tasks: [
      { id: 't1', name: 'Report', category: 'work', boardId: 'work', col: 'todo', dueAt: at('2026-12-15', '10:00').toISOString(), critical: true },
      { id: 't2', name: 'Old one', category: 'work', boardId: 'work', col: 'todo', dueAt: at('2026-12-13', '10:00').toISOString() },
      { id: 't3', name: 'No date', category: 'work', boardId: 'work', col: 'todo' },
    ],
    planDays: [{ id: 'tue', title: '', todos: [{ id: 'p1', text: 'Read', done: false, time: '18:00' }] }],
    habits: [{ id: 'h1', name: 'Gym', schedule: { type: 'weekdays', days: [2, 4, 6] }, reminderTime: '19:00' }],
    learningGoals: [{ id: 'l1', title: 'English', target: { minutes: 10, period: 'day' } }],
    discipline: { lockMode: 'overdue', untimedDeadline: '20:00' },
  })

  it("collects today's items, with an unfinished task from earlier days", () => {
    const agenda = buildAgenda(base, at('2026-12-15', '09:00'))
    expect(agenda.items.map((i) => i.key).sort()).toEqual(['habit:h1', 'learning:l1', 'task:t1', 'task:t2', 'todo:p1'])
    expect(agenda.items.find((i) => i.key === 'task:t2').late).toBe(true)
    expect(agenda.items.find((i) => i.key === 'task:t1').late).toBe(false)
  })

  it('locks only for late items in "overdue" mode', () => {
    expect(lockStatus(buildAgenda(base, at('2026-12-15', '09:00')))).toMatchObject({ locked: true, pending: 1 })
    expect(lockStatus(buildAgenda(base, at('2026-12-15', '20:30')))).toMatchObject({ locked: true, pending: 5 })
  })

  it('"allToday" locks until everything is done; "off" never locks', () => {
    const strict = { ...base, discipline: normalizeDiscipline({ lockMode: 'allToday' }) }
    expect(lockStatus(buildAgenda(strict, at('2026-12-15', '07:00'))).pending).toBe(5)
    const off = { ...base, discipline: normalizeDiscipline({ lockMode: 'off' }) }
    expect(lockStatus(buildAgenda(off, at('2026-12-15', '23:00'))).locked).toBe(false)
  })

  it('completing every item unlocks', () => {
    const now = at('2026-12-15', '21:00')
    let s = base
    for (const key of ['task:t1', 'task:t2', 'todo:p1', 'habit:h1', 'learning:l1']) s = completeItem(s, key, now, { minutes: 10 })
    expect(lockStatus(buildAgenda(s, now))).toMatchObject({ locked: false, pending: 0 })
    const summary = daySummary(s, now)
    expect(summary.missed).toHaveLength(0)
    expect(summary.done).toHaveLength(4) // t2 was from an earlier day and is no longer listed once done
  })

  it('a completed task earns exactly one pearl', () => {
    const now = at('2026-12-15', '11:00')
    const once = completeItem(base, 'task:t1', now)
    expect(once.beadCount).toBe(base.beadCount + 1)
    expect(once.completedTasks.at(-1).id).toBe('t1')
    expect(completeItem(once, 'task:t1', now)).toBeNull()
  })

  it('logs a habit with minutes and a note', () => {
    const s = completeItem(base, 'habit:h1', at('2026-12-15', '19:30'), { minutes: 120, note: 'legs' })
    expect(s.habitLog.h1['2026-12-15']).toMatchObject({ done: true, minutes: 120, note: 'legs' })
  })

  it('weekly learning target is judged against the pace so far', () => {
    const s = { ...base, learningGoals: [{ id: 'l2', title: 'JS', target: { minutes: 70, period: 'week' } }] }
    const wed = at('2026-12-16', '21:00') // pace by Wed = 30 min
    expect(buildAgenda(s, wed).items.find((i) => i.key === 'learning:l2').done).toBe(false)
    const logged = { ...s, journalEntries: [{ id: 'j', goalId: 'l2', date: '2026-12-14', minutes: 30, text: '' }] }
    expect(buildAgenda(logged, wed).items.find((i) => i.key === 'learning:l2').done).toBe(true)
  })
})

describe('data migration', () => {
  it('stamps old ticked todos and is idempotent', () => {
    const old = { planDays: [{ id: 'mon', todos: [{ id: 'a', done: true }, { id: 'b', done: false }] }] }
    const migrated = migrateData(old, '2026-12-15')
    expect(migrated.schemaVersion).toBe(3)
    expect(migrated.planDays[0].todos[0].doneOn).toBe('2026-12-15')
    expect(migrated.planDays[0].todos[1].doneOn).toBeUndefined()
    expect(migrateData(migrated, '2027-01-01')).toBe(migrated)
  })

  it('reopens last week\'s ticked todos on a new week', () => {
    const days = [{ id: 'mon', todos: [{ id: 'a', done: true, doneOn: '2026-12-08' }, { id: 'b', done: true, doneOn: '2026-12-14' }] }]
    const next = resetPlanWeek(days, '2026-12-15')
    expect(next[0].todos.map((t) => t.done)).toEqual([false, true])
    expect(resetPlanWeek(next, '2026-12-15')).toBe(next)
  })

  it('keeps unknown habit log shapes and adds a schedule', () => {
    const s = buildState({ habits: [{ id: 'h', name: 'x' }], habitLog: { h: { '2026-12-01': 'Qaçış' } } })
    expect(s.habits[0].schedule).toEqual({ type: 'daily' })
    expect(s.habitLog.h['2026-12-01']).toBe('Qaçış')
    expect(s.discipline.tone).toBe('strict')
  })
})

describe('robustness', () => {
  it('a learning goal without a title does not break the agenda', () => {
    const state = {
      learningGoals: [{ id: 'l1', target: { minutes: 10, period: 'day' } }],
      tasks: [{ id: 't1', name: 'A', col: 'todo', dueAt: '2026-12-16T05:00:00.000Z' }],
    }
    const agenda = buildAgenda(state, new Date('2026-12-16T10:00:00.000Z'))
    expect(agenda.items.map((i) => i.key).sort()).toEqual(['learning:l1', 'task:t1'])
    expect(agenda.items.find((i) => i.kind === 'learning').title).toBe('—')
  })
})

describe('coach language', () => {
  it('reads the language the user writes in', () => {
    expect(detectLang('salam')).toBe('az')
    expect(detectLang('Salam test')).toBe('az')
    expect(detectLang('bu gün 2 saat məşq etdim')).toBe('az')
    expect(detectLang('bugun getmedim, cox yorulmusam')).toBe('az')
    expect(detectLang('I went to the gym today')).toBe('en')
    expect(detectLang('hello')).toBe('en')
    expect(detectLang('ok 👍')).toBe(null)
    expect(detectLang('')).toBe(null)
  })

  it('prefers the coach language setting over the app language', () => {
    expect(coachLangOf({ lang: 'en' })).toBe('en')
    expect(coachLangOf({ lang: 'en', coachLang: 'az' })).toBe('az')
    expect(coachLangOf({})).toBe('az')
    expect(normalizeDiscipline({ coachLang: 'fr' }).coachLang).toBe(null)
  })
})

describe('weight', () => {
  const log = { '2026-11-20': 96, '2026-12-01': 95, '2026-12-16': 93.4, bad: 80, '2026-12-10': 'x' }

  it('trend: latest, change over two weeks, due after a week', () => {
    const tr = weightTrend(log, '2026-12-17')
    expect(tr.latest).toEqual({ date: '2026-12-16', kg: 93.4 })
    expect(tr.change14).toBe(-1.6)
    expect(tr.totalChange).toBe(-2.6)
    expect(tr.due).toBe(false)
    expect(weightTrend(log, '2026-12-24').due).toBe(true)
    expect(weightTrend({}, '2026-12-17')).toBe(null)
  })

  it('gym-like habits track weight unless switched off', () => {
    expect(tracksWeight({ name: 'İdman zalı' })).toBe(true)
    expect(tracksWeight({ name: 'Gym' })).toBe(true)
    expect(tracksWeight({ name: 'Su içmək' })).toBe(false)
    expect(tracksWeight({ name: 'İdman', trackWeight: false })).toBe(false)
    expect(tracksWeight({ name: 'Su', trackWeight: true })).toBe(true)
  })

  it('weight reaches the agenda for the AI', () => {
    const state = { habits: [{ id: 'g', name: 'Gym', schedule: { type: 'daily' } }], weightLog: log }
    const item = buildAgenda(state, new Date('2026-12-17T08:00:00Z')).items.find((i) => i.key === 'habit:g')
    expect(item.detail.weight).toMatchObject({ kg: 93.4, change14: -1.6 })
  })
})

describe('mini-test notes', () => {
  const entries = [
    { goalId: 'en', date: '2026-12-08', text: 'too old' },
    { goalId: 'en', date: '2026-12-15', text: 'past simple' },
    { goalId: 'en', date: '2026-12-16', text: '' },
    { goalId: 'en', date: '2026-12-17', text: 'today' },
    { goalId: 'js', date: '2026-12-16', text: 'map/filter' },
  ]
  it('uses the last week before today, today only as a fallback', () => {
    expect(quizNotes(entries, 'en', '2026-12-17').map((e) => e.text)).toEqual(['past simple'])
    expect(quizNotes([{ goalId: 'x', date: '2026-12-17', text: 'only today' }], 'x', '2026-12-17')).toHaveLength(1)
    expect(quizNotes(entries, 'none', '2026-12-17')).toEqual([])
  })
})

describe('week summary', () => {
  it('counts habits against their schedule, learning, tasks, focus and weight', () => {
    const state = {
      habits: [
        { id: 'gym', name: 'Gym', schedule: { type: 'weekdays', days: [2, 4, 6] }, startDate: '2026-12-01' },
        { id: 'water', name: 'Water', schedule: { type: 'daily' }, startDate: '2026-12-17' },
      ],
      habitLog: { gym: { '2026-12-15': { done: true, minutes: 90 }, '2026-12-17': true }, water: { '2026-12-17': true } },
      learningGoals: [{ id: 'en', title: 'English', target: { minutes: 10, period: 'day' }, quizzes: [{ date: '2026-12-16', score: 2, total: 3 }] }],
      journalEntries: [{ goalId: 'en', date: '2026-12-15', minutes: 25 }, { goalId: 'en', date: '2026-12-07', minutes: 99 }],
      completedTasks: [{ id: 'a', completedAt: '2026-12-16T10:00:00Z' }, { id: 'b', completedAt: '2026-12-13T10:00:00Z' }],
      pomodoroHistory: [{ mode: 'focus', minutes: 25, endedAt: '2026-12-16T10:00:00Z' }],
      weightLog: { '2026-12-10': 95, '2026-12-16': 94.2 },
    }
    const w = weekSummary(state, '2026-12-14')
    expect(w.habits.find((h) => h.id === 'gym')).toMatchObject({ done: 2, expected: 3, minutes: 90 })
    // water started on Thursday: 4 days expected, 1 done
    expect(w.habits.find((h) => h.id === 'water')).toMatchObject({ done: 1, expected: 4 })
    expect(w.habitRate).toBe(43) // 3 of 7
    expect(w.learning[0]).toMatchObject({ spent: 25, target: 70, quizScore: 2, quizTotal: 3 })
    expect(w.tasksCompleted).toBe(1)
    expect(w.focusMinutes).toBe(25)
    expect(w.weight).toEqual({ kg: 94.2, change: -0.8 })
  })
})
