// PWA helpers: service worker registration, install state and Web Push.
import { supabase } from './supabase'
import { registerPushSubscription, vapidPublicKey } from './coachApi'

export function registerServiceWorker() {
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker failed:', err))
  })
}

export function isStandalone() {
  if (typeof window === 'undefined') return false
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
}

export function isIOS() {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

// 'unsupported' | 'needs-install' (iPhone Safari tab) | 'denied' | 'default' | 'granted'
export function pushSupport() {
  if (typeof window === 'undefined') return 'unsupported'
  const capable = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  if (!capable) return isIOS() && !isStandalone() ? 'needs-install' : 'unsupported'
  return Notification.permission
}

function base64UrlToBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function readyRegistration() {
  const existing = await navigator.serviceWorker.getRegistration()
  if (!existing) await navigator.serviceWorker.register('/sw.js')
  return navigator.serviceWorker.ready
}

export async function currentSubscription() {
  if (pushSupport() === 'unsupported' || pushSupport() === 'needs-install') return null
  const reg = await navigator.serviceWorker.getRegistration()
  return reg ? reg.pushManager.getSubscription() : null
}

function sameKey(buffer, bytes) {
  if (!buffer) return true // browser does not expose it: assume it matches
  const a = new Uint8Array(buffer)
  return a.length === bytes.length && a.every((v, i) => v === bytes[i])
}

// A subscription for this device made with the server's current VAPID key.
// One made with an older key is silently rejected by the push service, so it is
// replaced.
async function freshSubscription(reg) {
  const publicKey = await vapidPublicKey()
  if (!publicKey) throw new Error('missing-vapid-key')
  const key = base64UrlToBytes(publicKey)
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub.options?.applicationServerKey, key)) {
    await sub.unsubscribe().catch(() => {})
    sub = null
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  return sub
}

async function saveSubscription(sub) {
  const json = sub.toJSON()
  await registerPushSubscription({
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    userAgent: navigator.userAgent.slice(0, 300),
  })
}

// Must run from a tap (iOS asks for permission only in response to one).
export async function enablePush() {
  // ask first, straight from the tap: iOS drops the request if anything is awaited before it
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('permission-denied')
  const reg = await readyRegistration()
  const sub = await freshSubscription(reg)
  await saveSubscription(sub)
  return sub
}

// Run when the settings open: makes sure the server knows this device's
// current subscription (the row can be gone after a failed send, a key change
// or a sign-in with another account). → the subscription, or null
export async function syncPush() {
  if (pushSupport() !== 'granted') return null
  const reg = await navigator.serviceWorker.getRegistration()
  if (!reg || !(await reg.pushManager.getSubscription())) return null
  const sub = await freshSubscription(await navigator.serviceWorker.ready)
  await saveSubscription(sub)
  return sub
}

export async function disablePush() {
  const sub = await currentSubscription()
  if (!sub) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}
