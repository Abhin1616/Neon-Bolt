import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { RoundedBox } from '@react-three/drei'
import { FLAVORS } from './flavors'

// A glass-front display cooler, built from real 3D shapes so it is lit by the same lights as the cans,
// reflects the same studio, and has real depth: a steel body with a narrow side panel, a thick door
// frame, two hinges on the left, one long handle on the right, an interior with side walls, a ceiling,
// a back wall and a glass shelf, LED strips, and a pane of glass with frost, condensation and vapor.
// Everything is modelled in its own units (the whole cooler is scaled to fit the page).
// The origin is the middle of the front face; +z points at the viewer, the inside goes toward -z.

export const COOLER = {
  Wo: 1.8, // outer width
  Ho: 1.02, // outer height
  Do: 0.62, // depth
  sign: 0.09, // header sign height
  base: 0.075, // base panel height
  padX: 0.075, // door frame thickness at the sides
  padY: 0.03, // door frame thickness above and below the glass
}
const { Wo, Ho, Do } = COOLER
const Hd = Ho - COOLER.sign - COOLER.base // door height
const Ww = Wo - 2 * COOLER.padX // glass width
const Hw = Hd - 2 * COOLER.padY // glass height
const yDoorTop = Ho / 2 - COOLER.sign
const yW = yDoorTop - Hd / 2 // height of the middle of the glass
const yCeil = yW + Hw / 2
const yFloor = yW - Hw / 2

// where the cans stand
const N = FLAVORS.length
const SPACING = 0.34
export const SLOT_X = FLAVORS.map((_, i) => (i - (N - 1) / 2) * SPACING)
export const SHELF_TOP = yFloor + 0.12
export const CAN_H = 0.56 // height of a can, in cooler units
export const CAN_CY = SHELF_TOP + CAN_H / 2 // height of the middle of a can
export const CAN_Z = -0.29 // how far back on the shelf they stand
export const COOLER_YAW = -0.22 // the cooler is turned a little so you see its right side panel
export const COOLER_SHIFT = 0.07 // moves it left again so it still looks centred

// What the scene needs to animate: filled in by the model, used by NeonBoltCan every frame.
export type CoolerApi = {
  leds: THREE.MeshBasicMaterial[]
  lights: THREE.PointLight[]
  glows: THREE.MeshBasicMaterial[] // soft light around the LED strips
  mist: THREE.Mesh[]
  frost: THREE.MeshBasicMaterial | null
  sign: THREE.MeshBasicMaterial | null
  pools: THREE.Mesh[] // coloured light on the shelf under each can
  backlights: THREE.Mesh[] // coloured glow behind each can
  blobs: THREE.Mesh[] // soft shadow under each can
  hits: THREE.Mesh[] // invisible areas for hover and click, one per can
  glassHit: THREE.Mesh | null
}
export const createCoolerApi = (): CoolerApi => ({
  leds: [],
  lights: [],
  glows: [],
  mist: [],
  frost: null,
  sign: null,
  pools: [],
  backlights: [],
  blobs: [],
  hits: [],
  glassHit: null,
})

// ---------------------------------------------------------------------------------------------
// Textures, drawn once when the cooler is created
// ---------------------------------------------------------------------------------------------
type Ctx = CanvasRenderingContext2D

function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function canvasTex(w: number, h: number, draw: (ctx: Ctx, w: number, h: number) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!, w, h)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

// frost: tiny ice crystals, thick in the corners and along the edges, absent in the middle
function drawFrost(ctx: Ctx, w: number, h: number) {
  const r = rng(7)
  ctx.clearRect(0, 0, w, h)
  const edge = (x: number, y: number) => {
    const dx = (x / w - 0.5) * 2
    const dy = (y / h - 0.5) * 2
    return THREE.MathUtils.smoothstep(Math.sqrt(dx * dx + dy * dy) / 1.414, 0.5, 1)
  }
  for (let i = 0; i < 16000; i++) {
    const x = r() * w
    const y = r() * h
    const e = edge(x, y)
    if (r() > e) continue
    const a = 0.08 + 0.22 * e * r()
    const len = 3 + 12 * e * r()
    const ang = r() * Math.PI
    ctx.strokeStyle = `rgba(225,245,255,${a})`
    ctx.lineWidth = 0.6 + r() * 0.8
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
    ctx.stroke()
  }
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.62)
  g.addColorStop(0.5, 'rgba(210,240,255,0)')
  g.addColorStop(1, 'rgba(210,240,255,0.2)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

// condensation: water drops, more of them near the bottom, a few with a short run below
function drawDrops(ctx: Ctx, w: number, h: number) {
  const r = rng(21)
  ctx.clearRect(0, 0, w, h)
  for (let i = 0; i < 170; i++) {
    const x = r() * w
    const y = h * (1 - Math.pow(r(), 1.8))
    const rad = 1.4 + r() * 4.2
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad)
    g.addColorStop(0, 'rgba(255,255,255,0.04)')
    g.addColorStop(1, 'rgba(255,255,255,0.2)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, rad, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.55)'
    ctx.beginPath()
    ctx.arc(x - rad * 0.3, y - rad * 0.35, Math.max(0.5, rad * 0.22), 0, Math.PI * 2)
    ctx.fill()
    if (rad > 3.2 && r() > 0.55) {
      ctx.strokeStyle = 'rgba(255,255,255,0.09)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(x, y + rad)
      ctx.lineTo(x, y + rad + 20 + r() * 40)
      ctx.stroke()
    }
  }
}

// a soft reflection across the pane: two faint diagonal bands
function drawSheen(ctx: Ctx, w: number, h: number) {
  ctx.clearRect(0, 0, w, h)
  const g = ctx.createLinearGradient(0, 0, w * 0.9, h * 0.4)
  g.addColorStop(0, 'rgba(255,255,255,0)')
  g.addColorStop(0.16, 'rgba(255,255,255,0)')
  g.addColorStop(0.2, 'rgba(255,255,255,0.14)')
  g.addColorStop(0.29, 'rgba(255,255,255,0.02)')
  g.addColorStop(0.33, 'rgba(255,255,255,0)')
  g.addColorStop(0.62, 'rgba(255,255,255,0)')
  g.addColorStop(0.65, 'rgba(255,255,255,0.09)')
  g.addColorStop(0.7, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

function drawSoft(ctx: Ctx, w: number, h: number) {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.5, 'rgba(255,255,255,0.35)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}
function drawLineV(ctx: Ctx, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}
function drawLineH(ctx: Ctx, w: number, h: number) {
  const g = ctx.createLinearGradient(0, 0, w, 0)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

// the back wall: dark, with faint vertical ribs and a wash of cool light from the top
function drawRibs(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = '#060b0f'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(255,255,255,0.035)'
  for (let x = 0; x < w; x += 24) ctx.fillRect(x, 0, 1, h)
  const g = ctx.createRadialGradient(w / 2, 0, 0, w / 2, 0, h * 0.9)
  g.addColorStop(0, 'rgba(120,225,255,0.22)')
  g.addColorStop(1, 'rgba(120,225,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
}

// the header sign: glowing letters on a transparent background
function drawSign(ctx: Ctx, w: number, h: number) {
  ctx.clearRect(0, 0, w, h)
  const text = 'NEON BOLT'
  const size = Math.round(h * 0.62)
  ctx.font = `700 ${size}px Anton, Impact, sans-serif`
  ctx.textBaseline = 'middle'
  const spacing = size * 0.14
  const widths = [...text].map((ch) => ctx.measureText(ch).width)
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (text.length - 1)
  const x = (w - total) / 2
  const draw = (blur: number, color: string, alpha: number) => {
    ctx.save()
    ctx.shadowColor = color
    ctx.shadowBlur = blur
    ctx.fillStyle = `rgba(234,247,255,${alpha})`
    let px = x
    for (let i = 0; i < text.length; i++) {
      ctx.fillText(text[i], px, h / 2)
      px += widths[i] + spacing
    }
    ctx.restore()
  }
  draw(12, 'rgba(120,215,255,0.55)', 0.5) // a faint glow underneath
  draw(0, 'rgba(0,0,0,0)', 1) // the letters themselves, sharp
}

function parseRgb(str: string) {
  const m = str.match(/[\d.]+/g)
  const c = new THREE.Color()
  if (m && m.length >= 3) c.setRGB(Number(m[0]) / 255, Number(m[1]) / 255, Number(m[2]) / 255, THREE.SRGBColorSpace)
  return c
}

// ---------------------------------------------------------------------------------------------
// The model
// ---------------------------------------------------------------------------------------------
export function CoolerModel({ api }: { api: CoolerApi }) {
  const tex = useMemo(() => {
    const sign = canvasTex(2048, 256, drawSign) // same shape as the sign plane (8:1), so the letters are not stretched
    sign.anisotropy = 8
    return {
      frost: canvasTex(1024, 512, drawFrost),
      drops: canvasTex(1024, 512, drawDrops),
      sheen: canvasTex(512, 512, drawSheen),
      soft: canvasTex(256, 256, drawSoft),
      lineV: canvasTex(8, 128, drawLineV),
      lineH: canvasTex(128, 8, drawLineH),
      ribs: canvasTex(512, 512, drawRibs),
      sign,
    }
  }, [])

  // the sign uses the Anton font: draw it again once the font has loaded
  useEffect(() => {
    let alive = true
    document.fonts?.ready.then(() => {
      if (!alive) return
      const c = tex.sign.image as HTMLCanvasElement
      drawSign(c.getContext('2d')!, c.width, c.height)
      tex.sign.needsUpdate = true
    })
    return () => {
      alive = false
    }
  }, [tex])

  useEffect(
    () => () => {
      Object.values(tex).forEach((t) => t.dispose())
    },
    [tex],
  )

  const m = useMemo(() => {
    const ledColor = new THREE.Color('#cff6ff')
    const mats = {
      steel: new THREE.MeshStandardMaterial({ color: '#30353b', metalness: 0.85, roughness: 0.42 }),
      steelDark: new THREE.MeshStandardMaterial({ color: '#1a1d21', metalness: 0.8, roughness: 0.5 }),
      signBox: new THREE.MeshStandardMaterial({ color: '#0d0e11', metalness: 0.6, roughness: 0.55 }),
      hardware: new THREE.MeshStandardMaterial({ color: '#b4bac1', metalness: 1, roughness: 0.28 }),
      rubber: new THREE.MeshStandardMaterial({ color: '#050607', metalness: 0, roughness: 0.95 }),
      wall: new THREE.MeshStandardMaterial({ color: '#0b1217', metalness: 0.2, roughness: 0.85 }),
      ceiling: new THREE.MeshStandardMaterial({ color: '#10202a', metalness: 0.2, roughness: 0.8 }),
      floor: new THREE.MeshStandardMaterial({ color: '#04070a', metalness: 0.2, roughness: 0.9 }),
      back: new THREE.MeshStandardMaterial({ map: tex.ribs, metalness: 0.2, roughness: 0.85 }),
      shelf: new THREE.MeshPhysicalMaterial({
        color: '#d3dfe2',
        transparent: true,
        opacity: 0.14,
        roughness: 0.08,
        metalness: 0,
        clearcoat: 1,
        envMapIntensity: 1.2,
        depthWrite: false,
      }),
      shelfEdge: new THREE.MeshStandardMaterial({
        color: '#b5c3c7',
        emissive: '#285b63',
        emissiveIntensity: 0.035,
        roughness: 0.2,
        metalness: 0,
      }),
      glass: new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.07,
        roughness: 0.03,
        metalness: 0,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.35,
        depthWrite: false,
      }),
      led: new THREE.MeshBasicMaterial({ color: ledColor.clone().multiplyScalar(0.25) }),
      glowH: new THREE.MeshBasicMaterial({
        map: tex.lineV,
        color: '#7fe8ff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      glowV: new THREE.MeshBasicMaterial({
        map: tex.lineH,
        color: '#7fe8ff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      sign: new THREE.MeshBasicMaterial({ map: tex.sign, transparent: true, depthWrite: false, opacity: 0.35 }),
      frost: new THREE.MeshBasicMaterial({ map: tex.frost, transparent: true, depthWrite: false, opacity: 0.2 }),
      drops: new THREE.MeshBasicMaterial({ map: tex.drops, transparent: true, depthWrite: false, opacity: 0.48 }),
      sheen: new THREE.MeshBasicMaterial({ map: tex.sheen, transparent: true, depthWrite: false }),
      groundShadow: new THREE.MeshBasicMaterial({
        map: tex.soft,
        color: '#000000',
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      }),
    }
    api.leds = [mats.led]
    api.glows = [mats.glowH, mats.glowV]
    api.frost = mats.frost
    api.sign = mats.sign
    return mats
  }, [tex, api])

  // coloured light for each flavor
  const flavorColors = useMemo(() => FLAVORS.map((f) => parseRgb(f.glow)), [])

  const xL = -Wo / 2 + COOLER.padX / 2 // middle of the left frame
  const xR = Wo / 2 - COOLER.padX / 2 // middle of the right frame
  const yDoorBottom = yW - Hd / 2

  return (
    <>
      {/* it stands on the floor: a soft shadow and four feet */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -Ho / 2 - 0.05, -Do / 2]} material={m.groundShadow} renderOrder={0}>
        <planeGeometry args={[Wo * 1.35, Do * 1.5]} />
      </mesh>
      {[-0.7, 0.7].flatMap((x) =>
        [-0.12, -0.5].map((z) => (
          <RoundedBox key={`${x}${z}`} args={[0.08, 0.045, 0.08]} radius={0.01} position={[x, -Ho / 2 - 0.0225, z]} material={m.steelDark} />
        )),
      )}

      {/* the steel body: side plates (the right one shows as the narrow side panel), header, base, back */}
      <RoundedBox args={[0.075, Ho, Do]} radius={0.008} smoothness={3} position={[-Wo / 2 + 0.0375, 0, -Do / 2]} material={m.steel} />
      <RoundedBox args={[0.075, Ho, Do]} radius={0.008} smoothness={3} position={[Wo / 2 - 0.0375, 0, -Do / 2]} material={m.steel} />
      <RoundedBox args={[Wo, COOLER.sign, Do]} radius={0.008} smoothness={3} position={[0, Ho / 2 - COOLER.sign / 2, -Do / 2]} material={m.signBox} />
      <RoundedBox args={[Wo, COOLER.base, Do]} radius={0.008} smoothness={3} position={[0, -Ho / 2 + COOLER.base / 2, -Do / 2]} material={m.steelDark} />
      <mesh position={[0, 0, -Do + 0.015]} material={m.steelDark}>
        <boxGeometry args={[Wo, Ho, 0.03]} />
      </mesh>

      {/* vents in the right side panel and the base */}
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={`sv${i}`} position={[Wo / 2 + 0.0008, -0.28 + i * 0.032, -Do * 0.68]} material={m.rubber}>
          <boxGeometry args={[0.003, 0.012, 0.2]} />
        </mesh>
      ))}
      {[0, 1, 2, 3].map((i) => (
        <mesh key={`bv${i}`} position={[0, -Ho / 2 + 0.014 + i * 0.015, 0.001]} material={m.rubber}>
          <boxGeometry args={[0.5, 0.005, 0.002]} />
        </mesh>
      ))}

      {/* the door frame: thick, standing a little proud of the body */}
      <RoundedBox args={[COOLER.padX, Hd, 0.035]} radius={0.006} smoothness={3} position={[xL, yW, 0.0175]} material={m.steel} />
      <RoundedBox args={[COOLER.padX, Hd, 0.035]} radius={0.006} smoothness={3} position={[xR, yW, 0.0175]} material={m.steel} />
      <RoundedBox args={[Ww, COOLER.padY, 0.035]} radius={0.006} smoothness={3} position={[0, yDoorTop - COOLER.padY / 2, 0.0175]} material={m.steel} />
      <RoundedBox args={[Ww, COOLER.padY, 0.035]} radius={0.006} smoothness={3} position={[0, yDoorBottom + COOLER.padY / 2, 0.0175]} material={m.steel} />

      {/* the rubber seal around the glass */}
      <mesh position={[0, yCeil - 0.006, 0.002]} material={m.rubber}>
        <boxGeometry args={[Ww, 0.012, 0.014]} />
      </mesh>
      <mesh position={[0, yFloor + 0.006, 0.002]} material={m.rubber}>
        <boxGeometry args={[Ww, 0.012, 0.014]} />
      </mesh>
      <mesh position={[-Ww / 2 + 0.006, yW, 0.002]} material={m.rubber}>
        <boxGeometry args={[0.012, Hw, 0.014]} />
      </mesh>
      <mesh position={[Ww / 2 - 0.006, yW, 0.002]} material={m.rubber}>
        <boxGeometry args={[0.012, Hw, 0.014]} />
      </mesh>

      {/* the inside: ceiling, floor, side walls and back wall (all facing into the cooler) */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, yCeil - 0.002, -Do / 2 + 0.01]} material={m.ceiling}>
        <planeGeometry args={[Ww, Do - 0.02]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, yFloor + 0.002, -Do / 2 + 0.01]} material={m.floor}>
        <planeGeometry args={[Ww, Do - 0.02]} />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]} position={[-Ww / 2 + 0.002, yW, -Do / 2 + 0.01]} material={m.wall}>
        <planeGeometry args={[Do - 0.02, Hw]} />
      </mesh>
      <mesh rotation={[0, -Math.PI / 2, 0]} position={[Ww / 2 - 0.002, yW, -Do / 2 + 0.01]} material={m.wall}>
        <planeGeometry args={[Do - 0.02, Hw]} />
      </mesh>
      <mesh position={[0, yW, -Do + 0.032]} material={m.back}>
        <planeGeometry args={[Ww, Hw]} />
      </mesh>

      {/* the glass shelf the cans stand on: a thick slab with a bright front edge */}
      <mesh position={[0, SHELF_TOP - 0.009, -0.31]} material={m.shelf} renderOrder={1}>
        <boxGeometry args={[Ww - 0.02, 0.018, 0.56]} />
      </mesh>
      <mesh position={[0, SHELF_TOP - 0.009, -0.036]} material={m.shelfEdge}>
        <boxGeometry args={[Ww - 0.02, 0.018, 0.012]} />
      </mesh>

      {/* LED strips: along the front of the ceiling and down both sides of the door frame */}
      <mesh position={[0, yCeil - 0.014, -0.03]} material={m.led}>
        <boxGeometry args={[Ww - 0.06, 0.014, 0.014]} />
      </mesh>
      <mesh position={[-Ww / 2 + 0.022, yW, -0.04]} material={m.led}>
        <boxGeometry args={[0.008, Hw - 0.06, 0.008]} />
      </mesh>
      <mesh position={[Ww / 2 - 0.022, yW, -0.04]} material={m.led}>
        <boxGeometry args={[0.008, Hw - 0.06, 0.008]} />
      </mesh>
      <mesh position={[0, yCeil - 0.014 - 0.08, -0.028]} material={m.glowH} renderOrder={5}>
        <planeGeometry args={[Ww - 0.06, 0.16]} />
      </mesh>
      <mesh position={[-Ww / 2 + 0.022 + 0.08, yW, -0.038]} material={m.glowV} renderOrder={5}>
        <planeGeometry args={[0.16, Hw - 0.06]} />
      </mesh>
      <mesh position={[Ww / 2 - 0.022 - 0.08, yW, -0.038]} scale={[-1, 1, 1]} material={m.glowV} renderOrder={5}>
        <planeGeometry args={[0.16, Hw - 0.06]} />
      </mesh>
      {/* the cold light the LEDs throw into the cooler (lights the cans too) */}
      {[-0.45, 0.45].map((x, i) => (
        <pointLight
          key={`pl${i}`}
          ref={(l) => {
            if (l) api.lights[i] = l
          }}
          position={[x, yCeil - 0.07, -0.12]}
          color="#7fe8ff"
          intensity={0}
        />
      ))}

      {/* hardware: two hinges on the left of the door, one long handle on the right */}
      {[yW + 0.27, yW - 0.27].map((y, i) => (
        <group key={`hg${i}`} position={[xL, y, 0]}>
          <mesh position={[0, 0, 0.048]} material={m.hardware}>
            <cylinderGeometry args={[0.013, 0.013, 0.07, 16]} />
          </mesh>
          <mesh position={[0, 0, 0.037]} material={m.hardware}>
            <boxGeometry args={[0.05, 0.07, 0.004]} />
          </mesh>
          {[-0.018, 0.018].flatMap((sx) =>
            [-0.024, 0.024].map((sy) => (
              <mesh key={`${sx}${sy}`} position={[sx, sy, 0.04]} rotation={[Math.PI / 2, 0, 0]} material={m.steelDark}>
                <cylinderGeometry args={[0.004, 0.004, 0.004, 8]} />
              </mesh>
            )),
          )}
        </group>
      ))}
      <mesh position={[xR, yW, 0.082]} material={m.hardware}>
        <capsuleGeometry args={[0.011, 0.58, 6, 12]} />
      </mesh>
      {[yW + 0.3, yW - 0.3].map((y, i) => (
        <mesh key={`hp${i}`} position={[xR, y, 0.0585]} rotation={[Math.PI / 2, 0, 0]} material={m.hardware}>
          <cylinderGeometry args={[0.008, 0.008, 0.047, 12]} />
        </mesh>
      ))}

      {/* the header sign */}
      <mesh position={[0, Ho / 2 - COOLER.sign / 2, 0.003]} material={m.sign} renderOrder={6}>
        <planeGeometry args={[0.72, 0.09]} />
      </mesh>

      {/* each can: a glow behind it, coloured light and a soft shadow on the shelf, and a hit area for the cursor */}
      {FLAVORS.map((f, i) => (
        <group key={f.id}>
          <mesh
            ref={(mesh) => {
              if (mesh) api.backlights[i] = mesh
            }}
            position={[SLOT_X[i], CAN_CY, CAN_Z - 0.14]}
            renderOrder={2}
          >
            <planeGeometry args={[0.55, 0.78]} />
            <meshBasicMaterial map={tex.soft} color={flavorColors[i]} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
          <mesh
            ref={(mesh) => {
              if (mesh) api.pools[i] = mesh
            }}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[SLOT_X[i], SHELF_TOP + 0.002, CAN_Z]}
            renderOrder={3}
          >
            <planeGeometry args={[0.36, 0.36]} />
            <meshBasicMaterial map={tex.soft} color={flavorColors[i]} transparent opacity={0} blending={THREE.AdditiveBlending} depthWrite={false} />
          </mesh>
          <mesh
            ref={(mesh) => {
              if (mesh) api.blobs[i] = mesh
            }}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[SLOT_X[i], SHELF_TOP + 0.003, CAN_Z]}
            renderOrder={4}
          >
            <planeGeometry args={[0.27, 0.27]} />
            <meshBasicMaterial map={tex.soft} color="#000000" transparent opacity={0} depthWrite={false} />
          </mesh>
          <mesh
            ref={(mesh) => {
              if (mesh) api.hits[i] = mesh
            }}
            userData={{ i }}
            visible={false}
            position={[SLOT_X[i], CAN_CY, CAN_Z]}
          >
            <cylinderGeometry args={[0.15, 0.15, CAN_H, 10]} />
            <meshBasicMaterial />
          </mesh>
        </group>
      ))}

      {/* cold vapor: three faint clouds that sink slowly (moved and faded every frame) */}
      {[
        { x: -0.5, y: yCeil - 0.12, z: -0.14 },
        { x: 0, y: yCeil - 0.08, z: -0.2 },
        { x: 0.5, y: yCeil - 0.12, z: -0.14 },
      ].map((p, i) => (
        <mesh
          key={`mist${i}`}
          ref={(mesh) => {
            if (mesh) api.mist[i] = mesh
          }}
          userData={{ x: p.x, y: p.y, phase: i / 3 }}
          position={[p.x, p.y, p.z]}
          renderOrder={7}
        >
          <planeGeometry args={[0.95, 0.5]} />
          <meshBasicMaterial map={tex.soft} color="#eaf7ff" transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}

      {/* the glass, with condensation, a little frost at the edges, and a faint reflection */}
      <mesh position={[0, yW, 0.004]} material={m.glass} renderOrder={8}>
        <planeGeometry args={[Ww, Hw]} />
      </mesh>
      <mesh position={[0, yW, 0.01]} material={m.drops} renderOrder={9}>
        <planeGeometry args={[Ww, Hw]} />
      </mesh>
      <mesh position={[0, yW, 0.012]} material={m.frost} renderOrder={10}>
        <planeGeometry args={[Ww, Hw]} />
      </mesh>
      <mesh position={[0, yW, 0.014]} material={m.sheen} renderOrder={11}>
        <planeGeometry args={[Ww, Hw]} />
      </mesh>
      <mesh
        ref={(mesh) => {
          if (mesh) api.glassHit = mesh
        }}
        visible={false}
        position={[0, yW, 0.02]}
      >
        <planeGeometry args={[Ww, Hw]} />
        <meshBasicMaterial />
      </mesh>
    </>
  )
}