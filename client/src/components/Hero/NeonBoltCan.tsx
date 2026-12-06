import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react'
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
const ING_X = 0.26 // how far right of centre, as a fraction of the screen width
const ING_SCALE = 0.85 // size relative to the hero
const ING_TILT = 0.2 // radians. Positive leans the top toward the text on the left
const BACK_YAW = Math.PI - 0.18 // half a turn so the nutrition panel faces the camera, minus a little so the label sits centred. Raise if it needs to go the other way
// While the facts scroll by the can does not turn. It only drifts: slowly bigger and a little higher,
// in one direction, exactly in step with the scroll. Set both to 0 for a completely still can.
const BEAT_PUSH = 0.06 // grows by this fraction (0.06 = 6%) over all the facts
const BEAT_RISE = 0.025 // rises by this fraction of the screen height over all the facts

// flipY is false for GLB textures (glTF UVs run top-down). Dev keys: M = mirror, F = flipY, R = rotate 90deg
type LabelCfg = { flipY: boolean; mirrorX: boolean; rotation: number }
const LABEL: LabelCfg = { flipY: false, mirrorX: false, rotation: 0 }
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

function applyLabel(t: THREE.Texture, c: LabelCfg) {
  t.colorSpace = THREE.SRGBColorSpace
  t.flipY = c.flipY
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.center.set(0.5, 0.5)
  t.repeat.set(c.mirrorX ? -1 : 1, 1)
  t.offset.set(0, 0)
  t.rotation = c.rotation
  t.anisotropy = 16
  t.needsUpdate = true
}

// e: 0 = hero, 1 = settled in the Ingredients section. beat: 0..1 through the four facts. v: scroll velocity
type Motion = MutableRefObject<{ e: number; beat: number; v: number }>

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

  // the first flavor's wrapper is loaded the normal way (so the first frame is never blank)
  const firstFlavor = useRef(flavor)
  const tex0 = useTexture(flavorById(firstFlavor.current).wrapper)

  const travelRef = useRef<THREE.Group>(null!) // moves the whole can between the hero and the Ingredients pose
  const introRef = useRef<THREE.Group>(null!)
  const tiltRef = useRef<THREE.Group>(null!)
  const floatRef = useRef<THREE.Group>(null!)
  const shiftRef = useRef<THREE.Group>(null!) // slides the can off one side and in from the other
  const dragRef = useRef<THREE.Group>(null!)
  const turnRef = useRef<THREE.Group>(null!) // the spin that happens during a flavor change
  const spinRef = useRef<THREE.Group>(null!) // the spin of the intro
  const rimLeft = useRef<THREE.DirectionalLight>(null!)
  const rimRight = useRef<THREE.DirectionalLight>(null!)
  const shadowRef = useRef<THREE.Group>(null)
  const shadowMats = useRef<THREE.Material[] | null>(null)

  const pose = useRef(0) // smoothed copy of motion.e
  const poseLiveRef = useRef(false)
  const [poseLive, setPoseLive] = useState(false) // true once the can has left the hero pose (keeps the shadow drawing)
  const drag = useRef({ active: false, lastX: 0, yaw: 0, vel: 0, lastInput: 0, lastMove: 0 })
  const frames = useRef(0)
  const reported = useRef(false)
  const reduceMotion = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const mouse = useRef({ x: 0, y: 0 })
  const labelCfg = useRef<LabelCfg>({ ...LABEL })
  const dirRef = useRef(dir)
  dirRef.current = dir
  const instantRef = useRef(instant)
  instantRef.current = instant

  // all wrappers: loaded and uploaded to the GPU up front, so a flavor change never hitches
  const texCache = useRef(new Map<FlavorId, THREE.Texture>())
  const loadPromises = useRef(new Map<FlavorId, Promise<THREE.Texture>>())
  const currentTex = useRef<THREE.Texture>(tex0)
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
    if (import.meta.env.DEV && size.y < Math.max(size.x, size.z)) {
      console.warn('[can] model looks like it is lying down (height < width). Check root rotation.', size)
    }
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

  useLayoutEffect(() => {
    const names = new Set<string>()
    const pick = (m: THREE.Material) => {
      names.add(m.name)
      return m.name.toLowerCase().startsWith('label') ? labelMat : bodyMat
    }
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(pick) : pick(mesh.material)
    })
    if (import.meta.env.DEV) console.log('[can] material names in the GLB:', [...names])
  }, [scene, labelMat, bodyMat])

  // first wrapper onto the label
  useLayoutEffect(() => {
    applyLabel(tex0, labelCfg.current)
    texCache.current.set(firstFlavor.current, tex0)
    currentTex.current = tex0
    labelMat.map = tex0
    labelMat.needsUpdate = true
  }, [tex0, labelMat])

  const loadTex = useCallback(
    (id: FlavorId) => {
      let p = loadPromises.current.get(id)
      if (!p) {
        p = loader.loadAsync(flavorById(id).wrapper).then((t) => {
          applyLabel(t, labelCfg.current)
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
      .catch((err) => {
        console.warn('[can] a wrapper failed to load (check the file name in /public/wrappers):', err)
        if (alive) done()
      })
    return () => {
      alive = false
    }
  }, [loadTex])

  // Dev-only: tweak the materials live from the browser console, e.g. __can.labelMat.roughness = 0.3
  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as unknown as { __can?: unknown }).__can = { labelMat, bodyMat }
  }, [labelMat, bodyMat])

  // Dev-only keys to find the right label orientation in seconds
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const onKey = (e: KeyboardEvent) => {
      const c = labelCfg.current
      const k = e.key.toLowerCase()
      if (k === 'm') c.mirrorX = !c.mirrorX
      else if (k === 'f') c.flipY = !c.flipY
      else if (k === 'r') c.rotation = (c.rotation + Math.PI / 2) % (Math.PI * 2)
      else return
      for (const t of texCache.current.values()) applyLabel(t, c)
      console.log('[label] put these into LABEL at the top of the file:', { ...c })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Cursor tilt
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mouse.current.x = (e.clientX / window.innerWidth) * 2 - 1
      mouse.current.y = -((e.clientY / window.innerHeight) * 2 - 1)
    }
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  // Drag to spin (to see the back). Only in the hero; further down the page a drag selects text.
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
      d.vel = THREE.MathUtils.clamp(dx * DRAG_SENSITIVITY, -DRAG_MAX_SPEED, DRAG_MAX_SPEED)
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

    // Scroll-driven pose: hero (centre, front) -> Ingredients (right, tilted, back facing).
    // At p = 0 this is the identity, so the hero looks exactly as before.
    const target = THREE.MathUtils.smootherstep(motion.current.e, 0, 1)
    const p = (pose.current = THREE.MathUtils.damp(pose.current, target, 16, dt))
    const vp = state.viewport
    const narrow = vp.width / vp.height < 1 // phones in portrait: no room beside the text, so the can shrinks away
    const tr = travelRef.current

    // while the facts scroll by, the can makes one steady turn that follows the scroll position exactly
    const beat = motion.current.beat

    tr.position.x = narrow ? 0 : p * ING_X * vp.width
    tr.position.y = centerY * (1 - p) + p * beat * VH * BEAT_RISE
    tr.scale.setScalar(
      narrow ? THREE.MathUtils.lerp(1, 0.001, p) : THREE.MathUtils.lerp(1, ING_SCALE * (1 + beat * BEAT_PUSH), p),
    )
    tr.rotation.y = p * BACK_YAW
    tr.rotation.z = narrow ? 0 : p * ING_TILT

    // the shadow sits just under the can wherever it is, and gets a little softer once it hovers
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
      const canBottom = tr.position.y - (targetH * tr.scale.x) / 2
      sg.position.set(tr.position.x, THREE.MathUtils.lerp(floorY, canBottom - VH * 0.07, p), 0)
      const o = SHADOW_OPACITY * THREE.MathUtils.lerp(1, 0.55, p)
      shadowMats.current?.forEach((m) => {
        m.opacity = o
      })
      sg.visible = !(narrow && p > 0.5)
    }
    const live = p > 0.001
    if (live !== poseLiveRef.current) {
      poseLiveRef.current = live
      setPoseLive(live)
    }

    const t = tiltRef.current
    t.rotation.y = THREE.MathUtils.damp(t.rotation.y, mouse.current.x * 0.3, 4, dt)
    t.rotation.x = THREE.MathUtils.damp(t.rotation.x, -mouse.current.y * 0.12, 4, dt)
    // slow idle float so the scene is never fully still
    if (!reduceMotion.current) {
      floatRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.9) * VH * 0.006
    }

    const d = drag.current
    if (!d.active) {
      d.yaw += d.vel * dt * 60
      d.vel *= Math.exp(-DRAG_FRICTION * dt)
      if (Math.abs(d.vel) < 0.002 && performance.now() - d.lastInput > 2500) {
        const target = Math.round(d.yaw / (Math.PI * 2)) * Math.PI * 2
        d.yaw = THREE.MathUtils.damp(d.yaw, target, 2.5, dt)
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
  // If the page is already down in the Ingredients section the wrapper is just swapped.
  const prevFlavor = useRef(flavor)
  useEffect(() => {
    if (flavor === prevFlavor.current) return
    prevFlavor.current = flavor
    const d = dirRef.current >= 0 ? 1 : -1
    pulseShadow(2.5)

    const swap = () => {
      const t = texCache.current.get(flavor)
      if (t) {
        currentTex.current = t
        labelMat.map = t
      }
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
    </>
  )
}

// One full-screen canvas for the whole page, fixed to the viewport. The sections scroll past
// underneath it and the can is moved by scroll position (see `motion`).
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