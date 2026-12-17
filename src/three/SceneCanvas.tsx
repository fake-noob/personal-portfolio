import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Environment, Lightformer, OrbitControls } from '@react-three/drei'
import {
  Bloom,
  ChromaticAberration,
  DepthOfField,
  EffectComposer,
  Vignette,
} from '@react-three/postprocessing'
import * as THREE from 'three'
import { frame, fx, selectProject, setGraphHighlight, setTab, useSceneValue, useQuality, qualityDebug, sampleFrameTime, type QualityTier } from './sceneStore'
import { getNetworkGraph, useNetworkGraph } from './networkData'
import { tabDim } from './CameraRig'
import FluidBackground from './FluidBackground'
import CameraRig from './CameraRig'
import NeuralNetwork from './NeuralNetwork'

/**
 * One fixed full-screen canvas behind the tab system. DOM glass overlays sit
 * on top; the tab state drives camera pose, blur and interactivity.
 */

function Lights() {
  const ambient = useRef<THREE.AmbientLight>(null)
  const key = useRef<THREE.DirectionalLight>(null)
  const fill = useRef<THREE.PointLight>(null)

  useFrame((state, delta) => {
    const k = Math.min(1, delta * 4)
    // damp the global lights-out factor toward the active tab's target
    const want = tabDim(frame.tab)
    frame.certDim += (want - frame.certDim) * k

    const dim = frame.certDim
    // Tab 1 = interrogation room: the fill lights drop so the swinging
    // ceiling bulb above carries the scene (and throws moving shadows).
    const moody = frame.tab === 1 ? 0.42 : 1
    if (ambient.current) {
      const v = (1.0 - dim * 0.94) * moody
      ambient.current.intensity += (v - ambient.current.intensity) * k
    }
    if (key.current) {
      const v = (1.7 - dim * 1.6) * moody
      key.current.intensity += (v - key.current.intensity) * k
    }
    if (fill.current) {
      const v = 16 * (1 - dim) * moody
      fill.current.intensity += (v - fill.current.intensity) * k
    }
  })

  return (
    <>
      <ambientLight ref={ambient} intensity={1.0} color="#ffd9a8" />
      <directionalLight ref={key} position={[6, 9, 12]} intensity={1.7} color="#ffe3c0" />
      <pointLight ref={fill} position={[0, 1, 6]} intensity={16} distance={34} decay={2} color="#d9a15b" />
      <pointLight position={[-8, -2, 4]} intensity={9} distance={30} decay={2} color="#a4492f" />
      {/* the swinging interrogation bulb lives in NeuralNetwork's rig */}
    </>
  )
}

/**
 * Post-processing per tab: the intro and deep-dive blur the network behind
 * the glass (depth of field); the network tab renders it sharp with bloom so
 * the reverse-traversal glow reads.
 *
 * Quality tiers (sceneStore):
 *   high — full pipeline + DOF + chromatic aberration + shadows
 *   mid  — DOF off, shadows off, dpr capped at 1.25
 *   low  — also no chromatic aberration
 */
function Effects() {
  const tab = useSceneValue(() => frame.tab)
  const selected = useSceneValue(() => frame.selectedId !== null)
  const quality = useQuality()
  const tier: QualityTier = quality.tier
  const focused = selected && tab === 1
  // Everything except the network tab shows the miniature network, blurred.
  // Hovering a project / stepping an experience sharpens the subgraph it
  // lights, so the background mini-network responds to the foreground UI.
  const blurred = tab !== 1 && !(selected && (tab === 2 || tab === 3))
  const baseBloom = blurred ? 0.5 : 0.72
  const canDof = tier === 'high'
  const canCa = tier !== 'low'

  // Tab-change pulse: a very brief exposure dip (bloom down, then back up)
  // during the shutter open. Chromatic aberration stays near zero (the effect
  // remains for the low-tier-off logic, just weaker).
  const bloomRef = useRef<{ intensity: number } | null>(null)
  const caRef = useRef<{ offset: THREE.Vector2 } | null>(null)
  const caOffset = useMemo(() => new THREE.Vector2(0, 0), [])

  useFrame(() => {
    const k = fx.kick * fx.kick
    const x = k * 0.0006
    const y = k * 0.0004
    caOffset.set(x, y)
    if (caRef.current?.offset) caRef.current.offset.set(x, y)
    // kick 1 → 0: dip rises then falls (one brief exposure dip)
    const dip = Math.sin(Math.min(1, Math.max(0, 1 - fx.kick)) * Math.PI)
    if (bloomRef.current) bloomRef.current.intensity = baseBloom * (1 - 0.55 * dip)
  })

  const pipeline = focused ? 'focused' : blurred ? 'blurred' : 'sharp'
  const key = `${pipeline}-${tier}`

  // Build the pass list imperatively: EffectComposer's children typing rejects
  // false/null, and each effect must be a direct child.
  const passes: JSX.Element[] = []
  if (canDof) {
    passes.push(
      blurred ? (
        <DepthOfField key="dof" focusDistance={0.008} focalLength={0.12} bokehScale={6} height={400} />
      ) : (
        <DepthOfField key="dof" focusDistance={0.024} focalLength={0.05} bokehScale={5.5} height={320} />
      ),
    )
  }
  if (canCa) {
    passes.push(
      <ChromaticAberration
        key="ca"
        ref={caRef as never}
        offset={caOffset}
        radialModulation
        modulationOffset={0.3}
      />,
    )
  }
  passes.push(
    <Bloom
      key="bloom"
      ref={bloomRef as never}
      mipmapBlur
      intensity={baseBloom}
      luminanceThreshold={blurred ? 0.64 : 0.6}
      luminanceSmoothing={0.15}
    />,
    <Vignette key="vignette" eskil={false} offset={0.18} darkness={0.62} />,
  )

  return (
    <EffectComposer key={key} multisampling={0}>
      {passes}
    </EffectComposer>
  )
}

/**
 * Adaptive-quality monitor + renderer shadow switch. Runs inside the canvas
 * so it measures the real frame cadence; steps down one tier when the rolling
 * 60-frame average exceeds 22 ms (see sceneStore.sampleFrameTime).
 */
function QualityMonitor() {
  const gl = useThree((s) => s.gl)
  const quality = useQuality()
  const tier = quality.tier
  useFrame((_, delta) => {
    sampleFrameTime(delta)
  })
  useEffect(() => {
    gl.shadowMap.enabled = tier === 'high'
    gl.shadowMap.needsUpdate = true
  }, [gl, tier])
  return null
}

/** Dev-only handles so the scene can be inspected from the console/tests. */
function DebugBridge() {
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const graph = useNetworkGraph()
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as Record<string, unknown>
    w.__scene = scene
    w.__camera = camera
    w.__gl = gl
    w.__frame = frame
    w.__nodes = graph.nodeById
    w.__graph = graph
    w.__THREE = THREE
    w.__setTab = setTab
    w.__select = selectProject
    w.__setHighlight = setGraphHighlight
    w.__quality = qualityDebug
  }, [scene, camera, gl, graph])
  return null
}

export default function SceneCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tab = useSceneValue(() => frame.tab)
  const quality = useQuality()
  const tier = quality.tier
  // dpr cap per tier: mid 1.25, low 1
  const dpr: [number, number] | number = tier === 'low' ? 1 : tier === 'mid' ? [1, 1.25] : [1, 1.75]

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const x = (e.clientX / window.innerWidth) * 2 - 1
      const y = -((e.clientY / window.innerHeight) * 2 - 1)
      frame.mouse.x = x < -1 ? -1 : x > 1 ? 1 : x
      frame.mouse.y = y < -1 ? -1 : y > 1 ? 1 : y
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  /**
   * Free-look hand-off (network tab only): a real click-drag on the canvas
   * (>6px) flags the gesture as an orbit, standing the CameraRig down and
   * handing the camera to OrbitControls until a tab/selection change.
   */
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    let down = false
    let sx = 0
    let sy = 0
    const onDown = (e: PointerEvent) => {
      down = true
      sx = e.clientX
      sy = e.clientY
    }
    const onMove = (e: PointerEvent) => {
      if (!down || frame.orbitActive || frame.tab !== 1) return
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 6) {
        // Dragging orbits. A focused experience head releases its lock, but a
        // selected project keeps its traversal lit so the user can revolve
        // around the highlighted graph freely.
        const sel = frame.selectedId
          ? getNetworkGraph().nodeById.get(frame.selectedId)
          : null
        if (sel && sel.col === 2) selectProject(null)
        frame.orbitActive = 1
      }
    }
    const onUp = () => {
      down = false
    }
    el.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [])

  return (
    <div className="fixed inset-0 z-0">
      <Canvas
        ref={canvasRef}
        dpr={dpr}
        shadows={tier === 'high' ? 'percentage' : false}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        camera={{ position: [0, 0.5, 30], fov: 50, near: 0.1, far: 160 }}
        onPointerMissed={() => {
          if (frame.tab === 1) selectProject(null)
        }}
      >
        <OrbitControls
          makeDefault
          enabled={tab === 1}
          enablePan={false}
          enableZoom={false}
          enableDamping
          dampingFactor={0.06}
          rotateSpeed={0.6}
          minPolarAngle={0.15}
          maxPolarAngle={Math.PI - 0.15}
        />
        <color attach="background" args={['#0b0907']} />
        <Suspense fallback={null}>
          <FluidBackground />
          <Lights />
          <CameraRig />
          <NeuralNetwork />
          <Environment resolution={128} frames={1}>
            <Lightformer intensity={1.0} position={[0, 4, -6]} scale={[10, 4, 1]} color="#ffd9a8" />
            <Lightformer
              intensity={0.7}
              position={[-5, 0, 2]}
              rotation-y={Math.PI / 2}
              scale={[8, 5, 1]}
              color="#a4492f"
            />
            <Lightformer
              intensity={0.6}
              position={[5, -2, 2]}
              rotation-y={-Math.PI / 2}
              scale={[8, 5, 1]}
              color="#5f8f84"
            />
          </Environment>
        </Suspense>
        <Effects />
        <QualityMonitor />
        <DebugBridge />
      </Canvas>
    </div>
  )
}
