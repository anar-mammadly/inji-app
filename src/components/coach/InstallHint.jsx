import { useState } from 'react'
import { Share, SquarePlus, X } from 'lucide-react'
import { useTranslation } from '../../i18n/LanguageContext'
import { isIOS, isStandalone } from '../../lib/pwa'

const KEY = 'inji_install_hint_closed'

// iPhone only lets a web app send notifications once it is on the Home
// Screen, so in a Safari tab we show how to put it there.
export default function InstallHint({ force = false }) {
  const { t } = useTranslation()
  const [closed, setClosed] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1'
    } catch {
      return false
    }
  })
  if (!isIOS() || isStandalone() || (closed && !force)) return null

  return (
    <div className="relative rounded-3xl border-2 border-blue bg-blueSoft p-4 pr-10">
      {!force && (
        <button
          onClick={() => {
            setClosed(true)
            try {
              localStorage.setItem(KEY, '1')
            } catch {
              // fine
            }
          }}
          className="absolute top-2.5 right-2.5 h-8 w-8 flex items-center justify-center rounded-xl text-blueInk/70 hover:bg-white/60"
          aria-label={t('close')}
        >
          <X size={16} />
        </button>
      )}
      <p className="text-[15px] font-extrabold text-blueInk">{t('installTitle')}</p>
      <ol className="mt-1.5 flex flex-col gap-1 text-[13px] font-semibold text-blueInk">
        <li className="flex items-center gap-1.5">1. {t('installStep1')} <Share size={15} className="inline" /></li>
        <li className="flex items-center gap-1.5">2. {t('installStep2')} <SquarePlus size={15} className="inline" /></li>
        <li>3. {t('installStep3')}</li>
      </ol>
    </div>
  )
}
