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
//
// thread 'quiz:<goalId>:<date>' is the daily mini-test on a learning path's
// recent notes: 3 questions, one per message; the last reply carries a
// "SCORE: n/3" line, returned as { quiz: { score, total } }.
import { adminClient, cors, json, readJson, requireUser, loadUserData } from '../_shared/http.ts'
import { generate, cleanLine } from '../_shared/gemini.ts'
import { consequencePrompt, describeItem, examinerPersona, intakePrompt, langOf, parseQuizReply, persona, quizCheck, quizPrompt, sameAnswer, splitProfile, type Tone } from '../_shared/coach.ts'
import { addDaysISO, buildAgenda, detectLang, habitEntry, quizNotes, tracksWeight, weightTrend, normalizeDiscipline, normalizeSchedule, normalizeLearningTarget } from '../_shared/discipline.js'

const HOURLY_LIMIT = 60
const HISTORY_TURNS = 20
const MAX_MESSAGE = 2000
const QUIZ_QUESTIONS = 3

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
    if (tracksWeight(habit)) {
      const trend = weightTrend(state.weightLog, today)
      lines.push(
        trend
          ? (lang === 'az' ? 'Çəki qeydləri: ' : 'Weigh-ins: ') + trend.entries.map((e: any) => `${e.date} ${e.kg}kg`).join(', ') +
            (trend.due ? (lang === 'az' ? ` (${trend.daysSinceLast} gündür çəkilməyib)` : ` (not weighed for ${trend.daysSinceLast} days)`) : '')
          : lang === 'az' ? 'Çəki hələ qeyd edilməyib.' : 'No weigh-ins yet.',
      )
    }
  } else if (kind === 'quiz') {
    const goalId = String(id || '').replace(/:\d{4}-\d{2}-\d{2}$/, '')
    const goal = (state.learningGoals || []).find((g: any) => g.id === goalId)
    if (!goal) return null
    lines.push(lang === 'az' ? `Mövzu: "${goal.title}" üzrə mini-test.` : `Topic: mini-test on "${goal.title}".`)
    return lines.join('\n')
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
    const quizzes = (goal.quizzes || []).slice(-5).map((q: any) => `${q.date} ${q.score}/${q.total}`)
    if (quizzes.length) lines.push((lang === 'az' ? 'Mini-test nəticələri: ' : 'Mini-test results: ') + quizzes.join(', '))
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
  // (not in a mini-test: answers like "went" are not the language they speak)
  if (body.mode === 'chat' && !String(body.thread || '').startsWith('quiz:')) lang = (detectLang(body.message) as 'az' | 'en' | null) || lang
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
    // a quiz thread: 'quiz:<goalId>:<YYYY-MM-DD>' — the goal's profile (level…) still applies
    const quizGoalId = thread.startsWith('quiz:') ? thread.slice(5).replace(/:\d{4}-\d{2}-\d{2}$/, '') : null
    const quizGoal = quizGoalId ? (state.learningGoals || []).find((g: any) => g.id === quizGoalId) : null
    const notes = quizGoal ? quizNotes(state.journalEntries, quizGoal.id, buildAgenda(state, new Date()).today) : []
    if (quizGoalId && !notes.length) return json({ error: 'no_notes' }, 400)

    const { data: prof } = await admin
      .from('coach_profiles')
      .select('summary')
      .eq('user_id', user.id)
      .eq('subject', quizGoal ? `learning:${quizGoal.id}` : thread)
      .maybeSingle()
    const profile: string | null = prof?.summary || null
    const intake = !!subject && !profile

    const { data: history } = await admin
      .from('ai_messages')
      .select('role, content, meta')
      .eq('user_id', user.id)
      .eq('thread', thread)
      .order('created_at', { ascending: false })
      .limit(HISTORY_TURNS)

    const past = [...(history || [])].reverse()
    const turns = past.map((m: any) => ({ role: m.role, text: m.content }))

    // mini-test bookkeeping: answers checked so far and the expected answer
    // to the question now on the table
    const graded = past.filter((m: any) => m.role === 'model' && m.meta?.result)
    const rights = graded.filter((m: any) => m.meta.result === 'RIGHT').length
    const expected: string | null = [...past].reverse().find((m: any) => m.role === 'model')?.meta?.answer || null
    if (quizGoal && graded.length >= QUIZ_QUESTIONS) {
      const done = lang === 'az' ? 'Bugünkü test bitib. Sabah yenisi olacaq.' : "Today's test is over. A new one tomorrow."
      return json({ reply: done, quiz: { score: rights, total: QUIZ_QUESTIONS }, lang })
    }
    const exact = !!quizGoal && !opening && sameAnswer(expected, message)
    const lastAnswer = !!quizGoal && !opening && graded.length + 1 >= QUIZ_QUESTIONS
    // the model needs a user turn to answer; the opener's is not stored
    turns.push({ role: 'user', text: opening ? (lang === 'az' ? 'Başlayaq.' : "Let's start.") : message })

    let guide: string
    if (quizGoal) {
      guide = quizPrompt(lang, quizGoal.title, notes)
      if (profile) guide += `\n${lang === 'az' ? 'Səviyyəsi haqqında bildiklərin' : 'What you know about their level'}: ${profile}`
      if (!opening) guide += `\n\n${quizCheck(lang, expected, message, exact, lastAnswer, graded.length + 2, rights)}`
    } else if (intake) guide = intakePrompt(lang, subject!.kind, subject!.title)
    else {
      guide =
        lang === 'az'
          ? 'Bu söhbətdir. 1-2 cümlə ilə cavab ver: qeyd etdiyini qiymətləndir, zəif yeri və etməsə nə olacağını de. Sual veribsə, qısa cavab ver.'
          : 'This is a chat. Reply in 1-2 sentences: judge what they logged, name the weak spot and what happens if they skip. If they asked something, answer briefly.'
      if (profile) guide += `\n${lang === 'az' ? 'İstifadəçi haqqında bildiklərin' : 'What you know about the user'}: ${profile}`
    }

    // grading a test must be exact, not creative
    // grading a test must be exact, not creative
    const system = `${quizGoal ? examinerPersona(lang) : persona(lang, tone)}\n\n${guide}\n\n${context}`
    let raw = await generate({ system, turns: turns as any, temperature: quizGoal ? 0.2 : 0.9 })
    // a test turn must carry the next question (and its hidden answer): ask once more if it did not
    if (raw && quizGoal && !lastAnswer && !parseQuizReply(raw).answer) {
      const again = await generate({
        system: `${system}\n\n${lang === 'az' ? 'DİQQƏT: cavabında növbəti sual və ANSWER sətri yoxdur. Onları mütləq yaz.' : 'ATTENTION: your reply lacked the next question and its ANSWER line. You must include them.'}`,
        turns: turns as any,
        temperature: 0.2,
      })
      if (again && parseQuizReply(again).answer) raw = again
    }
    if (!raw) return json({ error: 'ai_unavailable' }, 503)
    const split = splitProfile(raw)
    const learned = quizGoal ? null : split.profile
    let text = split.text
    let meta: Record<string, unknown> | null = null
    let score: { score: number; total: number } | null = null
    if (quizGoal) {
      const q = parseQuizReply(split.text)
      text = q.text
      // an exact match is right whatever the model says; otherwise its verdict
      const result = opening ? null : exact ? 'RIGHT' : q.result || 'WRONG'
      // the model contradicted the check: its first sentence was the wrong verdict
      if (exact && q.result === 'WRONG') text = text.replace(/^[^.!?\n]*[.!?]\s*/, lang === 'az' ? 'Düzdür. ' : 'Right. ')
      meta = { answer: lastAnswer ? null : q.answer, result }
      if (result && graded.length + 1 >= QUIZ_QUESTIONS) score = { score: rights + (result === 'RIGHT' ? 1 : 0), total: QUIZ_QUESTIONS }
    }
    const reply = text || (lang === 'az' ? 'Yadda saxladım. İndi işə başla.' : 'Noted. Now get to work.')

    if (learned && subject) {
      await admin.from('coach_profiles').upsert(
        { user_id: user.id, subject: thread, summary: learned, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,subject' },
      )
    }
    const rows: Record<string, unknown>[] = [{ user_id: user.id, thread, role: 'model', content: reply, meta }]
    if (!opening) rows.unshift({ user_id: user.id, thread, role: 'user', content: message })
    const { error: saveError } = await admin.from('ai_messages').insert(rows)
    if (saveError) console.error('ai_messages insert', saveError.message)

    return json({ reply, profile: quizGoal ? null : learned || profile, intake: !quizGoal && intake && !learned, lang, quiz: score })
  }

  return json({ error: 'unknown mode' }, 400)
})
