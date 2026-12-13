// Going to Stripe leaves the site. When the visitor comes back (browser Back, or "Return to shop"), the page
// loads from scratch. These helpers let it skip the intro and put them straight back at the Order section,
// with the flavor they had chosen and the cans they had picked.
const RESUME = 'nb-resume'
const FLAVOR = 'nb-flavor'
const MAX_AGE_MS = 40 * 60 * 1000 // a Stripe checkout lives 30 minutes; after that it is a fresh visit

export type Resume = { flavor: number; cart: number[] | null }

const LAST_ORDER = 'nb-last-order'

export function markLeavingForCheckout(cart: number[], orderId: string) {
  try {
    sessionStorage.setItem(RESUME, JSON.stringify({ t: Date.now(), cart }))
    sessionStorage.setItem(LAST_ORDER, orderId)
  } catch {
    /* storage blocked: the visitor just gets the normal start */
  }
}

export function saveFlavor(i: number) {
  try {
    sessionStorage.setItem(FLAVOR, String(i))
  } catch {
    /* ignore */
  }
}

// Reads without removing (React may call this twice); clearResume() is called once the page has used it.
export function readResume(flavorCount: number): Resume | null {
  try {
    const raw = sessionStorage.getItem(RESUME)
    if (!raw) return null
    const data = JSON.parse(raw) as { t?: number; cart?: unknown }
    if (typeof data.t !== 'number' || Date.now() - data.t > MAX_AGE_MS) return null
    const f = Number(sessionStorage.getItem(FLAVOR))
    const flavor = Number.isInteger(f) && f >= 0 && f < flavorCount ? f : 0
    const cart =
      Array.isArray(data.cart) && data.cart.length === flavorCount && data.cart.every((n) => Number.isInteger(n) && n >= 0 && n <= 16)
        ? (data.cart as number[])
        : null
    return { flavor, cart }
  } catch {
    return null
  }
}

export function clearResume() {
  try {
    sessionStorage.removeItem(RESUME)
  } catch {
    /* ignore */
  }
}

// The order the visitor was last sent to Stripe for. Read once when they come back, to ask the server what became of it.
export function takeLastOrderId(): string | null {
  try {
    const id = sessionStorage.getItem(LAST_ORDER)
    sessionStorage.removeItem(LAST_ORDER)
    return id
  } catch {
    return null
  }
}

// After a finished order the visitor starts fresh: no old cart, no flavor, and the intro is not shown again.
const SKIP_INTRO = 'nb-skip-intro'

export function clearAfterOrder() {
  try {
    sessionStorage.removeItem(RESUME)
    sessionStorage.removeItem(FLAVOR)
    sessionStorage.removeItem(LAST_ORDER)
  } catch {
    /* ignore */
  }
}

export function markSkipIntro() {
  try {
    sessionStorage.setItem(SKIP_INTRO, String(Date.now()))
  } catch {
    /* ignore */
  }
}

export function readSkipIntro(): boolean {
  try {
    const t = Number(sessionStorage.getItem(SKIP_INTRO))
    return t > 0 && Date.now() - t < 5 * 60 * 1000
  } catch {
    return false
  }
}

export function clearSkipIntro() {
  try {
    sessionStorage.removeItem(SKIP_INTRO)
  } catch {
    /* ignore */
  }
}
