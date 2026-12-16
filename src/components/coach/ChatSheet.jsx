import { useEffect, useRef, useState } from 'react'
import { SendHorizontal, Trash2 } from 'lucide-react'
import Modal from '../ui/Modal'
import { PearlIcon } from '../../companion/CompanionCharacter'
import { useTranslation } from '../../i18n/LanguageContext'
import { askCoach, clearThread, loadThread } from '../../lib/coachApi'
import { textareaClass } from '../ui/styles'

// A conversation with the coach about one habit, learning path or the day.
// The history lives on the server (ai_messages), so it follows the user
// across devices.
export default function ChatSheet({ open, onClose, thread, title, signedIn, starter }) {
  const { t, lang } = useTranslation()
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [text, setText] = useState('')
  const endRef = useRef(null)

  useEffect(() => {
    if (!open || !signedIn) return
    let alive = true
    setLoading(true)
    setError(null)
    loadThread(thread)
      .then((rows) => alive && setMessages(rows))
      .catch(() => alive && setError(t('coachLoadFailed')))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [open, thread, signedIn, t])

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages, sending])

  async function send(e) {
    e?.preventDefault()
    const message = text.trim()
    if (!message || sending) return
    setSending(true)
    setError(null)
    setText('')
    setMessages((m) => [...m, { id: `local-${Date.now()}`, role: 'user', content: message }])
    try {
      const { reply } = await askCoach(thread, message, lang)
      setMessages((m) => [...m, { id: `reply-${Date.now()}`, role: 'model', content: reply }])
    } catch (err) {
      setError(err.code === 'rate_limited' ? t('coachRateLimited') : t('coachUnavailable'))
    } finally {
      setSending(false)
    }
  }

  async function clear() {
    if (!window.confirm(t('coachClearConfirm'))) return
    await clearThread(thread).catch(() => {})
    setMessages([])
  }

  return (
    <Modal open={open} onClose={onClose} title={title}>
      {!signedIn ? (
        <p className="text-[14px] font-semibold text-textSecondary">{t('coachSignInNeeded')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 max-h-[52dvh] overflow-y-auto overscroll-contain pr-1 -mr-1">
            {loading && <p className="text-[13px] font-bold text-textMuted">{t('loading')}</p>}
            {!loading && messages.length === 0 && (
              <div className="flex items-start gap-2 rounded-2xl bg-surfaceAlt p-3">
                <PearlIcon size={22} />
                <p className="text-[14px] text-textSecondary">{starter || t('coachChatStarter')}</p>
              </div>
            )}
            {messages.map((m) =>
              m.role === 'user' ? (
                <div key={m.id} className="self-end max-w-[85%] rounded-2xl rounded-br-md bg-blue text-onBlue px-3.5 py-2 text-[14px] whitespace-pre-wrap break-words">
                  {m.content}
                </div>
              ) : (
                <div key={m.id} className="self-start max-w-[92%] flex items-start gap-2">
                  <span className="mt-1 shrink-0"><PearlIcon size={20} /></span>
                  <div className="rounded-2xl rounded-bl-md border-2 border-border bg-white px-3.5 py-2 text-[14px] text-textPrimary whitespace-pre-wrap break-words">
                    {m.content}
                  </div>
                </div>
              ),
            )}
            {sending && <p className="self-start text-[13px] font-bold text-textMuted pl-7">{t('coachThinking')}</p>}
            <div ref={endRef} />
          </div>

          {error && <p role="alert" className="text-[13px] font-bold text-coralInk">{error}</p>}

          <form onSubmit={send} className="flex items-end gap-2">
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) send(e)
              }}
              placeholder={t('coachChatPlaceholder')}
              className={`${textareaClass} flex-1`}
              maxLength={2000}
            />
            <button
              type="submit"
              disabled={!text.trim() || sending}
              aria-label={t('send')}
              className="press h-11 w-11 shrink-0 rounded-xl bg-accent text-onAccent flex items-center justify-center shadow-[0_3px_0_#46A302] disabled:opacity-40"
            >
              <SendHorizontal size={18} strokeWidth={2.6} />
            </button>
          </form>
          {messages.length > 0 && (
            <button onClick={clear} className="self-start inline-flex items-center gap-1 text-[12px] font-bold text-textMuted hover:text-coralInk">
              <Trash2 size={13} /> {t('coachClear')}
            </button>
          )}
        </div>
      )}
    </Modal>
  )
}
