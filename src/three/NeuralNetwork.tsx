import { useEffect, useMemo, useRef, useState } from 'react'
import { Html } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import gsap from 'gsap'
import * as THREE from 'three'
import {
  dustPositions,
  hoverTraversal,
  traverse,
  useNetworkGraph,
  type NetworkGraph,
  type NetworkNodeDef,
  type Traversal,
} from './networkData'
import {
  frame,
  graphHighlight,
  ramp,
  REDUCED_MOTION,
  selectProject,
  setGraphHighlight,
  useSceneValue,
  useQuality,
} from './sceneStore'
import { getWires } from './wires'

const DOWN = new THREE.Vector3(0, -1, 0)
const _nodeWorld = new THREE.Vector3()

/* ------------------------------------------------------------------ */
/* Soft radial glow sprite texture (white → transparent)               */
/* ------------------------------------------------------------------ */

let glowTexture: THREE.Texture | null = null
function getGlowTexture(): THREE.Texture {
  if (glowTexture) return glowTexture
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.18, 'rgba(255,255,255,0.62)')
  g.addColorStop(0.48, 'rgba(255,255,255,0.16)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.needsUpdate = true
  glowTexture = tex
  return tex
}

/* ------------------------------------------------------------------ */
/* One node — a point of light: bright core + soft sprite halo          */
/* Projects and roles are "suns" with a slow corona.                    */
/* ------------------------------------------------------------------ */

function Node({
  def,
  lit,
  active,
  shadows,
  onHover,
}: {
  def: NetworkNodeDef
  lit: boolean | null
  active: boolean
  shadows: boolean
  onHover: (id: string | null) => void
}) {
  const group = useRef<THREE.Group>(null)
  const coreMat = useRef<THREE.MeshBasicMaterial>(null)
  const haloMat = useRef<THREE.SpriteMaterial>(null)
  const coronaMat = useRef<THREE.SpriteMaterial>(null)
  const haloRef = useRef<THREE.Sprite>(null)
  const coronaRef = useRef<THREE.Sprite>(null)
  const [hovered, setHovered] = useState(false)
  const scaleRef = useRef(1)
  const seed = useMemo(() => (def.id.charCodeAt(0) + def.id.length) % 7, [def.id])

  const glow = useMemo(getGlowTexture, [])
  const baseColor = useMemo(() => new THREE.Color(def.color), [def.color])
  const isSun = def.output
  const coreRadius = def.radius * (isSun ? 0.85 : 1)
  const haloSize = def.radius * (isSun ? 8.5 : 6.2)
  const coronaSize = def.radius * 15

  // Only output-kind nodes are clickable; only in the network tab.
  const interactive = def.output
  // Labels belong to the network tab only — elsewhere HTML chips would float
  // above the glass cards that sit over the background miniature. Only lit
  // output heads get a persistent chip; every other node names itself on hover.
  const labelled = lit === true && active && def.output
  const showHover = hovered && active

  useEffect(() => {
    if (!active) {
      setHovered(false)
      return
    }
    return () => {
      // leaving/hiding the node clears the hover reveal
      onHover(null)
    }
  }, [active, onHover])

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime
    const g = group.current
    const m = coreMat.current
    const hm = haloMat.current
    if (!g || !m || !hm) return
    const k = Math.min(1, delta * 4)

    // Boot sequence: the constellation comes online layer by layer.
    const bootRamp =
      frame.boot >= 1 ? 1 : ramp(frame.boot, def.col * 0.18, def.col * 0.18 + 0.4)

    // reverse-traversal / highlight: lit nodes stay bright, the rest drop to 0.1
    const wantOpacity = (lit === null ? 0.95 : lit ? 1 : 0.1) * bootRamp
    m.opacity += (wantOpacity - m.opacity) * k

    // The pointer is a living light on the network tab: points near it swell
    // and burn a little brighter (dimmed, non-related nodes stay dim).
    let near = 0
    if (active && frame.tab === 1 && frame.cursorStrength > 0.01) {
      g.getWorldPosition(_nodeWorld)
      const d = _nodeWorld.distanceTo(frame.cursorWorld)
      near = Math.max(0, 1 - d / 4.8) * frame.cursorStrength
    }
    const react = lit === false ? 0 : near

    // Point-of-light brightness: flat basic material, pushed past 1 so warm
    // colours bloom without a glossy sphere highlight.
    const brightness =
      ((lit === true ? 2.55 : lit === false ? 0.14 : isSun ? 1.5 : 1.05) + react * 1.15) *
      (0.35 + 0.65 * bootRamp)
    m.color.copy(baseColor).multiplyScalar(brightness)

    // Soft halo sprite
    const wantHalo =
      ((lit === true ? 0.8 : lit === false ? 0.02 : hovered ? 0.55 : isSun ? 0.5 : 0.3) +
        react * 0.28) *
      bootRamp
    hm.opacity += (wantHalo - hm.opacity) * k

    // Slow corona for the suns (projects + roles)
    if (coronaMat.current && coronaRef.current) {
      const pulse = REDUCED_MOTION ? 1 : 0.85 + 0.15 * Math.sin(t * 0.55 + seed)
      const wantCorona =
        (isSun ? (lit === false ? 0.04 : 0.26) * pulse : 0) * bootRamp + react * 0.12
      coronaMat.current.opacity += (wantCorona - coronaMat.current.opacity) * k
      const breathe = REDUCED_MOTION ? 1 : 1 + 0.07 * Math.sin(t * 0.4 + seed)
      const cs = coronaSize * breathe
      coronaRef.current.scale.set(cs, cs, 1)
    }
    if (haloRef.current) {
      const breathe = REDUCED_MOTION ? 1 : 1 + 0.05 * Math.sin(t * 0.9 + seed)
      const hs = haloSize * breathe
      haloRef.current.scale.set(hs, hs, 1)
    }

    const pulse = REDUCED_MOTION ? 1 : 1 + Math.sin(t * 1.6 + seed) * 0.06
    // Skills + output heads swell while the user revolves the network.
    const swell = (def.output || def.col === 0) && frame.orbitActive ? 2.1 : 1
    const wantScale =
      (lit === true ? 1.45 : hovered ? 1.22 : 1) * pulse * swell * (1 + react * 0.6)
    scaleRef.current += (wantScale - scaleRef.current) * Math.min(1, delta * 6)
    g.scale.setScalar(scaleRef.current)
  })

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (frame.tab !== 1) return
    if (e.delta > 6) return // ignore the click that ends an orbit drag
    if (!interactive) return
    selectProject(frame.selectedId === def.id ? null : def.id)
  }

  const onOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    if (!active) return
    setHovered(true)
    onHover(def.id)
    if (interactive) document.body.style.cursor = 'pointer'
  }
  const onOut = () => {
    setHovered(false)
    onHover(null)
    document.body.style.cursor = ''
  }
  useEffect(() => () => void (document.body.style.cursor = ''), [])

  return (
    <group
      ref={group}
      position={def.pos}
      onClick={onClick}
      onPointerOver={onOver}
      onPointerOut={onOut}
    >
      {/* emissive core — a flat point of light, not a glossy sphere */}
      <mesh castShadow={shadows} receiveShadow={shadows}>
        <sphereGeometry args={[coreRadius, 12, 12]} />
        <meshBasicMaterial
          ref={coreMat}
          color={def.color}
          transparent
          opacity={0.95}
          toneMapped={false}
        />
      </mesh>

      {/* soft sprite halo */}
      <sprite ref={haloRef} scale={[haloSize, haloSize, 1]} raycast={() => null}>
        <spriteMaterial
          ref={haloMat}
          map={glow}
          color={def.color}
          transparent
          opacity={0.3}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </sprite>

      {/* projects and roles are larger suns with a slow corona */}
      {isSun && (
        <sprite ref={coronaRef} scale={[coronaSize, coronaSize, 1]} raycast={() => null}>
          <spriteMaterial
            ref={coronaMat}
            map={glow}
            color={def.color}
            transparent
            opacity={0.2}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </sprite>
      )}

      {/* generous invisible hit target (raycastable, renders nothing) */}
      <mesh>
        <sphereGeometry args={[def.output ? 0.55 : 0.24, 8, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>

      {labelled && (
        <Html
          position={[0, def.radius * 1.6 + 0.22, 0]}
          center
          zIndexRange={[24, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div className="whitespace-nowrap rounded-full border border-amber/30 bg-bg/80 px-2 py-0.5 font-mono text-[9px] leading-tight tracking-wide text-bone/85 backdrop-blur-sm">
            {def.id}
          </div>
        </Html>
      )}

      {showHover && (
        <Html
          position={[0, def.radius + (labelled ? 1.05 : 0.72), 0]}
          center
          zIndexRange={[30, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div className="whitespace-nowrap rounded-full border border-amber/45 bg-bg/90 px-2.5 py-1 font-mono text-[10px] tracking-wide text-bone backdrop-blur-md">
            {def.id}
            {def.output && (
              <span className="ml-1.5 text-[9px] uppercase tracking-[0.2em] text-amber/70">
                · trace
              </span>
            )}
          </div>
        </Html>
      )}
    </group>
  )
}

/* ------------------------------------------------------------------ */
/* Wires — one merged tube mesh; hidden unless lit or under a comet    */
/* ------------------------------------------------------------------ */

/**
 * Edge state texture layout (RGBA8, width = edgeCount, height 1):
 *   R = lit (0 / 1)          from the current traversal / hover reveal
 *   G = hop depth / 8        delays comets by depth × 0.26 (backprop order)
 * Rebuilt only when the reveal changes — never per frame.
 */
function buildEdgeStateTexture(
  graph: NetworkGraph,
  traversal: Traversal | null,
): THREE.DataTexture {
  const n = Math.max(1, graph.edges.length)
  const data = new Uint8Array(n * 4)
  for (let i = 0; i < graph.edges.length; i++) {
    const lit = traversal?.edges.has(i) ? 1 : 0
    const depth = traversal ? (traversal.depth.get(graph.edges[i].from) ?? 0) : 0
    data[i * 4] = lit * 255
    data[i * 4 + 1] = Math.round((Math.min(8, depth) / 8) * 255)
    data[i * 4 + 2] = 0
    data[i * 4 + 3] = 255
  }
  const tex = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.UnsignedByteType)
  tex.minFilter = THREE.NearestFilter
  tex.magFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.needsUpdate = true
  return tex
}

const WIRE_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aT;
  attribute float aEdge;
  attribute float aStart;
  uniform sampler2D uEdgeState;
  uniform float uEdgeCount;
  uniform float uBoot;
  varying vec3 vColor;
  varying float vT;
  varying float vLit;
  varying float vDepth;
  varying float vEdge;
  varying float vReveal;
  void main() {
    vColor = aColor;
    vT = aT;
    vEdge = aEdge;
    vec2 state = texture2D(
      uEdgeState,
      vec2((aEdge + 0.5) / max(uEdgeCount, 1.0), 0.5)
    ).rg;
    vLit = state.r;
    vDepth = state.g * 8.0;
    // wires draw in during the boot sequence (kind-order stagger)
    vReveal = smoothstep(aStart, aStart + 0.35, uBoot);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const WIRE_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uActive;
  varying vec3 vColor;
  varying float vT;
  varying float vLit;
  varying float vDepth;
  varying float vEdge;
  varying float vReveal;
  void main() {
    // Comet head position along the edge (0 = output head, 1 = prerequisite).
    // Hop depth delays later edges so the pulse cascades outward from the
    // clicked head into its prerequisites.
    float speed = mix(0.085, 0.55, vLit);
    float head = fract(
      uTime * speed - vDepth * 0.26 + fract(vEdge * 0.6180339) * 0.18
    );
    float d = fract(head - vT);
    float comet = pow(max(0.0, 1.0 - d / 0.32), 2.0);

    // Idle: edges are hidden. Only a low-density slow ambient comet traces a
    // faint line under its own head.
    float sel = step(0.90, fract(sin(vEdge * 12.9898) * 43758.5453));
    float ambHead = fract(uTime * 0.085 + fract(vEdge * 0.371));
    float ad = fract(ambHead - vT);
    float ambComet = pow(max(0.0, 1.0 - ad / 0.28), 2.0) * sel;

    vec3 col = vec3(0.0);
    col += vColor * ambComet * 0.46 * mix(1.0, 0.35, uActive);

    // Hover / selection / highlight reveals that subgraph's wires fully.
    vec3 litCol = vColor * 2.45;
    litCol += vColor * comet * 3.2;
    col = mix(col, litCol, vLit);

    gl_FragColor = vec4(col * vReveal, 0.95);
  }
`

function EdgeField({
  graph,
  traversal,
}: {
  graph: NetworkGraph
  traversal: Traversal | null
}) {
  const wires = useMemo(() => getWires(graph), [graph])
  const matRef = useRef<THREE.ShaderMaterial>(null)

  // Per-edge state texture — a fresh one only when the reveal changes.
  const edgeState = useMemo(
    () => buildEdgeStateTexture(graph, traversal),
    [graph, traversal],
  )
  useEffect(() => () => edgeState.dispose(), [edgeState])

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBoot: { value: 1 },
      uActive: { value: 0 },
      uEdgeCount: { value: graph.edges.length },
      uEdgeState: { value: edgeState },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  useEffect(() => {
    const m = matRef.current
    if (!m) return
    m.uniforms.uEdgeState.value = edgeState
    m.uniforms.uEdgeCount.value = graph.edges.length
  }, [edgeState, graph])

  useFrame((state, delta) => {
    const m = matRef.current
    if (!m) return
    m.uniforms.uTime.value = REDUCED_MOTION ? 0 : state.clock.elapsedTime
    m.uniforms.uBoot.value = frame.boot >= 1 ? 1 : frame.boot
    const target = traversal ? 1 : 0
    m.uniforms.uActive.value += (target - m.uniforms.uActive.value) * Math.min(1, delta * 6)
  })

  return (
    <mesh geometry={wires.geometry} frustumCulled={false}>
      <shaderMaterial
        ref={matRef}
        uniforms={uniforms}
        vertexShader={WIRE_VERT}
        fragmentShader={WIRE_FRAG}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  )
}

function Dust({ count }: { count: number }) {
  const ref = useRef<THREE.Points>(null)
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3))
    return g
  }, [])

  useEffect(() => {
    geo.setDrawRange(0, Math.min(count, dustPositions.length / 3))
  }, [geo, count])

  useFrame((state) => {
    const p = ref.current
    if (!p || REDUCED_MOTION) return
    p.rotation.y = state.clock.elapsedTime * 0.012
  })

  return (
    <points ref={ref} geometry={geo} frustumCulled={false}>
      <pointsMaterial
        color="#d9a15b"
        size={0.045}
        sizeAttenuation
        transparent
        opacity={0.4}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  )
}

/* ------------------------------------------------------------------ */
/* Pointer light — the cursor becomes a light source on the network tab */
/* ------------------------------------------------------------------ */

const _cursorRay = new THREE.Vector3()
const _cursorAim = new THREE.Vector3()
const _origin = new THREE.Vector3(0, 0, 0)

function CursorLight() {
  const light = useRef<THREE.PointLight>(null)
  const controls = useThree((s) => s.controls) as
    | { target?: THREE.Vector3 }
    | null
    | undefined

  useFrame((state, delta) => {
    const l = light.current
    if (!l) return
    const k = Math.min(1, delta * 6)

    if (frame.tab !== 1 || REDUCED_MOTION) {
      l.intensity += (0 - l.intensity) * k
      frame.cursorStrength += (0 - frame.cursorStrength) * k
      return
    }

    // Follow the pointer ray into the scene, stopping just in front of
    // whatever the camera is looking at (the graph, or a focused node).
    // A fixed 1.5-unit offset in front of the target keeps the light near
    // the graph at every camera distance / viewport aspect.
    _cursorRay.set(state.pointer.x, state.pointer.y, 0.5).unproject(state.camera)
    const target = controls?.target ?? _origin
    const dist = Math.max(2.2, state.camera.position.distanceTo(target) - 1.5)
    _cursorAim
      .copy(_cursorRay)
      .sub(state.camera.position)
      .normalize()
      .multiplyScalar(dist)
      .add(state.camera.position)

    l.position.lerp(_cursorAim, Math.min(1, delta * 10))
    l.intensity += (14 - l.intensity) * k
    frame.cursorWorld.copy(l.position)
    frame.cursorStrength += (1 - frame.cursorStrength) * k
  })

  return (
    <pointLight
      ref={light}
      color="#ffcf8a"
      distance={9}
      decay={2}
      intensity={0}
      castShadow={false}
    />
  )
}

/* ------------------------------------------------------------------ */
/* Interrogation rig — swinging bulb, light cone, shadow-catching floor */
/* ------------------------------------------------------------------ */

const _dir = new THREE.Vector3()

function Interrogation({ shadows }: { shadows: boolean }) {
  const tab = useSceneValue(() => frame.tab)
  const spot = useRef<THREE.SpotLight>(null)
  const rig = useRef<THREE.Group>(null)
  const cone = useRef<THREE.Group>(null)
  const visible = tab === 1

  useFrame((state) => {
    if (!visible) return
    const t = REDUCED_MOTION ? 0 : state.clock.elapsedTime
    const x = Math.sin(t * 0.45) * 6.5
    const y = 11.5
    const z = Math.cos(t * 0.31) * 4.5 + 1

    if (rig.current) rig.current.position.set(x, y, z)
    if (spot.current) {
      spot.current.position.set(x, y, z)
      // Warm tungsten through the visitor's local day: vary intensity only
      // (0.85 .. 1.1), never shift the colour toward cool.
      const now = new Date()
      const hour = now.getHours() + now.getMinutes() / 60
      const hourFactor = 0.975 + 0.125 * Math.cos(((hour - 14) / 24) * Math.PI * 2)
      spot.current.intensity = 340 * hourFactor
    }
    if (cone.current) {
      _dir.set(-x, -y, -z).normalize()
      cone.current.quaternion.setFromUnitVectors(DOWN, _dir)
    }
  })

  // Remove the bulb rig entirely from the render list on other tabs — it is
  // also the only shadow caster that matters there.
  return (
    <group visible={visible}>
      {/* light pool + shadow catcher under the constellation */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -11.5, 0]} receiveShadow={shadows}>
        <planeGeometry args={[90, 60]} />
        <meshStandardMaterial color="#14100c" roughness={0.92} metalness={0.15} />
      </mesh>

      <spotLight
        ref={spot}
        target-position={[0, 0, 0]}
        position={[0, 11.5, 1]}
        angle={0.66}
        penumbra={0.62}
        intensity={340}
        distance={0}
        decay={1.3}
        color="#ffcf8a"
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />

      <group ref={rig}>
        {/* the bulb itself + its cord */}
        <mesh>
          <sphereGeometry args={[0.26, 14, 14]} />
          <meshBasicMaterial color="#ffe3c0" />
        </mesh>
        <mesh position={[0, 4.2, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 8, 5]} />
          <meshBasicMaterial color="#8a9aa6" transparent opacity={0.5} />
        </mesh>

        {/* visible volumetric cone, apex at the bulb, aimed at the graph */}
        <group ref={cone}>
          <mesh position={[0, -6.4, 0]} raycast={() => null}>
            <coneGeometry args={[6.9, 12.8, 28, 1, true]} />
            <meshBasicMaterial
              color="#ffcf8a"
              transparent
              opacity={0.045}
              side={THREE.DoubleSide}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </group>
      </group>
    </group>
  )
}

/* ------------------------------------------------------------------ */
/* Camera framing for a highlighted node set                           */
/* ------------------------------------------------------------------ */

function frameNodes(
  ids: string[],
  graph: NetworkGraph,
  camera: THREE.PerspectiveCamera,
): void {
  const pts: THREE.Vector3[] = []
  for (const id of ids) {
    const def = graph.nodeById.get(id)
    if (def) pts.push(def.pos)
  }
  if (!pts.length) return
  const center = new THREE.Vector3()
  for (const p of pts) center.add(p)
  center.multiplyScalar(1 / pts.length)
  let radius = 0
  for (const p of pts) radius = Math.max(radius, p.distanceTo(center))
  radius = Math.max(radius, 2.4) + 1.4
  const fovY = THREE.MathUtils.degToRad(camera.fov || 50)
  const aspect = camera.aspect || 1.7
  const fovX = 2 * Math.atan(Math.tan(fovY / 2) * aspect)
  const dist = Math.max(radius / Math.tan(fovY / 2), radius / Math.tan(fovX / 2)) * 1.3
  const dir = camera.position.clone().sub(center)
  if (dir.lengthSq() < 0.01) dir.set(0, 0, 1)
  dir.normalize()
  // A slight elevation so the lit set reads as a 3D constellation.
  dir.y = Math.max(dir.y, 0.14)
  dir.normalize()
  frame.focusTarget.copy(center)
  frame.focusCam.copy(center).addScaledVector(dir, dist)
}

/* ------------------------------------------------------------------ */
/* Network root                                                        */
/* ------------------------------------------------------------------ */

export default function NeuralNetwork() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const group = useRef<THREE.Group>(null)
  const selectedId = useSceneValue(() => frame.selectedId)
  const tab = useSceneValue(() => frame.tab)
  const highlightVersion = useSceneValue(() => graphHighlight.version)
  const quality = useQuality()
  const highTier = quality.tier === 'high'
  const lowTier = quality.tier === 'low'
  const dustCount = lowTier ? 104 : 260
  const [hoverId, setHoverId] = useState<string | null>(null)

  // Re-renders only when the store's graph structure changes (skills, courses,
  // experiences, projects, wiring) — a certification edit costs nothing.
  const graph = useNetworkGraph()

  /* Effective lit set: multi-node highlight (search / recruiter) wins over a
     single selected head. Hover only reveals wires, never dims nodes. */
  const focusTraversal: Traversal | null = useMemo(() => {
    if (graphHighlight.key) {
      return {
        nodes: new Set(graphHighlight.nodeIds),
        edges: new Set(graphHighlight.edgeIds),
        depth: new Map(),
      }
    }
    return selectedId ? traverse(selectedId, graph) : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, highlightVersion, graph])

  // Hover always reveals the hovered node's wires; the selection / highlight
  // returns when the pointer leaves.
  const hoverTr = useMemo(
    () => (hoverId ? hoverTraversal(hoverId, graph) : null),
    [hoverId, graph],
  )

  const edgeTraversal = hoverTr ?? focusTraversal

  /* A rebuild can remove the selected head (delete/skip of a project) or a
     highlighted node. Drop stale state so the camera never flies to a ghost. */
  useEffect(() => {
    if (selectedId && !graph.nodeById.has(selectedId)) selectProject(null)
    if (graphHighlight.key && graphHighlight.nodeIds.some((id) => !graph.nodeById.has(id))) {
      setGraphHighlight(null)
    }
  }, [graph, selectedId, highlightVersion])

  /* Dev-only handles for tests/console inspection. */
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as Record<string, unknown>
    w.__netGroup = group.current
    w.__graph = graph
    w.__highlight = graphHighlight
  }, [graph])

  /* Camera flight: highlight frames the whole lit set; selection keeps the
     experience full fly-in / project half-zoom behaviour. */
  useEffect(() => {
    const tween = { duration: 1.4, ease: 'power3.inOut', overwrite: 'auto' as const }
    const blendTo = (value: number) => {
      if (REDUCED_MOTION) frame.focusBlend = value
      else gsap.to(frame, { focusBlend: value, ...tween })
    }
    if (graphHighlight.key) {
      if (graphHighlight.frame) {
        frameNodes(graphHighlight.nodeIds, graph, camera)
        blendTo(1)
      }
    } else {
      const def = selectedId ? graph.nodeById.get(selectedId) : null
      if (def && frame.tab === 1) {
        const halfway = def.col === 3 // projects & deliverables output head
        const dist = halfway ? 9.5 : 5.0
        const dir = camera.position.clone().sub(def.pos).normalize()
        frame.focusCam.copy(def.pos).addScaledVector(dir, dist)
        frame.focusCam.y += 0.35
        frame.focusTarget.copy(def.pos)
        blendTo(halfway ? 0.55 : 1)
      } else {
        blendTo(0)
      }
    }
    return () => {
      gsap.killTweensOf(frame, 'focusBlend')
    }
  }, [selectedId, highlightVersion, camera, graph])

  /* Rotation choreography: intro + deep-dive auto-rotate slowly, the network
     tab settles to rest so OrbitControls can revolve cleanly. */
  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    // The certifications tab is a pure dark room — the network disappears.
    g.visible = frame.tab !== 4
    if (REDUCED_MOTION || frame.tab === 1) {
      g.rotation.y += (0 - g.rotation.y) * Math.min(1, delta * 2.2)
      g.rotation.x += (0 - g.rotation.x) * Math.min(1, delta * 2.2)
    } else {
      const speed = frame.tab === 0 ? 0.05 : 0.065
      g.rotation.y += delta * speed
      g.rotation.x = Math.sin(state.clock.elapsedTime * 0.06) * 0.05
    }
  })

  return (
    <>
      <Interrogation shadows={highTier} />
      <CursorLight />
      <group ref={group}>
        <EdgeField graph={graph} traversal={edgeTraversal} />
        <Dust count={dustCount} />

        {graph.nodeDefs.map((def) => (
          <Node
            key={def.id}
            def={def}
            lit={focusTraversal ? focusTraversal.nodes.has(def.id) : null}
            active={tab === 1}
            shadows={highTier}
            onHover={setHoverId}
          />
        ))}
      </group>
    </>
  )
}
