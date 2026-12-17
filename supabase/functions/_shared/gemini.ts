// Google Gemini (free tier) through its REST API. The key stays server-side.
export type Turn = { role: 'user' | 'model'; text: string }

// The lite model answers in ~1 s and writes good Azerbaijani; the bigger one
// "thinks" for 10-20 s and its free daily quota runs out fast, so it is only
// the last resort. (`fast` is kept for callers; every call is fast now.)
function models(_fast: boolean) {
  const quick = Deno.env.get('GEMINI_FAST_MODEL') || 'gemini-3.5-flash-lite'
  const main = Deno.env.get('GEMINI_MODEL') || 'gemini-flash-latest'
  return [quick, 'gemini-flash-lite-latest', main]
}

// → the reply text, or null if every model failed (callers then fall back
// to a written-in-advance line, so a quota hiccup never silences the coach)
export async function generate({
  system,
  turns,
  fast = false,
  timeoutMs = 12_000, // per model; a stuck model should not hold the chat
  temperature = 0.9,
}: {
  system: string
  turns: Turn[]
  fast?: boolean
  timeoutMs?: number
  temperature?: number
}): Promise<string | null> {
  const key = Deno.env.get('GEMINI_API_KEY')
  if (!key) {
    console.error('GEMINI_API_KEY missing')
    return null
  }
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: turns.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
    generationConfig: { temperature },
    safetySettings: [
      { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
    ],
  }
  for (const model of [...new Set(models(fast))]) {
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!res.ok) {
        console.error('gemini', model, res.status, (await res.text()).slice(0, 300))
        continue
      }
      const data = await res.json()
      const parts = data?.candidates?.[0]?.content?.parts || []
      const text = parts
        .filter((p: { thought?: boolean; text?: string }) => !p.thought && typeof p.text === 'string')
        .map((p: { text: string }) => p.text)
        .join('')
        .trim()
      if (text) return text
    } catch (err) {
      console.error('gemini', model, String(err))
    }
  }
  return null
}

// Push notifications are short; models sometimes wrap lines in quotes or markdown.
export function cleanLine(text: string, max = 230) {
  let s = text.replace(/\*\*|__|`|#+\s/g, '').replace(/\s+/g, ' ').trim()
  s = s.replace(/^["“”«»']+|["“”«»']+$/g, '').trim()
  if (s.length > max) s = s.slice(0, max - 1).replace(/\s+\S*$/, '') + '…'
  return s
}
