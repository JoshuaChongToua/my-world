import * as THREE from "three";
import { GLSL_NOISE_COMMON } from "./noise.glsl";

const vertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// True Linear-Space Obsidian Cosmic Void + Volumetric Rift Nebula + Crisp Polar Grid
const fragmentShader = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uPointer;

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
  vec2 parallax = uPointer * vec2(0.028, 0.018);
  vec2 sp = p - parallax;

  // Deep pure obsidian void (linear space)
  vec3 col = vec3(0.0012, 0.0008, 0.0032);

  vec2 center = vec2(0.0, 0.04);
  vec2 d = sp - center;
  float r = length(d);
  float angle = atan(d.y, d.x);

  float t = uTime * 0.055;
  vec3 np1 = vec3(sp * 2.1, t);
  float warp = fbm3(np1 + vec3(0.0, t * 0.35, 1.7));
  float nebulaA = fbm3(vec3(sp * 2.8 + warp * 0.62, t * 0.75 + 4.1));
  float nebulaB = fbm3(vec3(sp * 4.5 - warp * 0.50, -t * 0.55 + 8.3));

  // Focused diagonal cosmic energy plumes fanning behind the 4 portals (just like reference)
  float diag1 = exp(-pow(abs(d.y - d.x * 0.54) * 3.8, 2.0)) * smoothstep(0.24, 0.65, r) * smoothstep(1.08, 0.42, r);
  float diag2 = exp(-pow(abs(d.y + d.x * 0.54) * 3.8, 2.0)) * smoothstep(0.24, 0.65, r) * smoothstep(1.08, 0.42, r);
  float portalPlumes = (diag1 + diag2) * smoothstep(-0.18, 0.65, nebulaA * 0.8 + nebulaB * 0.45);

  // Subtle atmospheric nebula mist hugging bottom edge behind bust/HUD
  float bottomMist = smoothstep(-0.16, -0.56, sp.y) * exp(-abs(sp.x) * 1.35);
  float bottomPlume = bottomMist * smoothstep(-0.2, 0.62, nebulaA * 0.75 + nebulaB * 0.5);

  // Localized halo aura right outside the central sphere perimeter
  float ringAura = exp(-pow((r - 0.38) * 7.5, 2.0)) * smoothstep(-0.25, 0.65, nebulaB);
  float outerWisp = exp(-pow((r - 0.50) * 4.2, 2.0)) * smoothstep(0.0, 0.72, nebulaA);

  // Rich linear-space cosmic palette (deep saturated hues that stay jewel-like after sRGB output)
  vec3 deepViolet = vec3(0.11, 0.022, 0.28);
  vec3 electricPurple = vec3(0.26, 0.045, 0.56);
  vec3 hotMagenta = vec3(0.55, 0.045, 0.36);
  vec3 icyCyan = vec3(0.028, 0.34, 0.68);
  vec3 softIndigo = vec3(0.14, 0.22, 0.55);

  col += deepViolet * (outerWisp * 0.52 + portalPlumes * 0.62);
  col += electricPurple * (ringAura * 0.48 + bottomPlume * 0.38 + portalPlumes * 0.35);
  col += hotMagenta * smoothstep(0.08, 0.68, nebulaB) * (ringAura * 0.38 + portalPlumes * 0.55 + bottomPlume * 0.22);

  // Icy cyan rift wisps along upper-right, lower-left and sphere corona
  float cyanMask = smoothstep(0.18, 0.75, fbm3(vec3(sp * 3.4 + vec2(1.4, -0.7), t * 1.1)));
  col += icyCyan * cyanMask * (ringAura * 0.42 + portalPlumes * 0.32 + bottomPlume * 0.28);

  // Delicate energy streaks flaring off the central sphere corners
  float streakNoise = snoise(vec3(cos(angle) * 4.5, sin(angle) * 4.5, r * 4.2 - uTime * 0.12));
  float streaks = smoothstep(0.32, 0.88, streakNoise) * exp(-pow((r - 0.46) * 4.4, 2.0));
  col += mix(hotMagenta, icyCyan, smoothstep(-0.3, 0.6, sin(angle * 2.0 + 0.9))) * streaks * 0.24;

  // Crisp subtle orbital wireframe rings & polar contour grid
  vec2 gp = p - parallax * 0.6;
  vec2 gd = gp - center;
  float gr = length(gd);

  float ring1 = smoothstep(0.0018, 0.0004, abs(gr - 0.355));
  float ring2 = smoothstep(0.0016, 0.0004, abs(gr - 0.435));
  float ring3 = smoothstep(0.0015, 0.0004, abs(gr - 0.605));
  float ring4 = smoothstep(0.0015, 0.0004, abs(gr - 0.805));

  float axisH = smoothstep(0.0012, 0.0003, abs(gd.y)) * smoothstep(0.30, 0.46, gr);
  float axisV = smoothstep(0.0012, 0.0003, abs(gd.x)) * smoothstep(0.33, 0.48, gr);

  vec2 gridUv = fract(gd * 5.0 + 0.5) - 0.5;
  float fineGrid = max(
    smoothstep(0.0028, 0.0006, abs(gridUv.x)),
    smoothstep(0.0028, 0.0006, abs(gridUv.y))
  ) * smoothstep(0.92, 0.38, gr) * smoothstep(0.30, 0.44, gr);

  col += softIndigo * (ring1 * 0.14 + ring2 * 0.09 + ring3 * 0.06 + ring4 * 0.04);
  col += softIndigo * (axisH * 0.075 + axisV * 0.065 + fineGrid * 0.032);

  // Subtle distant pinpoint stars in deep void
  vec2 starCell = floor(sp * 115.0);
  vec2 starLocal = fract(sp * 115.0) - 0.5;
  float starRand = hash21(starCell);
  if (starRand > 0.985) {
    float twinkle = 0.5 + 0.5 * sin(uTime * (1.6 + starRand * 3.8) + starRand * 62.0);
    float starDot = smoothstep(0.18, 0.015, length(starLocal)) * twinkle;
    vec3 starTint = mix(vec3(0.45, 0.72, 1.0), vec3(0.95, 0.52, 0.88), fract(starRand * 19.3));
    col += starTint * starDot * 0.35;
  }

  // Deep obsidian corner vignette so edges & corners stay richly black like reference
  float vig = smoothstep(1.12, 0.24, length(p * vec2(0.84, 1.02)));
  col *= mix(0.08, 1.0, vig);

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createCosmicBackdrop() {
  const geometry = new THREE.PlaneGeometry(28, 18, 1, 1);
  const uniforms = {
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uPointer: { value: new THREE.Vector2(0, 0) },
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
