import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import {
  REDUCED_MOTION,
  frame,
  useQuality,
  useSceneValue,
} from '../three/sceneStore'
import { samplePortraitPoints, type PortraitPoints } from '../utils/portraitPoints'

/**
 * Intro portrait — a point-cloud "particle portrait" drawn in a dedicated
 * small WebGL canvas located exactly over the portrait slot in the glass card.
 *
 * Why a dedicated small canvas instead of rendering into the main scene?
 * The glass card uses `backdrop-filter: blur(24px)`. Anything drawn in the
 * full-screen canvas behind the card would be blurred by the card itself, so
 * particles there would read as a smudge — and mapping DOM pixels into the
 * main camera adds projection/parallax coupling for no benefit. A dedicated
 * transparent canvas sits above the glass (inside the card), aligns with the
 * slot by construction, stays crisp, and is cheap to tear down.
 *
 * Behaviour:
 *   - `profile.photo` is sampled offscreen into ~30,000 luminance-weighted
 *     points (see utils/portraitPoints.ts), keeping the photo's pixel colours
 *     (teal rim light included).
 *   - Hovering the slot scatters points around the pointer with a curl-noise
 *     field; leaving reforms them with an underdamped spring.
 *   - Leaving the intro tab (frame.tab ≠ 0) disperses them toward the screen
 *     centre (where the background network/dust lives) and fades them out;
 *     returning mounts the canvas scattered and reforms.
 *   - Fallbacks: prefers-reduced-motion, quality === 'low', or an image/ctx
 *     error all render the plain <img> (the existing frame + teal glow stay).
 */

const CANVAS_SCALE = 2.2 // the particle canvas is 2.2× the slot so points can scatter outward

const POINT_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSeed;
  uniform float uSlot;
  uniform float uScatter;
  uniform float uTime;
  uniform vec2 uPointer;
  uniform vec2 uDrift;
  uniform float uDpr;
  uniform float uSize;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 home = position.xy * uSlot;
    float t = uTime * 0.55 + aSeed * 6.2831;

    // curl-like flow field, spatially coherent so the face dissolves smoothly
    vec2 curl = vec2(
      sin(home.y * 0.035 + t * 1.3) + 0.6 * sin(home.x * 0.02 - t),
      cos(home.x * 0.031 - t * 1.1) + 0.6 * cos(home.y * 0.024 + t)
    );

    // repulsion from the pointer — the scatter centre follows the cursor
    vec2 fromPtr = home - uPointer;
    float prox = exp(-length(fromPtr) / (uSlot * 0.42));
    vec2 push = normalize(fromPtr + vec2(0.0001)) * prox;

    float s = uScatter;
    vec2 offset = push * s * uSlot * 0.42
                + curl * s * uSlot * 0.16
                + uDrift * s * s;
    vec2 p = home + offset;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
    gl_PointSize = uSize * uDpr * (1.0 + 0.4 * s);

    vColor = aColor;
    // fade out only during the full tab-exit dispersion (hover scatter peaks ~0.55)
    vAlpha = 0.95 * (1.0 - smoothstep(0.7, 1.0, s));
  }
`

const POINT_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.12, d);
    gl_FragColor = vec4(vColor, vAlpha * soft);
  }
`

interface PointerInput {
  hover: boolean
  x: number
  y: number
}

function PortraitScene({
  points,
  input,
  slotRef,
}: {
  points: PortraitPoints
  input: React.MutableRefObject<PointerInput>
  slotRef: React.RefObject<HTMLDivElement>
}) {
  const size = useThree((s) => s.size)
  const gl = useThree((s) => s.gl)
  const matRef = useRef<THREE.ShaderMaterial>(null)

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(points.positions, 3))
    g.setAttribute('aColor', new THREE.BufferAttribute(points.colors, 3))
    const seeds = new Float32Array(points.count)
    for (let i = 0; i < points.count; i++) {
      // deterministic per-point phase offset (golden-ratio sequence)
      seeds[i] = (i * 0.6180339887) % 1
    }
    g.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
    return g
  }, [points])

  useEffect(() => () => geometry.dispose(), [geometry])

  const uniforms = useMemo(
    () => ({
      uSlot: { value: 160 },
      uScatter: { value: 1 },
      uTime: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uDrift: { value: new THREE.Vector2(0, 0) },
      uDpr: { value: 1 },
      uSize: { value: 1.4 },
    }),
    [],
  )

  // Starts fully scattered so the first mount (and every return) reforms with
  // a springy ease.
  const spring = useRef({ value: 1, vel: 0 })
  const pointer = useRef(new THREE.Vector2(0, 0))
  const drift = useRef(new THREE.Vector2(0, 0))

  useFrame((state, delta) => {
    const m = matRef.current
    if (!m) return
    const s0 = state.clock.elapsedTime
    const dt = Math.min(0.05, delta)

    // Under-damped spring: hover scatter is gentle, tab-exit dispersion is full.
    const tabNow = frame.tab
    const target = tabNow !== 0 ? 1 : input.current.hover ? 0.55 : 0
    const sp = spring.current
    const K = 120
    const D = 13
    sp.vel += (target - sp.value) * K * dt
    sp.vel -= sp.vel * D * dt
    sp.value += sp.vel * dt
    if (sp.value > 1.12) {
      sp.value = 1.12
      sp.vel = 0
    }
    if (sp.value < -0.08) {
      sp.value = -0.08
      sp.vel *= -0.35 // tiny springy bounce as the face reforms
    }
    const scatter = Math.max(0, Math.min(1, sp.value))

    const slotPx = size.width / CANVAS_SCALE
    const pTargetX = input.current.hover ? input.current.x : pointer.current.x
    const pTargetY = input.current.hover ? input.current.y : pointer.current.y
    const pk = Math.min(1, dt * 12)
    pointer.current.x += (pTargetX - pointer.current.x) * pk
    pointer.current.y += (pTargetY - pointer.current.y) * pk

    // drift direction: away from the slot toward the viewport centre (where the
    // background network and dust sit behind the card)
    if (slotRef.current) {
      const rect = slotRef.current.getBoundingClientRect()
      const dx = window.innerWidth / 2 - (rect.left + rect.width / 2)
      const dy = window.innerHeight / 2 - (rect.top + rect.height / 2)
      const len = Math.hypot(dx, dy) || 1
      const dk = Math.min(1, dt * 4)
      drift.current.x += (dx / len - drift.current.x) * dk
      drift.current.y += (-dy / len - drift.current.y) * dk
    }

    uniforms.uTime.value = s0
    uniforms.uSlot.value = slotPx
    uniforms.uScatter.value = scatter
    uniforms.uPointer.value.copy(pointer.current)
    uniforms.uDrift.value.set(
      drift.current.x * slotPx * 1.3,
      drift.current.y * slotPx * 1.3,
    )
    uniforms.uDpr.value = gl.getPixelRatio()

    m.uniforms.uTime.value = uniforms.uTime.value
    m.uniforms.uSlot.value = uniforms.uSlot.value
    m.uniforms.uScatter.value = uniforms.uScatter.value
    m.uniforms.uPointer.value.copy(uniforms.uPointer.value)
    m.uniforms.uDrift.value.copy(uniforms.uDrift.value)
    m.uniforms.uDpr.value = uniforms.uDpr.value
  })

  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={POINT_VERT}
        fragmentShader={POINT_FRAG}
        transparent
        depthWrite={false}
        depthTest={false}
      />
    </points>
  )
}

export default function ParticlePortrait({
  photo,
  alt,
}: {
  photo: string
  alt: string
}) {
  const quality = useQuality()
  const tab = useSceneValue(() => frame.tab)
  const slotRef = useRef<HTMLDivElement>(null)
  const input = useRef<PointerInput>({ hover: false, x: 0, y: 0 })
  const [points, setPoints] = useState<PortraitPoints | null>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)

  const particlesAllowed = !REDUCED_MOTION && quality.tier !== 'low' && !failed
  const showParticles = particlesAllowed && points !== null

  // Sample the photo whenever its URL changes (the store's profile.photo is
  // the single source of truth — a new photo re-samples, never a cached one).
  useEffect(() => {
    if (!particlesAllowed) {
      setPoints(null)
      setReady(false)
      return
    }
    let cancelled = false
    setReady(false)
    setFailed(false)
    setPoints(null)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (cancelled) return
      try {
        const sampled = samplePortraitPoints(img, 30_000)
        if (!sampled.count) {
          setFailed(true)
          return
        }
        setPoints(sampled)
        setReady(true)
      } catch {
        setFailed(true)
      }
    }
    img.onerror = () => {
      if (!cancelled) setFailed(true)
    }
    img.src = photo
    return () => {
      cancelled = true
    }
  }, [photo, particlesAllowed])

  // Dev-only handle for verification.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    ;(window as unknown as Record<string, unknown>).__portrait = {
      mode: showParticles ? (ready ? 'particles' : 'loading') : 'image',
      count: points?.count ?? 0,
      ready,
      failed,
      quality: quality.tier,
      tab,
    }
  }, [showParticles, ready, points, failed, quality.tier, tab])

  const onPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return
    const r = slotRef.current?.getBoundingClientRect()
    if (!r) return
    input.current.hover = true
    input.current.x = e.clientX - r.left - r.width / 2
    input.current.y = -(e.clientY - r.top - r.height / 2)
  }
  const onLeave = () => {
    input.current.hover = false
  }

  return (
    <div
      ref={slotRef}
      data-portrait-mode={showParticles ? (ready ? 'particles' : 'loading') : 'image'}
      data-points={points?.count ?? 0}
      onPointerEnter={showParticles ? onPointer : undefined}
      onPointerMove={showParticles ? onPointer : undefined}
      onPointerLeave={showParticles ? onLeave : undefined}
      className="relative h-36 w-36 select-none sm:h-44 sm:w-44"
    >
      {/* The plain image stays underneath — fallback, and avoids a flash while
          the point cloud samples; fades out once particles are on screen. */}
      <img
        src={photo}
        alt={alt}
        draggable={false}
        className={`absolute inset-0 h-full w-full rounded-xl object-cover object-top transition-opacity duration-500 ${
          showParticles && ready ? 'opacity-0' : 'opacity-100'
        }`}
      />

      {showParticles && points && (
        <div
          data-portrait="particles"
          className="pointer-events-none absolute left-1/2 top-1/2 h-[220%] w-[220%] -translate-x-1/2 -translate-y-1/2"
        >
          <Canvas
            orthographic
            dpr={[1, 1.5]}
            frameloop="always"
            gl={{
              alpha: true,
              antialias: false,
              depth: false,
              stencil: false,
              powerPreference: 'low-power',
              premultipliedAlpha: false,
            }}
            camera={{ position: [0, 0, 1], zoom: 1 }}
            style={{ pointerEvents: 'none', background: 'transparent' }}
          >
            <PortraitScene points={points} input={input} slotRef={slotRef} />
          </Canvas>
        </div>
      )}
    </div>
  )
}
