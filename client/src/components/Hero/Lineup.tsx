import { useLayoutEffect, useRef, type CSSProperties } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { FLAVORS } from './flavors'
import type { Motion } from './motion'
import './lineup.css'

gsap.registerPlugin(ScrollTrigger)

// How many screens of scrolling the arrival takes
const LINEUP_SCROLL = 1.6

const NUMBER_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six']

// The shelf. Each flavor gets an empty "slot" here; the 3D cans (drawn on the full-screen canvas)
// are placed exactly over these slots. Scrolling pins the section: the three other cans rise into
// place, a gap is left for the can that came from Ingredients, and then that can lands in the gap.
export function Lineup({
  motion,
  selected,
  onSelect,
}: {
  motion: Motion
  selected: number
  onSelect: (i: number) => void
}) {
  const ref = useRef<HTMLElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const root = ref.current
    const stage = stageRef.current
    if (!root || !stage) return
    const html = document.documentElement

    // reduced motion: no pinning. The cans are simply in place once the section is reached.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.classList.add('lineup--static')
      const st = ScrollTrigger.create({
        trigger: root,
        start: 'top 50%',
        onEnter: () => {
          motion.current.lineup = 1
        },
        onLeaveBack: () => {
          motion.current.lineup = 0
        },
      })
      return () => {
        st.kill()
        motion.current.lineup = 0
      }
    }

    const head = stage.querySelector<HTMLElement>('.lineup__head')
    const infos = gsap.utils.toArray<HTMLElement>('.lineup__info', stage)
    const glows = gsap.utils.toArray<HTMLElement>('.lineup__glow', stage)
    const triggers: ScrollTrigger[] = []

    const ctx = gsap.context(() => {
      gsap.set([head, ...infos], { opacity: 0, y: 24 })
      gsap.set(glows, { opacity: 0 })

      // text and glows come in with the cans (the 3D part is driven by motion.current.lineup)
      const tl = gsap.timeline()
      tl.to(head, { opacity: 1, y: 0, duration: 0.15, ease: 'power2.out' }, 0.02)
      glows.forEach((g, i) => tl.to(g, { opacity: 0.55, duration: 0.3, ease: 'none' }, 0.12 + i * 0.08))
      infos.forEach((el, i) => tl.to(el, { opacity: 1, y: 0, duration: 0.18, ease: 'power2.out' }, 0.2 + i * 0.08))
      tl.to({}, { duration: 0 }, 1) // makes the timeline exactly 1 long

      triggers.push(
        ScrollTrigger.create({
          id: 'lineup',
          trigger: stage,
          start: 'top top',
          end: () => `+=${Math.round(window.innerHeight * LINEUP_SCROLL)}`,
          pin: true,
          scrub: true,
          animation: tl,
          invalidateOnRefresh: true,
          onUpdate: (self) => {
            motion.current.lineup = self.progress
            // the light behind the can on the right fades as the can leaves it
            html.style.setProperty('--ing-e', String(1 - Math.min(1, self.progress * 3)))
          },
          onLeave: () => {
            motion.current.lineup = 1
          },
          onLeaveBack: () => {
            motion.current.lineup = 0
            html.style.setProperty('--ing-e', '1')
          },
        }),
      )
    }, root)

    // nav gets a solid dark bar over this section
    triggers.push(
      ScrollTrigger.create({
        trigger: root,
        start: 'top 80px',
        onEnter: () => html.classList.add('on-lineup'),
        onLeaveBack: () => html.classList.remove('on-lineup'),
      }),
    )

    // the sections above are pinned and add scroll length, so measure again once everything is placed
    const id = requestAnimationFrame(() => ScrollTrigger.refresh())
    return () => {
      cancelAnimationFrame(id)
      triggers.forEach((t) => t.kill())
      ctx.revert()
      html.classList.remove('on-lineup')
      motion.current.lineup = 0
      motion.current.hover = -1
    }
  }, [motion])

  return (
    <section ref={ref} id="flavors" className="lineup">
      <div ref={stageRef} className="lineup__stage">
        <div className="lineup__head">
          <span className="lineup__eyebrow">The lineup</span>
          <h2 className="lineup__title">{NUMBER_WORDS[FLAVORS.length] ?? FLAVORS.length} flavors</h2>
        </div>

        <div className="lineup__row">
          {FLAVORS.map((f, i) => (
            <div
              key={f.id}
              className="lineup__col"
              data-selected={selected === i}
              style={{ '--c': f.accent } as CSSProperties}
            >
              <div
                className="lineup__glow"
                style={{ background: `radial-gradient(closest-side, ${f.glow}, transparent)` }}
              />
              {/* the can is drawn over this button by the 3D canvas */}
              <button
                ref={(el) => {
                  motion.current.slots[i] = el
                }}
                className="lineup__slot"
                aria-label={`Select ${f.name}`}
                aria-pressed={selected === i}
                onMouseEnter={() => {
                  motion.current.hover = i
                }}
                onMouseLeave={() => {
                  motion.current.hover = -1
                }}
                onFocus={() => {
                  motion.current.hover = i
                }}
                onBlur={() => {
                  motion.current.hover = -1
                }}
                onClick={() => onSelect(i)}
              />
              <div className="lineup__info">
                <span className="lineup__name">{f.name}</span>
                <span className="lineup__tag">{f.tagline}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}