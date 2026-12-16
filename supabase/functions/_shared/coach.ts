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
  az: { morning: '☀️ Bugünkü plan', due: '⏰ Vaxtdır', nudge: '⚠️ Hələ edilməyib', evening: '🌙 Günün hesabatı', test: '🔔 inji', pre: '🔔 Az qalıb' },
  en: { morning: "☀️ Today's plan", due: '⏰ It is time', nudge: '⚠️ Still not done', evening: '🌙 Daily report', test: '🔔 inji', pre: '🔔 Coming up' },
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
