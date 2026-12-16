// The coach's AI, for the signed-in user.
//   POST { mode: 'chat', thread: 'habit:<id>' | 'learning:<id>' | 'coach', message }
//        → { reply, profile, intake }   (both turns are saved in ai_messages)
//   POST { mode: 'start', thread }  → the coach opens the intake interview
//
// A habit / learning thread starts with an intake: until the coach has a
// profile (coach_profiles) it asks about the starting point (weight, height,
// diet… / level, goal…). Its last intake message carries a "PROFILE:" line,
// which is stored and from then on fed into every chat, reminder and report.
//   POST { mode: 'consequence', title, kind, note? } → { text }
import { adminClient, cors, json, readJson, requireUser, loadUserData } from '../_shared/http.ts'
import { generate, cleanLine } from '../_shared/gemini.ts'
import { consequencePrompt, describeItem, intakePrompt, langOf, persona, splitProfile, type Tone } from '../_shared/coach.ts'
import { addDaysISO, buildAgenda, detectLang, habitEntry, normalizeDiscipline, normalizeSchedule, normalizeLearningTarget } from '../_shared/discipline.js'

const HOURLY_LIMIT = 60
const HISTORY_TURNS = 20
const MAX_MESSAGE = 2000

function subjectOf(state: Record<string, any>, thread: string) {
  const [kind, id] = thread.split(/:(.*)/s)
  if (kind === 'habit') {
    const h = (state.habits || []).find((x: any) => x.id === id)
    return h ? { kind, title: h.name as string } : null
  }
  if (kind === 'learning') {
    const g = (state.learningGoals || []).find((x: any) => x.id === id)
    return g ? { kind, title: g.title as string } : null
  }
  return null
}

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
  // the coach's own language setting wins over the app's; in a chat, the
  // language the user just wrote in wins over both
  const asked = body.lang === 'en' || body.lang === 'az' ? (body.lang as 'az' | 'en') : null
  let lang: 'az' | 'en' = settings.coachLang || asked || langOf(settings)
  if (body.mode === 'chat') lang = (detectLang(body.message) as 'az' | 'en' | null) || lang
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

  if (body.mode === 'chat' || body.mode === 'start') {
    const thread = String(body.thread || 'coach').slice(0, 120)
    const opening = body.mode === 'start'
    const message = opening ? '' : String(body.message || '').trim().slice(0, MAX_MESSAGE)
    if (!opening && !message) return json({ error: 'message required' }, 400)
    const context = threadContext(state, thread, lang)
    if (context === null) return json({ error: 'unknown thread' }, 404)
    const subject = subjectOf(state, thread)

    const { data: prof } = await admin.from('coach_profiles').select('summary').eq('user_id', user.id).eq('subject', thread).maybeSingle()
    const profile: string | null = prof?.summary || null
    const intake = !!subject && !profile

    const { data: history } = await admin
      .from('ai_messages')
      .select('role, content')
      .eq('user_id', user.id)
      .eq('thread', thread)
      .order('created_at', { ascending: false })
      .limit(HISTORY_TURNS)

    const turns = [...(history || [])].reverse().map((m: any) => ({ role: m.role, text: m.content }))
    // the model needs a user turn to answer; the opener's is not stored
    turns.push({ role: 'user', text: opening ? (lang === 'az' ? 'Başlayaq.' : "Let's start.") : message })

    let guide: string
    if (intake) guide = intakePrompt(lang, subject!.kind, subject!.title)
    else {
      guide =
        lang === 'az'
          ? 'Bu söhbətdir. 1-2 cümlə ilə cavab ver: qeyd etdiyini qiymətləndir, zəif yeri və etməsə nə olacağını de. Sual veribsə, qısa cavab ver.'
          : 'This is a chat. Reply in 1-2 sentences: judge what they logged, name the weak spot and what happens if they skip. If they asked something, answer briefly.'
      if (profile) guide += `\n${lang === 'az' ? 'İstifadəçi haqqında bildiklərin' : 'What you know about the user'}: ${profile}`
    }

    const raw = await generate({ system: `${persona(lang, tone)}\n\n${guide}\n\n${context}`, turns: turns as any })
    if (!raw) return json({ error: 'ai_unavailable' }, 503)
    const { text, profile: learned } = splitProfile(raw)
    const reply = text || (lang === 'az' ? 'Yadda saxladım. İndi işə başla.' : 'Noted. Now get to work.')

    if (learned && subject) {
      await admin.from('coach_profiles').upsert(
        { user_id: user.id, subject: thread, summary: learned, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,subject' },
      )
    }
    const rows = [{ user_id: user.id, thread, role: 'model', content: reply }]
    if (!opening) rows.unshift({ user_id: user.id, thread, role: 'user', content: message })
    const { error: saveError } = await admin.from('ai_messages').insert(rows)
    if (saveError) console.error('ai_messages insert', saveError.message)

    return json({ reply, profile: learned || profile, intake: intake && !learned, lang })
  }

  return json({ error: 'unknown mode' }, 400)
})
