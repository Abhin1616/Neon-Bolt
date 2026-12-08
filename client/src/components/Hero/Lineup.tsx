import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { FLAVORS } from './flavors'
import type { Motion } from './motion'
import './lineup.css'

gsap.registerPlugin(ScrollTrigger)

// How many screens of scrolling the pinned part of the cooler section takes
const LINEUP_SCROLL = 1.6

const NUMBER_WORDS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six']

// The page part of the cooler section: the title, an empty box (the "anchor") and the selector.
// The cooler itself is 3D (see Cooler.tsx and NeonBoltCan.tsx): it is fitted to the anchor, so it scrolls
// up with the page, with the other cans already standing in it. Scrolling then pins the section while the
// main can (the one from Ingredients) flies in and lands in its own spot. Clicking a can in the cooler, or
// a name in the selector, picks that flavor.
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
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const [hovered, setHovered] = useState<number | null>(null) // a name in the selector is hovered
  const [rayHovered, setRayHovered] = useState<number | null>(null) // a can in the cooler is under the cursor

  const hover = (i: number | null) => {
    motion.current.hover = i ?? -1
    setHovered(i)
  }

  useLayoutEffect(() => {
    const root = ref.current
    const stage = stageRef.current
    if (!root || !stage) return
    const html = document.documentElement

    // the 3D scene tells the page which can is under the cursor, and when one is clicked
    motion.current.onRayHover = setRayHovered
    motion.current.onPick = (i) => onSelectRef.current(i)

    // the cooler is shown (with its cans) as soon as the section comes into view
    const visibility = ScrollTrigger.create({
      trigger: root,
      start: 'top bottom',
      end: 'max',
      onEnter: () => {
        motion.current.lineupVisible = true
      },
      onLeaveBack: () => {
        motion.current.lineupVisible = false
      },
    })

    const cleanup = () => {
      motion.current.onRayHover = null
      motion.current.onPick = null
      motion.current.lineup = 0
      motion.current.lineupVisible = false
      motion.current.hover = -1
      html.classList.remove('on-lineup')
    }

    // reduced motion: no pinning. The main can is in place once the section is reached.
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
        visibility.kill()
        cleanup()
      }
    }

    const head = stage.querySelector<HTMLElement>('.lineup__head')
    const selector = stage.querySelector<HTMLElement>('.lineup__selector')
    const triggers: ScrollTrigger[] = [visibility]

    const ctx = gsap.context(() => {
      gsap.set([head, selector], { opacity: 0, y: 24 })

      // the title and the selector appear while the cooler comes up
      const tl = gsap.timeline()
      tl.to(head, { opacity: 1, y: 0, duration: 0.15, ease: 'power2.out' }, 0.05)
      tl.to(selector, { opacity: 1, y: 0, duration: 0.18, ease: 'power2.out' }, 0.3)
      tl.to({}, { duration: 0 }, 1) // makes the timeline exactly 1 long

      // the section stays on screen while the main can lands
      const pin = ScrollTrigger.create({
        id: 'lineup',
        trigger: stage,
        start: 'top top',
        end: () => `+=${Math.round(window.innerHeight * LINEUP_SCROLL)}`,
        pin: true,
        scrub: true,
        animation: tl,
        invalidateOnRefresh: true,
      })
      triggers.push(pin)

      // the main can's flight starts as the cooler first comes up from the bottom of the screen and
      // ends when the pinned part ends. motion.lineup runs 0..1 over that.
      triggers.push(
        ScrollTrigger.create({
          trigger: stage,
          start: 'top 85%',
          end: () => pin.end,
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
      cleanup()
    }
  }, [motion])

  const shown = hovered ?? rayHovered ?? selected

  return (
    <section ref={ref} id="flavors" className="lineup">
      <div ref={stageRef} className="lineup__stage">
        <div className="lineup__head">
          <span className="lineup__eyebrow">The lineup</span>
          <h2 className="lineup__title">{NUMBER_WORDS[FLAVORS.length] ?? FLAVORS.length} flavors</h2>
        </div>

        {/* an empty box: the 3D cooler is fitted to it */}
        <div
          className="cooler-anchor"
          ref={(el) => {
            motion.current.anchor = el
          }}
        />

        {/* the selector under the cooler, with the description of the flavor attached to it */}
        <div className="lineup__selector">
          <div className="lineup__tabs" role="tablist">
            {FLAVORS.map((f, i) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={selected === i}
                className="lineup__tab"
                data-selected={selected === i}
                style={{ '--c': f.accent } as CSSProperties}
                onMouseEnter={() => hover(i)}
                onMouseLeave={() => hover(null)}
                onFocus={() => hover(i)}
                onBlur={() => hover(null)}
                onClick={() => onSelect(i)}
              >
                {f.name}
              </button>
            ))}
          </div>
          <p className="lineup__desc" key={shown} style={{ '--c': FLAVORS[shown].accent } as CSSProperties}>
            {FLAVORS[shown].tagline}
          </p>
        </div>

        {/* phones: the 3D cooler is not shown yet, so a simple list instead */}
        <div className="lineup__fallback">
          {FLAVORS.map((f, i) => (
            <button
              key={f.id}
              data-selected={selected === i}
              style={{ '--c': f.accent } as CSSProperties}
              onClick={() => onSelect(i)}
            >
              <strong>{f.name}</strong>
              <span>{f.tagline}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}