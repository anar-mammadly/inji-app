// The coach's AI, for the signed-in user.
//   POST { mode: 'chat', thread: 'habit:<id>' | 'learning:<id>' | 'coach', message }
//        → { reply }   (both turns are saved in ai_messages)
//   POST { mode: 'consequence', title, kind, note? } → { text }
import { adminClient, cors, json, readJson, requireUser, loadUserData } from '../_shared/http.ts'
import { generate, cleanLine } from '../_shared/gemini.ts'
import { consequencePrompt, describeItem, langOf, persona, type Tone } from '../_shared/coach.ts'
import { addDaysISO, buildAgenda, habitEntry, normalizeDiscipline, normalizeSchedule, normalizeLearningTarget } from '../_shared/discipline.js'

const HOURLY_LIMIT = 60
const HISTORY_TURNS = 20
const MAX_MESSAGE = 2000

function threadContext(state: Record<string, any>, thread: string, lang: 'az' | 'en') {
  const agenda = buildAgenda(state, new Date())
  const today = agenda.today
  const [kind, id] = thread.split(/:(.*)/s)
  const lines: string[] = []

  if (kind === 'habit') {
    const habit = (state.habits || []).find((h: any) => h.id === id)
    if (!habit) return null
    const schedule = normalizeSchedule(habit.schedule)
    const log = (state.habitLog || {})[id] || {}
    lines.push(lang === 'az' ? `Mövzu: "${habit.name}" vərdişi.` : `Topic: the habit "${habit.name}".`)
    lines.push(`schedule: ${JSON.stringify(schedule)}${habit.reminderTime ? `, time ${habit.reminderTime}` : ''}`)
    const days: string[] = []
    for (let i = 27; i >= 0; i--) {
      const d = addDaysISO(today, -i)
      const e = habitEntry(log[d])
      if (e) days.push(`${d}: ✓${e.minutes ? ` ${e.minutes}min` : ''}${e.option ? ` ${e.option}` : ''}${e.note ? ` — ${e.note}` : ''}`)
    }
    lines.push((lang === 'az' ? 'Son 4 həftənin qeydləri:\n' : 'Log of the last 4 weeks:\n') + (days.join('\n') || '-'))
  } else if (kind === 'learning') {
    const goal = (state.learningGoals || []).find((g: any) => g.id === id)
    if (!goal) return null
    lines.push(lang === 'az' ? `Mövzu: "${goal.title}" öyrənmə yolu.` : `Topic: the learning path "${goal.title}".`)
    const target = normalizeLearningTarget(goal.target)
    if (target) lines.push(`target: ${target.minutes} min per ${target.period}`)
    const entries = (state.journalEntries || [])
      .filter((e: any) => e.goalId === id && e.date >= addDaysISO(today, -27))
      .map((e: any) => `${e.date}: ${e.minutes || 0}min — ${String(e.text || '').slice(0, 300)}`)
    lines.push((lang === 'az' ? 'Son 4 həftədə öyrəndikləri:\n' : 'What they learned in the last 4 weeks:\n') + (entries.join('\n') || '-'))
  }

  lines.push((lang === 'az' ? `Bu gün (${today}) öhdəliklər:\n` : `Today's (${today}) commitments:\n`) +
    (agenda.items.map((i: any) => `${i.done ? '✓' : i.late ? '✗ late' : '·'} ${describeItem(lang, i)}`).join('\n') || '-'))
  return lines.join('\n')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const admin = adminClient()
  const user = await requireUser(admin, req)
  if (!user) return json({ error: 'unauthorized' }, 401)
  const body = await readJson(req)

  const since = new Date(Date.now() - 3600_000).toISOString()
  const { count } = await admin.from('ai_messages').select('id', { count: 'exact', head: true }).eq('user_id', user.id).gte('created_at', since)
  if ((count || 0) >= HOURLY_LIMIT) return json({ error: 'rate_limited' }, 429)

  const row = await loadUserData(admin, user.id)
  const state = row?.data || {}
  const settings = normalizeDiscipline(state.discipline)
  const lang = body.lang === 'en' || body.lang === 'az' ? (body.lang as 'az' | 'en') : langOf(settings)
  const tone = settings.tone as Tone

  if (body.mode === 'consequence') {
    const title = String(body.title || '').slice(0, 200)
    if (!title) return json({ error: 'title required' }, 400)
    const text = await generate({
      system: persona(lang, tone),
      turns: [{ role: 'user', text: consequencePrompt(lang, title, String(body.kind || 'task'), String(body.note || '').slice(0, 300)) }],
      fast: true,
    })
    if (!text) return json({ error: 'ai_unavailable' }, 503)
    return json({ text: cleanLine(text, 600) })
  }

  if (body.mode === 'chat') {
    const thread = String(body.thread || 'coach').slice(0, 120)
    const message = String(body.message || '').trim().slice(0, MAX_MESSAGE)
    if (!message) return json({ error: 'message required' }, 400)
    const context = threadContext(state, thread, lang)
    if (context === null) return json({ error: 'unknown thread' }, 404)

    const { data: history } = await admin
      .from('ai_messages')
      .select('role, content')
      .eq('user_id', user.id)
      .eq('thread', thread)
      .order('created_at', { ascending: false })
      .limit(HISTORY_TURNS)

    const turns = [...(history || [])].reverse().map((m: any) => ({ role: m.role, text: m.content }))
    turns.push({ role: 'user', text: message })

    const guide =
      lang === 'az'
        ? 'Bu söhbətdir: istifadəçi sənə gördüyü işi danışır və ya sual verir. 2-6 cümlə ilə cavab ver. Qeyd etdiyi işi qiymətləndir, zəif yerini tap, növbəti dəfə üçün konkret təklif ver. Edilməyən gün varsa, tənqid et.'
        : 'This is a chat: the user reports what they did or asks something. Reply in 2-6 sentences. Assess what they logged, find the weak spot, give one concrete suggestion for next time. If days were skipped, criticise it.'
    const reply = await generate({ system: `${persona(lang, tone)}\n\n${guide}\n\n${context}`, turns: turns as any })
    if (!reply) return json({ error: 'ai_unavailable' }, 503)

    await admin.from('ai_messages').insert([
      { user_id: user.id, thread, role: 'user', content: message },
      { user_id: user.id, thread, role: 'model', content: reply },
    ])
    return json({ reply })
  }

  return json({ error: 'unknown mode' }, 400)
})
