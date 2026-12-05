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
  glow: string // light behind the can
  accent: string // Order pill, dots, rim light, floor line
  word: string // the giant word: a dim tint of the flavor colour
  paper: string // Ingredients section background: a very pale tint of the flavor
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
    paper: '#eef1e6',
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
    paper: '#e6f0ff',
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
    paper: '#ffe9f3',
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
    paper: '#f0e8f8',
  },
]

export const flavorById = (id: FlavorId) => FLAVORS.find((f) => f.id === id)!

// Timing shared by every part of a flavor change (seconds from the moment it starts).
export const MOTION = {
  total: 2.0, // next change can't start before this
  settle: 2.2, // after the first reveal, wait this long before scroll can change the flavor
}
