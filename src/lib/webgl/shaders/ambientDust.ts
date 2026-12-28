import * as THREE from "three";

const dustVertexShader = /* glsl */ `
attribute float aSize;
attribute float aPhase;
attribute float aDepth;
attribute vec3 aColor;

uniform float uTime;
uniform float uPixelRatio;
uniform float uOpacity;
uniform vec2 uPointer;

varying vec3 vColor;
varying float vAlpha;
varying float vBlur;

void main() {
  vec3 pos = position;

  // Gentle depth-layered cosmic drift
  float driftSpeed = 0.14 + aDepth * 0.18;
  pos.x += sin(uTime * driftSpeed + aPhase * 6.283) * (0.14 + aDepth * 0.12);
  pos.y += cos(uTime * driftSpeed * 0.8 + aPhase * 9.42) * (0.12 + aDepth * 0.10);

  // Depth-dependent parallax
  pos.x -= uPointer.x * (0.12 + aDepth * 0.55);
  pos.y -= uPointer.y * (0.08 + aDepth * 0.38);

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  // Foreground & far-background particles get soft DOF bokeh sizing
  float focalDist = abs(pos.z - 0.1);
  vBlur = smoothstep(0.4, 3.8, focalDist);

  float twinkle = 0.65 + 0.35 * sin(uTime * (1.4 + aPhase * 2.5) + aPhase * 40.0);
  float ptSize = aSize * (1.0 + vBlur * 1.45) * uPixelRatio * (5.2 / max(-mvPosition.z, 1.0));
  gl_PointSize = clamp(ptSize, 1.2, 26.0);

  vColor = aColor;
  vAlpha = twinkle * mix(0.55, 0.16, vBlur) * uOpacity;
}
`;

const dustFragmentShader = /* glsl */ `
precision highp float;

varying vec3 vColor;
varying float vAlpha;
varying float vBlur;

void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;

  // Sharp star core in focus; soft bokeh disc out of focus
  float sharpness = mix(18.0, 4.2, vBlur);
  float disc = exp(-d * d * sharpness);
  float softEdge = smoothstep(0.5, 0.12, d);
  float intensity = mix(disc, softEdge * 0.72, vBlur * 0.75);

  gl_FragColor = vec4(vColor, intensity * vAlpha);
}
`;

export function createAmbientDust(count = 750) {
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const depths = new Float32Array(count);
  const colors = new Float32Array(count * 3);

  const palette = [
    new THREE.Color().setRGB(0.05, 0.58, 0.95, THREE.LinearSRGBColorSpace), // icy cyan
    new THREE.Color().setRGB(0.78, 0.08, 0.62, THREE.LinearSRGBColorSpace), // electric magenta
    new THREE.Color().setRGB(0.36, 0.14, 0.88, THREE.LinearSRGBColorSpace), // violet
    new THREE.Color().setRGB(0.92, 0.12, 0.46, THREE.LinearSRGBColorSpace), // fuchsia
    new THREE.Color().setRGB(0.95, 0.58, 0.16, THREE.LinearSRGBColorSpace), // warm stardust
    new THREE.Color().setRGB(0.62, 0.76, 0.96, THREE.LinearSRGBColorSpace), // crisp starlight
  ];

  // Deterministic pseudo-random
  let s = 918273;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const isForeground = rand() < 0.22;
    const z = isForeground ? 1.2 + rand() * 1.9 : -6.0 + rand() * 6.5;

    positions[i * 3 + 0] = (rand() * 2 - 1) * 8.2;
    positions[i * 3 + 1] = (rand() * 2 - 1) * 4.8;
    positions[i * 3 + 2] = z;

    sizes[i] = isForeground ? 4.2 + rand() * 5.5 : 1.8 + rand() * 3.2;
    phases[i] = rand();
    depths[i] = THREE.MathUtils.clamp((z + 6.0) / 9.0, 0, 1);

    const col = palette[Math.floor(rand() * palette.length)];
    colors[i * 3 + 0] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("aDepth", new THREE.BufferAttribute(depths, 1));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));

  const uniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uOpacity: { value: 1.0 },
    uPointer: { value: new THREE.Vector2(0, 0) },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: dustVertexShader,
    fragmentShader: dustFragmentShader,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.renderOrder = 2;

  return { points, uniforms, geometry, material };
}
