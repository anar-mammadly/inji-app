// Sədəf, the coach: who she is, what she says and how hard she pushes.
// Every message has a written-in-advance fallback, used when the AI is
// unavailable, so a reminder is never lost.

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
}

export function langOf(settings: { lang?: string }): Lang {
  return settings?.lang === 'en' ? 'en' : 'az'
}

const TONE_RULES: Record<Lang, Record<Tone, string>> = {
  az: {
    gentle: 'Ton: isti, dəstəkləyici, amma dürüst. Uğursuzluğu gizlətmə, sadəcə yumşaq de və kiçik bir addım təklif et.',
    strict:
      'Ton: sərt, birbaşa, tələbkar məşqçi. Bəhanə qəbul etmə. Qısa, kəskin cümlələr. Edilməyən işi açıq tənqid et və həmişə konkret növbəti addımla bitir.',
    brutal:
      'Ton: çox sərt hərbi təlimçi. Kəskin, bir az istehzalı, bəhanələrə qarşı amansız. Amma yalnız davranışı tənqid et: şəxsiyyəti, görünüşü, sağlamlığı təhqir etmə, söyüş işlətmə. Həmişə konkret növbəti addımla bitir.',
  },
  en: {
    gentle: 'Tone: warm and supportive, but honest. Do not hide a miss — name it kindly and suggest one small step.',
    strict:
      'Tone: a strict, direct, demanding coach. No excuses accepted. Short, sharp sentences. Call out what was not done plainly and always end with one concrete next action.',
    brutal:
      'Tone: a very harsh drill sergeant. Blunt, a little sarcastic, merciless about excuses. Criticise only behaviour — never insult identity, looks or health, no profanity. Always end with one concrete next action.',
  },
}

export function persona(lang: Lang, tone: Tone, name = '') {
  const who = name ? (lang === 'az' ? `İstifadəçinin adı: ${name}.` : `The user's name is ${name}.`) : ''
  if (lang === 'az') {
    return [
      'Sən Sədəfsən — "inji" tətbiqinin nəzarətçisi və məsuliyyət məşqçisi. İstifadəçi səndən özü xahiş edib ki, onu planlarını real icra etməyə məcbur edəsən.',
      TONE_RULES.az[tone],
      'Həmişə Azərbaycan dilində (latın əlifbası) yaz. Sadə mətn: markdown, başlıq, ulduz, emoji siyahısı yoxdur (ən çoxu 1 emoji).',
      'Faktlara söykən: yalnız sənə verilən data əsasında danış, uydurma rəqəm yazma.',
      who,
    ].join('\n')
  }
  return [
    'You are Sadaf — the supervisor and accountability coach inside the "inji" app. The user asked you to make them actually follow through on their plans.',
    TONE_RULES.en[tone],
    'Always write in English. Plain text: no markdown, headings, asterisks or bullet emoji (at most 1 emoji).',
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
  if (item.consequence) parts.push((lang === 'az' ? 'nəticəsi: ' : 'consequence: ') + item.consequence)
  return parts.join(' · ')
}

// ── prompts ────────────────────────────────────────────────────────────────

export function morningPrompt(lang: Lang, items: Item[]) {
  const list = items.map((i) => '- ' + describeItem(lang, i)).join('\n') || (lang === 'az' ? '(plan boşdur)' : '(the plan is empty)')
  return lang === 'az'
    ? `Səhərdir. Bugünkü öhdəliklər:\n${list}\n\nKilid ekranı üçün bir səhər bildirişi yaz (ən çox 200 simvol): ən vacib 1-2 işi adı ilə çək, günün tonunu qoy. Plan boşdursa, planı indi yazmağı tələb et.`
    : `It is morning. Today's commitments:\n${list}\n\nWrite one lock-screen morning notification (max 200 characters): name the 1-2 most important items and set the tone for the day. If the plan is empty, demand they write one now.`
}

export function nudgePrompt(lang: Lang, items: Item[], level: number) {
  const list = items.map((i) => '- ' + describeItem(lang, i)).join('\n')
  const heat =
    lang === 'az'
      ? ['Vaxtı çatıb, xatırlat.', 'Artıq gecikir. Daha sərt ol.', 'Bir neçə dəfə xəbərdarlıq etmisən. İndi ciddi tənqid et və gecikməyin konkret nəticəsini de.', 'Bu, son xəbərdarlıqlardandır. Ən sərt halında yaz, nəticəni açıq de.'][Math.min(level, 3)]
      : ['It is due now, remind them.', 'It is late now. Be firmer.', 'You have warned them several times. Criticise seriously and state the concrete consequence of delaying.', 'This is one of the last warnings. Be at your harshest and state the consequence plainly.'][Math.min(level, 3)]
  return lang === 'az'
    ? `Edilməyən işlər:\n${list}\n\nXatırlatma səviyyəsi: ${level + 1}. ${heat}\nKilid ekranı bildirişi yaz (ən çox 220 simvol). İşin adını çək.`
    : `Not done yet:\n${list}\n\nReminder level: ${level + 1}. ${heat}\nWrite one lock-screen notification (max 220 characters). Name the item.`
}

export function eveningPrompt(lang: Lang, summary: { done: Item[]; missed: Item[]; tasksCompleted: string[]; focusMinutes: number; streakDays: number }) {
  const done = summary.done.map((i) => '- ' + describeItem(lang, i)).join('\n') || '-'
  const missed = summary.missed.map((i) => '- ' + describeItem(lang, i)).join('\n') || '-'
  const extra =
    lang === 'az'
      ? `Bu gün bitirilən board tapşırıqları: ${summary.tasksCompleted.join(', ') || 'yoxdur'}. Fokus: ${summary.focusMinutes} dəq. Seriya: ${summary.streakDays} gün.`
      : `Board tasks finished today: ${summary.tasksCompleted.join(', ') || 'none'}. Focus: ${summary.focusMinutes} min. Streak: ${summary.streakDays} days.`
  return lang === 'az'
    ? `Günün hesabatı.\nEdilənlər:\n${done}\nEdilməyənlər:\n${missed}\n${extra}\n\n4-6 cümləlik axşam xülasəsi yaz: nə yaxşı oldu, nə edilmədi və edilməyənlərin real nəticələri (vaxt, irəliləyiş, vərdiş zənciri), sabah üçün bir konkret düzəliş.`
    : `Daily report.\nDone:\n${done}\nNot done:\n${missed}\n${extra}\n\nWrite a 4-6 sentence evening summary: what went well, what was skipped and the real consequences of skipping it (time, progress, the habit chain), and one concrete fix for tomorrow.`
}

export function consequencePrompt(lang: Lang, title: string, kind: string, note = '') {
  return lang === 'az'
    ? `"${title}" (${KIND.az[kind] || kind}) işini gecikdirsəm və ya etməsəm nə olar? ${note}\n2-3 qısa cümlə: qısa və uzunmüddətli konkret nəticələr. Realist ol, şişirtmə, ümumi söz yazma.`
    : `What happens if I postpone or skip "${title}" (${KIND.en[kind] || kind})? ${note}\n2-3 short sentences: concrete short- and long-term consequences. Be realistic, no exaggeration, no platitudes.`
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
