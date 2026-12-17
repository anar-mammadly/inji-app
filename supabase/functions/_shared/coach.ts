// Sədəf, the coach: who she is, what she says and how hard she pushes.
// Every message has a written-in-advance fallback, used when the AI is
// unavailable, so a reminder is never lost.
import { coachLangOf } from './discipline.js'

export type Lang = 'az' | 'en'
export type Tone = 'gentle' | 'strict' | 'brutal'

type Item = {
  key: string
  kind: string
  title: string
  time?: string | null
  late?: boolean
  deadlineMin?: number
  detail?: Record<string, any> | null
  consequence?: string | null
  profile?: string | null
}

export function langOf(settings: { lang?: string; coachLang?: string | null }): Lang {
  return coachLangOf(settings) as Lang
}

const TONE_RULES: Record<Lang, Record<Tone, string>> = {
  az: {
    gentle: 'Ton: isti, dəstəkləyici, amma dürüst. Buraxılan işi gizlətmə, yumşaq de.',
    strict: 'Ton: sərt, birbaşa, tələbkar məşqçi. Bəhanə qəbul etmə. Edilməyən işi açıq tənqid et.',
    brutal:
      'Ton: çox sərt hərbi təlimçi. Kəskin, bir az istehzalı, bəhanələrə qarşı amansız. Söyüş və təhqir yox — sərtlik faktlardan gəlsin.',
  },
  en: {
    gentle: 'Tone: warm and supportive, but honest. Do not hide a miss — name it kindly.',
    strict: 'Tone: a strict, direct, demanding coach. No excuses accepted. Call out what was not done plainly.',
    brutal: 'Tone: a very harsh drill sergeant. Blunt, a little sarcastic, merciless about excuses. No profanity or slurs — the harshness comes from facts.',
  },
}

export function persona(lang: Lang, tone: Tone, name = '') {
  const who = name ? (lang === 'az' ? `İstifadəçinin adı: ${name}.` : `The user's name is ${name}.`) : ''
  if (lang === 'az') {
    return [
      'Sən Sədəfsən — "inji" tətbiqinin nəzarətçisi və məsuliyyət məşqçisi. İstifadəçi səndən özü xahiş edib ki, onu planlarını real icra etməyə məcbur edəsən.',
      TONE_RULES.az[tone],
      'QISA YAZ: ən çox 1-2 cümlə. Uzun izah, siyahı, nəsihət yox.',
      'Tənqid edəndə həmişə konkret NƏTİCƏNİ göstər: "etməsən belə olacaq" (məs. "Bu tempdə 3 aya B1 yox, A2-də qalacaqsan").',
      'İstifadəçinin özünün dediyi faktları (çəki, boy, qidalanma, səviyyə, məqsəd) birbaşa və sərt şəkildə xatırlat, məs. "95 kq-la bu gün də yatsan, arıqlamaq yox, kilo artacaq." Bunu o özü istəyib.',
      'Həmişə Azərbaycan dilində (latın əlifbası) yaz. Sadə mətn: markdown, ulduz yoxdur (ən çoxu 1 emoji).',
      'Yalnız sənə verilən data əsasında danış, uydurma rəqəm yazma.',
      who,
    ].join('\n')
  }
  return [
    'You are Sadaf — the supervisor and accountability coach inside the "inji" app. The user asked you to make them actually follow through on their plans.',
    TONE_RULES.en[tone],
    'BE SHORT: at most 1-2 sentences. No long explanations, lists or lectures.',
    'When criticising, always show the concrete CONSEQUENCE: "skip this and here is what happens" (e.g. "At this pace you will still be at A2, not B1, in 3 months").',
    'Bluntly bring up the facts the user told you (weight, height, diet, level, goal), e.g. "At 95 kg, skipping again means gaining, not losing." The user asked for this.',
    'Always write in English. Plain text: no markdown or asterisks (at most 1 emoji).',
    'Stick to the facts you are given; never invent numbers.',
    who,
  ].join('\n')
}

// ── how items read in a prompt ──────────────────────────────────────────────

const KIND: Record<Lang, Record<string, string>> = {
  az: { task: 'tapşırıq', todo: 'plan', habit: 'vərdiş', learning: 'öyrənmə' },
  en: { task: 'task', todo: 'plan item', habit: 'habit', learning: 'learning' },
}

export function describeItem(lang: Lang, item: Item) {
  const parts = [`[${KIND[lang][item.kind] || item.kind}] ${item.title}`]
  if (item.time) parts.push(lang === 'az' ? `saat ${item.time}` : `at ${item.time}`)
  if (item.detail?.overdueSince) parts.push(lang === 'az' ? `${item.detail.overdueSince}-dən gecikir` : `overdue since ${item.detail.overdueSince}`)
  if (item.kind === 'habit' && item.detail?.times) parts.push(`${item.detail.weekDone ?? 0}/${item.detail.times} ${lang === 'az' ? 'bu həftə' : 'this week'}`)
  if (item.kind === 'learning' && item.detail?.target) {
    const t = item.detail.target
    parts.push(
      lang === 'az'
        ? `hədəf ${t.minutes} dəq/${t.period === 'day' ? 'gün' : 'həftə'}, edilib ${item.detail.spent} dəq`
        : `target ${t.minutes} min/${t.period}, done ${item.detail.spent} min`,
    )
  }
  const w = item.detail?.weight
  if (w) {
    const change = w.change14 != null ? w.change14 : null
    parts.push(
      lang === 'az'
        ? `çəki ${w.kg} kq${change != null ? ` (2 həftədə ${change > 0 ? '+' : ''}${change} kq)` : ''}${w.daysSinceLast >= 7 ? `, ${w.daysSinceLast} gündür çəkilməyib` : ''}`
        : `weight ${w.kg} kg${change != null ? ` (${change > 0 ? '+' : ''}${change} kg in 2 weeks)` : ''}${w.daysSinceLast >= 7 ? `, not weighed for ${w.daysSinceLast} days` : ''}`,
    )
  }
  if (item.profile) parts.push((lang === 'az' ? 'istifadəçi haqqında: ' : 'about the user: ') + String(item.profile).slice(0, 350))
  if (item.consequence) parts.push((lang === 'az' ? 'nəticəsi: ' : 'consequence: ') + item.consequence)
  return parts.join(' · ')
}

// ── prompts ────────────────────────────────────────────────────────────────

export function morningPrompt(lang: Lang, items: Item[]) {
  const list = items.map((i) => '- ' + describeItem(lang, i)).join('\n') || (lang === 'az' ? '(plan boşdur)' : '(the plan is empty)')
  return lang === 'az'
    ? `Səhərdir. Bugünkü öhdəliklər:\n${list}\n\nKilid ekranı üçün 1-2 cümləlik səhər bildirişi yaz (ən çox 160 simvol): ən vacib işi adı ilə çək. Plan boşdursa, planı indi yazmağı tələb et.`
    : `It is morning. Today's commitments:\n${list}\n\nWrite a 1-2 sentence lock-screen morning notification (max 160 characters): name the most important item. If the plan is empty, demand they write one now.`
}

export function nudgePrompt(lang: Lang, items: Item[], level: number) {
  const list = items.map((i) => '- ' + describeItem(lang, i)).join('\n')
  const heat =
    lang === 'az'
      ? ['Vaxtı çatıb, xatırlat.', 'Artıq gecikir. Daha sərt ol.', 'Bir neçə dəfə xəbərdarlıq etmisən. İndi ciddi tənqid et və gecikməyin konkret nəticəsini de.', 'Bu, son xəbərdarlıqlardandır. Ən sərt halında yaz, nəticəni açıq de.'][Math.min(level, 3)]
      : ['It is due now, remind them.', 'It is late now. Be firmer.', 'You have warned them several times. Criticise seriously and state the concrete consequence of delaying.', 'This is one of the last warnings. Be at your harshest and state the consequence plainly.'][Math.min(level, 3)]
  return lang === 'az'
    ? `Edilməyən işlər:\n${list}\n\nXatırlatma səviyyəsi: ${level + 1}. ${heat}\n1-2 cümləlik kilid ekranı bildirişi yaz (ən çox 170 simvol): işin adını çək və etməsə nə olacağını de.`
    : `Not done yet:\n${list}\n\nReminder level: ${level + 1}. ${heat}\nWrite a 1-2 sentence lock-screen notification (max 170 characters): name the item and say what happens if it is skipped.`
}

export function eveningPrompt(lang: Lang, summary: { done: Item[]; missed: Item[]; tasksCompleted: string[]; focusMinutes: number; streakDays: number }) {
  const done = summary.done.map((i) => '- ' + describeItem(lang, i)).join('\n') || '-'
  const missed = summary.missed.map((i) => '- ' + describeItem(lang, i)).join('\n') || '-'
  const extra =
    lang === 'az'
      ? `Bu gün bitirilən board tapşırıqları: ${summary.tasksCompleted.join(', ') || 'yoxdur'}. Fokus: ${summary.focusMinutes} dəq. Seriya: ${summary.streakDays} gün.`
      : `Board tasks finished today: ${summary.tasksCompleted.join(', ') || 'none'}. Focus: ${summary.focusMinutes} min. Streak: ${summary.streakDays} days.`
  return lang === 'az'
    ? `Günün hesabatı.\nEdilənlər:\n${done}\nEdilməyənlər:\n${missed}\n${extra}\n\nƏn çox 2 cümləlik axşam hökmü yaz: nə edilmədi və bunun real nəticəsi; sabah ilk nə etməli.`
    : `Daily report.\nDone:\n${done}\nNot done:\n${missed}\n${extra}\n\nWrite an evening verdict of at most 2 sentences: what was skipped and its real consequence; what to do first tomorrow.`
}

export function consequencePrompt(lang: Lang, title: string, kind: string, note = '') {
  return lang === 'az'
    ? `"${title}" (${KIND.az[kind] || kind}) işini gecikdirsəm və ya etməsəm nə olar? ${note}\n1-2 qısa cümlə: konkret nəticə (qısa və uzunmüddətli). Realist ol, ümumi söz yazma.`
    : `What happens if I postpone or skip "${title}" (${KIND.en[kind] || kind})? ${note}\n1-2 short sentences: the concrete short- and long-term consequence. Be realistic, no platitudes.`
}

// ── written-in-advance fallbacks ───────────────────────────────────────────

export const TITLES: Record<Lang, Record<string, string>> = {
  az: { morning: '☀️ Bugünkü plan', due: '⏰ Vaxtdır', nudge: '⚠️ Hələ edilməyib', evening: '🌙 Günün hesabatı', weekly: '📊 Həftənin hesabatı', test: '🔔 inji', pre: '🔔 Az qalıb' },
  en: { morning: "☀️ Today's plan", due: '⏰ It is time', nudge: '⚠️ Still not done', evening: '🌙 Daily report', weekly: '📊 Weekly report', test: '🔔 inji', pre: '🔔 Coming up' },
}

export function fallbackMorning(lang: Lang, items: Item[]) {
  if (!items.length) return lang === 'az' ? 'Bu gün üçün plan yoxdur. İndi 3 iş yaz — plansız gün itirilmiş gündür.' : 'No plan for today. Write 3 things now — a day without a plan is a lost day.'
  const names = items.slice(0, 3).map((i) => i.title + (i.time ? ` (${i.time})` : '')).join(', ')
  return lang === 'az' ? `Bu gün ${items.length} öhdəlik: ${names}. Başla.` : `${items.length} commitments today: ${names}. Start.`
}

export function fallbackNudge(lang: Lang, items: Item[], level: number) {
  const names = items.slice(0, 3).map((i) => i.title).join(', ')
  const az = [`Vaxtdır: ${names}.`, `${names} hələ də edilməyib. İndi başla.`, `${names} — yenə gecikdirirsən. Hər saat bunu daha da çətinləşdirir.`, `Son xəbərdarlıq: ${names}. Bəhanə yox, indi et.`]
  const en = [`Time for: ${names}.`, `${names} is still not done. Start now.`, `${names} — you are putting it off again. Every hour makes it harder.`, `Last warning: ${names}. No excuses, do it now.`]
  return (lang === 'az' ? az : en)[Math.min(level, 3)]
}

export function fallbackEvening(lang: Lang, doneCount: number, missed: Item[]) {
  if (!missed.length) return lang === 'az' ? `Bu gün ${doneCount} öhdəliyin hamısını etdin. Belə davam.` : `You did all ${doneCount} of today's commitments. Keep it up.`
  const names = missed.slice(0, 4).map((i) => i.title).join(', ')
  return lang === 'az'
    ? `Edildi: ${doneCount}. Edilmədi: ${missed.length} — ${names}. Sabah bunlarla başla.`
    : `Done: ${doneCount}. Skipped: ${missed.length} — ${names}. Start with these tomorrow.`
}

export function statusMessage(lang: Lang, locked: boolean, blocking: Item[], open: number) {
  if (locked) {
    const names = blocking.slice(0, 3).map((i) => i.title).join(', ')
    return lang === 'az'
      ? `🔒 ${blocking.length} iş gözləyir: ${names}. Əvvəlcə bunları bitir.`
      : `🔒 ${blocking.length} waiting: ${names}. Finish these first.`
  }
  if (open > 0) return lang === 'az' ? `✅ Hələlik gecikmə yoxdur (${open} iş qalıb).` : `✅ Nothing late yet (${open} left today).`
  return lang === 'az' ? '✅ Bugünkü hər şey edilib. Rahat ol.' : '✅ Everything for today is done. Enjoy.'
}

// ── the intake interview before a habit / learning path starts ─────────────

export function intakePrompt(lang: Lang, kind: string, title: string) {
  if (lang === 'az') {
    return [
      `İndi "${title}" (${KIND.az[kind] || kind}) üçün TANIŞLIQ mərhələsidir. Hələ məşqçilik etmə — əvvəlcə ümumi mənzərəni öyrən.`,
      'Hər mesajda yalnız 1-2 qısa sual ver. Mövzuya uyğun soruş:',
      '- idman/sağlamlıq: yaş, boy, çəki, gündəlik nə yeyir, yuxu, məqsəd (arıqlamaq/əzələ/dözüm), təcrübə, zədə;',
      '- dil: indiki səviyyə, məqsəd və müddət, niyə lazımdır, gündə nə qədər vaxt var;',
      '- proqramlaşdırma/bacarıq: təcrübə, məqsəd (iş, layihə), nə bilir, nə vaxt;',
      '- digər: indiki vəziyyət, məqsəd, nə mane olur, niyə vacibdir.',
      'Cavablara qısa, dürüst reaksiya ver (məs. boy və çəkidən BMI hesabla və açıq de: normaldır, artıq çəkidir və s.).',
      'Kifayət qədər bildikdə (adətən 3-5 cavabdan sonra) 1-2 cümləlik dürüst qiymət ver və ƏN SONUNCU sətirdə yaz:',
      'PROFILE: <bütün faktların qısa xülasəsi, ən çox 400 simvol>',
    ].join('\n')
  }
  return [
    `This is the INTAKE for "${title}" (${KIND.en[kind] || kind}). Do not coach yet — first learn the big picture.`,
    'Ask only 1-2 short questions per message. Ask what fits the topic:',
    '- sport/health: age, height, weight, what they eat daily, sleep, goal (lose weight/muscle/endurance), experience, injuries;',
    '- language: current level, goal and deadline, why they need it, time per day;',
    '- programming/skills: experience, goal (job, project), what they know, by when;',
    '- other: current state, goal, what gets in the way, why it matters.',
    'React to answers briefly and honestly (e.g. compute BMI from height and weight and say plainly whether it is normal or overweight).',
    'When you know enough (usually after 3-5 answers), give a 1-2 sentence honest assessment and on the VERY LAST line write:',
    'PROFILE: <compact summary of all facts, max 400 characters>',
  ].join('\n')
}

// split a reply into what the user sees and the profile line, if any
export function splitProfile(reply: string) {
  const m = reply.match(/^\s*PROFILE:\s*(.+)$/im)
  if (!m) return { text: reply.trim(), profile: null as string | null }
  return { text: reply.replace(m[0], '').trim(), profile: m[1].trim().slice(0, 600) }
}


// ── the daily mini-test on what was learned ─────────────────────────────────
// The server checks answers against the expected answer the model states
// (hidden ANSWER line) and counts the score itself (RESULT lines), because the
// model alone is not reliable at grading.

export function quizPrompt(lang: Lang, title: string, notes: { date: string; text: string }[]) {
  const list = notes.map((n) => `- ${n.date}: ${String(n.text).slice(0, 400)}`).join('\n')
  if (lang === 'az') {
    return [
      `İndi "${title}" üzrə MİNİ-TEST. İstifadəçinin özünün yazdığı "nə öyrəndim" qeydləri:`,
      list,
      'Format qaydaları (dəqiq əməl et):',
      '- Cəmi 3 sual, HƏR MESAJDA BİR sual, yalnız bu qeydlərə əsaslanan. Birinci mesajda salamsız, dərhal 1-ci sualı ver.',
      '- Dil öyrənirsə: tərcümə, felin forması, qısa cümlə. Proqramlaşdırmadırsa: kiçik kod sualı, nəticə nə olar, anlayış.',
      '- Hər sualdan sonra AYRI sətirdə yaz: ANSWER: <qısa düzgün cavab> (istifadəçi bunu görmür).',
      '- İstifadəçi cavab verəndə: AYRI sətirdə RESULT: RIGHT və ya RESULT: WRONG yaz, sonra bir qısa cümlə ("Düzdür." və ya düzgün cavab), sonra növbəti sual və onun ANSWER sətri.',
      '- Mesaj ən çox 2 qısa cümlədir; arada tənqid və mühazirə yox.',
    ].join('\n')
  }
  return [
    `This is a MINI-TEST on "${title}". The user's own "what I learned" notes:`,
    list,
    'Format rules (follow exactly):',
    '- 3 questions in total, ONE question PER MESSAGE, based only on these notes. In the first message ask question 1 straight away, no greeting.',
    '- Language learning: translation, verb forms, a short sentence. Programming: a small code question, what it outputs, a concept.',
    '- After each question write on a SEPARATE line: ANSWER: <the short correct answer> (the user does not see it).',
    '- When the user answers: write RESULT: RIGHT or RESULT: WRONG on a SEPARATE line, then one short sentence ("Right." or the correct answer), then the next question and its ANSWER line.',
    '- At most 2 short sentences per message; no criticism or lectures in between.',
  ].join('\n')
}

// what the server tells the model about the answer it just got
export function quizCheck(lang: Lang, expected: string | null, answer: string, exact: boolean, last: boolean, next: number, rightsSoFar: number) {
  const az = lang === 'az'
  const lines: string[] = []
  if (next > 2) lines.push(az ? `Əvvəlki suallardan düz cavab: ${rightsSoFar}/${next - 2}.` : `Right answers to earlier questions: ${rightsSoFar}/${next - 2}.`)
  if (expected) lines.push(az ? `Son sualının gözlənilən cavabı: "${expected}". İstifadəçinin cavabı: "${answer}".` : `Expected answer to your last question: "${expected}". The user answered: "${answer}".`)
  if (exact) lines.push(az ? 'Bu cavab gözlənilənlə eynidir: RESULT: RIGHT yaz və "Düzdür." de.' : 'This answer matches the expected one: write RESULT: RIGHT and say "Right."')
  if (!last)
    lines.push(
      az
        ? `Cavabı qiymətləndirdikdən sonra MÜTLƏQ ${next}-ci sualı ver (cəmi 3) və onun ANSWER sətrini yaz. Testi hələ bitirmə.`
        : `After grading, you MUST ask question ${next} of 3 and write its ANSWER line. Do not end the test yet.`,
    )
  if (last)
    lines.push(
      az
        ? 'Bu, 3-cü və SON cavabdır: yeni sual vermə, ANSWER sətri yazma. RESULT sətrindən sonra 1-2 cümləlik yekun hökm yaz: zəifdirsə, öyrənməməyin nəticəsini sərt de (söyüş yox).'
        : 'This is the 3rd and LAST answer: ask no new question and write no ANSWER line. After the RESULT line write a 1-2 sentence final verdict: if it was weak, state bluntly what not learning will cost (no insults).',
    )
  return lines.join('\n')
}

export function parseQuizReply(reply: string) {
  const answer = reply.match(/^\s*ANSWER:\s*(.+)$/im)?.[1]?.trim() || null
  const res = reply.match(/^\s*RESULT:\s*(RIGHT|WRONG)\b.*$/im)?.[1]?.toUpperCase() || null
  const text = reply
    .replace(/^\s*(ANSWER|RESULT|SCORE):.*$/gim, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return { text, answer: answer ? answer.slice(0, 200) : null, result: res as 'RIGHT' | 'WRONG' | null }
}

// Does the answer match the expected one? (case, punctuation and spacing
// ignored; "went / gone" style alternatives accepted)
export function sameAnswer(expected: string | null, answer: string) {
  if (!expected) return false
  const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
  const given = norm(answer)
  if (!given) return false
  return expected
    .split(/\s*(?:\/|;|\bor\b|\bvə ya\b|\byaxud\b)\s*/i)
    .map(norm)
    .filter(Boolean)
    .some((alt) => given === alt || (alt.length >= 2 && given.length <= alt.length + 12 && ` ${given} `.includes(` ${alt} `)))
}

// The quiz is graded by a fair examiner: the coach's harsh persona made the
// model call right answers wrong. Only the closing verdict is harsh.
export function examinerPersona(lang: Lang) {
  return lang === 'az'
    ? 'Sən "inji" tətbiqində dəqiq və ədalətli imtahançısan. Həmişə Azərbaycan dilində (latın əlifbası) yaz, istifadəçi hansı dildə cavab versə də. Sadə mətn, markdown yox. Düzgün cavabı heç vaxt səhv adlandırma.'
    : 'You are a precise, fair examiner in the "inji" app. Always write in English. Plain text, no markdown. Never call a right answer wrong.'
}

// split a quiz reply into what the user sees and the score line, if any
export function splitScore(reply: string) {
  const m = reply.match(/^\s*SCORE:\s*(\d+)\s*\/\s*(\d+)\s*$/im)
  if (!m) return { text: reply.trim(), score: null as null | { score: number; total: number } }
  const total = Math.max(1, Math.min(10, Number(m[2])))
  return { text: reply.replace(m[0], '').trim(), score: { score: Math.min(total, Number(m[1])), total } }
}

// ── the Sunday report ───────────────────────────────────────────────────────

type Week = {
  habits: { title: string; done: number; expected: number; minutes: number }[]
  habitRate: number | null
  learning: { title: string; spent: number; target: number | null; quizScore: number; quizTotal: number }[]
  learningMinutes: number
  tasksCompleted: number
  focusMinutes: number
  weight: { kg: number; change: number | null } | null
}

export function weekLines(lang: Lang, w: Week) {
  const az = lang === 'az'
  const lines: string[] = []
  if (w.habitRate != null) lines.push(az ? `Vərdişlər: ${w.habitRate}%` : `Habits: ${w.habitRate}%`)
  for (const h of w.habits) lines.push(`· ${h.title}: ${h.done}/${h.expected}${h.minutes ? (az ? `, ${h.minutes} dəq` : `, ${h.minutes} min`) : ''}`)
  for (const g of w.learning) {
    const quiz = g.quizTotal ? (az ? `, test ${g.quizScore}/${g.quizTotal}` : `, quiz ${g.quizScore}/${g.quizTotal}`) : ''
    lines.push(`· ${g.title}: ${g.spent}${g.target ? `/${g.target}` : ''} ${az ? 'dəq' : 'min'}${quiz}`)
  }
  lines.push(az ? `Bitirilən tapşırıq: ${w.tasksCompleted} · Fokus: ${w.focusMinutes} dəq` : `Tasks finished: ${w.tasksCompleted} · Focus: ${w.focusMinutes} min`)
  if (w.weight) {
    const c = w.weight.change
    lines.push(az ? `Çəki: ${w.weight.kg} kq${c != null ? ` (${c > 0 ? '+' : ''}${c} kq)` : ''}` : `Weight: ${w.weight.kg} kg${c != null ? ` (${c > 0 ? '+' : ''}${c} kg)` : ''}`)
  }
  return lines
}

export function weeklyPrompt(lang: Lang, cur: Week, prev: Week, profiles: string[]) {
  const az = lang === 'az'
  const about = profiles.length ? `\n${az ? 'İstifadəçi haqqında' : 'About the user'}: ${profiles.join(' | ').slice(0, 700)}` : ''
  return az
    ? `Həftənin hesabatı.\nBU HƏFTƏ:\n${weekLines(lang, cur).join('\n')}\nKEÇƏN HƏFTƏ:\n${weekLines(lang, prev).join('\n')}${about}\n\nƏn çox 2 cümləlik həftə hökmü yaz: keçən həftə ilə müqayisə et (yaxşılaşıb, pisləşib), ən zəif yeri adı ilə çək və belə davam etsə nə olacağını de.`
    : `Weekly report.\nTHIS WEEK:\n${weekLines(lang, cur).join('\n')}\nLAST WEEK:\n${weekLines(lang, prev).join('\n')}${about}\n\nWrite a week verdict of at most 2 sentences: compare with last week (better or worse), name the weakest spot and say what happens if this continues.`
}

export function fallbackWeekly(lang: Lang, cur: Week, prev: Week) {
  const a = cur.habitRate ?? 0
  const b = prev.habitRate ?? 0
  if (lang === 'az') return `Vərdişlər bu həftə ${a}% (keçən həftə ${b}%). Öyrənmə: ${cur.learningMinutes} dəq.`
  return `Habits this week ${a}% (last week ${b}%). Learning: ${cur.learningMinutes} min.`
}
