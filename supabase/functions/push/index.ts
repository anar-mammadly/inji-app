// POST { action: 'config' }  → { publicKey }            (no sign-in needed)
// POST { action: 'subscribe', endpoint, p256dh, auth, userAgent } → saves this device for the caller
// POST { action: 'test' }    → sends a test push to the caller's devices
//                              → { devices, delivered, failures, text }
import { adminClient, cors, json, readJson, requireUser, loadUserData } from '../_shared/http.ts'
import { sendPushReport } from '../_shared/push.ts'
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

  if (body.action === 'subscribe') {
    const endpoint = typeof body.endpoint === 'string' ? body.endpoint : ''
    const p256dh = typeof body.p256dh === 'string' ? body.p256dh : ''
    const auth = typeof body.auth === 'string' ? body.auth : ''
    if (!/^https:\/\//.test(endpoint) || !p256dh || !auth) return json({ error: 'bad subscription' }, 400)
    // Done here, not from the browser: a device last used by another account
    // keeps its endpoint, and RLS would refuse to move that row to this user.
    const { error } = await admin.from('push_subscriptions').upsert(
      {
        user_id: user.id,
        endpoint,
        p256dh,
        auth,
        user_agent: typeof body.userAgent === 'string' ? body.userAgent.slice(0, 300) : null,
        failures: 0,
      },
      { onConflict: 'endpoint' },
    )
    if (error) return json({ error: error.message }, 500)
    return json({ ok: true })
  }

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
    let report
    try {
      report = await sendPushReport(admin, user.id, { title: TITLES[lang].test, body: text, tag: 'inji-test', kind: 'test' })
    } catch (err) {
      const msg = String((err as Error)?.message || err)
      return json({ error: /VAPID/i.test(msg) ? 'vapid keys missing' : msg }, 500)
    }
    await admin.from('coach_messages').insert({ user_id: user.id, kind: 'test', title: TITLES[lang].test, body: text, pushed: report.delivered > 0 })
    return json({ ...report, text })
  }

  return json({ error: 'unknown action' }, 400)
})
