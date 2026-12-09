// The flavor counter in the bottom right of the hero. The word "Scroll" invites a first-time visitor to
// scroll; it goes away once they have used the arrows (showScroll = false).
export function ScrollCue({ flavorIndex = '01 / 04', showScroll = true }: { flavorIndex?: string; showScroll?: boolean }) {
  return (
    <div className="hero-meta">
      <div className="flavor-index">{flavorIndex}</div>
      {showScroll && <div className="scroll-label">Scroll</div>}
    </div>
  )
}