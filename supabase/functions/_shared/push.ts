import webpush from 'npm:web-push@3.6.7'
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'

let configured = false
function configure() {
  if (configured) return
  const pub = Deno.env.get('VAPID_PUBLIC_KEY')
  const priv = Deno.env.get('VAPID_PRIVATE_KEY')
  const subject = Deno.env.get('VAPID_SUBJECT') || 'https://inji.narix.az'
  if (!pub || !priv) throw new Error('VAPID keys missing')
  webpush.setVapidDetails(subject, pub, priv)
  configured = true
}

export type PushPayload = { title: string; body: string; tag?: string; url?: string; kind?: string }

// Sends to every device the user enabled. Dead subscriptions (the device
// unsubscribed or the app was removed) are deleted. → number delivered
export async function sendPush(admin: SupabaseClient, userId: string, payload: PushPayload) {
  configure()
  const { data: subs, error } = await admin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, failures')
    .eq('user_id', userId)
  if (error) throw error
  let delivered = 0
  await Promise.all(
    (subs || []).map(async (sub) => {
      try {
        const req = webpush.generateRequestDetails(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(payload),
          // Apple requires urgency/TTL to be sensible; "high" wakes the phone
          { TTL: 6 * 3600, urgency: 'high', topic: payload.tag ? payload.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) : undefined },
        )
        const res = await fetch(req.endpoint, { method: req.method, headers: req.headers, body: req.body })
        if (res.status === 404 || res.status === 410) {
          await admin.from('push_subscriptions').delete().eq('id', sub.id)
          return
        }
        if (!res.ok) {
          console.error('push failed', res.status, await res.text().catch(() => ''))
          await admin.from('push_subscriptions').update({ failures: (sub.failures || 0) + 1 }).eq('id', sub.id)
          return
        }
        delivered++
        await admin.from('push_subscriptions').update({ failures: 0, last_success_at: new Date().toISOString() }).eq('id', sub.id)
      } catch (err) {
        console.error('push error', err)
      }
    }),
  )
  return delivered
}
