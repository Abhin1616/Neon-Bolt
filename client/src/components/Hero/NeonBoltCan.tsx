import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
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

export type Flavor = 'classic' | 'blue-razz' | 'fruit-punch' | 'grape'

const WRAPPERS: Record<Flavor, string> = {
  classic: '/wrappers/classic.png',
  'blue-razz': '/wrappers/blue-razz.png',
  'fruit-punch': '/wrappers/fruit-punch.png',
  grape: '/wrappers/grape.png',
}

const MODEL_URL = '/neon-bolt-can.glb'

// ---- tune these ------------------------------------------------------------
const CAN_VIEWPORT_HEIGHT = 0.78 // can height as a fraction of the viewport height (clears the nav)
const FLOOR_MARGIN = 0.06 // floor line distance from the bottom (fraction). Keep in sync with .hero-floor in CSS
const CAM_DIST = 8
const CAM_FOV = 30 // long-ish lens = flatter, more product-shot look
const FRONT_YAW = 0 // radians. Rotate the can so the label front faces the camera

// Label texture orientation. Dev keys: M = mirror, F = flipY, R = rotate 90deg (see console)
type LabelCfg = { flipY: boolean; mirrorX: boolean; rotation: number }
// flipY is false for GLB textures (glTF UVs run top-down). Confirmed with the dev keys.
const LABEL: LabelCfg = { flipY: false, mirrorX: false, rotation: 0 }
// ----------------------------------------------------------------------------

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

function Can({ flavor }: { flavor: Flavor }) {
  const { scene } = useGLTF(MODEL_URL)
  const tex = useTexture(WRAPPERS[flavor])

  const introRef = useRef<THREE.Group>(null!)
  const tiltRef = useRef<THREE.Group>(null!)
  const spinRef = useRef<THREE.Group>(null!)
  const floatRef = useRef<THREE.Group>(null!)
  const reduceMotion = useRef(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const mouse = useRef({ x: 0, y: 0 })
  const labelCfg = useRef<LabelCfg>({ ...LABEL })

  // World units visible at the can's depth, derived from camera distance + fov
  const VH = 2 * CAM_DIST * Math.tan(THREE.MathUtils.degToRad(CAM_FOV / 2))
  const targetH = VH * CAN_VIEWPORT_HEIGHT
  const floorY = -VH / 2 + VH * FLOOR_MARGIN
  const centerY = floorY + targetH / 2

  // Size + center the model from its bounding box (the old code never did this)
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

  // Materials. Names matter: the effect below can run twice (StrictMode)
  const { labelMat, bodyMat } = useMemo(() => {
    const labelMat = new THREE.MeshPhysicalMaterial({
      name: 'Label_final',
      metalness: 0.15,
      roughness: 0.4,
      clearcoat: 1,
      clearcoatRoughness: 0.12,
    })
    const bodyMat = new THREE.MeshStandardMaterial({
      name: 'Body_final',
      color: '#d5d9de',
      metalness: 1,
      roughness: 0.3,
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

  useLayoutEffect(() => {
    labelMat.map = tex
    labelMat.needsUpdate = true
    applyLabel(tex, labelCfg.current)
  }, [tex, labelMat])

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
      applyLabel(tex, c)
      console.log('[label] put these into LABEL at the top of the file:', { ...c })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tex])

  // Cursor tilt
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      mouse.current.x = (e.clientX / window.innerWidth) * 2 - 1
      mouse.current.y = -((e.clientY / window.innerHeight) * 2 - 1)
    }
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  useFrame((state, dt) => {
    const t = tiltRef.current
    t.rotation.y = THREE.MathUtils.damp(t.rotation.y, mouse.current.x * 0.3, 4, dt)
    t.rotation.x = THREE.MathUtils.damp(t.rotation.x, -mouse.current.y * 0.12, 4, dt)
    // slow idle float so the scene is never fully still
    if (!reduceMotion.current) {
      floatRef.current.position.y = Math.sin(state.clock.elapsedTime * 0.9) * VH * 0.006
    }
  })

  // Intro: rise from below, spin once, land
  useLayoutEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = gsap.context(() => {
      gsap.from(introRef.current.position, { y: -VH, duration: 1.4, ease: 'power3.out' })
      gsap.from(spinRef.current.rotation, { y: FRONT_YAW - Math.PI * 2, duration: 1.7, ease: 'power3.out' })
    })
    return () => ctx.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <>
      <group position-y={centerY}>
        <group ref={introRef}>
          <group ref={tiltRef}>
            <group ref={floatRef}>
              <group ref={spinRef} rotation-y={FRONT_YAW} scale={scale}>
                <primitive object={scene} />
              </group>
            </group>
          </group>
        </group>
      </group>
      <ContactShadows
        position={[0, floorY, 0]}
        opacity={0.75}
        scale={VH * 1.2}
        blur={2.5}
        far={VH * 0.5}
        resolution={512}
        color="#000000"
      />
    </>
  )
}

export function NeonBoltCan({ flavor = 'classic' }: { flavor?: Flavor }) {
  const maxDpr = Math.min(window.devicePixelRatio || 1, 2)
  const [dpr, setDpr] = useState(maxDpr)

  return (
    <Canvas
      dpr={dpr}
      style={{ position: 'absolute', inset: 0, zIndex: 2, pointerEvents: 'none' }}
      camera={{ position: [0, 0, CAM_DIST], fov: CAM_FOV, near: 0.1, far: 100 }}
      gl={{ alpha: true, antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping }}
      onCreated={({ gl }) => {
        gl.toneMappingExposure = 1.0
      }}
    >
      {/* drops pixel ratio to 1 when fps falls under ~50, restores it when it recovers */}
      <PerformanceMonitor onDecline={() => setDpr(1)} onIncline={() => setDpr(maxDpr)} />

      <Suspense fallback={null}>
        {/* Studio environment. Vertical strips give the tall highlight lines a can needs */}
        <Environment resolution={256}>
          <Lightformer form="rect" intensity={2} position={[0, 6, 2]} scale={[12, 3, 1]} />
          <Lightformer form="rect" intensity={2.5} position={[-6, 0, 1]} scale={[3, 12, 1]} />
          <Lightformer form="rect" intensity={2.5} position={[6, 0, 1]} scale={[3, 12, 1]} />
          <Lightformer form="rect" intensity={1.2} position={[0, 0, 8]} scale={[8, 5, 1]} />
          <Lightformer form="rect" intensity={2.5} color="#C8F860" position={[0, 1, -7]} scale={[10, 5, 1]} />
        </Environment>
        <Can flavor={flavor} />
      </Suspense>
    </Canvas>
  )
}

useGLTF.preload(MODEL_URL)