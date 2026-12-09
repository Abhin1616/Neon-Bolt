// "About" is left out until that section exists, because a link that does nothing looks worse than no link.
// To bring it back: add { label: 'About', href: '#about' } to the list.
const LINKS = [
  { label: 'Flavors', href: '#flavors' },
  { label: 'Ingredients', href: '#ingredients' },
]

export function Navigation() {
  return (
    <nav className="nav" aria-label="Main navigation">
      <div className="nav-inner">
        <div className="nav-logo">Neon<span> Bolt</span></div>
        <div className="nav-links">
          {LINKS.map((link) => (
            <a key={link.label} href={link.href} className="nav-link">
              {link.label}
            </a>
          ))}
        </div>
        {/* the Order pill is a link now: Hero.tsx glides to the order section when it is clicked */}
        <a href="#order" className="btn order">Order</a>
      </div>
    </nav>
  )
}