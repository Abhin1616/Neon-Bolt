import type { MutableRefObject } from 'react'

// Shared by the page, the sections and the 3D scene. Written by the scroll triggers and the
// cooler section, read by the 3D scene every frame.
export type MotionState = {
  e: number // 0 = can in the hero, 1 = settled on the right in Ingredients
  beat: number // 0..1 through the Ingredients facts
  v: number // scroll velocity (not used right now)
  lineup: number // 0..1 while the cooler rises and the main can flies in and lands
  lineupVisible: boolean // the cooler section is on screen, so the 3D cooler (with the other cans) is shown
  anchor: HTMLElement | null // an empty box on the page; the 3D cooler is fitted to it so it scrolls with the page
  hover: number // flavor index hovered in the selector under the cooler, or -1
  rayHover: number // flavor index of the can under the cursor in the 3D cooler, or -1
  onRayHover: ((i: number | null) => void) | null // tells the page which can is under the cursor
  onPick: ((i: number) => void) | null // a can in the cooler was clicked
}

export type Motion = MutableRefObject<MotionState>

export const createMotion = (): MotionState => ({
  e: 0,
  beat: 0,
  v: 0,
  lineup: 0,
  lineupVisible: false,
  anchor: null,
  hover: -1,
  rayHover: -1,
  onRayHover: null,
  onPick: null,
})