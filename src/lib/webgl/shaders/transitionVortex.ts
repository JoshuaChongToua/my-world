import * as THREE from "three";

const vortexVert = /* glsl */ `
attribute float aSeed;
attribute float aGroup; // 0 = clicked portal particles, 1 = ambient/neighboring particles
attribute vec3 aColor;

uniform float uProgress; // 0 = dispersed at portal origins, 1 = compressed central vortex singularity
uniform float uStrength; // 0 = inactive, 1 = visible
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uOriginPos; // 3D world position of clicked portal

varying vec3 vColor;
varying float vAlpha;

void main() {
  if (uStrength <= 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 0.0;
    vColor = vec3(0.0);
    vAlpha = 0.0;
    return;
  }

  // Starting 3D position: either inside the clicked portal frame (aGroup < 0.5)
  // or distributed across the surrounding 3 portals / cosmic field (aGroup >= 0.5)
  vec3 startPos = aGroup < 0.5
    ? uOriginPos + position * vec3(1.18, 0.74, 0.08)
    : position * vec3(4.3, 2.35, 0.9);

  // Staggered per-particle suction timing so disintegration feels organic & fluid
  float delay = aSeed * 0.22;
  float p = clamp((uProgress - delay) / (1.0 - delay), 0.0, 1.0);
  float easeP = p * p * (3.0 - 2.0 * p);
  float accelP = pow(p, 1.85);

  // Two-stage spatial vortex center:
  // First 45%: particles swirl into a local vortex RIGHT AT the clicked portal position (uOriginPos)
  // Next 55%: the swirling vortex stream pulls smoothly from uOriginPos into optical center (0, 0, 0.55)
  float travelCenter = smoothstep(0.32, 0.92, easeP);
  vec3 vortexCenter = mix(uOriginPos + vec3(0.0, 0.0, 0.25), vec3(0.0, 0.0, 0.55), travelCenter);
  vec3 rel = startPos - vortexCenter;

  // Logarithmic spiral angle accelerates as particles tighten around the local -> central vortex
  float baseAngle = atan(rel.y, rel.x);
  float baseRadius = length(rel.xy);
  float swirlTurns = (2.8 + aSeed * 3.6) * accelP + uTime * 1.4 * easeP;
  float ang = baseAngle + swirlTurns;

  float targetRadius = mix(baseRadius, 0.05 + aSeed * 0.14, pow(easeP, 1.1));
  float zPos = mix(startPos.z, vortexCenter.z + sin(ang * 2.0 + aSeed * 6.28) * 0.12 * (1.0 - easeP * 0.7), easeP);

  vec3 pos = vec3(
    vortexCenter.x + cos(ang) * targetRadius,
    vortexCenter.y + sin(ang) * targetRadius,
    zPos
  );

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPos;

  // Particles ignite brighter as they spiral into the central singularity
  float glowBoost = 1.0 + accelP * 1.15;
  float ptSize = (2.4 + aSeed * 3.8) * (0.85 + accelP * 0.65) * uPixelRatio * (5.6 / max(-mvPos.z, 1.0));
  gl_PointSize = clamp(ptSize, 1.2, 24.0);

  vColor = mix(aColor, vec3(1.15, 0.95, 1.25), accelP * 0.42) * glowBoost;

  // Smooth fade-in as frame dissolves, staying radiant through central convergence
  float fadeIn = smoothstep(0.0, 0.16, p);
  vAlpha = fadeIn * uStrength * (aGroup < 0.5 ? 0.96 : 0.72);
}
`;

const vortexFrag = /* glsl */ `
precision highp float;
varying vec3 vColor;
varying float vAlpha;

void main() {
  if (vAlpha <= 0.004) discard;
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv);
  if (d > 0.5) discard;

  float core = exp(-d * d * 36.0);
  float halo = exp(-d * d * 9.5) * 0.45;
  vec3 col = mix(vColor, vec3(1.2, 0.98, 1.1), clamp(core * 0.55, 0.0, 1.0));
  gl_FragColor = vec4(col, (core + halo) * vAlpha);
}
`;

export function createTransitionVortex(count = 7200) {
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const groups = new Float32Array(count);
  const colors = new Float32Array(count * 3);

  const palette = [
    new THREE.Color().setRGB(0.06, 0.78, 1.20, THREE.LinearSRGBColorSpace), // icy cyan
    new THREE.Color().setRGB(0.95, 0.16, 0.74, THREE.LinearSRGBColorSpace), // hot magenta
    new THREE.Color().setRGB(0.58, 0.18, 1.15, THREE.LinearSRGBColorSpace), // electric violet
    new THREE.Color().setRGB(1.10, 0.45, 0.85, THREE.LinearSRGBColorSpace), // rose energy
    new THREE.Color().setRGB(0.85, 0.94, 1.20, THREE.LinearSRGBColorSpace), // bright starlight
  ];

  let s = 773311;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const clickedPortalCount = Math.floor(count * 0.56);

  for (let i = 0; i < count; i++) {
    const isClicked = i < clickedPortalCount;
    groups[i] = isClicked ? 0.0 : 1.0;
    seeds[i] = rand();

    if (isClicked) {
      // Sample densely along the clicked portal's glass interior & energetic perimeter
      const onRim = rand() < 0.38;
      if (onRim) {
        const edge = Math.floor(rand() * 4);
        const u = rand() * 2 - 1;
        if (edge === 0) {
          positions[i * 3 + 0] = u;
          positions[i * 3 + 1] = 1.0 + (rand() - 0.5) * 0.12;
        } else if (edge === 1) {
          positions[i * 3 + 0] = u;
          positions[i * 3 + 1] = -1.0 + (rand() - 0.5) * 0.12;
        } else if (edge === 2) {
          positions[i * 3 + 0] = 1.0 + (rand() - 0.5) * 0.12;
          positions[i * 3 + 1] = u;
        } else {
          positions[i * 3 + 0] = -1.0 + (rand() - 0.5) * 0.12;
          positions[i * 3 + 1] = u;
        }
      } else {
        positions[i * 3 + 0] = rand() * 2 - 1;
        positions[i * 3 + 1] = rand() * 2 - 1;
      }
      positions[i * 3 + 2] = (rand() - 0.5) * 0.3;
    } else {
      // Neighboring quadrant particles
      const sx = rand() < 0.5 ? -1 : 1;
      const sy = rand() < 0.5 ? -1 : 1;
      positions[i * 3 + 0] = sx * (0.45 + rand() * 0.65);
      positions[i * 3 + 1] = sy * (0.30 + rand() * 0.70);
      positions[i * 3 + 2] = (rand() - 0.5) * 0.8;
    }

    const c = palette[Math.floor(rand() * palette.length)];
    colors[i * 3 + 0] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute("aGroup", new THREE.BufferAttribute(groups, 1));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));

  const uniforms = {
    uProgress: { value: 0 },
    uStrength: { value: 0 },
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uOriginPos: { value: new THREE.Vector3(0, 0, 0) },
  };

  const material = new THREE.ShaderMaterial({
    vertexShader: vortexVert,
    fragmentShader: vortexFrag,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = 12;

  return { points, uniforms, geometry, material };
}
