// POST { action: 'config' }  → { publicKey }            (no sign-in needed)
// POST { action: 'test' }    → sends a test push to the caller's devices
import { adminClient, cors, json, readJson, requireUser, loadUserData } from '../_shared/http.ts'
import { sendPush } from '../_shared/push.ts'
import { normalizeDiscipline } from '../_shared/discipline.js'
import { generate, cleanLine } from '../_shared/gemini.ts'
import { langOf, persona, TITLES, type Tone } from '../_shared/coach.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const body = await readJson(req)

  if (body.action === 'config') {
    return json({ publicKey: Deno.env.get('VAPID_PUBLIC_KEY') || null })
  }

  const admin = adminClient()
  const user = await requireUser(admin, req)
  if (!user) return json({ error: 'unauthorized' }, 401)

  if (body.action === 'test') {
    const row = await loadUserData(admin, user.id)
    const settings = normalizeDiscipline(row?.data?.discipline)
    const lang = langOf(settings)
    const line = await generate({
      system: persona(lang, settings.tone as Tone),
      turns: [{ role: 'user', text: lang === 'az' ? 'Bildirişlərin işlədiyini yoxlayıram. Bir qısa cümlə ilə (ən çox 120 simvol) özünü təqdim et və işləməyə hazır olduğunu de.' : 'I am testing notifications. In one short sentence (max 120 characters) introduce yourself and say you are ready to work.' }],
      fast: true,
      timeoutMs: 12_000,
    })
    const text = cleanLine(line || (lang === 'az' ? 'Bildirişlər işləyir. Mən buradayam və izləyirəm.' : 'Notifications work. I am here and watching.'))
    const delivered = await sendPush(admin, user.id, { title: TITLES[lang].test, body: text, tag: 'inji-test', kind: 'test' })
    await admin.from('coach_messages').insert({ user_id: user.id, kind: 'test', title: TITLES[lang].test, body: text, pushed: delivered > 0 })
    return json({ delivered, text })
  }

  return json({ error: 'unknown action' }, 400)
})
