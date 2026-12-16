import { useEffect, useMemo, useRef, useState } from 'react'
import { Billboard, Html, Text } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import gsap from 'gsap'
import * as THREE from 'three'
import {
  dustPositions,
  traverse,
  useNetworkGraph,
  type ColumnDef,
  type NetworkGraph,
  type NetworkNodeDef,
  type Traversal,
} from './networkData'
import { frame, ramp, selectProject, useSceneValue, useQuality } from './sceneStore'
import { getWires } from './wires'

const REDUCED =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

const DOWN = new THREE.Vector3(0, -1, 0)
const _nodeWorld = new THREE.Vector3()

/* ------------------------------------------------------------------ */
/* One node — glowing core, additive rim + billboard label when lit    */
/* ------------------------------------------------------------------ */

function Node({
  def,
  lit,
  active,
  shadows,
}: {
  def: NetworkNodeDef
  lit: boolean | null
  active: boolean
  shadows: boolean
}) {
  const group = useRef<THREE.Group>(null)
  const mat = useRef<THREE.MeshStandardMaterial>(null)
  const halo = useRef<THREE.MeshBasicMaterial>(null)
  const [hovered, setHovered] = useState(false)
  const scaleRef = useRef(1)
  const seed = useMemo(() => (def.id.charCodeAt(0) + def.id.length) % 7, [def.id])

  // Only output-column nodes are clickable; only in the network tab.
  const interactive = def.output
  // Labels belong to the network tab only — elsewhere HTML chips would float
  // above the glass cards that sit over the background miniature. On a phone
  // only the big heads get one, otherwise the chips pile up.
  const wide = typeof window !== 'undefined' && window.innerWidth >= 900
  const labelled = lit === true && active && (wide || def.output)
  const showHover = hovered && active

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime
    const m = mat.current
    const g = group.current
    if (!m || !g) return
    const k = Math.min(1, delta * 4)

    // Boot sequence: the network comes online layer by layer (column 0 → 3).
    const bootRamp =
      frame.boot >= 1 ? 1 : ramp(frame.boot, def.col * 0.18, def.col * 0.18 + 0.4)

    // reverse-traversal: lit nodes stay bright, everything else drops to 0.1
    const wantOpacity = (lit === null ? 0.92 : lit ? 1 : 0.1) * bootRamp
    m.opacity += (wantOpacity - m.opacity) * k

    // The pointer is a living light on the network tab: nodes near it swell
    // and burn a little brighter (dimmed, non-related nodes stay dim).
    let near = 0
    if (active && frame.tab === 1 && frame.cursorStrength > 0.01) {
      g.getWorldPosition(_nodeWorld)
      const d = _nodeWorld.distanceTo(frame.cursorWorld)
      near = Math.max(0, 1 - d / 4.8) * frame.cursorStrength
    }
    const react = lit === false ? 0 : near

    // Resting glow stays low so the swinging ceiling bulb actually sculpts
    // the scene; a lit node then burns through it.
    const wantEmissive =
      ((lit === true ? 3.2 : lit === false ? 0.1 : def.output ? 0.95 : 0.5) +
        react * 1.25) *
      bootRamp
    m.emissiveIntensity += (wantEmissive - m.emissiveIntensity) * k

    const wantHalo =
      ((lit === true ? 0.5 : lit === false ? 0.02 : hovered ? 0.34 : 0.16) +
        react * 0.2) *
      bootRamp
    if (halo.current) halo.current.opacity += (wantHalo - halo.current.opacity) * k

    const pulse = REDUCED ? 1 : 1 + Math.sin(t * 1.6 + seed) * 0.06
    // Input layer + output heads swell while the user revolves the network —
    // makes the multi-head architecture read as a real 3D object.
    const swell = (def.output || def.col === 0) && frame.orbitActive ? 2.1 : 1
    const wantScale =
      (lit === true ? 1.5 : hovered ? 1.25 : 1) * pulse * swell * (1 + react * 0.65)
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
    if (interactive) document.body.style.cursor = 'pointer'
  }
  const onOut = () => {
    setHovered(false)
    document.body.style.cursor = ''
  }
  useEffect(() => () => void (document.body.style.cursor = ''), [])

  return (
    <group ref={group} position={def.pos}>
      <mesh castShadow={shadows} receiveShadow={shadows} onClick={onClick} onPointerOver={onOver} onPointerOut={onOut}>
        <sphereGeometry args={[def.radius, 18, 18]} />
        <meshStandardMaterial
          ref={mat}
          color={def.color}
          emissive={new THREE.Color(def.color)}
          emissiveIntensity={0.5}
          roughness={0.34}
          metalness={0.3}
          transparent
          opacity={0.92}
        />
      </mesh>

      {/* additive rim halo — cheap fresnel-ish glow, no extra pass */}
      <mesh scale={2.15}>
        <sphereGeometry args={[def.radius, 12, 12]} />
        <meshBasicMaterial
          ref={halo}
          color={def.color}
          transparent
          opacity={0.16}
          side={THREE.BackSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* generous invisible hit target (raycastable, renders nothing) */}
      <mesh onClick={onClick} onPointerOver={onOver} onPointerOut={onOut}>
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
          <div className="whitespace-nowrap rounded-full border border-[rgba(0,150,180,0.3)] bg-[rgba(2,8,19,0.82)] px-2 py-0.5 font-mono text-[9px] leading-tight tracking-wide text-teal-100/85 backdrop-blur-sm">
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
          <div className="whitespace-nowrap rounded-full border border-[rgba(0,150,180,0.45)] bg-[rgba(2,8,19,0.9)] px-2.5 py-1 font-mono text-[10px] tracking-wide text-zinc-100 backdrop-blur-md">
            {def.id}
            {def.output && (
              <span className="ml-1.5 text-[9px] uppercase tracking-[0.2em] text-teal-300/70">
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
/* Wires — one merged tube mesh; comets, depth and rest/lit all GPU    */
/* ------------------------------------------------------------------ */

/**
 * Edge state texture layout (RGBA8, width = edgeCount, height 1):
 *   R = lit (0 / 1)          from the current reverse traversal
 *   G = hop depth / 8        delays comets by depth × 0.26 (backprop order)
 * Rebuilt only when `traversal` changes — never per frame.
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

const DUMMY_EDGE_STATE = (() => {
  const t = new THREE.DataTexture(
    new Uint8Array([0, 0, 0, 255]),
    1,
    1,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  )
  t.minFilter = THREE.NearestFilter
  t.magFilter = THREE.NearestFilter
  t.generateMipmaps = false
  t.needsUpdate = true
  return t
})()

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
    // wires draw in with their source column during the boot sequence
    vReveal = smoothstep(aStart, aStart + 0.35, uBoot);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const WIRE_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vColor;
  varying float vT;
  varying float vLit;
  varying float vDepth;
  varying float vEdge;
  varying float vReveal;
  void main() {
    // Comet head position along the edge (0 = output head, 1 = prerequisite).
    // Hop depth delays later edges so the pulse cascades outward from the
    // clicked head into its prerequisites (same depth * 0.26 as the old
    // signal packets).
    float speed = mix(0.085, 0.55, vLit);
    float head = fract(
      uTime * speed - vDepth * 0.26 + fract(vEdge * 0.6180339) * 0.18
    );
    float d = fract(head - vT);
    float comet = pow(max(0.0, 1.0 - d / 0.32), 2.0);

    // Idle: a few edges carry a slow ambient comet faintly.
    float sel = step(0.86, fract(sin(vEdge * 12.9898) * 43758.5453));
    float ambHead = fract(uTime * 0.085 + fract(vEdge * 0.371));
    float ad = fract(ambHead - vT);
    float ambComet = pow(max(0.0, 1.0 - ad / 0.28), 2.0) * sel;

    vec3 col = vColor * 0.16;          // REST
    col += vColor * ambComet * 0.55;   // ambient comets (unlit)
    vec3 litCol = vColor * 2.45;       // LIT base
    litCol += vColor * comet * 3.2;    // backprop comet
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

  // Per-edge state texture — a fresh one only when the selection changes.
  const edgeState = useMemo(
    () => buildEdgeStateTexture(graph, traversal),
    [graph, traversal],
  )
  useEffect(() => () => edgeState.dispose(), [edgeState])

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uBoot: { value: 1 },
      uEdgeCount: { value: graph.edges.length },
      uEdgeState: { value: DUMMY_EDGE_STATE as THREE.DataTexture },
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

  useFrame((state) => {
    const m = matRef.current
    if (!m) return
    m.uniforms.uTime.value = state.clock.elapsedTime
    m.uniforms.uBoot.value = frame.boot >= 1 ? 1 : frame.boot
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
    if (!p || REDUCED) return
    p.rotation.y = state.clock.elapsedTime * 0.012
  })

  return (
    <points ref={ref} geometry={geo} frustumCulled={false}>
      <pointsMaterial
        color="#3f7fa6"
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

    if (frame.tab !== 1 || REDUCED) {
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
      color="#7fd6e8"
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
    const t = state.clock.elapsedTime
    const x = Math.sin(t * 0.45) * 6.5
    const y = 11.5
    const z = Math.cos(t * 0.31) * 4.5 + 1

    if (rig.current) rig.current.position.set(x, y, z)
    if (spot.current) spot.current.position.set(x, y, z)
    if (cone.current) {
      _dir.set(-x, -y, -z).normalize()
      cone.current.quaternion.setFromUnitVectors(DOWN, _dir)
    }
  })

  // Remove the bulb rig entirely from the render list on other tabs — it is
  // also the only shadow caster that matters there.
  return (
    <group visible={visible}>
      {/* light pool + shadow catcher under the network */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -5.9, 0]} receiveShadow={shadows}>
        <planeGeometry args={[90, 60]} />
        <meshStandardMaterial color="#060d18" roughness={0.92} metalness={0.15} />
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
        color="#dfeaff"
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />

      <group ref={rig}>
        {/* the bulb itself + its cord */}
        <mesh>
          <sphereGeometry args={[0.26, 14, 14]} />
          <meshBasicMaterial color="#f2f8ff" />
        </mesh>
        <mesh position={[0, 4.2, 0]}>
          <cylinderGeometry args={[0.012, 0.012, 8, 5]} />
          <meshBasicMaterial color="#7f93ab" transparent opacity={0.5} />
        </mesh>

        {/* visible volumetric cone, apex at the bulb, aimed at the network */}
        <group ref={cone}>
          <mesh position={[0, -6.4, 0]} raycast={() => null}>
            <coneGeometry args={[6.9, 12.8, 28, 1, true]} />
            <meshBasicMaterial
              color="#cfe3ff"
              transparent
              opacity={0.055}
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
/* Billboard headings — always face the camera, even at 90°            */
/* ------------------------------------------------------------------ */

function Heading({
  col,
  index,
  top,
}: {
  col: ColumnDef
  index: number
  top: number
}) {
  const group = useRef<THREE.Group>(null)
  useFrame(() => {
    const g = group.current
    if (!g) return
    const r =
      frame.boot >= 1
        ? 1
        : ramp(frame.boot, index * 0.18 + 0.12, index * 0.18 + 0.5)
    g.visible = r > 0.01
    const s = 0.7 + 0.3 * r
    g.scale.setScalar(s)
  })
  return (
    <Billboard
      ref={group}
      position={[col.x, top + (col.output ? 1.45 : 1.1), 0]}
    >
      <Text
        fontSize={0.4}
        color={col.color}
        anchorX="center"
        anchorY="bottom"
        letterSpacing={0.08}
        outlineWidth={0.014}
        outlineColor="#020813"
      >
        {col.title.toUpperCase()}
      </Text>
      <Text
        position={[0, -0.42, 0]}
        fontSize={0.19}
        color="#9ca3af"
        fillOpacity={0.8}
        anchorX="center"
        anchorY="bottom"
        letterSpacing={0.22}
      >
        {col.hint.toUpperCase()}
      </Text>
    </Billboard>
  )
}

function ColumnHeadings({ columns, columnTop }: {
  columns: ColumnDef[]
  columnTop: number[]
}) {
  return (
    <group>
      {columns.map((col, i) => (
        <Heading key={col.id} col={col} index={i} top={columnTop[i] ?? 0} />
      ))}
    </group>
  )
}

/* ------------------------------------------------------------------ */
/* Network root                                                        */
/* ------------------------------------------------------------------ */

export default function NeuralNetwork() {
  const camera = useThree((s) => s.camera)
  const group = useRef<THREE.Group>(null)
  const selectedId = useSceneValue(() => frame.selectedId)
  const tab = useSceneValue(() => frame.tab)
  const quality = useQuality()
  const highTier = quality.tier === 'high'
  const lowTier = quality.tier === 'low'
  const dustCount = lowTier ? 104 : 260

  // Re-renders only when the store's graph structure changes (skills, courses,
  // experiences, projects, wiring) — a certification edit costs nothing.
  const graph = useNetworkGraph()

  const traversal = useMemo(
    () => (selectedId ? traverse(selectedId, graph) : null),
    [selectedId, graph],
  )

  /* A rebuild can remove the selected head (delete/skip of a project). Drop a
     stale selection so the camera does not fly to a node that no longer exists. */
  useEffect(() => {
    if (selectedId && !graph.nodeById.has(selectedId)) selectProject(null)
  }, [graph, selectedId])

  /* Dev-only handle for tests/console inspection. */
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const w = window as unknown as Record<string, unknown>
    w.__netGroup = group.current
    w.__graph = graph
  }, [graph])

  /* Camera flight toward the clicked node (Tab 1 only).
     Applied-experience heads fly all the way in (full lock); project heads
     stop halfway and leave the camera free to keep revolving the lit graph. */
  useEffect(() => {
    const tween = { duration: 1.4, ease: 'power3.inOut', overwrite: 'auto' as const }
    const def = selectedId ? graph.nodeById.get(selectedId) : null
    if (def && frame.tab === 1) {
      const halfway = def.col === 3 // projects & deliverables output head
      const dist = halfway ? 9.5 : 5.0
      const dir = camera.position.clone().sub(def.pos).normalize()
      frame.focusCam.copy(def.pos).addScaledVector(dir, dist)
      frame.focusCam.y += 0.35
      frame.focusTarget.copy(def.pos)
      gsap.to(frame, { focusBlend: halfway ? 0.55 : 1, ...tween })
    } else {
      gsap.to(frame, { focusBlend: 0, ...tween })
    }
    return () => {
      gsap.killTweensOf(frame, 'focusBlend')
    }
  }, [selectedId, camera, graph])

  /* Rotation choreography: intro + deep-dive auto-rotate slowly, the
     network tab settles to rest so OrbitControls can revolve cleanly. */
  useFrame((state, delta) => {
    const g = group.current
    if (!g) return
    // The certifications tab is a pure dark room — the network disappears.
    g.visible = frame.tab !== 4
    if (frame.tab === 1) {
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
        <EdgeField graph={graph} traversal={traversal} />
        <Dust count={dustCount} />
        <ColumnHeadings columns={graph.columns} columnTop={graph.columnTop} />

        {graph.nodeDefs.map((def) => (
          <Node
            key={def.id}
            def={def}
            lit={traversal ? traversal.nodes.has(def.id) : null}
            active={tab === 1}
            shadows={highTier}
          />
        ))}
      </group>
    </>
  )
}
