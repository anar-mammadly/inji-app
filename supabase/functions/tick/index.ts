// The coach's clock. pg_cron calls this every 5 minutes (see supabase/cron.sql)
// with the shared CRON_SECRET. For every user who enabled notifications it
// decides, from their synced data and their own settings:
//
//   • morning  — once, from `morningTime`: today's plan as a push
//   • pre      — a board task's own "remind me at" time, before it is due
//   • due      — an item's deadline has passed: first push (level 0)
//   • nudge    — still not done `remindEveryMin` later: again, harsher each time
//   • evening  — once, from `eveningTime`: done vs. not done + AI summary,
//                saved to daily_reports and pushed
//   • weekly   — Sundays, from `eveningTime` (the tick after the evening
//                report): the week against the one before, to weekly_reports
//
// A push about one item links to it (?open=<key>), so a tap opens its log
// window.
//
// Quiet hours and the daily push budget are respected; one tick sends at most
// one push per user, bundling every item that is due for a reminder.
//
// POST body (optional, for testing): { userId?: string, dryRun?: boolean, now?: ISO }
import { adminClient, json, readJson, safeEqual } from '../_shared/http.ts'
import { sendPush } from '../_shared/push.ts'
import { generate, cleanLine } from '../_shared/gemini.ts'
import {
  TITLES,
  eveningPrompt,
  fallbackEvening,
  fallbackMorning,
  fallbackNudge,
  fallbackWeekly,
  langOf,
  morningPrompt,
  nudgePrompt,
  persona,
  weeklyPrompt,
  type Lang,
  type Tone,
} from '../_shared/coach.ts'
import { addDaysISO, bakuClock, bakuInstant, buildAgenda, daySummary, hmToMinutes, isQuiet, weekStartISO, weekSummary } from '../_shared/discipline.js'

type Admin = ReturnType<typeof adminClient>
type LogRow = { item_key: string; sent_count: number; last_sent_at: string | null }

const MORNING_WINDOW_MIN = 4 * 60 // a morning push later than this is pointless
const MAX_LEVEL_PUSHES = 6 // stop nagging about one item after this many pushes a day

async function bump(admin: Admin, userId: string, day: string, keys: string[], logs: Map<string, LogRow>, now: Date) {
  if (!keys.length) return
  await admin.from('nudge_log').upsert(
    keys.map((key) => ({
      user_id: userId,
      day,
      item_key: key,
      sent_count: (logs.get(key)?.sent_count || 0) + 1,
      last_sent_at: now.toISOString(),
    })),
    { onConflict: 'user_id,day,item_key' },
  )
}

async function deliver(
  admin: Admin,
  userId: string,
  msg: { kind: string; title: string; body: string; keys?: string[]; level?: number; tag?: string; open?: string },
  dryRun: boolean,
) {
  const url = msg.open ? `/?page=today&open=${encodeURIComponent(msg.open)}` : '/?page=today'
  const delivered = dryRun ? 0 : await sendPush(admin, userId, { title: msg.title, body: msg.body, tag: msg.tag, kind: msg.kind, url })
  if (!dryRun) {
    await admin.from('coach_messages').insert({
      user_id: userId,
      kind: msg.kind,
      item_keys: msg.keys || [],
      level: msg.level || 0,
      title: msg.title,
      body: msg.body,
      pushed: delivered > 0,
    })
  }
  return delivered
}

async function processUser(admin: Admin, userId: string, now: Date, dryRun: boolean) {
  const { data: row } = await admin.from('user_data').select('data').eq('user_id', userId).maybeSingle()
  if (!row?.data) return { userId, skipped: 'no data' }
  const state = row.data as Record<string, any>
  const agenda = buildAgenda(state, now)
  const settings = agenda.settings
  const lang: Lang = langOf(settings)
  const tone = settings.tone as Tone
  const day = agenda.today
  const nowMin = agenda.nowMin
  const quiet = isQuiet(settings, nowMin)

  const { data: logRows } = await admin.from('nudge_log').select('item_key, sent_count, last_sent_at').eq('user_id', userId).eq('day', day)
  const logs = new Map<string, LogRow>((logRows || []).map((r: LogRow) => [r.item_key, r]))

  const dayStart = bakuInstant(day, '00:00').toISOString()
  const { count: pushedToday } = await admin
    .from('coach_messages')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('pushed', true)
    .gte('created_at', dayStart)
  const budget = settings.maxPushesPerDay - (pushedToday || 0)

  const result: Record<string, unknown> = { userId, day, nowMin, quiet, budget }

  // what the intake interviews learned (weight, level, goal…) sharpens every message
  const { data: profileRows } = await admin.from('coach_profiles').select('subject, summary').eq('user_id', userId)
  const profiles = new Map((profileRows || []).map((r: { subject: string; summary: string }) => [r.subject, r.summary]))
  for (const item of agenda.items as any[]) item.profile = profiles.get(item.key) || null

  // ── evening report ──
  const eveningMin = hmToMinutes(settings.eveningTime)!
  if (nowMin >= eveningMin && !logs.has('evening')) {
    const summary = daySummary(state, now)
    const withProfile = (list: any[]) => list.map((i) => ({ ...i, profile: profiles.get(i.key) || null }))
    const ai = await generate({
      system: persona(lang, tone),
      turns: [{ role: 'user', text: eveningPrompt(lang, { ...summary, done: withProfile(summary.done), missed: withProfile(summary.missed) } as any) }],
    })
    const text = ai ? cleanLine(ai, 400) : fallbackEvening(lang, summary.done.length, summary.missed as any)
    if (!dryRun) {
      await admin.from('daily_reports').upsert(
        {
          user_id: userId,
          day,
          done: summary.done,
          missed: summary.missed,
          stats: { tasksCompleted: summary.tasksCompleted, focusMinutes: summary.focusMinutes, beads: summary.beads, streakDays: summary.streakDays },
          summary: text,
        },
        { onConflict: 'user_id,day' },
      )
      await bump(admin, userId, day, ['evening'], logs, now)
    }
    const head =
      lang === 'az'
        ? `${summary.done.length} edildi, ${summary.missed.length} edilmədi. `
        : `${summary.done.length} done, ${summary.missed.length} skipped. `
    if (!quiet && budget > 0) {
      result.evening = await deliver(admin, userId, { kind: 'evening', title: TITLES[lang].evening, body: cleanLine(head + text, 260), tag: 'inji-evening' }, dryRun)
    } else result.evening = 'saved, not pushed'
    return result
  }

  // ── Sunday: the week in review ──
  if (agenda.weekday === 7 && nowMin >= eveningMin && !logs.has('weekly')) {
    const weekStart = weekStartISO(day)
    const cur = weekSummary(state, weekStart)
    const prev = weekSummary(state, addDaysISO(weekStart, -7))
    const ai = await generate({ system: persona(lang, tone), turns: [{ role: 'user', text: weeklyPrompt(lang, cur as any, prev as any, [...profiles.values()]) }] })
    const text = ai ? cleanLine(ai, 400) : fallbackWeekly(lang, cur as any, prev as any)
    if (!dryRun) {
      await admin.from('weekly_reports').upsert(
        { user_id: userId, week_start: weekStart, stats: { cur, prev }, summary: text },
        { onConflict: 'user_id,week_start' },
      )
      await bump(admin, userId, day, ['weekly'], logs, now)
    }
    const rate = (n: number | null) => (n == null ? '—' : `${n}%`)
    const head = lang === 'az' ? `Vərdişlər ${rate(cur.habitRate)} (keçən: ${rate(prev.habitRate)}). ` : `Habits ${rate(cur.habitRate)} (last: ${rate(prev.habitRate)}). `
    if (!quiet && budget > 0) {
      result.weekly = await deliver(admin, userId, { kind: 'weekly', title: TITLES[lang].weekly, body: cleanLine(head + text, 260), tag: 'inji-weekly', open: 'weekly' }, dryRun)
    } else result.weekly = 'saved, not pushed'
    return result
  }

  if (quiet || budget <= 0) return { ...result, skipped: quiet ? 'quiet hours' : 'budget' }

  // ── morning plan ──
  const morningMin = hmToMinutes(settings.morningTime)!
  const morningDue = nowMin >= morningMin && nowMin < morningMin + MORNING_WINDOW_MIN && !logs.has('morning')
  if (morningDue) {
    const items = agenda.items.filter((i: any) => !i.done)
    const ai = await generate({ system: persona(lang, tone), turns: [{ role: 'user', text: morningPrompt(lang, items) }], fast: true })
    const body = cleanLine(ai || fallbackMorning(lang, items))
    if (!dryRun) await bump(admin, userId, day, ['morning'], logs, now)
    result.morning = await deliver(admin, userId, { kind: 'morning', title: TITLES[lang].morning, body, tag: 'inji-morning' }, dryRun)
    return result
  }
  // nothing is nagged before the day has been opened with the plan
  if (nowMin < morningMin && !logs.has('morning')) return { ...result, skipped: 'before morning' }

  // ── "remind me at" for board tasks, before they are due ──
  const pre = (state.tasks || []).filter((t: any) => {
    if (t.col === 'done' || !t.remindAt || !t.dueAt) return false
    const remind = new Date(t.remindAt)
    return bakuClock(remind).iso === day && remind <= now && new Date(t.dueAt) > now && !logs.has(`pre:task:${t.id}`)
  })

  // ── late items: first push, then harsher ones every remindEveryMin ──
  const gapMs = settings.remindEveryMin * 60_000
  const due: any[] = []
  for (const item of agenda.items as any[]) {
    if (item.done || !item.late) continue
    if (item.kind === 'habit' && !item.critical) continue // a flexible habit still has days left this week
    const log = logs.get(item.key)
    if (!log) due.push({ ...item, level: 0 })
    else if (log.sent_count < MAX_LEVEL_PUSHES && (!log.last_sent_at || now.getTime() - Date.parse(log.last_sent_at) >= gapMs)) {
      due.push({ ...item, level: log.sent_count })
    }
  }

  if (!due.length && !pre.length) return { ...result, idle: true }

  if (!due.length) {
    const names = pre.map((t: any) => t.name).join(', ')
    const body = lang === 'az' ? `Tezliklə: ${names}. Hazırlaş.` : `Coming up: ${names}. Get ready.`
    if (!dryRun) await bump(admin, userId, day, pre.map((t: any) => `pre:task:${t.id}`), logs, now)
    result.pre = await deliver(admin, userId, { kind: 'pre', title: TITLES[lang].pre, body, keys: pre.map((t: any) => `task:${t.id}`), open: `task:${pre[0].id}` }, dryRun)
    return result
  }

  // attach the consequence the user already asked the AI for, if any
  const consequenceOf = new Map((state.tasks || []).filter((t: any) => t.consequence).map((t: any) => [`task:${t.id}`, t.consequence]))
  due.forEach((i) => (i.consequence = consequenceOf.get(i.key) || null))
  due.sort((a, b) => b.level - a.level || Number(b.critical) - Number(a.critical))
  const level = due[0].level
  const shown = due.slice(0, 3)

  let body: string
  if (level === 0 && due.every((i) => i.level === 0)) {
    // the first "it is time" push is instant and plain; the AI joins in when it escalates
    body = fallbackNudge(lang, shown, 0)
  } else {
    const ai = await generate({ system: persona(lang, tone), turns: [{ role: 'user', text: nudgePrompt(lang, shown, level) }], fast: true })
    body = cleanLine(ai || fallbackNudge(lang, shown, level))
  }
  if (due.length > shown.length) body = cleanLine(`${body} (+${due.length - shown.length})`)

  if (!dryRun) {
    await bump(admin, userId, day, due.map((i) => i.key), logs, now)
    await bump(admin, userId, day, pre.map((t: any) => `pre:task:${t.id}`), logs, now)
  }
  result.nudge = await deliver(
    admin,
    userId,
    { kind: level === 0 ? 'due' : 'nudge', title: level === 0 ? TITLES[lang].due : TITLES[lang].nudge, body, keys: due.map((i) => i.key), level, open: due[0].key },
    dryRun,
  )
  result.items = due.map((i) => `${i.key}@${i.level}`)
  return result
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('CRON_SECRET') || ''
  if (!safeEqual(req.headers.get('x-cron-secret') || '', secret)) return json({ error: 'forbidden' }, 403)

  const body = await readJson(req)
  const now = typeof body.now === 'string' ? new Date(body.now) : new Date()
  const dryRun = body.dryRun === true
  const admin = adminClient()

  let users: string[]
  if (typeof body.userId === 'string') users = [body.userId]
  else {
    const { data, error } = await admin.from('push_subscriptions').select('user_id')
    if (error) return json({ error: error.message }, 500)
    users = [...new Set((data || []).map((r: { user_id: string }) => r.user_id))]
  }

  const results = []
  for (const userId of users) {
    try {
      results.push(await processUser(admin, userId, now, dryRun))
    } catch (err) {
      console.error('tick', userId, err)
      results.push({ userId, error: String(err) })
    }
  }
  return json({ at: now.toISOString(), users: users.length, results })
})
