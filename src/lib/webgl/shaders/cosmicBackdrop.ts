import * as THREE from "three";
import { GLSL_NOISE_COMMON } from "./noise.glsl";

const vertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Unified Linear-Space Cosmic Backdrop smoothly morphing between:
//   uRiftMode = 0.0 -> 4-Portal Stage (diagonal portal plumes, central sphere aura, orbital rings & polar grid)
//   uRiftMode = 1.0 -> Dimensional Rift View (sweeping galactic S-curve dust ribbons & dense fine stardust)
// Because both live in ONE continuous shader, there is NEVER a backdrop cut or page swap!
const fragmentShader = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uPointer;
uniform float uRiftMode;

${GLSL_NOISE_COMMON}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);

  // Subtle parallax drift of deep cosmic space
  vec2 parallax = uPointer * vec2(0.026, 0.017);
  vec2 sp = p - parallax;

  float riftBlend = smoothstep(0.0, 1.0, clamp(uRiftMode, 0.0, 1.0));
  float stageWeight = 1.0 - riftBlend;

  // Shared deep obsidian void (linear space)
  vec3 col = mix(vec3(0.0012, 0.0008, 0.0032), vec3(0.0010, 0.0007, 0.0026), riftBlend);

  vec2 center = vec2(0.0, 0.04);
  vec2 d = sp - center;
  float r = length(d);
  float angle = atan(d.y, d.x);

  float t = uTime * 0.052;
  vec3 np1 = vec3(sp * 2.05, t);
  float warp = fbm3(np1 + vec3(0.0, t * 0.35, 1.7));
  float nebulaA = fbm3(vec3(sp * 2.8 + warp * 0.63, t * 0.78 + 3.8));
  float nebulaB = fbm3(vec3(sp * 4.55 - warp * 0.52, -t * 0.58 + 7.9));

  // Rich linear-space cosmic palette shared across both views
  vec3 deepViolet = vec3(0.11, 0.021, 0.27);
  vec3 electricPurple = vec3(0.26, 0.045, 0.56);
  vec3 hotMagenta = vec3(0.56, 0.045, 0.39);
  vec3 icyCyan = vec3(0.026, 0.35, 0.67);

  // --- LAYER A: 4-PORTAL STAGE NEBULA PLUMES (fades out cleanly as uRiftMode -> 1) ---
  if (stageWeight > 0.002) {
    vec3 stageCol = vec3(0.0);

    float diag1 = exp(-pow(abs(d.y - d.x * 0.54) * 3.8, 2.0)) * smoothstep(0.24, 0.65, r) * smoothstep(1.08, 0.42, r);
    float diag2 = exp(-pow(abs(d.y + d.x * 0.54) * 3.8, 2.0)) * smoothstep(0.24, 0.65, r) * smoothstep(1.08, 0.42, r);
    float portalPlumes = (diag1 + diag2) * smoothstep(-0.18, 0.65, nebulaA * 0.8 + nebulaB * 0.45);

    float bottomMist = smoothstep(-0.16, -0.56, sp.y) * exp(-abs(sp.x) * 1.35);
    float bottomPlume = bottomMist * smoothstep(-0.2, 0.62, nebulaA * 0.75 + nebulaB * 0.5);

    float ringAura = exp(-pow((r - 0.38) * 7.5, 2.0)) * smoothstep(-0.25, 0.65, nebulaB);
    float outerWisp = exp(-pow((r - 0.50) * 4.2, 2.0)) * smoothstep(0.0, 0.72, nebulaA);

    stageCol += deepViolet * (outerWisp * 0.52 + portalPlumes * 0.62);
    stageCol += electricPurple * (ringAura * 0.48 + bottomPlume * 0.38 + portalPlumes * 0.35);
    stageCol += hotMagenta * smoothstep(0.08, 0.68, nebulaB) * (ringAura * 0.38 + portalPlumes * 0.55 + bottomPlume * 0.22);

    float cyanMask = smoothstep(0.18, 0.75, fbm3(vec3(sp * 3.4 + vec2(1.4, -0.7), t * 1.1)));
    stageCol += icyCyan * cyanMask * (ringAura * 0.42 + portalPlumes * 0.32 + bottomPlume * 0.28);

    float streakNoise = snoise(vec3(cos(angle) * 4.5, sin(angle) * 4.5, r * 4.2 - uTime * 0.12));
    float streaks = smoothstep(0.32, 0.88, streakNoise) * exp(-pow((r - 0.46) * 4.4, 2.0));
    stageCol += mix(hotMagenta, icyCyan, smoothstep(-0.3, 0.6, sin(angle * 2.0 + 0.9))) * streaks * 0.24;

    col += stageCol * stageWeight;
  }

  // --- LAYER B: DIMENSIONAL RIFT SWEEPING GALACTIC DUST RIBBONS (morphs in smoothly as uRiftMode -> 1) ---
  if (riftBlend > 0.002) {
    vec3 riftCol = vec3(0.0);

    float rightRibbon = exp(-pow((sp.y - 0.12 - sin(sp.x * 2.4 - 0.4) * 0.14) * 3.8, 2.0))
                      * smoothstep(0.08, 0.45, sp.x) * smoothstep(1.15, 0.55, sp.x);
    float leftRibbon = exp(-pow((sp.y + 0.04 + sin(sp.x * 2.6 + 0.8) * 0.16) * 3.6, 2.0))
                     * smoothstep(-0.08, -0.42, sp.x) * smoothstep(-1.12, -0.52, sp.x);
    float lowerLeftWisp = exp(-pow((sp.y + 0.30) * 5.2, 2.0)) * smoothstep(-0.15, -0.45, sp.x) * smoothstep(-0.98, -0.55, sp.x);

    float centralAura = exp(-pow(sp.x * 3.1, 2.0) - pow(sp.y * 1.65, 2.0));
    float dustDensity = smoothstep(-0.22, 0.68, nebulaA * 0.72 + nebulaB * 0.45);

    riftCol += deepViolet * (centralAura * 0.42 + (rightRibbon + leftRibbon) * 0.55) * (0.45 + 0.55 * dustDensity);
    riftCol += hotMagenta * smoothstep(0.05, 0.72, nebulaB) * (centralAura * 0.35 + rightRibbon * 0.52 + leftRibbon * 0.48);
    riftCol += icyCyan * smoothstep(0.10, 0.76, nebulaA) * (rightRibbon * 0.58 + lowerLeftWisp * 0.68 + centralAura * 0.24);

    // Fine granular stardust embedded in the sweeping galactic ribbons
    vec2 cell = floor(sp * 150.0);
    vec2 local = fract(sp * 150.0) - 0.5;
    float sr = hash21(cell);
    if (sr > 0.962) {
      float inRibbon = clamp((rightRibbon + leftRibbon + lowerLeftWisp) * 1.8 + 0.12, 0.0, 1.0);
      float twinkle = 0.45 + 0.55 * sin(uTime * (1.8 + sr * 4.2) + sr * 48.0);
      float dotMask = smoothstep(0.24, 0.02, length(local)) * twinkle * inRibbon;
      vec3 tint = mix(vec3(0.28, 0.78, 1.0), vec3(0.95, 0.42, 0.88), fract(sr * 23.1));
      riftCol += tint * dotMask * 0.38;
    }

    col += riftCol * riftBlend;
  }

  // Persistent distant pinpoint stars in deep void (stay continuous across the entire morph!)
  vec2 starCell = floor(sp * 115.0);
  vec2 starLocal = fract(sp * 115.0) - 0.5;
  float starRand = hash21(starCell);
  if (starRand > 0.985) {
    float twinkle = 0.5 + 0.5 * sin(uTime * (1.6 + starRand * 3.8) + starRand * 62.0);
    float starDot = smoothstep(0.18, 0.015, length(starLocal)) * twinkle;
    vec3 starTint = mix(vec3(0.45, 0.72, 1.0), vec3(0.95, 0.52, 0.88), fract(starRand * 19.3));
    col += starTint * starDot * 0.35;
  }

  // Deep obsidian corner vignette
  float vig = smoothstep(1.15, 0.25, length(p * vec2(0.84, 1.02)));
  col *= mix(0.09, 1.0, vig);

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createCosmicBackdrop() {
  const geometry = new THREE.PlaneGeometry(28, 18, 1, 1);
  const uniforms = {
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uRiftMode: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms,
    depthWrite: false,
    depthTest: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(0, 0, -9.5);
  mesh.renderOrder = -10;

  return { mesh, uniforms, geometry, material };
}
