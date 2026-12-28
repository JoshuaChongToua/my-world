import * as THREE from "three";
import { GLSL_NOISE_COMMON } from "./noise.glsl";

// ---------------------------------------------------------------------------
// 1. COSMIC VOID & SWEEPING GALACTIC DUST RIBBONS BACKDROP
// ---------------------------------------------------------------------------
const riftBackdropVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const riftBackdropFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uPointer;
uniform float uAtmosphereReveal; // 0 = pure shared obsidian void at slit handoff, 1 = full galactic ribbons

${GLSL_NOISE_COMMON}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  vec2 sp = p - uPointer * vec2(0.024, 0.016);

  // Pure deep obsidian void (linear space)
  vec3 col = vec3(0.0010, 0.0007, 0.0026);

  float t = uTime * 0.05;
  float warp = fbm3(vec3(sp * 2.0, t));
  float cloudA = fbm3(vec3(sp * 2.8 + warp * 0.65, t * 0.8 + 3.2));
  float cloudB = fbm3(vec3(sp * 4.6 - warp * 0.55, -t * 0.6 + 7.4));

  // Sweeping S-curve cosmic dust ribbons radiating right & left from the central rift
  float rightRibbon = exp(-pow((sp.y - 0.12 - sin(sp.x * 2.4 - 0.4) * 0.14) * 3.8, 2.0))
                    * smoothstep(0.08, 0.45, sp.x) * smoothstep(1.15, 0.55, sp.x);
  float leftRibbon = exp(-pow((sp.y + 0.04 + sin(sp.x * 2.6 + 0.8) * 0.16) * 3.6, 2.0))
                   * smoothstep(-0.08, -0.42, sp.x) * smoothstep(-1.12, -0.52, sp.x);
  float lowerLeftWisp = exp(-pow((sp.y + 0.30) * 5.2, 2.0)) * smoothstep(-0.15, -0.45, sp.x) * smoothstep(-0.98, -0.55, sp.x);

  // Central vertical glow aura behind the organic tear
  float centralAura = exp(-pow(sp.x * 3.1, 2.0) - pow(sp.y * 1.65, 2.0));

  vec3 deepViolet = vec3(0.10, 0.02, 0.26);
  vec3 hotMagenta = vec3(0.56, 0.045, 0.42);
  vec3 icyCyan = vec3(0.025, 0.36, 0.66);

  float atmo = smoothstep(0.0, 1.0, clamp(uAtmosphereReveal, 0.0, 1.0));
  // Shared subtle central aura matching cosmicBackdrop's handoff state pixel-for-pixel!
  vec3 handoffAura = vec3(0.075, 0.014, 0.19) * centralAura * 0.42;

  float dustDensity = smoothstep(-0.22, 0.68, cloudA * 0.72 + cloudB * 0.45);
  vec3 ribbonCol = vec3(0.0);
  ribbonCol += deepViolet * (centralAura * 0.42 + (rightRibbon + leftRibbon) * 0.55) * (0.45 + 0.55 * dustDensity);
  ribbonCol += hotMagenta * smoothstep(0.05, 0.72, cloudB) * (centralAura * 0.35 + rightRibbon * 0.52 + leftRibbon * 0.48);
  ribbonCol += icyCyan * smoothstep(0.10, 0.76, cloudA) * (rightRibbon * 0.58 + lowerLeftWisp * 0.68 + centralAura * 0.24);

  // Fine granular cosmic stardust embedded in the ribbons (blooms smoothly as the rift opens!)
  vec2 cell = floor(sp * 150.0);
  vec2 local = fract(sp * 150.0) - 0.5;
  float r = hash21(cell);
  if (r > 0.962) {
    float inRibbon = clamp((rightRibbon + leftRibbon + lowerLeftWisp) * 1.8 + 0.12, 0.0, 1.0);
    float twinkle = 0.45 + 0.55 * sin(uTime * (1.8 + r * 4.2) + r * 48.0);
    float dotMask = smoothstep(0.24, 0.02, length(local)) * twinkle * inRibbon;
    vec3 tint = mix(vec3(0.28, 0.78, 1.0), vec3(0.95, 0.42, 0.88), fract(r * 23.1));
    ribbonCol += tint * dotMask * 0.38;
  }

  float vig = smoothstep(1.18, 0.28, length(p * vec2(0.84, 1.02)));
  ribbonCol *= mix(0.10, 1.0, vig);

  col += mix(handoffAura, ribbonCol, atmo);

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createRiftBackdrop() {
  const geometry = new THREE.PlaneGeometry(30, 18, 1, 1);
  const uniforms = {
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uAtmosphereReveal: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: riftBackdropVert,
    fragmentShader: riftBackdropFrag,
    uniforms,
    depthWrite: false,
    depthTest: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(0, 0, -9.5);
  mesh.renderOrder = -10;
  return { mesh, uniforms, geometry, material };
}

// ---------------------------------------------------------------------------
// 2. SAME-WORLD FLOATING ATMOSPHERIC MEMORY FRAGMENTS (NO OTHER-WORLD LINKS!)
// ---------------------------------------------------------------------------
const fragmentVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragmentFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D uTexture;
uniform vec4 uUvRect; // xy = minUV, zw = maxUV cropped detail from the active world
uniform float uTime;
uniform float uSeed;
uniform float uReveal;
uniform vec3 uPrimaryColor;
uniform vec3 uSecondaryColor;

${GLSL_NOISE_COMMON}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;

  // Organic billowing nebula mask so each detail fragment emerges softly out of cosmic mist
  float n1 = fbm3(vec3(p * 1.9 + uSeed, uTime * 0.14));
  float n2 = fbm3(vec3(p * 3.8 - uSeed, -uTime * 0.18));
  float radial = length(p * vec2(1.02, 1.14)) + n1 * 0.25 + n2 * 0.10;

  float coreMask = smoothstep(0.84, 0.32, radial);
  float rimMist = smoothstep(1.06, 0.56, radial) * smoothstep(0.30, 0.78, radial);

  // Subtle breathing drift inside the cropped detail window of the active world
  vec2 subtleDrift = vec2(sin(uTime * 0.22 + uSeed), cos(uTime * 0.19 + uSeed)) * 0.014;
  vec2 mappedUv = mix(uUvRect.xy, uUvRect.zw, clamp(vUv + subtleDrift, 0.0, 1.0));
  vec3 imgCol = texture2D(uTexture, clamp(mappedUv, 0.002, 0.998)).rgb;

  // Atmospheric depth grading so the central rift stays the vivid focal point
  imgCol *= 0.76;

  // Swirling cosmic mist cradling the active-world fragment
  float dustWisp = smoothstep(-0.10, 0.65, n2 * 0.8 + n1 * 0.5);
  float angle = atan(p.y, p.x);
  vec3 auraCol = mix(uPrimaryColor, uSecondaryColor, 0.5 + 0.5 * sin(angle * 1.6 + uSeed + uTime * 0.24));
  vec3 mistGlow = auraCol * rimMist * (0.28 + dustWisp * 0.54);

  vec3 finalCol = imgCol * coreMask + mistGlow;
  float alpha = clamp(max(coreMask * 0.92, rimMist * dustWisp * 0.72), 0.0, 1.0) * uReveal;
  if (alpha < 0.005) discard;

  gl_FragColor = vec4(finalCol, alpha);
}
`;

export interface WorldFragmentSlot {
  mesh: THREE.Mesh;
  slotIndex: number;
  basePos: THREE.Vector3;
  parallaxAmp: [number, number];
  damping: number;
  uniforms: {
    uTexture: { value: THREE.Texture };
    uUvRect: { value: THREE.Vector4 };
    uTime: { value: number };
    uSeed: { value: number };
    uReveal: { value: number };
    uPrimaryColor: { value: THREE.Color };
    uSecondaryColor: { value: THREE.Color };
  };
  currentPos: THREE.Vector3;
  dispose: () => void;
}

export function createWorldFragmentSlot(
  slotIndex: number,
  texture: THREE.Texture,
  uvRect: [number, number, number, number],
  basePos: [number, number, number],
  size: [number, number],
  parallaxAmp: [number, number],
  damping: number,
  primaryRgb: [number, number, number],
  secondaryRgb: [number, number, number],
  seed: number
): WorldFragmentSlot {
  const geometry = new THREE.PlaneGeometry(size[0], size[1], 1, 1);
  const uniforms = {
    uTexture: { value: texture },
    uUvRect: { value: new THREE.Vector4(...uvRect) },
    uTime: { value: 0 },
    uSeed: { value: seed },
    uReveal: { value: 0 },
    uPrimaryColor: {
      value: new THREE.Color().setRGB(...primaryRgb, THREE.LinearSRGBColorSpace),
    },
    uSecondaryColor: {
      value: new THREE.Color().setRGB(...secondaryRgb, THREE.LinearSRGBColorSpace),
    },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: fragmentVert,
    fragmentShader: fragmentFrag,
    uniforms,
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...basePos);
  mesh.renderOrder = 1;

  return {
    mesh,
    slotIndex,
    basePos: new THREE.Vector3(...basePos),
    parallaxAmp,
    damping,
    uniforms,
    currentPos: new THREE.Vector3(...basePos),
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 3. CENTRAL ORGANIC DIMENSIONAL RIFT (« LA FAILLE ») WITH CURSOR BORDER TRACKING
// ---------------------------------------------------------------------------
const riftPortalVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Organic dimensional rift featuring:
// - Subtle progressive scale enlargement (~1.00 -> 1.058) when cursor approaches/traverses its rim
// - Smooth magnetic plasma tracking + subtle energetic undulation pulling the glowing border toward cursor
// - Always stays centered cleanly inside the viewport
const riftPortalFrag = /* glsl */ `
precision highp float;
varying vec2 vUv;

uniform sampler2D uTexture;
uniform sampler2D uPrevTexture;
uniform float uMorph;
uniform float uTime;
uniform float uReveal;
uniform float uOpenProgress; // 0 = thin electric vertical slit, 1 = full horizontal organic rift
uniform float uPulse;
uniform vec2 uPointer;
uniform vec2 uEdgeCursor;    // smoothed, clamped cursor pos in rift local coordinates
uniform float uEdgeProximity; // 0..1 proximity weight near the rift boundary
uniform float uRiftScale;     // 1.0 .. 1.06 subtle enlargement on rim hover/approach

${GLSL_NOISE_COMMON}

float riftSDF(vec2 p, float t, float openFactor) {
  vec2 q = p;
  q.x += sin(q.y * 2.8 + 0.5) * (0.042 * openFactor);
  q.x *= 1.0 + 0.14 * smoothstep(-0.4, 0.7, q.y) * openFactor;

  // Aperture starts at the exact same ~50% viewport height as the incoming portal slit,
  // then expands organically BOTH horizontally (0.014 -> 0.32) and vertically (0.31 -> 0.60)!
  float rx = mix(0.014, 0.32, smoothstep(0.0, 1.0, openFactor));
  float ry = mix(0.31, 0.60, smoothstep(0.0, 1.0, openFactor));
  vec2 radii = vec2(rx, ry);
  float baseDist = length(q / radii) - 1.0;
  float d = baseDist * mix(0.11, 0.36, openFactor);

  float warpScale = mix(0.28, 1.0, openFactor);
  float warpA = fbm3(vec3(p * 2.5 + vec2(0.0, -t * 0.18), t * 0.15)) * 0.085 * warpScale;
  float warpB = snoise(vec3(p * 6.2 + vec2(t * 0.12, -t * 0.32), t * 0.25)) * 0.028 * warpScale;
  float warpC = snoise(vec3(p * 14.0, t * 0.55)) * 0.010;

  return d + warpA + warpB + warpC;
}

void main() {
  // Subtle centered enlargement when cursor nears or sweeps the rift periphery
  vec2 rawP = (vUv - 0.5) * vec2(2.08, 1.94);
  vec2 p = rawP / max(uRiftScale, 1.0);
  float t = uTime;

  float openFactor = clamp(uOpenProgress, 0.0, 1.0);

  // Localized magnetic border pull & living ripple toward cursor direction
  float distToCur = length(p - uEdgeCursor);
  float rimAttract = exp(-distToCur * 2.15) * uEdgeProximity * openFactor;
  float rimRipple = sin(distToCur * 11.5 - t * 3.6) * 0.011 * rimAttract;

  float sdBase = riftSDF(p, t, openFactor);
  float sd = sdBase - rimAttract * 0.068 - rimRipple;

  // --- 1. CRISP SELECTED WORLD ARTWORK INSIDE THE OPENING TEAR (ZERO stretch!) ---
  float insideMask = smoothstep(0.014, -0.020, sd) * smoothstep(0.08, 0.36, openFactor);

  vec2 portalUv = (vUv - 0.5) * vec2(0.68, 1.18) + 0.5;
  portalUv -= uPointer * vec2(0.032, 0.020);
  float openZoom = 1.0 + (uRiftScale - 1.0) * 0.55 + uPulse * 0.05;
  portalUv = (portalUv - 0.5) / openZoom + 0.5;

  float innerLip = smoothstep(-0.075, 0.0, sd) * insideMask;
  vec2 shimmer = vec2(
    snoise(vec3(p * 8.0, t * 0.8)),
    snoise(vec3(p * 8.0 + 4.2, -t * 0.7))
  ) * (0.011 + rimAttract * 0.008) * innerLip;

  vec2 uvSample = clamp(portalUv + shimmer, 0.002, 0.998);
  vec3 worldCol = texture2D(uTexture, uvSample).rgb;
  if (uMorph < 0.999) {
    vec3 prevCol = texture2D(uPrevTexture, uvSample).rgb;
    worldCol = mix(prevCol, worldCol, smoothstep(0.0, 1.0, uMorph));
  }

  worldCol *= mix(1.0, 0.78, innerLip * 0.65);

  // --- 2. BILLOWING DIMENSIONAL PLASMA RIM WITH CURSOR-TRACKING LUMINESCENCE ---
  float angle = atan(p.y, p.x);
  // Subtle directional pull of plasma flow toward the cursor on the near side
  vec2 pullBias = (uEdgeCursor - p) * (0.12 * rimAttract);
  vec3 flowCoord = vec3((p - pullBias) * 3.4 + vec2(cos(angle), sin(angle)) * (-t * 0.22), t * 0.26);
  float flameWarp = fbm3(flowCoord);
  float flameA = fbm3(vec3((p - pullBias * 0.7) * 4.8 + flameWarp * 0.75, t * 0.34 + 2.1));
  float flameB = fbm3(vec3(p * 8.5 - flameWarp * 0.55, -t * 0.45 + 6.4));

  float flameReach = mix(0.025, 0.075, openFactor) + rimAttract * 0.032;
  float flameDist = sd - (flameA * flameReach + flameB * mix(0.012, 0.032, openFactor));
  float outerFlame = smoothstep(mix(0.11, 0.32, openFactor) + rimAttract * 0.06, 0.02, flameDist) * smoothstep(-0.045, 0.035, sd);
  float denseWall = exp(-pow((sd - 0.035) * 10.5, 2.0)) * (0.58 + 0.42 * smoothstep(-0.2, 0.65, flameA));

  float arcSpeed = 1.0 + rimAttract * 0.35;
  float arcNoiseA = snoise(vec3(p * 7.5, t * 0.85 * arcSpeed)) * 0.032 + snoise(vec3(p * 18.0, t * 1.6)) * 0.011;
  float arcNoiseB = snoise(vec3(p * 9.5 + 3.2, -t * 0.95 * arcSpeed)) * 0.042 + snoise(vec3(p * 24.0, t * 2.1)) * 0.009;
  float boltA = exp(-abs(sd - 0.015 + arcNoiseA) * 95.0);
  float boltB = exp(-abs(sd - 0.055 + arcNoiseB) * 75.0) * smoothstep(-0.1, 0.6, flameB);

  float innerHotLip = exp(-abs(sd) * 65.0) * (0.65 + 0.35 * smoothstep(-0.2, 0.6, flameB));
  float outerLick = smoothstep(0.42 + rimAttract * 0.08, 0.06, flameDist)
                  * smoothstep(0.03, 0.14, sd)
                  * smoothstep(0.05, 0.72, flameA * 0.7 + flameB * 0.55);

  vec3 deepViolet = vec3(0.24, 0.045, 0.62);
  vec3 electricMagenta = vec3(0.86, 0.09, 0.66);
  vec3 hotPink = vec3(1.05, 0.18, 0.58);
  vec3 icyCyan = vec3(0.045, 0.66, 1.05);
  vec3 whiteHot = vec3(1.25, 0.96, 1.15);

  float cyanMix = smoothstep(-0.2, 0.7, sin(angle * 2.2 - 0.6 + flameA * 1.8) + rimAttract * 0.55);
  float energyGain = (1.0 + uPulse * 0.55) * (1.0 + rimAttract * 0.58);

  vec3 rimCol = vec3(0.0);
  rimCol += mix(deepViolet, electricMagenta, smoothstep(-0.25, 0.55, flameA)) * denseWall * 0.82 * energyGain;
  rimCol += mix(hotPink, electricMagenta, 0.45) * outerFlame * smoothstep(-0.1, 0.68, flameB) * 0.58 * energyGain;
  rimCol += mix(icyCyan, deepViolet, 0.22) * outerLick * (0.62 + 0.48 * cyanMix) * energyGain;
  rimCol += mix(icyCyan, hotPink, 1.0 - cyanMix) * boltB * 0.85 * energyGain;
  rimCol += mix(electricMagenta, whiteHot, 0.68) * boltA * 1.10 * energyGain;
  rimCol += mix(hotPink, whiteHot, 0.78) * innerHotLip * 0.98 * energyGain;

  float quadFade = smoothstep(0.50, 0.41, abs(vUv.x - 0.5)) * smoothstep(0.50, 0.42, abs(vUv.y - 0.5));

  vec3 finalCol = worldCol * insideMask + rimCol * quadFade;
  float rimAlpha = clamp(
    denseWall * 0.92
    + outerFlame * 0.68
    + outerLick * 0.62
    + boltA * 0.95
    + boltB * 0.75
    + innerHotLip * 0.95,
    0.0,
    1.0
  ) * quadFade;

  float finalAlpha = clamp(max(insideMask * 0.99, rimAlpha), 0.0, 1.0) * uReveal;
  if (finalAlpha < 0.004) discard;

  gl_FragColor = vec4(finalCol, finalAlpha);
}
`;

export function createRiftPortal(initialTex: THREE.Texture) {
  const geometry = new THREE.PlaneGeometry(5.9, 5.5, 1, 1);
  const uniforms = {
    uTexture: { value: initialTex },
    uPrevTexture: { value: initialTex },
    uMorph: { value: 1 },
    uTime: { value: 0 },
    uReveal: { value: 0 },
    uOpenProgress: { value: 0 },
    uPulse: { value: 0 },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uEdgeCursor: { value: new THREE.Vector2(0, 0) },
    uEdgeProximity: { value: 0 },
    uRiftScale: { value: 1.0 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: riftPortalVert,
    fragmentShader: riftPortalFrag,
    uniforms,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(0, -0.02, 0.45);
  mesh.renderOrder = 4;
  return { mesh, uniforms, geometry, material };
}

// ---------------------------------------------------------------------------
// 4. REAL-TIME GPU RIFT SPARKS WITH MAGNETIC CURSOR TRACKING ALONG THE RIM
// ---------------------------------------------------------------------------
const sparkVert = /* glsl */ `
attribute float aAngle;
attribute float aSpeed;
attribute float aPhase;
attribute float aSize;
attribute vec3 aColor;

uniform float uTime;
uniform float uPixelRatio;
uniform float uReveal;
uniform float uVortexDisperse; // 0 = normal perimeter sparks, 1 = outward swirling dispersion from central vortex
uniform vec2 uPointer;
uniform vec2 uEdgeCursor;
uniform float uEdgeProximity;
uniform float uRiftScale;

varying vec3 vColor;
varying float vAlpha;

void main() {
  float life = fract(aPhase + uTime * aSpeed);

  float ang = aAngle + life * 0.25 * (aPhase > 0.5 ? 1.0 : -1.0) + uVortexDisperse * 2.4;
  float baseX = cos(ang) * 0.96 * uRiftScale;
  float baseY = sin(ang) * 1.66 * uRiftScale;
  baseX -= sin(baseY * 1.6 + 0.5) * 0.12;

  vec2 outDir = normalize(vec2(cos(ang) * 1.25, sin(ang) * 0.82));
  float eject = pow(life, 0.78) * (0.35 + aPhase * 1.05);

  vec2 normalXy = vec2(
    baseX + outDir.x * eject - uPointer.x * 0.12,
    baseY + outDir.y * eject + life * 0.22 - uPointer.y * 0.08
  );

  // During particle-vortex arrival, sparks burst outward from the central singularity
  float burstR = (0.12 + aPhase * 2.8) * (1.0 - uVortexDisperse * 0.82);
  vec2 vortexXy = vec2(cos(ang) * burstR * 1.35, sin(ang) * burstR * 1.15);
  vec2 xy = mix(normalXy, vortexXy, uVortexDisperse);

  // Subtle magnetic lean of nearby sparks toward the cursor tracking along the rim
  vec2 cursorWorld = uEdgeCursor * vec2(2.8, 2.75);
  vec2 toCur = cursorWorld - xy;
  float pull = exp(-length(toCur) * 0.95) * uEdgeProximity;
  xy += toCur * (0.20 * pull);

  vec3 pos = vec3(xy, 0.58 + (aPhase - 0.5) * 0.45);

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPos;

  float fade = sin(life * 3.14159265);
  float ptSize = aSize * (0.65 + 0.55 * fade + pull * 0.35) * uPixelRatio * (5.6 / max(-mvPos.z, 1.0));
  gl_PointSize = clamp(ptSize, 1.2, 22.0);

  vColor = aColor * (1.15 + 0.45 * fade + pull * 0.55);
  vAlpha = fade * uReveal * 0.92;
}
`;

const sparkFrag = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  if (d > 0.5) discard;
  float core = exp(-d * d * 42.0);
  float halo = exp(-d * d * 10.0) * 0.42;
  vec3 col = mix(vColor, vec3(1.2, 0.98, 0.95), clamp(core * 0.65, 0.0, 1.0));
  gl_FragColor = vec4(col, (core + halo) * vAlpha);
}
`;

export function createRiftSparks(count = 680) {
  const positions = new Float32Array(count * 3);
  const angles = new Float32Array(count);
  const speeds = new Float32Array(count);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);

  const palette = [
    new THREE.Color().setRGB(1.05, 0.24, 0.68, THREE.LinearSRGBColorSpace),
    new THREE.Color().setRGB(0.06, 0.78, 1.15, THREE.LinearSRGBColorSpace),
    new THREE.Color().setRGB(0.68, 0.22, 1.10, THREE.LinearSRGBColorSpace),
    new THREE.Color().setRGB(1.15, 0.72, 0.36, THREE.LinearSRGBColorSpace),
    new THREE.Color().setRGB(0.95, 0.92, 1.15, THREE.LinearSRGBColorSpace),
  ];

  let s = 445566;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    angles[i] = rand() * Math.PI * 2;
    speeds[i] = 0.14 + rand() * 0.28;
    phases[i] = rand();
    sizes[i] = 2.0 + rand() * 4.4;
    const c = palette[Math.floor(rand() * palette.length)];
    colors[i * 3 + 0] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aAngle", new THREE.BufferAttribute(angles, 1));
  geometry.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));

  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uReveal: { value: 0 },
    uVortexDisperse: { value: 0 },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uEdgeCursor: { value: new THREE.Vector2(0, 0) },
    uEdgeProximity: { value: 0 },
    uRiftScale: { value: 1.0 },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: sparkVert,
    fragmentShader: sparkFrag,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 6;

  return { points, uniforms, geometry, material };
}
