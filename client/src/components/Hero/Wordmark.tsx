export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <h1 className={`wordmark ${className}`} aria-label="Neon Bolt">
      NEON
      <span className="bolt">BOLT</span>
    </h1>
  )
}
