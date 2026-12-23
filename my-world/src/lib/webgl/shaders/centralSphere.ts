import * as THREE from "three";
import { GLSL_NOISE_COMMON } from "./noise.glsl";

const sphereVertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Crisp Translucent Glass Dimensional Sphere + Sculpted Twin Nebula Rift Clouds + Thin Crackling Plasma Arcs
// True linear HDR intensities: obsidian-clear upper center & sharp neon cyan/magenta electric filaments!
const sphereFragmentShader = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform float uTime;
uniform vec2 uPointer;
uniform float uPulse;
uniform float uOpacity;

${GLSL_NOISE_COMMON}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float angle = atan(p.y, p.x);

  if (r > 1.0) discard;

  float sphereR = 0.70;
  float nr = r / sphereR;

  // Spherical surface normal for crisp glass Fresnel rim
  float insideMask = smoothstep(1.012, 0.982, nr);
  float z = sqrt(max(0.0, 1.0 - min(nr * nr, 1.0)));
  vec3 N = normalize(vec3(p / sphereR, z));
  vec3 V = normalize(vec3(uPointer * 0.20, 1.0));
  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.2);

  float t = uTime * 0.18;

  // Sculpted twin cosmic nebula cloud shelves curving along left & right inner hemispheres,
  // leaving the center & upper-center cavity dark obsidian (clear for typography & humanoid contrast!)
  vec3 cloudCoord = vec3(p * 2.6 + vec2(0.0, -t * 0.2), t * 0.4);
  float warp = fbm3(cloudCoord + vec3(2.4, -1.3, t * 0.18));
  float cloud1 = fbm3(cloudCoord + warp * 0.68);
  float cloud2 = fbm3(vec3(p * 4.8 - warp * 0.55, t * 0.55 + 5.1));

  // Open center cavity (also keeps area behind humanoid chest dark so particles pop crisply!)
  float lateralBand = smoothstep(0.24, 0.78, abs(p.x / sphereR) + cloud1 * 0.26);
  float centerVoid = smoothstep(0.32, 0.78, length(vec2(p.x * 1.25, (p.y + 0.05) * 0.85) / sphereR) + cloud1 * 0.20);
  float innerCloud = insideMask * lateralBand * centerVoid * smoothstep(-0.18, 0.68, cloud1 * 0.72 + cloud2 * 0.48);

  // Subtle sculpted cloud rim highlights along the inner nebula edge
  float cloudRidge = insideMask * lateralBand * centerVoid * smoothstep(0.30, 0.78, cloud2) * smoothstep(0.15, 0.65, innerCloud);

  // Rich linear-space dimensional palette
  vec3 deepViolet = vec3(0.18, 0.035, 0.44);
  vec3 electricMagenta = vec3(0.62, 0.065, 0.52);
  vec3 hotPink = vec3(0.88, 0.14, 0.55);
  vec3 icyCyan = vec3(0.055, 0.58, 0.98);
  vec3 iceHighlight = vec3(0.75, 0.90, 1.0);

  vec3 col = vec3(0.0);

  // Sculpted volumetric purple/magenta nebula shelves inside the glass sphere
  col += mix(deepViolet, electricMagenta, smoothstep(-0.15, 0.55, cloud2)) * innerCloud * 0.46;
  col += mix(hotPink, vec3(0.55, 0.36, 0.85), 0.45) * cloudRidge * 0.36;

  // Translucent thin jewel-like glass Fresnel rim (NOT a blown-out white ring!)
  float colorMix = 0.5 + 0.5 * sin(angle * 1.5 + 0.7 + uTime * 0.16);
  vec3 rimTint = mix(electricMagenta, icyCyan, colorMix);
  col += rimTint * fresnel * insideMask * 0.52;
  col += iceHighlight * pow(fresnel, 3.2) * insideMask * 0.32;

  // Razor-sharp crackling electric lightning filaments crawling around the sphere rim!
  float arcTime = uTime * 0.95;
  float arcDisp1 = snoise(vec3(cos(angle) * 3.8, sin(angle) * 3.8, arcTime * 0.55)) * 0.048
                 + snoise(vec3(cos(angle) * 11.5, sin(angle) * 11.5, arcTime * 1.45)) * 0.016
                 + snoise(vec3(cos(angle) * 24.0, sin(angle) * 24.0, arcTime * 2.2)) * 0.006;
  float arcDisp2 = snoise(vec3(cos(angle) * 5.2 + 3.1, sin(angle) * 5.2 - 1.7, -arcTime * 0.68)) * 0.058
                 + snoise(vec3(cos(angle) * 15.0, sin(angle) * 15.0, arcTime * 1.85)) * 0.013;

  // Modulate lightning intermittently around the perimeter so it reads as real electric arcs, not a solid thick bar
  float arcMask1 = smoothstep(-0.25, 0.55, snoise(vec3(cos(angle) * 2.2, sin(angle) * 2.2, arcTime * 0.42)));
  float arcMask2 = smoothstep(-0.15, 0.62, snoise(vec3(cos(angle) * 2.8 + 4.0, sin(angle) * 2.8, -arcTime * 0.5)));

  float distRim1 = abs(r - (sphereR + arcDisp1));
  float distRim2 = abs(r - (sphereR + arcDisp2 * 1.12));

  // Crisp thin filament cores + tight colored plasma aura
  float crispGlassEdge = exp(-abs(r - sphereR) * 210.0);
  float boltCore1 = exp(-distRim1 * 185.0) * (0.35 + 0.65 * arcMask1);
  float boltGlow1 = exp(-distRim1 * 34.0) * (0.25 + 0.75 * arcMask1);
  float boltCore2 = exp(-distRim2 * 210.0) * arcMask2;
  float boltGlow2 = exp(-distRim2 * 30.0) * arcMask2;

  // Delicate electric branching tendrils radiating off the sphere top/sides
  float tendrilNoise = abs(snoise(vec3(cos(angle) * 7.2, sin(angle) * 7.2, r * 5.8 - arcTime * 0.55)));
  float tendril = pow(max(0.0, 1.0 - tendrilNoise * 6.0), 3.2)
                * smoothstep(sphereR - 0.01, sphereR + 0.05, r)
                * smoothstep(0.95, sphereR + 0.05, r);

  vec3 arcColA = mix(icyCyan, hotPink, colorMix);
  vec3 arcColB = mix(electricMagenta, icyCyan, 1.0 - colorMix);

  float pulseBoost = 1.0 + uPulse * 0.45;
  col += mix(rimTint, iceHighlight, 0.45) * crispGlassEdge * 0.48 * pulseBoost;
  col += arcColA * boltGlow1 * 0.34 * pulseBoost;
  col += mix(arcColA, iceHighlight, 0.55) * boltCore1 * 1.05 * pulseBoost;
  col += arcColB * boltGlow2 * 0.28 * pulseBoost;
  col += mix(arcColB, iceHighlight, 0.50) * boltCore2 * 0.92 * pulseBoost;
  col += mix(icyCyan, electricMagenta, smoothstep(-0.3, 0.5, sin(angle * 3.0))) * tendril * 0.48;

  // Fine outer geometric orbital ring
  float outerRing = exp(-abs(r - 0.815) * 260.0);
  col += vec3(0.24, 0.42, 0.78) * outerRing * 0.16;

  float alpha = clamp(
    innerCloud * 0.82
    + fresnel * insideMask * 0.72
    + crispGlassEdge * 0.85
    + boltGlow1 * 0.58
    + boltCore1
    + boltGlow2 * 0.48
    + boltCore2
    + tendril * 0.58
    + outerRing * 0.22,
    0.0,
    1.0
  );
  alpha *= smoothstep(1.0, 0.89, r) * uOpacity;

  gl_FragColor = vec4(col * uOpacity, alpha);
}
`;

export function createCentralSphere() {
  const geometry = new THREE.PlaneGeometry(7.7, 7.7, 1, 1);
  const uniforms = {
    uTime: { value: 0 },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uPulse: { value: 0 },
    uOpacity: { value: 1 },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: sphereVertexShader,
    fragmentShader: sphereFragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(0, 0.20, -2.2);
  mesh.renderOrder = 1;

  return { mesh, uniforms, geometry, material };
}
