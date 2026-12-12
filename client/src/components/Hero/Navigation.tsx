import { useEffect, useState } from 'react'
import './nav.css'

// "About" is left out until that section exists, because a link that does nothing looks worse than no link.
// To bring it back: add { label: 'About', href: '#about' } to the list.
const LINKS = [
  { label: 'Flavors', href: '#flavors', id: 'flavors' },
  { label: 'Ingredients', href: '#ingredients', id: 'ingredients' },
]

export function Navigation() {
  // which section is under the middle of the screen (marks the matching link)
  const [current, setCurrent] = useState<string | null>(null)

  useEffect(() => {
    const ids = ['ingredients', 'flavors', 'order']
    const seen = new Set<string>()
    const pick = () => {
      // the later section wins if two overlap the middle line
      const last = [...ids].reverse().find((id) => seen.has(id)) ?? null
      setCurrent(last)
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) seen.add(e.target.id)
          else seen.delete(e.target.id)
        }
        pick()
      },
      { rootMargin: '-50% 0px -50% 0px' }
    )
    ids.forEach((id) => {
      const el = document.getElementById(id)
      if (el) io.observe(el)
    })
    return () => io.disconnect()
  }, [])

  return (
    <nav className="nav nav-float" aria-label="Main navigation">
      <div className="nav-inner">
        <button
          type="button"
          className="nav-logo"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Neon Bolt, back to top"
        >
          Neon<span> Bolt</span>
        </button>

        <div className="nav-links">
          {LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className={`nav-link${current === link.id ? ' is-current' : ''}`}
              aria-current={current === link.id ? 'true' : undefined}
            >
              {link.label}
            </a>
          ))}
        </div>

        {/* the Order pill is a link: Hero.tsx glides to the order section when it is clicked */}
        <a href="#order" className={`btn order${current === 'order' ? ' is-current' : ''}`}>
          Order
        </a>
      </div>
    </nav>
  )
}