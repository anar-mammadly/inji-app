// The app's side of the coach: calls to the Edge Functions and reads of the
// coach's own tables (all protected by RLS — a user only ever sees their rows).
import { supabase } from './supabase'

const FUNCTIONS_URL = `${import.meta.env.VITE_SUPABASE_URL || ''}/functions/v1`

async function call(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let detail = null
    try {
      detail = await error.context?.json?.()
    } catch {
      // not JSON
    }
    const err = new Error(detail?.error || error.message || 'request failed')
    err.code = detail?.error || null
    throw err
  }
  return data
}

let publicKeyPromise = null
export function vapidPublicKey() {
  if (import.meta.env.VITE_VAPID_PUBLIC_KEY) return Promise.resolve(import.meta.env.VITE_VAPID_PUBLIC_KEY)
  publicKeyPromise ??= call('push', { action: 'config' })
    .then((d) => d?.publicKey || null)
    .catch((err) => {
      publicKeyPromise = null
      throw err
    })
  return publicKeyPromise
}

export const sendTestPush = () => call('push', { action: 'test' })

export const registerPushSubscription = (sub) => call('push', { action: 'subscribe', ...sub })

export const askCoach = (thread, message, lang) => call('ai', { mode: 'chat', thread, message, lang })

export const askConsequence = ({ title, kind = 'task', note = '', lang }) => call('ai', { mode: 'consequence', title, kind, note, lang })

export async function loadThread(thread, limit = 60) {
  const { data, error } = await supabase
    .from('ai_messages')
    .select('id, role, content, created_at')
    .eq('thread', thread)
    .order('created_at', { ascending: true })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function clearThread(thread) {
  const { error } = await supabase.from('ai_messages').delete().eq('thread', thread)
  if (error) throw error
}

export async function loadCoachMessages(limit = 20) {
  const { data, error } = await supabase
    .from('coach_messages')
    .select('id, kind, title, body, level, created_at, seen_at')
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function markCoachMessagesSeen(ids) {
  if (!ids.length) return
  await supabase.from('coach_messages').update({ seen_at: new Date().toISOString() }).in('id', ids)
}

export async function loadReports(limit = 14) {
  const { data, error } = await supabase
    .from('daily_reports')
    .select('day, done, missed, stats, summary, created_at')
    .order('day', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function loadWeeklyReports(limit = 4) {
  const { data, error } = await supabase
    .from('weekly_reports')
    .select('week_start, stats, summary, created_at')
    .order('week_start', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data || []
}

export async function statusTokenInfo() {
  const { data, error } = await supabase.from('status_tokens').select('created_at, last_used_at').maybeSingle()
  if (error) throw error
  return data
}

export async function rotateStatusToken() {
  const { data, error } = await supabase.rpc('rotate_status_token')
  if (error) throw error
  return data
}

export async function revokeStatusToken() {
  const { error } = await supabase.from('status_tokens').delete().neq('user_id', '00000000-0000-0000-0000-000000000000')
  if (error) throw error
}

export function statusUrl(token) {
  return `${FUNCTIONS_URL}/status?token=${token}`
}

// the coach opens the intake interview of a habit / learning thread
export const startIntake = (thread, lang) => call('ai', { mode: 'start', thread, lang })

export async function loadProfiles() {
  const { data, error } = await supabase.from('coach_profiles').select('subject, summary, updated_at')
  if (error) throw error
  return Object.fromEntries((data || []).map((r) => [r.subject, r.summary]))
}

// forget the intake answers (and the conversation) so the coach asks again
export async function resetProfile(subject) {
  await supabase.from('coach_profiles').delete().eq('subject', subject)
  await clearThread(subject)
}
