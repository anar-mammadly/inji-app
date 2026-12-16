import { addDaysISO, habitEntry, normalizeSchedule, weekStartISO, weekdayOf } from '../../supabase/functions/_shared/discipline.js'

// The "links" of a habit's chain, by schedule:
//   daily     — consecutive days from the start
//   weekdays  — only the chosen weekdays (Tue/Thu/Sat → 3 links a week)
//   N a week  — the days actually logged, then empty slots up to the target
// → [{ key, date|null, filled, isToday, isPast }]
export function chainLinks(habit, log, today) {
  const schedule = normalizeSchedule(habit.schedule)
  const target = habit.targetDays || 30
  const start = habit.startDate || today
  const links = []
  if (schedule.type === 'timesPerWeek') {
    const logged = Object.keys(log || {})
      .filter((d) => d >= start && habitEntry(log[d]))
      .sort()
    logged.slice(0, target).forEach((d) => links.push({ key: d, date: d, filled: true, isToday: d === today, isPast: d < today }))
    for (let i = links.length; i < target; i++) {
      links.push({ key: `slot-${i}`, date: null, filled: false, isToday: i === logged.length, isPast: false })
    }
    return links
  }
  let day = start
  for (let guard = 0; links.length < target && guard < target * 7 + 7; guard++, day = addDaysISO(day, 1)) {
    if (schedule.type === 'weekdays' && !schedule.days.includes(weekdayOf(day))) continue
    links.push({ key: day, date: day, filled: !!habitEntry(log?.[day]), isToday: day === today, isPast: day < today })
  }
  return links
}

// Current run: scheduled days in a row that were done (days off don't break
// it, and today doesn't until it is over). For "N a week": weeks in a row
// that met the quota.
export function habitStreak(habit, log, today) {
  const schedule = normalizeSchedule(habit.schedule)
  if (schedule.type === 'timesPerWeek') {
    let weeks = 0
    let week = weekStartISO(today)
    const countIn = (from) => [0, 1, 2, 3, 4, 5, 6].filter((i) => habitEntry(log?.[addDaysISO(from, i)])).length
    if (countIn(week) >= schedule.times) weeks++
    for (week = addDaysISO(week, -7); countIn(week) >= schedule.times; week = addDaysISO(week, -7)) weeks++
    return { value: weeks, unit: 'weeks' }
  }
  const scheduled = (d) => schedule.type !== 'weekdays' || schedule.days.includes(weekdayOf(d))
  let streak = 0
  let day = today
  if (!habitEntry(log?.[today])) day = addDaysISO(today, -1)
  for (let guard = 0; guard < 800; guard++, day = addDaysISO(day, -1)) {
    if (!scheduled(day)) continue
    if (!habitEntry(log?.[day])) break
    streak++
  }
  return { value: streak, unit: 'days' }
}
