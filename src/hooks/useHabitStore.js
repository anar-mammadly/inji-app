import { generateId } from '../utils/id'
import { todayISO } from '../utils/day'
import { normalizeSchedule } from '../../supabase/functions/_shared/discipline.js'

export function useHabitStore(state, setState) {
  const habits = state.habits || []
  const habitLog = state.habitLog || {}
  const weightLog = state.weightLog || {}

  // body weight, one value per day (kg, one decimal)
  function logWeight(dateISO, kg) {
    const value = Math.round(Number(String(kg).replace(',', '.')) * 10) / 10
    if (!Number.isFinite(value) || value < 20 || value > 400) return false
    setState((s) => ({ ...s, weightLog: { ...(s.weightLog || {}), [dateISO]: value } }))
    return true
  }

  function removeWeight(dateISO) {
    setState((s) => {
      const next = { ...(s.weightLog || {}) }
      delete next[dateISO]
      return { ...s, weightLog: next }
    })
  }

  function addHabit(name, { color = null, kind = 'custom', targetDays = 30, subOptions = [], schedule = null, reminderTime = null, minutesGoal = null } = {}) {
    const trimmed = name.trim()
    if (!trimmed) return
    const habit = {
      id: generateId(),
      name: trimmed,
      color,
      kind,
      targetDays: Math.max(1, Number(targetDays) || 30),
      startDate: todayISO(),
      subOptions,
      schedule: normalizeSchedule(schedule),
      reminderTime: reminderTime || null,
      minutesGoal: Number(minutesGoal) > 0 ? Number(minutesGoal) : null,
      createdAt: new Date().toISOString(),
    }
    setState((s) => ({ ...s, habits: [...(s.habits || []), habit] }))
    return habit.id
  }

  function editHabit(id, name) {
    const trimmed = name.trim()
    if (!trimmed) return
    setState((s) => ({
      ...s,
      habits: (s.habits || []).map((h) => (h.id === id ? { ...h, name: trimmed } : h)),
    }))
  }

  // schedule, reminder time, minutes goal, name…
  function updateHabit(id, patch) {
    setState((s) => ({
      ...s,
      habits: (s.habits || []).map((h) => {
        if (h.id !== id) return h
        const next = { ...h, ...patch }
        if ('schedule' in patch) next.schedule = normalizeSchedule(patch.schedule)
        if ('name' in patch) next.name = String(patch.name || '').trim() || h.name
        return next
      }),
    }))
  }

  // Log a session: { minutes?, note?, option? }. Replaces that day's entry.
  function logHabit(habitId, dateISO, entry = {}) {
    setState((s) => {
      const habitLogState = s.habitLog || {}
      const dayMap = { ...(habitLogState[habitId] || {}) }
      const clean = { done: true, at: new Date().toISOString() }
      if (Number(entry.minutes) > 0) clean.minutes = Math.round(Number(entry.minutes))
      if (entry.note && String(entry.note).trim()) clean.note = String(entry.note).trim()
      if (entry.option) clean.option = entry.option
      dayMap[dateISO] = clean
      return { ...s, habitLog: { ...habitLogState, [habitId]: dayMap } }
    })
  }

  function unlogHabit(habitId, dateISO) {
    setState((s) => {
      const habitLogState = s.habitLog || {}
      const dayMap = { ...(habitLogState[habitId] || {}) }
      delete dayMap[dateISO]
      return { ...s, habitLog: { ...habitLogState, [habitId]: dayMap } }
    })
  }

  function deleteHabit(id) {
    setState((s) => {
      const nextLog = { ...(s.habitLog || {}) }
      delete nextLog[id]
      return { ...s, habits: (s.habits || []).filter((h) => h.id !== id), habitLog: nextLog }
    })
  }

  function toggleHabitDay(habitId, dateISO, entry = true) {
    setState((s) => {
      const habitLogState = s.habitLog || {}
      const dayMap = { ...(habitLogState[habitId] || {}) }
      if (dayMap[dateISO]) {
        delete dayMap[dateISO]
      } else {
        dayMap[dateISO] = entry
      }
      return { ...s, habitLog: { ...habitLogState, [habitId]: dayMap } }
    })
  }

  function toggleHabitToday(habitId, entry = true) {
    toggleHabitDay(habitId, todayISO(), entry)
  }

  function addHabitOption(habitId, label) {
    const trimmed = label.trim()
    if (!trimmed) return
    setState((s) => ({
      ...s,
      habits: (s.habits || []).map((h) =>
        h.id === habitId && !(h.subOptions || []).includes(trimmed)
          ? { ...h, subOptions: [...(h.subOptions || []), trimmed] }
          : h,
      ),
    }))
  }

  function deleteHabitOption(habitId, label) {
    setState((s) => ({
      ...s,
      habits: (s.habits || []).map((h) =>
        h.id === habitId ? { ...h, subOptions: (h.subOptions || []).filter((o) => o !== label) } : h,
      ),
    }))
  }

  return {
    habits,
    habitLog,
    weightLog,
    logWeight,
    removeWeight,
    addHabit,
    editHabit,
    deleteHabit,
    updateHabit,
    logHabit,
    unlogHabit,
    toggleHabitDay,
    toggleHabitToday,
    addHabitOption,
    deleteHabitOption,
  }
}
