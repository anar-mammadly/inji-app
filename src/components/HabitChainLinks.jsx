import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { Check } from 'lucide-react'
import { darken, readableOn } from '../utils/colors'

const LINK_SIZE = 36
const CONNECTOR_WIDTH = 12

// Chain of "beads", one per expected session (see utils/habitDates). Scrolls
// horizontally inside its own container so long challenges never widen the page.
export default function HabitChainLinks({ links, color = '#FF4B4B', onSelect, weekdayLabel }) {
  const scrollRef = useRef(null)
  const ledge = color.startsWith('#') ? darken(color, 0.18) : color

  // scroll to "where you are": today, or the first open link
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const activeIndex = links.findIndex((l) => l.isToday)
    const targetIndex = activeIndex >= 0 ? activeIndex : links.findIndex((l) => !l.filled)
    if (targetIndex < 0) return
    el.scrollLeft = Math.max(0, targetIndex * (LINK_SIZE + CONNECTOR_WIDTH) - el.clientWidth / 2 + LINK_SIZE)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [links.length])

  return (
    <div ref={scrollRef} className="w-full min-w-0 overflow-x-auto overscroll-x-contain rounded-2xl bg-surfaceAlt px-3 pt-3 pb-2.5">
      <div className="flex items-start" style={{ width: 'max-content' }}>
        {links.map((link, i) => {
          const linked = link.filled && i > 0 && links[i - 1].filled
          return (
            <div key={link.key} className="flex items-start">
              {i > 0 && (
                <div className="shrink-0 rounded-full mt-[15px]" style={{ width: CONNECTOR_WIDTH, height: 6, background: linked ? color : '#D1D5DB' }} />
              )}
              <div className="flex flex-col items-center gap-1" style={{ width: LINK_SIZE }}>
                <motion.button
                  type="button"
                  onClick={() => onSelect(link)}
                  title={link.date || ''}
                  aria-pressed={link.filled}
                  whileTap={{ scale: 0.85 }}
                  animate={link.filled ? { scale: [1, 1.15, 1] } : {}}
                  transition={{ duration: 0.3 }}
                  className={`relative shrink-0 flex items-center justify-center rounded-full text-[13px] font-extrabold tabular-nums cursor-pointer transition-colors ${
                    link.isToday && !link.filled ? 'ring-[3px] ring-offset-2 ring-offset-surfaceAlt ring-orange' : ''
                  }`}
                  style={{
                    width: LINK_SIZE,
                    height: LINK_SIZE,
                    background: link.filled ? color : '#fff',
                    color: link.filled ? readableOn(color) : link.isToday ? '#8F4B00' : link.isPast ? '#636B78' : '#4B5563',
                    border: `2px solid ${link.filled ? ledge : link.isPast ? '#FFB3B3' : '#E5E7EB'}`,
                    boxShadow: `0 3px 0 ${link.filled ? ledge : '#E5E7EB'}`,
                  }}
                >
                  {link.filled && <span className="absolute left-[9px] top-[6px] h-[6px] w-[9px] rounded-full bg-white/40" aria-hidden="true" />}
                  {link.filled && link.isToday ? <Check size={18} strokeWidth={3.5} /> : i + 1}
                </motion.button>
                <span className="text-[10px] leading-none font-bold text-textMuted whitespace-nowrap">
                  {link.date ? `${weekdayLabel ? weekdayLabel(link.date) + ' ' : ''}${Number(link.date.slice(8))}` : ''}
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
