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

export type PushReport = { devices: number; delivered: number; failures: { status: number; reason: string }[] }

// Sends to every device the user enabled. Dead subscriptions (the device
// unsubscribed or the app was removed) are deleted. → number delivered
export async function sendPush(admin: SupabaseClient, userId: string, payload: PushPayload) {
  return (await sendPushReport(admin, userId, payload)).delivered
}

// Same as sendPush, but says what happened on each device (for the test button).
export async function sendPushReport(admin: SupabaseClient, userId: string, payload: PushPayload): Promise<PushReport> {
  configure()
  const { data: subs, error } = await admin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, failures')
    .eq('user_id', userId)
  if (error) throw error
  let delivered = 0
  const failures: PushReport['failures'] = []
  await Promise.all(
    (subs || []).map(async (sub) => {
      try {
        const req = webpush.generateRequestDetails(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(payload),
          // "high" wakes the phone. No Topic header: Apple answers
          // BadWebPushTopic to ours, and the service worker already replaces
          // notifications by their tag.
          { TTL: 6 * 3600, urgency: 'high' },
        )
        const res = await fetch(req.endpoint, { method: req.method, headers: req.headers, body: req.body })
        if (res.status === 404 || res.status === 410) {
          failures.push({ status: res.status, reason: 'expired' })
          await admin.from('push_subscriptions').delete().eq('id', sub.id)
          return
        }
        if (!res.ok) {
          const text = (await res.text().catch(() => '')).slice(0, 300)
          console.error('push failed', res.status, text)
          failures.push({ status: res.status, reason: text || res.statusText })
          // a subscription made with another VAPID key never works again
          const dead = /VapidPkHashMismatch|mismatch/i.test(text) || (sub.failures || 0) + 1 >= 10
          if (dead) await admin.from('push_subscriptions').delete().eq('id', sub.id)
          else await admin.from('push_subscriptions').update({ failures: (sub.failures || 0) + 1 }).eq('id', sub.id)
          return
        }
        delivered++
        await admin.from('push_subscriptions').update({ failures: 0, last_success_at: new Date().toISOString() }).eq('id', sub.id)
      } catch (err) {
        console.error('push error', err)
        failures.push({ status: 0, reason: String((err as Error)?.message || err).slice(0, 300) })
      }
    }),
  )
  return { devices: (subs || []).length, delivered, failures }
}
