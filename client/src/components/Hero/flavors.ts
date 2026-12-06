// One place for everything that changes per flavor.
// To add another flavor: drop the wrapper in /public/wrappers, add its id to FlavorId,
// and add an entry to FLAVORS. Nothing else needs to change.

export type FlavorId = 'classic' | 'blue-razz' | 'fruit-punch' | 'grape'

export type FlavorDef = {
  id: FlavorId
  name: string // shown as the giant word (always one line)
  wrapper: string // texture path under /public
  tagline: string // small line bottom-left
  bg: string // hero background: a very dark shade of the flavor
  glow: string // light behind the can (hero and Ingredients)
  accent: string // Order pill, dots, rim light, floor line, outlines
  word: string // the giant word: a dim tint of the flavor colour
  panel: string // Ingredients background: a dark tone, a little lighter than the hero so you see it slide up
}

export const FLAVORS: FlavorDef[] = [
  {
    id: 'classic',
    name: 'CLASSIC',
    wrapper: '/wrappers/classic.png',
    tagline: 'Classic lemon citrus for that neuron activation.',
    bg: '#050505',
    glow: 'rgba(200, 248, 96, 0.28)',
    accent: '#C8F860',
    word: '#37441d',
    panel: '#1b1f14',
  },
  {
    id: 'blue-razz',
    name: 'BLUE RAZZ',
    wrapper: '/wrappers/blue-razz.png',
    tagline: 'Charge your entire day with a jolt of blue raspberry.',
    bg: '#00122e',
    glow: 'rgba(0, 119, 255, 0.45)',
    accent: '#FF5FA8', // eyedrop the exact pink from the wrapper
    word: '#00346f',
    panel: '#0b2a55',
  },
  {
    id: 'fruit-punch',
    name: 'FRUIT PUNCH',
    wrapper: '/wrappers/fruit-punch.png',
    tagline: 'Our secret blend of tropical fruit, in every sip.',
    bg: '#2a0016',
    glow: 'rgba(240, 0, 129, 0.4)',
    accent: '#7CF5C0', // guess: eyedrop the exact mint from the wrapper
    word: '#650036',
    panel: '#4a1230',
  },
  {
    id: 'grape',
    name: 'GRAPE',
    wrapper: '/wrappers/grape.png',
    tagline: 'Dark grape that hits first and lingers.',
    bg: '#0f0418',
    glow: 'rgba(110, 40, 170, 0.5)',
    accent: '#FFD43B', // guess: eyedrop the exact yellow from the wrapper
    word: '#3a1060',
    panel: '#1c0b2c',
  },
]

export const flavorById = (id: FlavorId) => FLAVORS.find((f) => f.id === id)!

// Timing shared by every part of a flavor change (seconds from the moment it starts).
export const MOTION = {
  total: 1.7, // the next scroll step is ignored until this has passed
  settle: 2.2, // after the first reveal, wait this long before scrolling can change the flavor
}