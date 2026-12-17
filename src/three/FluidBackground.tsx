import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { frame } from './sceneStore'

/**
 * Fullscreen fluid-gradient shader background.
 * Domain-warped FBM noise over the warm ink gradient (Tungsten & Bone) with
 * low-intensity amber / verdigris wisps, dimmed when the active tab drops the
 * global lighting (Tab 4 is fully lights-out).
 */

const vertexShader = /* glsl */ `
  void main() {
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`

const fragmentShader = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform vec2 uResolution;
  uniform vec3 uAccent;
  uniform float uDim;

  // Palette: warm ink gradient with amber / verdigris wisps
  const vec3 INK_TOP  = vec3(0.043, 0.035, 0.027); // #0b0907
  const vec3 INK_BOT  = vec3(0.078, 0.063, 0.047); // #14100c
  const vec3 AMBER    = vec3(0.851, 0.631, 0.357); // #d9a15b
  const vec3 VERDIGRIS = vec3(0.373, 0.561, 0.518); // #5f8f84

  // Simplex-style value noise
  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  // Fractal Brownian motion with domain warping for that liquid feel
  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p = rot * p * 2.0 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / uResolution;
    // Aspect-correct so blobs stay circular
    vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / min(uResolution.x, uResolution.y);

    float t = uTime * 0.06; // slow, hypnotic

    // Two-pass domain warp = fluid motion
    vec2 q = vec2(
      fbm(p * 1.6 + vec2(0.0, t)),
      fbm(p * 1.6 + vec2(5.2, -t * 0.8))
    );
    vec2 r = vec2(
      fbm(p * 1.8 + 3.4 * q + vec2(1.7, 9.2) + t * 0.5),
      fbm(p * 1.8 + 3.4 * q + vec2(8.3, 2.8) - t * 0.4)
    );
    float f = fbm(p * 1.5 + 3.2 * r);

    // Global background gradient: warm ink top → deeper warm ink bottom
    vec3 col = mix(INK_TOP, INK_BOT, 1.0 - uv.y);

    // Low-intensity amber + verdigris wisps flowing through the warped field
    col = mix(col, AMBER, smoothstep(0.35, 0.95, f) * 0.14);
    col = mix(col, VERDIGRIS, smoothstep(0.40, 1.0, r.y * 0.85 + 0.2 * f) * 0.16);

    // Accent bleed (subtle amber wash)
    col = mix(col, uAccent, 0.03 + 0.04 * smoothstep(0.4, 1.0, f));

    // Barely-there breathing pulse
    col += 0.006 * sin(uTime * 0.25 + f * 6.2831);

    // Vignette toward the edges
    float vig = smoothstep(1.25, 0.25, length(p));
    col *= 0.75 + 0.25 * vig;

    // Global dimming for the certifications flashlight section
    col *= (1.0 - uDim * 0.88);

    gl_FragColor = vec4(col, 1.0);
  }
`

export default function FluidBackground() {
  const matRef = useRef<THREE.ShaderMaterial>(null)

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uResolution: { value: new THREE.Vector2(1, 1) },
      uAccent: { value: new THREE.Color('#d9a15b') },
      uDim: { value: 0 },
    }),
    [],
  )

  // Amber accent (fixed palette)
  const target = useMemo(() => new THREE.Color('#d9a15b'), [])

  useFrame((state, delta) => {
    const mat = matRef.current
    if (!mat) return
    mat.uniforms.uTime.value = state.clock.elapsedTime

    const dpr = Math.min(state.viewport.dpr, 2)
    const w = state.size.width * dpr
    const h = state.size.height * dpr
    if (mat.uniforms.uResolution.value.x !== w || mat.uniforms.uResolution.value.y !== h) {
      mat.uniforms.uResolution.value.set(w, h)
    }

    mat.uniforms.uAccent.value.lerp(target, Math.min(1, delta * 2.5))

    // Smoothly follow the certifications dim factor
    const d = mat.uniforms.uDim.value
    mat.uniforms.uDim.value = d + (frame.certDim - d) * Math.min(1, delta * 4)
  })

  return (
    <mesh frustumCulled={false} renderOrder={-1000}>
      <planeGeometry args={[2, 2]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={vertexShader}
        fragmentShader={fragmentShader}
        uniforms={uniforms}
        depthWrite={false}
        depthTest={false}
      />
    </mesh>
  )
}
