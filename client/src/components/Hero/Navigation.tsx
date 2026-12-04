const LINKS = [
  { label: 'Flavors', href: '#flavors' },
  { label: 'Ingredients', href: '#ingredients' },
  { label: 'About', href: '#about' },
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
        <button className="btn order">Order</button>
      </div>
    </nav>
  )
}
