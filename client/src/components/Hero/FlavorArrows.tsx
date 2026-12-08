import './arrows.css'

// Two small arrows at the left and right edge of the hero. Scrolling is the main way to move between
// flavors; these are a quiet second option. They wrap around: after the last flavor, "next" goes back to the first.
export function FlavorArrows({ onSwitch }: { onSwitch: (d: 1 | -1) => void }) {
  return (
    <>
      <button className="flavor-arrow flavor-arrow--prev" onClick={() => onSwitch(-1)} aria-label="Previous flavor">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M14.5 5L7.5 12L14.5 19" />
        </svg>
      </button>

      <button className="flavor-arrow flavor-arrow--next" onClick={() => onSwitch(1)} aria-label="Next flavor">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M9.5 5L16.5 12L9.5 19" />
        </svg>
      </button>
    </>
  )
}