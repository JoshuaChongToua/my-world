import * as THREE from "three";
import { GLSL_NOISE_COMMON } from "./noise.glsl";
import { generateBustParticles } from "../bustGeometry";

// Neck-pivot head rotation helpers shared across vertex and simulation shaders
const GLSL_HEAD_ROTATION = /* glsl */ `
vec3 rotateAroundPivot(vec3 p, vec3 pivot, float yaw, float pitch) {
  vec3 rel = p - pivot;

  // Pitch around X axis
  float cp = cos(pitch);
  float sp = sin(pitch);
  vec3 rx = vec3(
    rel.x,
    rel.y * cp - rel.z * sp,
    rel.y * sp + rel.z * cp
  );

  // Yaw around Y axis
  float cy = cos(yaw);
  float sy = sin(yaw);
  vec3 rxy = vec3(
    rx.x * cy + rx.z * sy,
    rx.y,
    -rx.x * sy + rx.z * cy
  );

  return rxy + pivot;
}

vec3 invRotateAroundPivot(vec3 p, vec3 pivot, float yaw, float pitch) {
  vec3 rel = p - pivot;

  // Inverse yaw around Y axis first
  float cy = cos(-yaw);
  float sy = sin(-yaw);
  vec3 ry = vec3(
    rel.x * cy + rel.z * sy,
    rel.y,
    -rel.x * sy + rel.z * cy
  );

  // Inverse pitch around X axis
  float cp = cos(-pitch);
  float sp = sin(-pitch);
  vec3 ryp = vec3(
    ry.x,
    ry.y * cp - ry.z * sp,
    ry.y * sp + ry.z * cp
  );

  return ryp + pivot;
}

float computeHeadWeight(float restY) {
  // Smooth cervical neck transition: torso (<= -0.92) stays fixed,
  // neck (-0.92..-0.34) twists organically, head (>= -0.34) follows cursor cleanly
  return smoothstep(-0.92, -0.34, restY);
}
`;

const simVertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Velocity Ping-Pong Simulation Pass (GPU-accelerated physics with tight localized cursor radius)
const velocitySimFragmentShader = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform sampler2D uPosTex;
uniform sampler2D uVelTex;
uniform sampler2D uRestPosTex;
uniform sampler2D uNormalMetaTex;

uniform float uTime;
uniform float uDelta;
uniform vec3 uCursorPos;
uniform vec3 uCursorVel;
uniform float uCursorActive;
uniform float uCursorSpeed;
uniform vec3 uHeadPivot;
uniform float uHeadYaw;
uniform float uHeadPitch;

${GLSL_NOISE_COMMON}
${GLSL_HEAD_ROTATION}

void main() {
  vec4 posData = texture2D(uPosTex, vUv);
  vec4 velData = texture2D(uVelTex, vUv);
  vec4 restData = texture2D(uRestPosTex, vUv);
  vec4 metaData = texture2D(uNormalMetaTex, vUv);

  vec3 pos = posData.xyz;
  vec3 vel = velData.xyz;
  vec3 rest = restData.xyz;
  float seed = restData.w;
  vec3 norm = metaData.xyz;
  float tier = floor(metaData.w);

  float dt = clamp(uDelta, 0.004, 0.033);

  // Subtle anatomical breathing & gentle organic drift on rest position
  float chestMask = smoothstep(-2.6, -0.7, rest.y) * smoothstep(0.65, -0.55, rest.y);
  float breath = sin(uTime * 1.15) * 0.020;
  vec3 target = rest;
  target.y += breath * (0.45 + chestMask * 0.85);
  target += norm * (breath * 0.6 * chestMask);

  float driftScale = (tier >= 2.5) ? 0.068 : (tier == 2.0 ? 0.008 : 0.014);
  vec3 curlInput = rest * 1.55 + vec3(0.0, uTime * 0.22, seed * 3.1);
  vec3 idleCurl = curlNoise(curlInput);
  target += idleCurl * driftScale;

  // Elastic spring return force (Hooke's law with per-particle natural variation)
  float stiffness = mix(13.0, 20.5, seed);
  if (tier >= 2.5) stiffness *= 0.65;
  vec3 toTarget = target - pos;
  vec3 force = toTarget * stiffness;

  // Tightly localized dynamic cursor repulsion, tangential vortex swirl & velocity flow wake
  float swirlEnergy = velData.w * 0.92;
  if (uCursorActive > 0.01) {
    // Transform world cursor into particle's local neck-rotated frame for pixel-accurate hit alignment
    float hw = computeHeadWeight(rest.y);
    vec3 localCursor = hw > 0.001
      ? invRotateAroundPivot(uCursorPos, uHeadPivot, uHeadYaw * hw, uHeadPitch * hw)
      : uCursorPos;

    vec3 delta = pos - localCursor;
    vec3 weightedDelta = vec3(delta.xy, delta.z * 0.22);
    float dist = length(weightedDelta);

    // Compact, sharply localized interaction zone (~0.28-0.36 world units)
    float radius = 0.28 + clamp(uCursorSpeed * 0.028, 0.0, 0.08);
    if (dist < radius) {
      float falloff = 1.0 - dist / radius;
      float smoothFalloff = falloff * falloff * (3.0 - 2.0 * falloff);
      vec3 dir = dist > 0.0001 ? normalize(weightedDelta) : vec3(0.0, 1.0, 0.0);

      // 1. Tight localized radial repulsion
      float repelStrength = (11.5 + clamp(uCursorSpeed, 0.0, 4.0) * 9.5) * smoothFalloff * uCursorActive;
      force += dir * repelStrength;

      // 2. Tangential vortex swirl around pointer
      vec3 tangent = normalize(vec3(-dir.y, dir.x, (seed - 0.5) * 0.45) + 1e-5);
      float swirlDir = (seed > 0.35) ? 1.0 : -0.65;
      float swirlStrength = (13.0 + clamp(uCursorSpeed, 0.0, 4.0) * 11.5) * smoothFalloff * uCursorActive * swirlDir;
      force += tangent * swirlStrength;

      // 3. Directional flow wake following cursor movement
      force += clamp(uCursorVel, vec3(-4.2), vec3(4.2)) * (1.75 * smoothFalloff * uCursorActive);

      // 4. Organic 3D curl micro-dispersion
      vec3 burstCurl = curlNoise(pos * 3.4 + vec3(uTime * 1.8, seed * 5.0, 0.0));
      force += burstCurl * (7.2 * smoothFalloff * uCursorActive);

      swirlEnergy = max(swirlEnergy, smoothFalloff * uCursorActive);
    }
  }

  vel += force * dt;
  float damping = pow(0.028, dt);
  vel *= damping;

  float maxSpeed = 5.4;
  float speed = length(vel);
  if (speed > maxSpeed) {
    vel = (vel / speed) * maxSpeed;
  }

  gl_FragColor = vec4(vel, swirlEnergy);
}
`;

// Position & Energy Excitation Ping-Pong Simulation Pass
const positionSimFragmentShader = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform sampler2D uPosTex;
uniform sampler2D uVelTex;
uniform sampler2D uRestPosTex;

uniform float uDelta;
uniform vec3 uCursorPos;
uniform float uCursorActive;
uniform float uCursorSpeed;
uniform vec3 uHeadPivot;
uniform float uHeadYaw;
uniform float uHeadPitch;

${GLSL_HEAD_ROTATION}

void main() {
  vec4 posData = texture2D(uPosTex, vUv);
  vec4 velData = texture2D(uVelTex, vUv);
  vec4 restData = texture2D(uRestPosTex, vUv);

  float dt = clamp(uDelta, 0.004, 0.033);
  vec3 pos = posData.xyz + velData.xyz * dt;
  float energy = posData.w;

  float disp = length(pos - restData.xyz);
  float kinetic = smoothstep(0.035, 0.32, disp) * 0.90 + smoothstep(0.28, 2.4, length(velData.xyz)) * 0.65;

  float cursorFlash = 0.0;
  if (uCursorActive > 0.01) {
    float hw = computeHeadWeight(restData.y);
    vec3 localCursor = hw > 0.001
      ? invRotateAroundPivot(uCursorPos, uHeadPivot, uHeadYaw * hw, uHeadPitch * hw)
      : uCursorPos;

    vec3 delta = pos - localCursor;
    float dist = length(vec3(delta.xy, delta.z * 0.22));
    float radius = 0.30 + clamp(uCursorSpeed * 0.028, 0.0, 0.08);
    cursorFlash = pow(max(0.0, 1.0 - dist / radius), 1.65) * uCursorActive;
  }

  float targetEnergy = clamp(max(cursorFlash * 1.15, kinetic), 0.0, 1.0);
  float decayRate = pow(0.14, dt);
  energy = max(energy * decayRate, targetEnergy);

  gl_FragColor = vec4(pos, clamp(energy, 0.0, 1.0));
}
`;

// Crisp Individually-Visible GPU Particle Shaders with Smooth Neck-Pivot Head Tracking
const renderVertexShader = /* glsl */ `
attribute vec2 aRefUv;
attribute vec4 aBaseColor;
attribute vec4 aMeta;

uniform sampler2D uPosTex;
uniform float uTime;
uniform float uPixelRatio;
uniform float uSceneReveal;
uniform vec3 uHeadPivot;
uniform float uHeadYaw;
uniform float uHeadPitch;

varying vec3 vColor;
varying float vAlpha;
varying float vEnergy;
varying float vTier;

${GLSL_HEAD_ROTATION}

void main() {
  vec4 posData = texture2D(uPosTex, aRefUv);
  vec3 simPos = posData.xyz;
  float energy = posData.w;

  // Apply smooth cursor-tracking yaw & pitch rotation around the neck pivot
  // using anatomical rest height (position.y) so idle drift & dispersion remain intact
  float hw = computeHeadWeight(position.y);
  vec3 worldPos = hw > 0.001
    ? rotateAroundPivot(simPos, uHeadPivot, uHeadYaw * hw, uHeadPitch * hw)
    : simPos;

  float tier = floor(aMeta.w);
  float sizeWeight = fract(aMeta.w);

  float reveal = smoothstep(0.0, 1.0, uSceneReveal);
  vec3 animatedPos = mix(worldPos * vec3(1.05, 0.95, 1.05) + vec3(0.0, -0.32, 0.0), worldPos, reveal);

  vec4 mvPosition = modelViewMatrix * vec4(animatedPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float basePx = 2.0;
  if (tier == 2.0) {
    basePx = 7.8 + sizeWeight * 6.2;
  } else if (tier == 0.0) {
    basePx = 1.9 + sizeWeight * 1.8;
  } else if (tier == 1.0) {
    basePx = 1.7 + sizeWeight * 2.0;
  } else {
    basePx = 1.6 + sizeWeight * 2.4;
  }

  float seed = fract(sin(dot(aRefUv, vec2(12.9898, 78.233))) * 43758.5453);
  float twinkle = 0.84 + 0.16 * sin(uTime * (2.2 + seed * 3.8) + seed * 31.4);
  float energyBoost = 1.0 + energy * (tier == 2.0 ? 0.50 : 0.95);

  float pointSize = basePx * energyBoost * twinkle * uPixelRatio * (5.6 / max(-mvPosition.z, 1.0));
  gl_PointSize = clamp(pointSize, 1.15, 28.0);

  // Kinetic energy color cascade (true linear HDR):
  // Incandescent warm amber/gold cores transitioning dynamically into electric cyan, hot magenta & violet
  vec3 warmGold = vec3(1.38, 0.84, 0.16);
  vec3 moltenAmber = vec3(1.28, 0.34, 0.04);
  vec3 electricCyan = vec3(0.04, 0.92, 1.32);
  vec3 hotMagenta = vec3(1.22, 0.08, 0.56);
  vec3 deepViolet = vec3(0.48, 0.14, 1.12);

  vec3 excitedCol;
  float phase = fract(seed * 1.7 + energy * 0.55);
  if (energy > 0.64) {
    float k = smoothstep(0.64, 1.0, energy);
    vec3 hotEdge = mix(electricCyan, moltenAmber, smoothstep(0.22, 0.78, phase));
    excitedCol = mix(hotEdge, warmGold, k * 0.82);
  } else if (energy > 0.24) {
    float k = smoothstep(0.24, 0.64, energy);
    vec3 midTone = mix(hotMagenta, electricCyan, smoothstep(0.15, 0.85, phase));
    excitedCol = mix(midTone, moltenAmber, k * 0.38);
  } else {
    excitedCol = mix(deepViolet, hotMagenta, phase);
  }

  float restGain = (tier == 2.0) ? 1.24 : (tier == 0.0 ? 0.84 : 0.66);
  vec3 restCol = aBaseColor.rgb * restGain;
  vColor = mix(restCol, excitedCol * (1.0 + energy * 0.58), smoothstep(0.04, 0.82, energy));

  vAlpha = aBaseColor.a * reveal * (tier == 2.0 ? 0.96 : 0.72 + energy * 0.35);
  vEnergy = energy;
  vTier = tier;
}
`;

const renderFragmentShader = /* glsl */ `
precision highp float;

varying vec3 vColor;
varying float vAlpha;
varying float vEnergy;
varying float vTier;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float dist = length(uv);
  if (dist > 0.5) discard;

  if (vTier == 2.0) {
    float core = exp(-dist * dist * 56.0);
    float halo = exp(-dist * dist * 13.0) * 0.48;
    float crossH = exp(-abs(uv.y) * 32.0) * exp(-abs(uv.x) * 7.5);
    float crossV = exp(-abs(uv.x) * 32.0) * exp(-abs(uv.y) * 7.5);
    float flare = (crossH + crossV) * 0.42;
    float intensity = core * 1.25 + halo + flare;
    vec3 col = mix(vColor, vec3(1.15, 0.98, 0.85), clamp(core * 0.65 + vEnergy * 0.25, 0.0, 1.0));
    gl_FragColor = vec4(col * intensity, clamp(intensity * vAlpha, 0.0, 1.0));
  } else {
    float core = exp(-dist * dist * 40.0);
    float halo = exp(-dist * dist * 11.0) * 0.32;
    float alpha = (core + halo) * vAlpha;
    vec3 col = mix(vColor, vec3(1.15, 0.96, 0.82), clamp(core * (0.22 + vEnergy * 0.55), 0.0, 1.0));
    gl_FragColor = vec4(col * (0.85 + core * 0.55), clamp(alpha, 0.0, 1.0));
  }
}
`;

export interface ParticleHumanoidSystem {
  points: THREE.Points;
  update: (
    renderer: THREE.WebGLRenderer,
    time: number,
    delta: number,
    cursorPos: THREE.Vector3,
    cursorVel: THREE.Vector3,
    cursorActive: number,
    sceneReveal: number,
    headYaw: number,
    headPitch: number
  ) => void;
  setPixelRatio: (dpr: number) => void;
  dispose: () => void;
}

export function createParticleHumanoid(renderer: THREE.WebGLRenderer): ParticleHumanoidSystem {
  const texSize = 160; // 25,600 GPU particles
  const data = generateBustParticles(texSize);

  const gl = renderer.getContext();
  const isWebGL2 = renderer.capabilities.isWebGL2;
  const hasFloatFBO = isWebGL2
    ? !!gl.getExtension("EXT_color_buffer_float")
    : !!gl.getExtension("WEBGL_color_buffer_float");
  const rtType = hasFloatFBO ? THREE.FloatType : THREE.HalfFloatType;

  const restPosTex = new THREE.DataTexture(
    data.restPositions,
    texSize,
    texSize,
    THREE.RGBAFormat,
    THREE.FloatType
  );
  restPosTex.needsUpdate = true;
  restPosTex.minFilter = THREE.NearestFilter;
  restPosTex.magFilter = THREE.NearestFilter;

  const normalMetaTex = new THREE.DataTexture(
    data.normalsAndMeta,
    texSize,
    texSize,
    THREE.RGBAFormat,
    THREE.FloatType
  );
  normalMetaTex.needsUpdate = true;
  normalMetaTex.minFilter = THREE.NearestFilter;
  normalMetaTex.magFilter = THREE.NearestFilter;

  const rtOptions: THREE.RenderTargetOptions = {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    format: THREE.RGBAFormat,
    type: rtType,
    depthBuffer: false,
    stencilBuffer: false,
  };

  let posRead = new THREE.WebGLRenderTarget(texSize, texSize, rtOptions);
  let posWrite = new THREE.WebGLRenderTarget(texSize, texSize, rtOptions);
  let velRead = new THREE.WebGLRenderTarget(texSize, texSize, rtOptions);
  let velWrite = new THREE.WebGLRenderTarget(texSize, texSize, rtOptions);

  const simScene = new THREE.Scene();
  const simCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);

  const initMat = new THREE.ShaderMaterial({
    vertexShader: simVertexShader,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uInitTex;
      uniform float uZero;
      void main() {
        if (uZero > 0.5) {
          gl_FragColor = vec4(0.0);
        } else {
          vec4 d = texture2D(uInitTex, vUv);
          gl_FragColor = vec4(d.xyz, 0.0);
        }
      }
    `,
    uniforms: {
      uInitTex: { value: restPosTex },
      uZero: { value: 0 },
    },
  });

  const simMesh = new THREE.Mesh(quadGeo, initMat);
  simScene.add(simMesh);

  const prevTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(posRead);
  renderer.render(simScene, simCam);
  renderer.setRenderTarget(posWrite);
  renderer.render(simScene, simCam);
  initMat.uniforms.uZero.value = 1;
  renderer.setRenderTarget(velRead);
  renderer.render(simScene, simCam);
  renderer.setRenderTarget(velWrite);
  renderer.render(simScene, simCam);
  renderer.setRenderTarget(prevTarget);
  initMat.dispose();

  // Cervical neck pivot in world coordinates
  const headPivot = new THREE.Vector3(0.0, -0.62, 0.15);

  const velUniforms = {
    uPosTex: { value: posRead.texture },
    uVelTex: { value: velRead.texture },
    uRestPosTex: { value: restPosTex },
    uNormalMetaTex: { value: normalMetaTex },
    uTime: { value: 0 },
    uDelta: { value: 0.016 },
    uCursorPos: { value: new THREE.Vector3(99, 99, 0) },
    uCursorVel: { value: new THREE.Vector3() },
    uCursorActive: { value: 0 },
    uCursorSpeed: { value: 0 },
    uHeadPivot: { value: headPivot },
    uHeadYaw: { value: 0 },
    uHeadPitch: { value: 0 },
  };
  const velMat = new THREE.ShaderMaterial({
    vertexShader: simVertexShader,
    fragmentShader: velocitySimFragmentShader,
    uniforms: velUniforms,
  });

  const posUniforms = {
    uPosTex: { value: posRead.texture },
    uVelTex: { value: velWrite.texture },
    uRestPosTex: { value: restPosTex },
    uDelta: { value: 0.016 },
    uCursorPos: { value: new THREE.Vector3(99, 99, 0) },
    uCursorActive: { value: 0 },
    uCursorSpeed: { value: 0 },
    uHeadPivot: { value: headPivot },
    uHeadYaw: { value: 0 },
    uHeadPitch: { value: 0 },
  };
  const posMat = new THREE.ShaderMaterial({
    vertexShader: simVertexShader,
    fragmentShader: positionSimFragmentShader,
    uniforms: posUniforms,
  });

  const count = data.count;
  const positions = new Float32Array(count * 3);
  const refUvs = new Float32Array(count * 2);
  const colors = new Float32Array(count * 4);
  const metas = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const ix = i % texSize;
    const iy = Math.floor(i / texSize);
    refUvs[i * 2 + 0] = (ix + 0.5) / texSize;
    refUvs[i * 2 + 1] = (iy + 0.5) / texSize;

    const i4 = i * 4;
    positions[i * 3 + 0] = data.restPositions[i4 + 0];
    positions[i * 3 + 1] = data.restPositions[i4 + 1];
    positions[i * 3 + 2] = data.restPositions[i4 + 2];

    colors[i4 + 0] = data.baseColors[i4 + 0];
    colors[i4 + 1] = data.baseColors[i4 + 1];
    colors[i4 + 2] = data.baseColors[i4 + 2];
    colors[i4 + 3] = data.baseColors[i4 + 3];

    metas[i4 + 0] = data.normalsAndMeta[i4 + 0];
    metas[i4 + 1] = data.normalsAndMeta[i4 + 1];
    metas[i4 + 2] = data.normalsAndMeta[i4 + 2];
    metas[i4 + 3] = data.normalsAndMeta[i4 + 3];
  }

  const pointsGeo = new THREE.BufferGeometry();
  pointsGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  pointsGeo.setAttribute("aRefUv", new THREE.BufferAttribute(refUvs, 2));
  pointsGeo.setAttribute("aBaseColor", new THREE.BufferAttribute(colors, 4));
  pointsGeo.setAttribute("aMeta", new THREE.BufferAttribute(metas, 4));
  pointsGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -1.0, 0), 4.0);

  const renderUniforms = {
    uPosTex: { value: posRead.texture },
    uTime: { value: 0 },
    uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    uSceneReveal: { value: 0 },
    uHeadPivot: { value: headPivot },
    uHeadYaw: { value: 0 },
    uHeadPitch: { value: 0 },
  };

  const renderMat = new THREE.ShaderMaterial({
    vertexShader: renderVertexShader,
    fragmentShader: renderFragmentShader,
    uniforms: renderUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(pointsGeo, renderMat);
  points.frustumCulled = false;
  points.renderOrder = 3;

  const update = (
    activeRenderer: THREE.WebGLRenderer,
    time: number,
    delta: number,
    cursorPos: THREE.Vector3,
    cursorVel: THREE.Vector3,
    cursorActive: number,
    sceneReveal: number,
    headYaw: number,
    headPitch: number
  ) => {
    const cursorSpeed = cursorVel.length();
    const savedTarget = activeRenderer.getRenderTarget();

    velUniforms.uPosTex.value = posRead.texture;
    velUniforms.uVelTex.value = velRead.texture;
    velUniforms.uTime.value = time;
    velUniforms.uDelta.value = delta;
    velUniforms.uCursorPos.value.copy(cursorPos);
    velUniforms.uCursorVel.value.copy(cursorVel);
    velUniforms.uCursorActive.value = cursorActive;
    velUniforms.uCursorSpeed.value = cursorSpeed;
    velUniforms.uHeadYaw.value = headYaw;
    velUniforms.uHeadPitch.value = headPitch;

    simMesh.material = velMat;
    activeRenderer.setRenderTarget(velWrite);
    activeRenderer.render(simScene, simCam);

    posUniforms.uPosTex.value = posRead.texture;
    posUniforms.uVelTex.value = velWrite.texture;
    posUniforms.uDelta.value = delta;
    posUniforms.uCursorPos.value.copy(cursorPos);
    posUniforms.uCursorActive.value = cursorActive;
    posUniforms.uCursorSpeed.value = cursorSpeed;
    posUniforms.uHeadYaw.value = headYaw;
    posUniforms.uHeadPitch.value = headPitch;

    simMesh.material = posMat;
    activeRenderer.setRenderTarget(posWrite);
    activeRenderer.render(simScene, simCam);

    activeRenderer.setRenderTarget(savedTarget);

    const tmpV = velRead;
    velRead = velWrite;
    velWrite = tmpV;

    const tmpP = posRead;
    posRead = posWrite;
    posWrite = tmpP;

    renderUniforms.uPosTex.value = posRead.texture;
    renderUniforms.uTime.value = time;
    renderUniforms.uSceneReveal.value = sceneReveal;
    renderUniforms.uHeadYaw.value = headYaw;
    renderUniforms.uHeadPitch.value = headPitch;
  };

  const setPixelRatio = (dpr: number) => {
    renderUniforms.uPixelRatio.value = dpr;
  };

  const dispose = () => {
    pointsGeo.dispose();
    renderMat.dispose();
    quadGeo.dispose();
    velMat.dispose();
    posMat.dispose();
    restPosTex.dispose();
    normalMetaTex.dispose();
    posRead.dispose();
    posWrite.dispose();
    velRead.dispose();
    velWrite.dispose();
  };

  return { points, update, setPixelRatio, dispose };
}
