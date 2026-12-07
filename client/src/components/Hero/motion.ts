import type { MutableRefObject } from 'react'

// Shared by the page, the sections and the 3D can. Written by the scroll triggers, read by the can every frame.
export type MotionState = {
  e: number // 0 = can in the hero, 1 = settled on the right in Ingredients
  beat: number // 0..1 through the Ingredients facts
  v: number // scroll velocity (not used right now)
  lineup: number // 0..1 through the Flavors lineup (cans arrive, the main can lands)
  hover: number // index of the lineup can under the cursor, or -1
  slots: (HTMLElement | null)[] // the lineup's empty spots; each 3D can is drawn exactly over one of them
}

export type Motion = MutableRefObject<MotionState>

export const createMotion = (): MotionState => ({ e: 0, beat: 0, v: 0, lineup: 0, hover: -1, slots: [] })