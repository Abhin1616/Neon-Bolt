import { useLayoutEffect, useRef } from 'react'
import type { Flavor } from './NeonBoltCan'

export const FLAVOR_NAMES: Record<Flavor, string> = {
  classic: 'CLASSIC',
  'blue-razz': 'BLUE RAZZ',
  'fruit-punch': 'FRUIT PUNCH',
  grape: 'GRAPE',
}

// Giant word behind the can. Scales font-size to fit the width (no stretching).
// Names with a space stack on two lines.
export function FlavorWord({ word }: { word: string }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const lines = word.split(' ')

  useLayoutEffect(() => {
    const box = boxRef.current
    const text = textRef.current
    if (!box || !text) return

    const fit = () => {
      text.style.fontSize = '100px'
      const w = text.getBoundingClientRect().width
      if (!w) return
      const byWidth = ((box.clientWidth * 0.96) / w) * 100
      const byHeight = (window.innerHeight * 0.6) / (lines.length * 0.85)
      text.style.fontSize = `${Math.min(byWidth, byHeight)}px`
    }

    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    document.fonts?.ready.then(fit) // re-fit once Anton / Bebas has loaded
    return () => ro.disconnect()
  }, [word, lines.length])

  return (
    <div ref={boxRef} className="flavor-word" aria-hidden="true">
      <span ref={textRef} className="flavor-word__text">
        {lines.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </span>
    </div>
  )
}