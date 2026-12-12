import { useEffect, useRef } from 'react'
import { FLAVORS, flavorById, type FlavorId } from './flavors'
import './footer.css'

// Dot grid that pushes away from the pointer (own implementation, no library).
function useDotGrid(
  wrap: React.RefObject<HTMLElement | null>,
  canvas: React.RefObject<HTMLCanvasElement | null>,
  accent: string
) {
  const accentRef = useRef(accent)
  accentRef.current = accent

  useEffect(() => {
    const host = wrap.current
    const cv = canvas.current
    if (!host || !cv) return
    if (window.matchMedia('(hover: none)').matches) return // touch: no pointer to follow, skip the canvas
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const GAP = 28
    const RADIUS = 170
    let w = 0
    let h = 0
    let cols = 0
    let rows = 0
    let ox: Float32Array
    let oy: Float32Array
    let damp: Float32Array // 1 = full effect, low = calm (near links and buttons)
    const pointer = { x: -9999, y: -9999 }
    let visible = false
    let raf = 0

    const resize = () => {
      const r = host.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = r.width
      h = r.height
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
      cv.style.width = `${w}px`
      cv.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      cols = Math.ceil(w / GAP) + 1
      rows = Math.ceil(h / GAP) + 1
      ox = new Float32Array(cols * rows)
      oy = new Float32Array(cols * rows)
      buildMask()
    }

    // dots close to a link or button barely react, so the controls stay clean
    const CALM = 44
    const buildMask = () => {
      damp = new Float32Array(cols * rows).fill(1)
      const hr = host.getBoundingClientRect()
      const rects = Array.from(host.querySelectorAll<HTMLElement>('a, button')).map((el) => {
        const r = el.getBoundingClientRect()
        return { l: r.left - hr.left, t: r.top - hr.top, r: r.right - hr.left, b: r.bottom - hr.top }
      })
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const x = i * GAP
          const y = j * GAP
          let m = 1
          for (const q of rects) {
            const dx = Math.max(q.l - x, 0, x - q.r)
            const dy = Math.max(q.t - y, 0, y - q.b)
            const d = Math.hypot(dx, dy)
            if (d < CALM) {
              const t = d / CALM
              m = Math.min(m, 0.06 + 0.94 * t * t)
            }
          }
          damp[j * cols + i] = m
        }
      }
    }

    const draw = () => {
      ctx.clearRect(0, 0, w, h)
      let moving = false
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const k = j * cols + i
          const bx = i * GAP
          const by = j * GAP
          const dx = bx - pointer.x
          const dy = by - pointer.y
          const d = Math.hypot(dx, dy)
          let tx = 0
          let ty = 0
          let near = 0
          if (d < RADIUS) {
            near = (1 - d / RADIUS) * damp[k]
            const push = near * near * 26
            tx = (dx / (d || 1)) * push
            ty = (dy / (d || 1)) * push
          }
          ox[k] += (tx - ox[k]) * 0.14
          oy[k] += (ty - oy[k]) * 0.14
          if (Math.abs(ox[k]) > 0.05 || Math.abs(oy[k]) > 0.05) moving = true
          ctx.beginPath()
          ctx.arc(bx + ox[k], by + oy[k], 1.2 + near * 1.6, 0, Math.PI * 2)
          ctx.fillStyle = near > 0.02 ? accentRef.current : 'rgba(255,255,255,0.17)'
          ctx.globalAlpha = near > 0.02 ? 0.35 + near * 0.65 : 1
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
      return moving
    }

    const loop = () => {
      const moving = draw()
      raf = moving || pointer.x > -9000 ? requestAnimationFrame(loop) : 0
    }
    const wake = () => {
      if (!raf && visible && !still) raf = requestAnimationFrame(loop)
    }

    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect()
      pointer.x = e.clientX - r.left
      pointer.y = e.clientY - r.top
      wake()
    }
    const onLeave = () => {
      pointer.x = -9999
      pointer.y = -9999
      wake()
    }

    resize()
    draw()
    const ro = new ResizeObserver(() => {
      resize()
      draw()
    })
    ro.observe(host)
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      if (!visible && raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
    })
    io.observe(host)
    const onEnter = () => buildMask()
    host.addEventListener('pointerenter', onEnter)
    document.fonts?.ready.then(buildMask)
    host.addEventListener('pointermove', onMove)
    host.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      host.removeEventListener('pointerenter', onEnter)
      host.removeEventListener('pointermove', onMove)
      host.removeEventListener('pointerleave', onLeave)
    }
  }, [wrap, canvas])
}

export function Footer({
  flavor,
  onSelect,
}: {
  flavor: FlavorId
  onSelect?: (index: number) => void
}) {
  const f = flavorById(flavor)
  const wrap = useRef<HTMLElement>(null)
  const dots = useRef<HTMLCanvasElement>(null)
  useDotGrid(wrap, dots, f.accent)

  // wordmark slides up once when the footer scrolls into view
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.classList.add('is-in')
      return
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.classList.add('is-in')
          io.disconnect()
        }
      },
      { threshold: 0.25 }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  const style = {
    '--f-bg': f.bg,
    '--f-accent': f.accent,
  } as React.CSSProperties

  return (
    <footer ref={wrap} className="nbf" style={style}>
      <canvas ref={dots} className="nbf__dots" aria-hidden="true" />

      <div className="nbf__top">
        <div className="nbf__lead">
          <h2 className="nbf__cta">
            Lightning
            <br />
            In Every Sip

          </h2>
          <a className="nbf__order" href="#order">
            Order now
          </a>
        </div>

        <nav className="nbf__cols" aria-label="Footer">
          <div className="nbf__col">
            <h3>Explore</h3>
            <a href="#flavors">Flavors</a>
            <a href="#ingredients">Ingredients</a>
            <a href="#order">Order</a>
          </div>
          <div className="nbf__col">
            <h3>The lineup</h3>
            {FLAVORS.map((fl, i) => (
              <a key={fl.id} href="#flavors" onClick={() => onSelect?.(i)}>
                {fl.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
              </a>
            ))}
          </div>
          <div className="nbf__col">
            <h3>Info</h3>
            <p>Fictional product. Nothing is sold or shipped.</p>
            <button
              type="button"
              className="nbf__link"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            >
              Back to top ↑
            </button>
          </div>
        </nav>
      </div>

      <div className="nbf__bar">
        <span>© 2026 Neon Bolt</span>
        <span>
          3D model{' '}
          <a
            href="https://sketchfab.com/3d-models/soda-can-baf9b7293ecd404b845044d3eb4d6e37"
            target="_blank"
            rel="noreferrer noopener"
          >
            “Soda Can”
          </a>{' '}
          by{' '}
          <a href="https://sketchfab.com/erebus3d" target="_blank" rel="noreferrer noopener">
            erebus3d
          </a>{' '}
          (Sketchfab,{' '}
          <a href="http://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer noopener">
            CC BY 4.0
          </a>
          ), modified.
        </span>
      </div>

      <div className="nbf__word" aria-hidden="true">
        <span>NEON BOLT</span>
      </div>
    </footer>
  )
}