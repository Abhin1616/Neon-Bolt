import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import {
  ContactShadows,
  Environment,
  Lightformer,
  PerformanceMonitor,
  useGLTF,
  useTexture,
} from '@react-three/drei'
import * as THREE from 'three'
import { gsap } from 'gsap'
import { FLAVORS, flavorById, type FlavorId } from './flavors'
import type { Motion } from './motion'

const MODEL_URL = '/neon-bolt-can.glb'

// ---- tune these ------------------------------------------------------------
const CAN_VIEWPORT_HEIGHT = 0.78 // can height as a fraction of the viewport height (clears the nav)
const FLOOR_MARGIN = 0.06 // floor line distance from the bottom (fraction). Keep in sync with .hero-floor in CSS
const CAM_DIST = 8
const CAM_FOV = 30 // long-ish lens = flatter, more product-shot look
const FRONT_YAW = 0 // radians. Rotate the can so the label front faces the camera
const DRAG_SENSITIVITY = 0.004 // radians per pixel dragged. Lower = slower spin
const DRAG_FRICTION = 6 // how quickly the spin stops after release. Higher = stops sooner
const DRAG_MAX_SPEED = 0.05 // cap on the fling speed
const RIM_INTENSITY = 1.2 // coloured edge light that follows the flavor accent. Raise for a stronger glow
const SHADOW_OPACITY = 0.75

// Where the can ends up in the Ingredients section
const ING_X = 0.26 // how far right of centre, as a fraction of the screen width. Keep in sync with .ing-glow in ingredients.css
const ING_SCALE = 0.85 // size relative to the hero
const ING_TILT = 0.2 // radians. Positive leans the top toward the text on the left
const BACK_YAW = Math.PI - 0.18 // half a turn so the nutrition panel faces the camera, minus a little so the label sits centred

// While the facts scroll by the can does not turn. It only drifts: slowly bigger and a little higher,
// in one direction, exactly in step with the scroll. Set both to 0 for a completely still can.
const BEAT_PUSH = 0.06 // grows by this fraction (0.06 = 6%) over all the facts
const BEAT_RISE = 0.025 // rises by this fraction of the screen height over all the facts

// Flavors lineup: the main can first hovers above the shelf, then drops into its slot
const HOVER_Y = 0.14 // height of the hover, as a fraction of the screen height above the centre
const HOVER_SCALE = 0.8 // size while hovering
const HOVER_YAW = 1.5 // radians: the can is turned sideways while it flies over
const HOVER_Z = 1.2 // world units toward the camera, so it passes in front of the other cans
const LIFT = 0.03 // how far a hovered can lifts, as a fraction of the screen height
// ----------------------------------------------------------------------------

// Cap on total drawn pixels. Keeps 4K/5K and Retina screens from rendering many millions of
// extra pixels; a normal 1080p screen is unaffected. Lower = faster but softer.
const PIXEL_BUDGET = 4_000_000

function pickDpr() {
  const native = window.devicePixelRatio || 1
  const cssPixels = window.innerWidth * window.innerHeight
  const budgetDpr = Math.sqrt(PIXEL_BUDGET / cssPixels)
  return Math.max(1, Math.min(native, 2, budgetDpr))
}

function prepareLabel(t: THREE.Texture) {
  t.colorSpace = THREE.SRGBColorSpace
  t.flipY = false // glTF UVs run top-down
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 16
  t.needsUpdate = true
}

const { lerp, damp, clamp, smootherstep } = THREE.MathUtils
const clamp01 = (v: number) => clamp(v, 0, 1)
const easeInOut = (t: number) => t * t * (3 - 2 * t)
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
// like easeOut, but overshoots the end a little and settles back
const easeOutBack = (t: number) => {
  const c1 = 1.2
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
}

function Can({
  flavor,
  dir,
  play,
  instant,
  motion,
  onReady,
}: {
  flavor: FlavorId
  dir: number
  play: boolean
  instant: boolean
  motion: Motion
  onReady?: () => void
}) {
  const { scene } = useGLTF(MODEL_URL)
  const gl = useThree((s) => s.gl)
  const viewport = useThree((s) => s.viewport)
  const activeIdx = FLAVORS.findIndex((f) => f.id === flavor)

  // the first flavor's wrapper is loaded the normal way (so the first frame is never blank)
  const firstFlavor = useRef(flavor)
  const tex0 = useTexture(flavorById(firstFlavor.current).wrapper)

  const travelRef = useRef<THREE.Group>(null!) // moves the main can between the hero, Ingredients and the shelf
  const introRef = useRef<THREE.Group>(null!)
  const tiltRef = useRef<THREE.Group>(null!)
  const floatRef = useRef<THREE.Group>(null!)
  const shiftRef = useRef<THREE.Group>(null!) // slides the can off one side and in from the other
  const dragRef = useRef<THREE.Group>(null!)
  const turnRef = useRef<THREE.Group>(null!) // the spin that happens during a flavor change
  const spinRef = useRef<THREE.Group>(null!) // the spin of the intro
  const rimLeft = useRef<THREE.DirectionalLight>(null!)
  const rimRight = useRef<THREE.DirectionalLight>(null!)
  const shadowRef = useRef<THREE.Group>(null) // under the main can
  const shadowMats = useRef<THREE.Material[] | null>(null)
  const shelfShadowRef = useRef<THREE.Group>(null) // under the whole shelf
  const shelfShadowMats = useRef<THREE.Material[] | null>(null)
  const cloneRefs = useRef<(THREE.Group | null)[]>([])
  const cloneYawRefs = useRef<(THREE.Group | null)[]>([])
  const hoverLift = useRef<number[]>(FLAVORS.map(() => 0))
  const mapsSynced = useRef(false)

  const pose = useRef(0) // smoothed copy of motion.e
  const lineupPose = useRef(0) // smoothed copy of motion.lineup
  const poseLiveRef = useRef(false)
  const [poseLive, setPoseLive] = useState(false) // true once the can has left the hero pose (keeps the shadow drawing)
  const lineupLiveRef = useRef(false)
  const [lineupLive, setLineupLive] = useState(false) // true while the shelf is on screen
  const drag = useRef({ active: false, lastX: 0, yaw: 0, vel: 0, lastInput: 0, lastMove: 0 })
  const frames = useRef(0)
  const reported = useRef(false)
  const reduceMotion = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const mouse = useRef({ x: 0, y: 0 })
  const dirRef = useRef(dir)
  dirRef.current = dir
  const instantRef = useRef(instant)
  instantRef.current = instant

  // all wrappers: loaded and uploaded to the GPU up front, so a flavor change never hitches
  const texCache = useRef(new Map<FlavorId, THREE.Texture>())
  const loadPromises = useRef(new Map<FlavorId, Promise<THREE.Texture>>())
  const allLoaded = useRef(false)
  const loader = useMemo(() => new THREE.TextureLoader(), [])

  // the floor shadow only redraws while the can is moving
  const [shadowLive, setShadowLive] = useState(false)
  const shadowTimer = useRef<number | undefined>(undefined)
  const pulseShadow = useCallback((sec: number) => {
    setShadowLive(true)
    window.clearTimeout(shadowTimer.current)
    shadowTimer.current = window.setTimeout(() => setShadowLive(false), sec * 1000)
  }, [])
  useEffect(() => () => window.clearTimeout(shadowTimer.current), [])

  // World units visible at the can's depth, derived from camera distance + fov
  const VH = 2 * CAM_DIST * Math.tan(THREE.MathUtils.degToRad(CAM_FOV / 2))
  const targetH = VH * CAN_VIEWPORT_HEIGHT
  const floorY = -VH / 2 + VH * FLOOR_MARGIN
  const centerY = floorY + targetH / 2

  // Size + center the model from its bounding box
  const scale = useMemo(() => {
    scene.position.set(0, 0, 0)
    scene.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(scene)
    const size = box.getSize(new THREE.Vector3())
    const c = box.getCenter(new THREE.Vector3())
    scene.position.set(-c.x, -c.y, -c.z)
    return targetH / size.y
  }, [scene, targetH])

  // roll is applied after the turn, so the tilt stays a tilt on screen when the can turns around
  useLayoutEffect(() => {
    travelRef.current.rotation.order = 'ZYX'
  }, [])

  // Materials. Names matter: the effect below can run twice (StrictMode)
  const { labelMat, bodyMat } = useMemo(() => {
    const labelMat = new THREE.MeshPhysicalMaterial({
      name: 'Label_final',
      metalness: 0.12,
      roughness: 0.38,
      clearcoat: 0.35,
      clearcoatRoughness: 0.25,
    })
    const bodyMat = new THREE.MeshStandardMaterial({
      name: 'Body_final',
      color: '#c2c6cb',
      metalness: 1,
      roughness: 0.42,
    })
    return { labelMat, bodyMat }
  }, [])

  // The shelf: one copy of the can per flavor (the copy of the main can's own flavor stays hidden).
  // They share the model and the metal, and each gets its own label material with its own wrapper.
  const labelMats = useMemo(() => FLAVORS.map(() => labelMat.clone()), [labelMat])
  const clones = useMemo(() => FLAVORS.map(() => scene.clone(true)), [scene])

  useLayoutEffect(() => {
    const apply = (root: THREE.Object3D, label: THREE.Material) => {
      const pick = (m: THREE.Material) => (m.name.toLowerCase().startsWith('label') ? label : bodyMat)
      root.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(pick) : pick(mesh.material)
      })
    }
    apply(scene, labelMat)
    clones.forEach((c, i) => apply(c, labelMats[i]))
  }, [scene, clones, labelMat, labelMats, bodyMat])

  // first wrapper onto the label
  useLayoutEffect(() => {
    prepareLabel(tex0)
    texCache.current.set(firstFlavor.current, tex0)
    labelMat.map = tex0
    labelMat.needsUpdate = true
  }, [tex0, labelMat])

  const loadTex = useCallback(
    (id: FlavorId) => {
      let p = loadPromises.current.get(id)
      if (!p) {
        p = loader.loadAsync(flavorById(id).wrapper).then((t) => {
          prepareLabel(t)
          gl.initTexture(t) // upload to the GPU now, not in the middle of an animation
          texCache.current.set(id, t)
          return t
        })
        loadPromises.current.set(id, p)
      }
      return p
    },
    [gl, loader],
  )

  // load the other wrappers in the background; the intro waits for them
  useEffect(() => {
    let alive = true
    const done = () => {
      allLoaded.current = true
    }
    Promise.all(
      FLAVORS.map((f) =>
        texCache.current.has(f.id) ? Promise.resolve(texCache.current.get(f.id)!) : loadTex(f.id),
      ),
    )
      .then(() => alive && done())
      .catch(() => alive && done()) // a missing wrapper must not hold the intro forever
    return () => {
      alive = false
    }
  }, [loadTex])

  // Cursor tilt
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mouse.current.x = (e.clientX / window.innerWidth) * 2 - 1
      mouse.current.y = -((e.clientY / window.innerHeight) * 2 - 1)
    }
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  // Drag to spin (to see the back). Only in the hero.
  // Coasts with inertia, then eases back to the front when left alone.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (motion.current.e > 0.05) return
      if ((e.target as HTMLElement).closest('.nav, a, button')) return
      const d = drag.current
      d.active = true
      d.lastX = e.clientX
      d.vel = 0
      d.lastInput = d.lastMove = performance.now()
    }
    const onMove = (e: PointerEvent) => {
      const d = drag.current
      if (!d.active) return
      const dx = e.clientX - d.lastX
      d.lastX = e.clientX
      d.yaw += dx * DRAG_SENSITIVITY
      d.vel = clamp(dx * DRAG_SENSITIVITY, -DRAG_MAX_SPEED, DRAG_MAX_SPEED)
      d.lastInput = d.lastMove = performance.now()
    }
    const onUp = () => {
      const d = drag.current
      if (!d.active) return
      d.active = false
      if (performance.now() - d.lastMove > 80) d.vel = 0 // held still before releasing: no fling
      d.lastInput = performance.now()
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [motion])

  useFrame((state, dt) => {
    // tell the page the scene is ready: first frames rendered AND every wrapper uploaded
    if (!reported.current && ++frames.current >= 3 && allLoaded.current) {
      reported.current = true
      onReady?.()
    }

    // once every wrapper is loaded, give each shelf can its own wrapper
    if (!mapsSynced.current && allLoaded.current) {
      mapsSynced.current = true
      FLAVORS.forEach((f, i) => {
        const t = texCache.current.get(f.id)
        if (t) {
          labelMats[i].map = t
          labelMats[i].needsUpdate = true
        }
      })
    }

    const vp = state.viewport
    const W = window.innerWidth
    const H = window.innerHeight
    const narrow = vp.width / vp.height < 1 // phones in portrait: no room beside the text, so the can shrinks away

    const target = smootherstep(motion.current.e, 0, 1)
    const p = (pose.current = damp(pose.current, target, 16, dt))
    const L = (lineupPose.current = damp(lineupPose.current, motion.current.lineup, 16, dt))
    const beat = motion.current.beat
    const tr = travelRef.current

    // where an empty slot on the shelf is, in the 3D scene's units
    const slotEls = motion.current.slots
    const slotWorld = (i: number) => {
      const el = slotEls[i]
      if (!el) return null
      const r = el.getBoundingClientRect()
      return {
        x: ((r.left + r.width / 2 - W / 2) / W) * vp.width,
        y: -((r.top + r.height / 2 - H / 2) / H) * vp.height,
        bottom: -((r.bottom - H / 2) / H) * vp.height,
        s: r.height / (H * CAN_VIEWPORT_HEIGHT), // size relative to the hero can
      }
    }
    const lineupOn = L > 0.001 && !narrow && !!slotEls[activeIdx]

    for (let i = 0; i < hoverLift.current.length; i++) {
      hoverLift.current[i] = damp(hoverLift.current[i], motion.current.hover === i ? 1 : 0, 8, dt)
    }

    // Main can, step 1: its pose in the hero / Ingredients. At p = 0 this is the identity,
    // so the hero looks exactly as before. While the facts scroll by it only drifts a little.
    let x = narrow ? 0 : p * ING_X * vp.width
    let y = centerY * (1 - p) + p * beat * VH * BEAT_RISE
    let s = narrow ? lerp(1, 0.001, p) : lerp(1, ING_SCALE * (1 + beat * BEAT_PUSH), p)
    let yaw = p * BACK_YAW
    let roll = narrow ? 0 : p * ING_TILT
    let z = 0

    // Main can, step 2: on the shelf. It rises to hover above the row (q1) while the other cans
    // arrive and leave its gap open, then drops into the gap (q2), turning to face you.
    const slot = lineupOn ? slotWorld(activeIdx) : null
    if (slot) {
      const q1 = easeInOut(clamp01(L / 0.4))
      const q2 = easeOutBack(clamp01((L - 0.5) / 0.4))
      x = lerp(x, 0, q1)
      y = lerp(y, HOVER_Y * VH, q1)
      s = lerp(s, HOVER_SCALE, q1)
      yaw = lerp(yaw, HOVER_YAW, q1)
      roll = lerp(roll, 0, q1)
      z = lerp(z, HOVER_Z, q1)
      x = lerp(x, slot.x, q2)
      y = lerp(y, slot.y, q2)
      s = lerp(s, slot.s, q2)
      yaw = lerp(yaw, 0, q2)
      z = lerp(z, 0, q2)
      y += hoverLift.current[activeIdx] * VH * LIFT * clamp01((L - 0.85) / 0.15) // lifts when hovered, once landed
    }
    tr.position.set(x, y, z)
    tr.scale.setScalar(s)
    tr.rotation.y = yaw
    tr.rotation.z = roll

    // the shadow under the main can sits just below it wherever it is; it fades out as the shelf takes over
    const sg = shadowRef.current
    if (sg) {
      if (!shadowMats.current) {
        const mats: THREE.Material[] = []
        sg.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined
          if (m && m.map) mats.push(m)
        })
        if (mats.length) shadowMats.current = mats
      }
      const canBottom = y - (targetH * s) / 2
      sg.position.set(x, lerp(floorY, canBottom - VH * 0.07, p), 0)
      const o = SHADOW_OPACITY * lerp(1, 0.55, p) * (1 - clamp01(L * 3))
      shadowMats.current?.forEach((m) => {
        m.opacity = o
      })
      sg.visible = !(narrow && p > 0.5) && o > 0.002
    }
    const live = p > 0.001
    if (live !== poseLiveRef.current) {
      poseLiveRef.current = live
      setPoseLive(live)
    }

    // the shadow under the whole shelf
    const ss = shelfShadowRef.current
    if (ss) {
      if (!shelfShadowMats.current) {
        const mats: THREE.Material[] = []
        ss.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined
          if (m && m.map) mats.push(m)
        })
        if (mats.length) shelfShadowMats.current = mats
      }
      const base = lineupOn ? slotWorld(0) : null
      if (base) ss.position.set(0, base.bottom - VH * 0.005, 0)
      const o = SHADOW_OPACITY * 0.85 * easeInOut(clamp01(L * 4))
      shelfShadowMats.current?.forEach((m) => {
        m.opacity = o
      })
      ss.visible = lineupOn
    }
    if (lineupOn !== lineupLiveRef.current) {
      lineupLiveRef.current = lineupOn
      setLineupLive(lineupOn)
    }

    // the other three cans rise into their slots one after another; the main can's own gap stays open
    let rank = 0
    for (let i = 0; i < clones.length; i++) {
      const g = cloneRefs.current[i]
      const gy = cloneYawRefs.current[i]
      if (!g || !gy) continue
      const sw = lineupOn && i !== activeIdx ? slotWorld(i) : null
      if (!sw) {
        g.visible = false
        continue
      }
      const arr = easeOutCubic(clamp01((L - 0.04 - 0.08 * rank) / 0.3))
      rank++
      g.visible = arr > 0.001
      const idle = reduceMotion.current ? 0 : Math.sin(state.clock.elapsedTime * 0.9 + i * 1.7) * VH * 0.006
      g.position.set(sw.x, sw.y - (1 - arr) * VH * 0.9 + idle * arr + hoverLift.current[i] * VH * LIFT, 0)
      g.scale.setScalar(sw.s * lerp(0.92, 1, arr))
      const toward = motion.current.hover === i ? mouse.current.x * 0.35 : 0
      gy.rotation.y = damp(gy.rotation.y, FRONT_YAW + toward, 6, dt)
    }

    const t = tiltRef.current
    t.rotation.y = damp(t.rotation.y, mouse.current.x * 0.3, 4, dt)
    t.rotation.x = damp(t.rotation.x, -mouse.current.y * 0.12, 4, dt)
    // slow idle float so the scene is never fully still
    if (!reduceMotion.current) {
      floatRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.9) * VH * 0.006
    }

    const d = drag.current
    if (!d.active) {
      d.yaw += d.vel * dt * 60
      d.vel *= Math.exp(-DRAG_FRICTION * dt)
      if (Math.abs(d.vel) < 0.002 && performance.now() - d.lastInput > 2500) {
        const snap = Math.round(d.yaw / (Math.PI * 2)) * Math.PI * 2
        d.yaw = damp(d.yaw, snap, 2.5, dt)
      }
    }
    dragRef.current.rotation.y = d.yaw
  })

  // Intro: the can waits below the screen until `play`, then rises, spins once and lands
  useLayoutEffect(() => {
    if (reduceMotion.current) return
    const intro = introRef.current
    const spin = spinRef.current
    if (!play) {
      intro.position.y = -VH
      spin.rotation.y = FRONT_YAW - Math.PI * 2
      return
    }
    pulseShadow(3.5)
    const ctx = gsap.context(() => {
      gsap.to(intro.position, { y: 0, duration: 1.4, ease: 'power3.out' })
      gsap.to(spin.rotation, { y: FRONT_YAW, duration: 1.7, ease: 'power3.out' })
    })
    return () => ctx.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play])

  // Flavor change: the can spins and slides off one side, the wrapper is swapped while it is
  // off-screen, and it comes back in from the other side. dir = 1 is "next": exits left, enters right.
  // If the page is already down in Ingredients the wrapper is just swapped.
  const prevFlavor = useRef(flavor)
  useEffect(() => {
    if (flavor === prevFlavor.current) return
    prevFlavor.current = flavor
    const d = dirRef.current >= 0 ? 1 : -1
    pulseShadow(2.5)

    const swap = () => {
      const t = texCache.current.get(flavor)
      if (t) labelMat.map = t
    }

    // the rim light changes colour with the flavor
    const accent = new THREE.Color(flavorById(flavor).accent)
    for (const l of [rimLeft.current, rimRight.current]) {
      if (l) gsap.to(l.color, { r: accent.r, g: accent.g, b: accent.b, duration: 0.9, ease: 'power2.inOut' })
    }

    if (reduceMotion.current || instantRef.current) {
      swap()
      return
    }

    const shift = shiftRef.current
    const turn = turnRef.current
    const exitX = viewport.width / 2 + targetH * 0.35 // fully off-screen
    const tl = gsap.timeline()
    tl.to(shift.position, { x: -d * exitX, duration: 0.65, ease: 'power2.in' }, 0)
      .to(turn.rotation, { y: -d * Math.PI, duration: 0.65, ease: 'power2.in' }, 0)
      .add(() => {
        // off-screen: jump to the other side and swap the wrapper
        shift.position.x = d * exitX
        turn.rotation.y = d * Math.PI
        swap()
      })
      .to(shift.position, { x: 0, duration: 0.9, ease: 'power3.out' })
      .to(turn.rotation, { y: 0, duration: 0.9, ease: 'power3.out' }, '<')

    return () => {
      tl.kill()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flavor])

  return (
    <>
      <directionalLight ref={rimLeft} position={[-4, 2, -6]} intensity={RIM_INTENSITY} color={flavorById(firstFlavor.current).accent} />
      <directionalLight ref={rimRight} position={[4, 2, -6]} intensity={RIM_INTENSITY} color={flavorById(firstFlavor.current).accent} />

      <group ref={travelRef} position={[0, centerY, 0]}>
        <group ref={introRef}>
          <group ref={tiltRef}>
            <group ref={floatRef}>
              <group ref={shiftRef}>
                <group ref={dragRef}>
                  <group ref={turnRef}>
                    <group ref={spinRef} rotation-y={FRONT_YAW} scale={scale}>
                      <primitive object={scene} />
                    </group>
                  </group>
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>

      {/* the shelf cans (hidden until the Flavors section) */}
      {clones.map((c, i) => (
        <group
          key={FLAVORS[i].id}
          ref={(g) => {
            cloneRefs.current[i] = g
          }}
          visible={false}
        >
          <group
            ref={(g) => {
              cloneYawRefs.current[i] = g
            }}
          >
            <group scale={scale}>
              <primitive object={c} />
            </group>
          </group>
        </group>
      ))}

      <ContactShadows
        ref={shadowRef}
        position={[0, floorY, 0]}
        opacity={SHADOW_OPACITY}
        scale={VH * 1.2}
        blur={2.5}
        far={VH * 0.5}
        resolution={256}
        frames={shadowLive || poseLive ? Infinity : 1}
        color="#000000"
      />
      <ContactShadows
        ref={shelfShadowRef}
        position={[0, floorY, 0]}
        opacity={SHADOW_OPACITY}
        scale={VH * 2.6}
        blur={3}
        far={VH * 0.6}
        resolution={512}
        frames={lineupLive ? Infinity : 1}
        color="#000000"
      />
    </>
  )
}

// One full-screen canvas for the whole page, fixed to the viewport. The sections scroll past
// underneath it and the cans are moved by scroll position (see `motion`).
export function NeonBoltCan({
  flavor,
  dir = 1,
  play = true,
  instant = false,
  motion,
  onReady,
}: {
  flavor: FlavorId
  dir?: number
  play?: boolean
  instant?: boolean
  motion: Motion
  onReady?: () => void
}) {
  const maxDpr = pickDpr()
  const [dpr, setDpr] = useState(maxDpr)

  return (
    <Canvas
      dpr={dpr}
      style={{ position: 'fixed', inset: 0, zIndex: 5, pointerEvents: 'none' }}
      camera={{ position: [0, 0, CAM_DIST], fov: CAM_FOV, near: 0.1, far: 100 }}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
      onCreated={({ gl }) => {
        gl.toneMappingExposure = 1.0
      }}
    >
      {/* drops pixel ratio when fps falls under ~50, restores it when it recovers */}
      <PerformanceMonitor onDecline={() => setDpr(Math.max(1, maxDpr * 0.75))} onIncline={() => setDpr(maxDpr)} />

      <Suspense fallback={null}>
        {/* Studio environment. Wide soft side strips make smooth gradients along the can */}
        <Environment resolution={256}>
          <Lightformer form="rect" intensity={2} position={[0, 6, 2]} scale={[12, 3, 1]} />
          <Lightformer form="rect" intensity={2} position={[-6, 0, 4]} scale={[3, 12, 1]} />
          <Lightformer form="rect" intensity={2} position={[6, 0, 4]} scale={[3, 12, 1]} />
          <Lightformer form="rect" intensity={0.7} position={[0, 0, 8]} scale={[10, 8, 1]} />
          <Lightformer form="rect" intensity={0.8} position={[0, 1, -7]} scale={[10, 5, 1]} />
        </Environment>
        <Can flavor={flavor} dir={dir} play={play} instant={instant} motion={motion} onReady={onReady} />
      </Suspense>
    </Canvas>
  )
}

useGLTF.preload(MODEL_URL)
useTexture.preload(FLAVORS[0].wrapper)