// Every business rule in one place. Order.tsx shows the same numbers on screen (display only);
// the server is the only one that decides prices, shipping and limits.

export const OFFER_AT = 4 // cans in the whole order (any mix) that unlock the offer
export const OFFER_PRICE_CENTS = 249
export const SHIPPING_CENTS = 499 // free from OFFER_AT cans

export const MAX_CANS_PER_ORDER = 16
export const MAX_CANS_PER_FLAVOR = 4

// A person can place at most this many paid orders per window (below). They are counted per guest cookie AND per IP address
// (the IP is stored only as a salted hash), and whichever reaches the limit first blocks the next order.
// A shared network (a college, an office) shares one allowance.
export const MAX_PAID_ORDERS = 5
// An order stops counting this long after it was paid, so nobody is blocked for good.
export const ORDER_WINDOW_MINUTES = 60

// Anti-spam on starting checkouts (each start creates a pending order row)
export const MAX_CHECKOUT_STARTS_PER_HOUR_PER_PERSON = 10
export const MAX_CHECKOUT_STARTS_PER_HOUR_PER_IP = 20

export const CHECKOUT_EXPIRES_MINUTES = 30 // Stripe's minimum
