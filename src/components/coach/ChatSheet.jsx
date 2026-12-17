import { useEffect, useRef, useState } from 'react'
import { ClipboardList, RotateCcw, SendHorizontal, Trash2 } from 'lucide-react'
import Modal from '../ui/Modal'
import { PearlIcon } from '../../companion/CompanionCharacter'
import { useTranslation } from '../../i18n/LanguageContext'
import { askCoach, clearThread, loadThread, resetProfile, startIntake } from '../../lib/coachApi'
import { textareaClass } from '../ui/styles'

// A conversation with the coach about one habit, learning path or the day.
// History lives on the server (ai_messages), so it follows the user across
// devices. A habit / learning thread begins with an intake interview: while
// there is no `profile`, the coach asks about the starting point first.
// autoStart: the coach speaks first when the thread is empty (the mini-test).
// onQuizResult({ score, total }) is called when a mini-test ends.
export default function ChatSheet({
  open,
  onClose,
  thread,
  title,
  signedIn,
  starter,
  intakeCapable = false,
  profile = null,
  onProfileChange,
  autoStart = false,
  onQuizResult,
}) {
  const { t, lang } = useTranslation()
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const [text, setText] = useState('')
  const endRef = useRef(null)
  const opened = useRef(false)

  async function begin() {
    setSending(true)
    setError(null)
    try {
      const res = await startIntake(thread, lang)
      setMessages((m) => [...m, { id: `open-${Date.now()}`, role: 'model', content: res.reply }])
    } catch (err) {
      setError(err.code === 'rate_limited' ? t('coachRateLimited') : err.code === 'no_notes' ? t('quizNoNotes') : t('coachUnavailable'))
    } finally {
      setSending(false)
    }
  }

  useEffect(() => {
    if (!open || !signedIn) {
      opened.current = false
      return
    }
    let alive = true
    setLoading(true)
    setError(null)
    loadThread(thread)
      .then((rows) => {
        if (!alive) return
        setMessages(rows)
        // first visit without a profile: the coach starts asking
        if ((autoStart || (intakeCapable && !profile)) && rows.length === 0 && !opened.current) {
          opened.current = true
          begin()
        }
      })
      .catch(() => alive && setError(t('coachLoadFailed')))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, thread, signedIn])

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
      const res = await askCoach(thread, message, lang)
      setMessages((m) => [...m, { id: `reply-${Date.now()}`, role: 'model', content: res.reply }])
      if (res.profile && res.profile !== profile) onProfileChange?.(res.profile)
      if (res.quiz) onQuizResult?.(res.quiz)
      // remember which language the user talks to the coach in (App decides)
      if (res.lang) window.dispatchEvent(new CustomEvent('inji-coach-lang', { detail: res.lang }))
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

  async function redoIntake() {
    if (!window.confirm(t('intakeRedoConfirm'))) return
    await resetProfile(thread).catch(() => {})
    onProfileChange?.(null)
    setMessages([])
    opened.current = true
    begin()
  }

  return (
    <Modal open={open} onClose={onClose} title={title}>
      {!signedIn ? (
        <p className="text-[14px] font-semibold text-textSecondary">{t('coachSignInNeeded')}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {intakeCapable && (
            profile ? (
              <details className="rounded-2xl bg-surfaceAlt px-3 py-2">
                <summary className="flex items-center gap-1.5 cursor-pointer text-[12px] font-extrabold text-textSecondary">
                  <ClipboardList size={14} /> {t('intakeKnown')}
                </summary>
                <p className="mt-1.5 text-[13px] text-textPrimary">{profile}</p>
                <button onClick={redoIntake} className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-bold text-blueInk hover:underline">
                  <RotateCcw size={12} /> {t('intakeRedo')}
                </button>
              </details>
            ) : (
              <p className="rounded-2xl bg-blueSoft px-3 py-2 text-[12px] font-bold text-blueInk">{t('intakeExplain')}</p>
            )
          )}

          <div className="flex flex-col gap-2 max-h-[50dvh] overflow-y-auto overscroll-contain pr-1 -mr-1">
            {loading && <p className="text-[13px] font-bold text-textMuted">{t('loading')}</p>}
            {!loading && !sending && messages.length === 0 && (
              <div className="flex items-start gap-2 rounded-2xl bg-surfaceAlt p-3">
                <span className="shrink-0"><PearlIcon size={22} /></span>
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
                  <div className="min-w-0 rounded-2xl rounded-bl-md border-2 border-border bg-white px-3.5 py-2 text-[14px] text-textPrimary whitespace-pre-wrap break-words">
                    {m.content}
                  </div>
                </div>
              ),
            )}
            {sending && <p className="self-start text-[13px] font-bold text-textMuted pl-7">{t('coachThinking')}</p>}
            <div ref={endRef} />
          </div>

          {error && (
            <p role="alert" className="text-[13px] font-bold text-coralInk">
              {error}{' '}
              {(autoStart || (intakeCapable && !profile)) && messages.length === 0 && (
                <button onClick={begin} className="underline">{t('retry')}</button>
              )}
            </p>
          )}

          <form onSubmit={send} className="flex items-end gap-2">
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) send(e)
              }}
              placeholder={intakeCapable && !profile ? t('intakePlaceholder') : t('coachChatPlaceholder')}
              className={`${textareaClass} flex-1 min-w-0`}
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
