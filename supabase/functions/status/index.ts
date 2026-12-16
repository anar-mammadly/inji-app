// Lock status for iPhone Shortcuts. Protected by the user's personal status
// token (made in the app, stored here only as a SHA-256 hash) — not by the
// Supabase sign-in token.
//
//   GET  /status?token=…                       → { locked, pending, message, items, … }
//   GET  /status?token=…&complete=<key|next>   → marks one item done, then the status
//        optional: &minutes=30&note=…           (for habits / learning)
//
// Completing writes the synced app data with the same optimistic check the
// app's sync engine uses (match updated_at), so it can never overwrite an
// edit a device made in the meantime: on a clash it re-reads and retries,
// and the device picks the change up on its next refresh.
import { adminClient, cors, json, readJson, sha256Hex } from '../_shared/http.ts'
import { statusMessage, langOf } from '../_shared/coach.ts'
import { buildAgenda, completeItem, lockStatus } from '../_shared/discipline.js'

async function userForToken(admin: ReturnType<typeof adminClient>, token: string) {
  if (!/^[a-f0-9]{48}$/.test(token)) return null
  const { data } = await admin.from('status_tokens').select('user_id').eq('token_hash', await sha256Hex(token)).maybeSingle()
  return data?.user_id ?? null
}

async function readRow(admin: ReturnType<typeof adminClient>, userId: string) {
  const { data, error } = await admin.from('user_data').select('data, updated_at').eq('user_id', userId).maybeSingle()
  if (error) throw error
  return data
}

function describe(state: Record<string, any>, now: Date) {
  const agenda = buildAgenda(state, now)
  const lock = lockStatus(agenda)
  const lang = langOf(agenda.settings)
  return {
    locked: lock.locked,
    pending: lock.pending,
    message: statusMessage(lang, lock.locked, lock.blocking, lock.open),
    open: lock.open,
    late: lock.late,
    mode: agenda.settings.lockMode,
    // what is holding the lock first, then everything else still open today
    items: [...lock.blocking, ...agenda.items.filter((i: any) => !i.done && !lock.blocking.includes(i))].map((i: any) => ({
      key: i.key,
      title: i.title,
      kind: i.kind,
      time: i.time,
      late: i.late,
      blocking: lock.blocking.includes(i),
    })),
    titles: lock.blocking.map((i: any) => i.title),
    checkedAt: now.toISOString(),
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = new URL(req.url)
  const body = req.method === 'POST' ? await readJson(req) : {}
  const param = (name: string) => String(url.searchParams.get(name) ?? body[name] ?? '').trim()

  const admin = adminClient()
  const userId = await userForToken(admin, param('token'))
  if (!userId) return json({ error: 'invalid token', locked: false }, 401)

  await admin.from('status_tokens').update({ last_used_at: new Date().toISOString() }).eq('user_id', userId)

  let row = await readRow(admin, userId)
  if (!row) return json({ locked: false, pending: 0, message: 'No data yet', items: [] })

  const complete = param('complete')
  let completed: string | null = null
  if (complete) {
    const extra = { minutes: Number(param('minutes')) || undefined, note: param('note').slice(0, 500) || undefined }
    for (let attempt = 0; attempt < 4 && row; attempt++) {
      const now = new Date()
      let key = complete
      if (key === 'next') {
        const status = describe(row.data || {}, now)
        key = status.items[0]?.key
        if (!key) break
      }
      const next = completeItem(row.data || {}, key, now, extra)
      if (!next) break
      const { data: saved, error } = await admin
        .from('user_data')
        .update({ data: next, updated_at: now.toISOString() })
        .eq('user_id', userId)
        .eq('updated_at', row.updated_at)
        .select('data, updated_at')
      if (error) throw error
      if (saved && saved.length) {
        row = saved[0]
        completed = key
        break
      }
      row = await readRow(admin, userId) // a device saved first — try again on its version
    }
  }

  return json({ ...describe(row?.data || {}, new Date()), ...(complete ? { completed } : {}) }, 200, { 'Cache-Control': 'no-store' })
})
