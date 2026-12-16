import { useEffect, useState } from 'react'
import { BellRing, Copy, KeyRound, Languages, Lock, Megaphone, Moon } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Segmented from '../ui/Segmented'
import TimeInput24 from '../TimeInput24'
import InstallHint from './InstallHint'
import { useTranslation } from '../../i18n/LanguageContext'
import { currentSubscription, disablePush, enablePush, pushSupport, syncPush } from '../../lib/pwa'
import { revokeStatusToken, rotateStatusToken, sendTestPush, statusTokenInfo, statusUrl } from '../../lib/coachApi'
import { labelClass } from '../ui/styles'

const GAPS = [30, 60, 90, 120, 180]

function Section({ icon: Icon, title, children }) {
  return (
    <section className="flex flex-col gap-3 border-t-2 border-border pt-4 first:border-t-0 first:pt-0">
      <h3 className="flex items-center gap-2 text-[15px] font-extrabold text-textPrimary">
        <Icon size={17} strokeWidth={2.5} /> {title}
      </h3>
      {children}
    </section>
  )
}

function TimeRow({ label, value, onChange }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[14px] font-bold text-textSecondary">{label}</span>
      <TimeInput24 size="sm" value={value} onChange={onChange} />
    </div>
  )
}

export default function DisciplineSettings({ open, onClose, discipline, onChange, user }) {
  const { t } = useTranslation()
  const [support, setSupport] = useState(() => pushSupport())
  const [subscribed, setSubscribed] = useState(false)
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState(null)
  const [token, setToken] = useState(null) // shown once, right after it is made
  const [tokenInfo, setTokenInfo] = useState(null)

  useEffect(() => {
    if (!open) return
    setSupport(pushSupport())
    setNote(null)
    currentSubscription().then((s) => setSubscribed(!!s)).catch(() => {})
    if (user) syncPush().then((s) => setSubscribed(!!s)).catch((err) => console.warn('push sync failed:', err))
    if (user) statusTokenInfo().then(setTokenInfo).catch(() => {})
  }, [open, user])

  async function run(name, fn) {
    setBusy(name)
    setNote(null)
    try {
      await fn()
    } catch (err) {
      const msg = String(err?.message || err)
      setNote({ error: true, text: msg.includes('permission') ? t('pushDenied') : msg.includes('vapid') ? t('pushNotConfigured') : t('pushFailed') })
    } finally {
      setBusy(null)
      setSupport(pushSupport())
    }
  }

  const enable = () =>
    run('enable', async () => {
      await enablePush()
      setSubscribed(true)
      setNote({ text: t('pushEnabled') })
    })
  const test = () =>
    run('test', async () => {
      // re-register first, so a lost or outdated subscription is not the reason
      await syncPush().catch((err) => console.warn('push sync failed:', err))
      const { delivered, devices, failures = [] } = await sendTestPush()
      if (delivered) return setNote({ text: t('pushTestSent') })
      const f = failures[0]
      const detail = f ? ` (${f.status || 'error'}${f.reason ? `: ${String(f.reason).slice(0, 120)}` : ''})` : ''
      setNote({ error: true, text: (devices ? t('pushTestNone') : t('pushTestNoDevice')) + detail })
    })
  const disable = () =>
    run('disable', async () => {
      await disablePush()
      setSubscribed(false)
    })
  const makeToken = () =>
    run('token', async () => {
      if (tokenInfo && !window.confirm(t('tokenRotateConfirm'))) return
      const fresh = await rotateStatusToken()
      setToken(fresh)
      setTokenInfo(await statusTokenInfo())
    })
  const dropToken = () =>
    run('token', async () => {
      if (!window.confirm(t('tokenRevokeConfirm'))) return
      await revokeStatusToken()
      setToken(null)
      setTokenInfo(null)
    })

  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text)
      setNote({ text: t('copied') })
    } catch {
      setNote({ error: true, text: t('copyFailed') })
    }
  }

  const d = discipline

  return (
    <Modal open={open} onClose={onClose} title={t('coachSettings')}>
      <div className="flex flex-col gap-5">
        {!user ? (
          <p className="text-[14px] font-semibold text-textSecondary">{t('coachSignInNeeded')}</p>
        ) : (
          <Section icon={BellRing} title={t('pushTitle')}>
            {support === 'needs-install' ? (
              <InstallHint force />
            ) : support === 'unsupported' ? (
              <p className="text-[13px] font-semibold text-textMuted">{t('pushUnsupported')}</p>
            ) : support === 'denied' ? (
              <p className="text-[13px] font-semibold text-coralInk">{t('pushDenied')}</p>
            ) : subscribed && support === 'granted' ? (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={test} disabled={!!busy}>{busy === 'test' ? t('coachThinking') : t('pushTest')}</Button>
                <Button size="sm" variant="secondary" onClick={disable} disabled={!!busy}>{t('pushDisable')}</Button>
              </div>
            ) : (
              <Button onClick={enable} disabled={!!busy}>{busy === 'enable' ? t('saving') : t('pushEnable')}</Button>
            )}
            <p className="text-[12px] font-semibold text-textMuted">{t('pushPerDevice')}</p>
          </Section>
        )}

        <Section icon={Megaphone} title={t('toneTitle')}>
          <Segmented
            className="w-full"
            value={d.tone}
            onChange={(tone) => onChange({ tone })}
            options={[
              { value: 'gentle', label: t('toneGentle') },
              { value: 'strict', label: t('toneStrict') },
              { value: 'brutal', label: t('toneBrutal') },
            ]}
          />
          <p className="text-[12px] font-semibold text-textMuted">{t(`toneHint_${d.tone}`)}</p>
        </Section>

        <Section icon={Languages} title={t('coachLangTitle')}>
          <Segmented
            className="w-full"
            value={d.coachLang || 'auto'}
            onChange={(v) => onChange({ coachLang: v === 'auto' ? null : v })}
            options={[
              { value: 'auto', label: t('coachLangAuto') },
              { value: 'az', label: 'Azərbaycanca' },
              { value: 'en', label: 'English' },
            ]}
          />
          <p className="text-[12px] font-semibold text-textMuted">{t('coachLangHint')}</p>
        </Section>

        <Section icon={Moon} title={t('scheduleTitle')}>
          <TimeRow label={t('morningTime')} value={d.morningTime} onChange={(v) => onChange({ morningTime: v })} />
          <TimeRow label={t('eveningTime')} value={d.eveningTime} onChange={(v) => onChange({ eveningTime: v })} />
          <TimeRow label={t('untimedDeadline')} value={d.untimedDeadline} onChange={(v) => onChange({ untimedDeadline: v })} />
          <TimeRow label={t('quietStart')} value={d.quietStart} onChange={(v) => onChange({ quietStart: v })} />
          <TimeRow label={t('quietEnd')} value={d.quietEnd} onChange={(v) => onChange({ quietEnd: v })} />
          <div>
            <div className={labelClass}>{t('remindEvery')}</div>
            <div className="flex flex-wrap gap-1.5">
              {GAPS.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={d.remindEveryMin === m}
                  onClick={() => onChange({ remindEveryMin: m })}
                  className={`h-8 px-3 rounded-xl border-2 text-[13px] font-extrabold ${d.remindEveryMin === m ? 'border-blue bg-blueSoft text-blueInk' : 'border-border bg-white text-textSecondary'}`}
                >
                  {m >= 60 ? t('hoursShort', { n: m / 60 }) : t('minutesShort', { n: m })}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] font-bold text-textSecondary">{t('maxPushes')}</span>
            <input
              type="number"
              min="1"
              max="50"
              value={d.maxPushesPerDay}
              onChange={(e) => onChange({ maxPushesPerDay: e.target.value })}
              className="w-20 h-9 px-2 rounded-xl border-2 border-border text-[14px] font-bold tabular-nums text-center"
            />
          </div>
        </Section>

        <Section icon={Lock} title={t('lockTitle')}>
          <Segmented
            className="w-full"
            size="sm"
            value={d.lockMode}
            onChange={(lockMode) => onChange({ lockMode })}
            options={[
              { value: 'off', label: t('lockOff') },
              { value: 'overdue', label: t('lockOverdue') },
              { value: 'allToday', label: t('lockAllToday') },
            ]}
          />
          <p className="text-[12px] font-semibold text-textMuted">{t(`lockHint_${d.lockMode}`)}</p>
        </Section>

        {user && (
          <Section icon={KeyRound} title={t('tokenTitle')}>
            <p className="text-[13px] font-semibold text-textSecondary">{t('tokenHint')}</p>
            {token && (
              <div className="rounded-2xl border-2 border-accent bg-accentSoft p-3 flex flex-col gap-2">
                <p className="text-[12px] font-extrabold text-accentInk">{t('tokenOnce')}</p>
                <code className="text-[12px] break-all text-textPrimary">{statusUrl(token)}</code>
                <Button size="sm" onClick={() => copy(statusUrl(token))}><Copy size={14} /> {t('copyUrl')}</Button>
              </div>
            )}
            {tokenInfo && !token && (
              <p className="text-[12px] font-semibold text-textMuted">
                {t('tokenExists', { date: new Date(tokenInfo.created_at).toLocaleDateString() })}
                {tokenInfo.last_used_at ? ` · ${t('tokenLastUsed', { date: new Date(tokenInfo.last_used_at).toLocaleString() })}` : ''}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={tokenInfo ? 'secondary' : 'primary'} onClick={makeToken} disabled={!!busy}>
                {tokenInfo ? t('tokenRotate') : t('tokenCreate')}
              </Button>
              {tokenInfo && (
                <Button size="sm" variant="secondary" onClick={dropToken} disabled={!!busy}>{t('tokenRevoke')}</Button>
              )}
            </div>
          </Section>
        )}

        {note && (
          <p role="status" className={`text-[13px] font-bold ${note.error ? 'text-coralInk' : 'text-accentInk'}`}>{note.text}</p>
        )}
      </div>
    </Modal>
  )
}
