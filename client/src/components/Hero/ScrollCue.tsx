export function ScrollCue({ flavorIndex = '01 / 04' }: { flavorIndex?: string }) {
  return (
    <div className="hero-meta">
      <div className="flavor-index">{flavorIndex}</div>
      <div className="scroll-label">Scroll</div>
    </div>
  )
}
