/*!
 * Psykter — WebGPU Cinematic Opening Intro (psykter.net)
 * Pure WebGPU + WGSL, zero third-party dependencies, CSP-safe (no <style> tags).
 * Drop-in usage: include via external script tag with defer
 */
(function () {
  'use strict';

  // =========================================================================
  // 1. CONFIGURATION (Art-Director & Integration Knobs)
  // =========================================================================
  const CONFIG = {
    durationSec: 12.0,           // Total scripted timeline duration (seconds)
    skipFadeSec: 0.6,            // Fade duration when user skips
    fallbackFadeSec: 0.9,        // Calm fade duration when WebGPU is unavailable
    reducedMotionFadeSec: 0.45,  // Brief fade when prefers-reduced-motion is set

    // Handoff color — matches psykter.net CSS --bg (#04050d)
    bgHex: '#04050d',
    bgRgb: [4, 5, 13],

    // Wordmark overlay (rendered in crisp HTML/CSS over the settling final frame)
    wordmarkTitle: 'PSYKTER',
    wordmarkSubtitle: "PSYKTER'S SPACE \u00b7 COMMUNITY HUB",
    fontFamily: "'Space Grotesk', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    skipLabel: 'Skip intro',

    // Soft procedural audio cue (Web Audio, no files). Off until the visitor turns Sound on.
    audioEnabled: true,          // false hides the Sound toggle and never creates an AudioContext
    audioVolume: 1.0,            // multiplier on the score; 1.0 peaks near -18 dBFS
    audioStorageKey: 'psykter_intro_sound_v1',
    soundLabel: 'Sound',

    // Final beat: morph the wordmark into the site's real hero headline
    heroSelector: '.hero h1',
    morphSec: 1.5,               // length of the wordmark-to-headline move, ending with the intro

    // Session & URL controls
    sessionKey: 'psykter_intro_seen_v1',
    oncePerSession: true,
    forceParam: 'intro',         // ?intro=1 forces playback even if already seen

    // Palette (linear HDR RGB — deep space navy, starlight silver, cool system blues, muted steel)
    palette: {
      abyss:      [0.0012, 0.0015, 0.0040], // #04050d in linear
      navyDeep:   [0.0028, 0.0065, 0.0160],
      dustSteel:  [0.0085, 0.0195, 0.0390],
      steelBase:  [0.022,  0.035,  0.056 ],
      steelSpec:  [0.32,   0.46,   0.64  ],
      systemBlue: [0.11,   0.32,   0.58  ],
      iceGlow:    [0.38,   0.62,   0.84  ],
      starlight:  [0.86,   0.91,   0.98  ],
    },

    // Performance tuning
    maxDprDesktop: 1.75,
    maxDprMobile: 1.5,
    desktopParticles: 12288,
    mobileParticles: 4096,
    desktopRenderScale: 1.0,
    mobileRenderScale: 0.75,
    minRenderScale: 0.5,
    bloomStrength: 0.44,
    exposure: 1.00,
  };

  // Allow optional page-level override via window.PSYKTER_INTRO_CONFIG
  if (typeof window !== 'undefined' && window.PSYKTER_INTRO_CONFIG && typeof window.PSYKTER_INTRO_CONFIG === 'object') {
    Object.assign(CONFIG, window.PSYKTER_INTRO_CONFIG);
  }

  // =========================================================================
  // 2. URL & SESSION GUARDS
  // =========================================================================
  const params = new URLSearchParams(window.location.search);
  const captureMode = params.get('capture') === '1';
  const forceIntro = params.get(CONFIG.forceParam) === '1' || captureMode;
  const disableGpuTest = params.get('nogpu') === '1';

  const debugHandle = {
    ready: false,
    active: false,
    skipped: false,
    fallback: false,
    errors: [],
    renderAt: null,
    captureAt: null,
    skip: null,
    audioState: 'off',
    audioPeak: 0,
    audioClosed: false,
    morph: null,
  };
  window.__psykterIntro = debugHandle;

  function safeSessionGet(key) {
    try { return window.sessionStorage.getItem(key); } catch (_) { return null; }
  }
  function safeSessionSet(key, val) {
    try { window.sessionStorage.setItem(key, val); } catch (_) {}
  }

  if (!forceIntro && CONFIG.oncePerSession && safeSessionGet(CONFIG.sessionKey) === '1') {
    return;
  }

  const prefersReducedMotion = !captureMode &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // =========================================================================
  // 3. OVERLAY DOM CONSTRUCTION (100% CSSOM — zero <style> tags for strict CSP)
  // =========================================================================
  function createOverlay() {
    const root = document.createElement('div');
    root.id = 'psykter-intro-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Psykter opening sequence');
    const rs = root.style;
    rs.position = 'fixed';
    rs.inset = '0';
    rs.zIndex = '2147483640';
    rs.backgroundColor = CONFIG.bgHex;
    rs.overflow = 'hidden';
    rs.opacity = '1';
    rs.transition = 'none';
    rs.userSelect = 'none';
    rs.webkitUserSelect = 'none';
    rs.touchAction = 'none';
    rs.fontFamily = CONFIG.fontFamily;

    const canvas = document.createElement('canvas');
    const cs = canvas.style;
    cs.position = 'absolute';
    cs.inset = '0';
    cs.width = '100%';
    cs.height = '100%';
    cs.display = 'block';
    root.appendChild(canvas);

    // Optional 2D mirror canvas used only in ?capture=1 headless readback mode
    let mirrorCanvas = null;
    if (captureMode) {
      mirrorCanvas = document.createElement('canvas');
      const ms = mirrorCanvas.style;
      ms.position = 'absolute';
      ms.inset = '0';
      ms.width = '100%';
      ms.height = '100%';
      ms.display = 'block';
      ms.pointerEvents = 'none';
      root.appendChild(mirrorCanvas);
    }

    // Wordmark container (crisp HTML/CSS text overlaid on final settling frame)
    const wmWrap = document.createElement('div');
    const ws = wmWrap.style;
    ws.position = 'absolute';
    ws.inset = '0';
    ws.display = 'flex';
    ws.flexDirection = 'column';
    ws.alignItems = 'center';
    ws.justifyContent = 'center';
    ws.pointerEvents = 'none';
    ws.opacity = '0';
    ws.transform = 'translate3d(0, 10px, 0)';
    ws.willChange = 'opacity, transform';
    ws.padding = '24px';
    ws.textAlign = 'center';

    const wmGroup = document.createElement('div');
    const gs = wmGroup.style;
    gs.display = 'flex';
    gs.flexDirection = 'column';
    gs.alignItems = 'center';
    gs.transformOrigin = '0 0';
    gs.willChange = 'transform, opacity';

    const title = document.createElement('div');
    title.textContent = CONFIG.wordmarkTitle;
    const ts = title.style;
    ts.color = '#eef1ff';
    ts.fontSize = 'clamp(2.1rem, 6.2vw, 4.4rem)';
    ts.fontWeight = '600';
    ts.letterSpacing = '0.38em';
    ts.paddingLeft = '0.38em';
    ts.lineHeight = '1.08';
    ts.textShadow = '0 0 36px rgba(108, 168, 224, 0.34), 0 0 12px rgba(215, 232, 250, 0.22)';
    wmGroup.appendChild(title);

    const rule = document.createElement('div');
    const rus = rule.style;
    rus.width = 'clamp(90px, 18vw, 180px)';
    rus.height = '1px';
    rus.margin = '18px 0 16px';
    rus.background = 'linear-gradient(90deg, rgba(130,175,215,0), rgba(168,204,235,0.55), rgba(130,175,215,0))';
    wmGroup.appendChild(rule);

    const sub = document.createElement('div');
    sub.textContent = CONFIG.wordmarkSubtitle;
    const ss = sub.style;
    ss.color = '#a8b8d6';
    ss.fontSize = 'clamp(0.68rem, 1.35vw, 0.86rem)';
    ss.fontWeight = '500';
    ss.letterSpacing = '0.30em';
    ss.paddingLeft = '0.30em';
    ss.textTransform = 'uppercase';
    wmGroup.appendChild(sub);
    wmWrap.appendChild(wmGroup);

    root.appendChild(wmWrap);

    // Bottom-right controls: Sound (left) then Skip. DOM order keeps Skip as the first <button>.
    const controls = document.createElement('div');
    const cts = controls.style;
    cts.position = 'absolute';
    cts.right = '24px';
    cts.bottom = '22px';
    cts.zIndex = '5';
    cts.display = 'flex';
    cts.flexDirection = 'row-reverse';
    cts.alignItems = 'center';
    cts.gap = '10px';

    // Subtle Skip button
    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.textContent = CONFIG.skipLabel;
    skipBtn.setAttribute('aria-label', CONFIG.skipLabel);
    const bs = skipBtn.style;
    bs.position = 'relative';
    bs.padding = '8px 16px';
    bs.borderRadius = '9999px';
    bs.border = '1px solid rgba(154, 178, 208, 0.24)';
    bs.background = 'rgba(6, 10, 20, 0.45)';
    bs.color = 'rgba(210, 224, 242, 0.78)';
    bs.fontFamily = CONFIG.fontFamily;
    bs.fontSize = '12px';
    bs.fontWeight = '500';
    bs.letterSpacing = '0.12em';
    bs.textTransform = 'uppercase';
    bs.cursor = 'pointer';
    bs.backdropFilter = 'blur(8px)';
    bs.webkitBackdropFilter = 'blur(8px)';
    bs.transition = 'opacity 0.35s ease, color 0.2s ease, border-color 0.2s ease, background 0.2s ease';
    bs.opacity = '0.88';

    skipBtn.addEventListener('mouseenter', () => {
      bs.color = '#eef1ff';
      bs.borderColor = 'rgba(176, 208, 238, 0.5)';
      bs.background = 'rgba(12, 20, 36, 0.68)';
    });
    skipBtn.addEventListener('mouseleave', () => {
      bs.color = 'rgba(210, 224, 242, 0.78)';
      bs.borderColor = 'rgba(154, 178, 208, 0.24)';
      bs.background = 'rgba(6, 10, 20, 0.45)';
    });

    controls.appendChild(skipBtn);

    let soundBtn = null;
    if (CONFIG.audioEnabled) {
      soundBtn = document.createElement('button');
      soundBtn.type = 'button';
      soundBtn.id = 'psykter-intro-sound';
      soundBtn.setAttribute('aria-pressed', 'false');
      soundBtn.setAttribute('aria-label', CONFIG.soundLabel + ' off');
      const sbs = soundBtn.style;
      sbs.position = 'relative';
      sbs.display = 'inline-flex';
      sbs.alignItems = 'center';
      sbs.gap = '7px';
      sbs.padding = '8px 14px';
      sbs.borderRadius = '9999px';
      sbs.border = '1px solid rgba(154, 178, 208, 0.24)';
      sbs.background = 'rgba(6, 10, 20, 0.45)';
      sbs.color = 'rgba(210, 224, 242, 0.78)';
      sbs.fontFamily = CONFIG.fontFamily;
      sbs.fontSize = '12px';
      sbs.fontWeight = '500';
      sbs.letterSpacing = '0.12em';
      sbs.textTransform = 'uppercase';
      sbs.cursor = 'pointer';
      sbs.backdropFilter = 'blur(8px)';
      sbs.webkitBackdropFilter = 'blur(8px)';
      sbs.transition = 'opacity 0.35s ease, color 0.2s ease, border-color 0.2s ease, background 0.2s ease';
      sbs.opacity = '0.88';

      const svgNS = 'http://www.w3.org/2000/svg';
      const icon = document.createElementNS(svgNS, 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('width', '14');
      icon.setAttribute('height', '14');
      icon.setAttribute('aria-hidden', 'true');
      icon.style.display = 'block';
      icon.style.flex = '0 0 auto';
      const speaker = document.createElementNS(svgNS, 'path');
      speaker.setAttribute('d', 'M4 9.2h3.1L12 5.4v13.2L7.1 14.8H4z');
      speaker.setAttribute('fill', 'currentColor');
      const wave = document.createElementNS(svgNS, 'path');
      wave.setAttribute('d', 'M15.2 8.6c1.3 1 2 2.4 2 3.4s-.7 2.4-2 3.4');
      wave.setAttribute('fill', 'none');
      wave.setAttribute('stroke', 'currentColor');
      wave.setAttribute('stroke-width', '1.6');
      wave.setAttribute('stroke-linecap', 'round');
      const mute = document.createElementNS(svgNS, 'path');
      mute.setAttribute('d', 'M15.4 9.2l5 5.6M20.4 9.2l-5 5.6');
      mute.setAttribute('fill', 'none');
      mute.setAttribute('stroke', 'currentColor');
      mute.setAttribute('stroke-width', '1.6');
      mute.setAttribute('stroke-linecap', 'round');
      icon.appendChild(speaker);
      icon.appendChild(wave);
      icon.appendChild(mute);
      soundBtn.appendChild(icon);

      const soundLabelEl = document.createElement('span');
      soundLabelEl.textContent = CONFIG.soundLabel;
      soundBtn.appendChild(soundLabelEl);
      soundBtn._wave = wave;
      soundBtn._mute = mute;

      soundBtn.addEventListener('mouseenter', () => {
        sbs.color = '#eef1ff';
        sbs.borderColor = 'rgba(176, 208, 238, 0.5)';
        sbs.background = 'rgba(12, 20, 36, 0.68)';
      });
      soundBtn.addEventListener('mouseleave', () => {
        sbs.color = 'rgba(210, 224, 242, 0.78)';
        sbs.borderColor = 'rgba(154, 178, 208, 0.24)';
        sbs.background = 'rgba(6, 10, 20, 0.45)';
      });
      controls.appendChild(soundBtn);
    }

    root.appendChild(controls);

    return { root, canvas, mirrorCanvas, wmWrap, wmGroup, title, rule, sub, skipBtn, soundBtn, controls };
  }

  // =========================================================================
  // 4. MATH & TIMELINE HELPERS
  // =========================================================================
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smoothstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const smootherstep = (e0, e1, x) => {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * t * (t * (t * 6 - 15) + 10);
  };

  function v3Norm(v) {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }
  function v3Sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function v3Cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  }
  function v3Dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

  function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad * 0.5);
    const nf = 1.0 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, far * nf, -1,
      0, 0, near * far * nf, 0,
    ]);
  }

  function mat4LookAt(eye, target, up) {
    const z = v3Norm(v3Sub(eye, target));
    const x = v3Norm(v3Cross(up, z));
    const y = v3Cross(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -v3Dot(x, eye), -v3Dot(y, eye), -v3Dot(z, eye), 1,
    ]);
  }

  function mat4Mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        o[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return o;
  }

  // Evaluate scripted camera & narrative beat parameters at time t (seconds)
  function evaluateTimeline(t) {
    const dur = CONFIG.durationSec;
    const u = clamp(t / dur, 0, 1);

    // Portal sits at (0, 0.25, -22)
    const portalZ = -22.0;

    // Camera Z glide: starts far in deep void (26), glides toward and smoothly through aperture (-25.5)
    // Slow contemplative start, deliberate glide through the ring during beats 3-4
    const p1 = smootherstep(0.0, 0.44, u);
    const p2 = smootherstep(0.52, 0.82, u);
    const camZ = lerp(28.0, 6.0, p1) + lerp(0.0, -32.0, p2);

    // Subtle lateral & vertical documentary drift that centers cleanly as we enter the portal
    const centerLock = 1.0 - smootherstep(0.50, 0.78, u);
    const camX = (-2.4 * Math.cos(u * 2.1) + 0.6 * Math.sin(u * 3.8)) * centerLock;
    const camY = (1.15 * Math.cos(u * 1.7) + 0.30) * centerLock + 0.25;

    // Look target gently settles onto portal core (0, 0.25, -22) then looks ahead into the void beyond (-48)
    const lookZ = lerp(portalZ, -52.0, smootherstep(0.68, 0.86, u));
    const lookX = 0.35 * Math.sin(u * 2.4) * centerLock;
    const lookY = 0.25 + 0.18 * Math.cos(u * 1.9) * centerLock;

    // Scene fade-in from #04050d void
    const sceneFadeIn = smoothstep(0.0, 0.16, u);

    // Portal visibility & volumetric shaft build
    const portalPresence = smoothstep(0.08, 0.40, u);
    const shaftStrength = smoothstep(0.18, 0.56, u) * (1.0 - smoothstep(0.76, 0.89, u));

    // Frequency resonance pulse wave: launches at u = 0.40 (~4.8s), expands cleanly through Beat 3 until u = 0.74 (~8.9s)
    const pulseProgress = clamp((u - 0.40) / 0.34, 0, 1);

    // Aperture passage light bloom: soft restrained swell as camera crosses z = -22 (around u = 0.66..0.79)
    const passageIn = smoothstep(0.64, 0.72, u);
    const passageOut = 1.0 - smoothstep(0.72, 0.81, u);
    const passageBloom = passageIn * passageOut;

    // Handoff to #04050d background (settles cleanly to #04050d by u = 0.83 / ~10.0s before wordmark hold & dissolve)
    const handoffMix = smootherstep(0.71, 0.83, u);

    // HTML/CSS Wordmark envelope: fades in at 0.75 (9.0s), holds, fades out by 0.94 (11.3s)
    const wmIn = smootherstep(0.75, 0.83, u);
    const wmOut = 1.0 - smootherstep(0.89, 0.95, u);
    const wordmarkAlpha = wmIn * wmOut;
    const wordmarkLift = lerp(10.0, 0.0, wmIn);

    // Morph window: last CONFIG.morphSec seconds. Wordmark stays visible while it travels,
    // then crossfades as the overlay dissolves onto the real headline.
    const morphStart = Math.max(0, dur - CONFIG.morphSec);
    const morphP = smootherstep(morphStart, dur - 0.55, t);
    // Stay readable while travelling, then crossfade into the real headline.
    const morphWordmarkAlpha = wmIn * (1.0 - smootherstep(dur - 0.72, dur - 0.08, t));
    // Hold the veil until the wordmark has nearly arrived, then dissolve.
    const morphOverlayOpacity = 1.0 - smootherstep(dur - 0.85, dur, t);

    // Final overlay dissolve into psykter.net (0.91 -> 1.00 = 10.9s -> 12.0s)
    const overlayOpacity = 1.0 - smootherstep(0.91, 1.0, u);

    // Skip button fades out gracefully once the handoff begins
    const skipOpacity = (1.0 - smoothstep(0.74, 0.84, u)) * 0.88;

    return {
      u,
      camPos: [camX, camY, camZ],
      lookTarget: [lookX, lookY, lookZ],
      sceneFadeIn,
      portalPresence,
      shaftStrength,
      pulseProgress,
      passageBloom,
      handoffMix,
      wordmarkAlpha,
      wordmarkLift,
      overlayOpacity,
      skipOpacity,
      morphP,
      morphWordmarkAlpha,
      morphOverlayOpacity,
      time: t,
    };
  }

  // =========================================================================
  // 5. WGSL SHADERS (vec4/mat4-only uniform structs)
  // =========================================================================
  const UNIFORMS_WGSL = /* wgsl */`
struct Uniforms {
  viewProj: mat4x4f,
  camPos:   vec4f, // xyz, time
  camRight: vec4f, // xyz, aspect
  camUp:    vec4f, // xyz, tanHalfFov
  camFwd:   vec4f, // xyz, dt
  beats:    vec4f, // x: sceneFadeIn, y: portalPresence, z: shaftStrength, w: pulseProgress
  finish:   vec4f, // x: passageBloom, y: handoffMix, z: exposure, w: bloomStrength
  res:      vec4f, // x: width, y: height, z: qualityFlag (1=desktop,0=mobile), w: particleCount
};
`;

  const FULLSCREEN_VS_WGSL = /* wgsl */`
struct VSOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};
@vertex fn vs_main(@builtin(vertex_index) vid: u32) -> VSOut {
  var p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  var out: VSOut;
  out.pos = vec4f(p[vid], 0.0, 1.0);
  out.uv = vec2f(p[vid].x * 0.5 + 0.5, 0.5 - p[vid].y * 0.5);
  return out;
}
`;

  const PARTICLE_COMPUTE_WGSL = /* wgsl */`
${UNIFORMS_WGSL}

struct Particle {
  posPhase: vec4f, // xyz = world pos, w = phase
  velSize:  vec4f, // xyz = velocity,  w = base size
};

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read_write> particles: array<Particle>;

fn hash31(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn curlField(p: vec3f, t: f32) -> vec3f {
  let s = p * 0.085 + vec3f(t * 0.04, -t * 0.03, t * 0.02);
  let cx = sin(s.y * 1.7 + cos(s.z * 1.3)) - cos(s.z * 1.9 + sin(s.x * 1.1));
  let cy = sin(s.z * 1.5 + cos(s.x * 1.4)) - cos(s.x * 1.7 + sin(s.y * 1.2));
  let cz = sin(s.x * 1.6 + cos(s.y * 1.5)) - cos(s.y * 1.8 + sin(s.z * 1.3));
  return vec3f(cx, cy, cz) * 0.36;
}

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= u32(u.res.w)) { return; }

  var p = particles[idx];
  let dt = clamp(u.camFwd.w, 0.001, 0.05);
  let t = u.camPos.w;

  let curl = curlField(p.posPhase.xyz, t);
  let portalCenter = vec3f(0.0, 0.25, -22.0);
  let toPortal = portalCenter - p.posPhase.xyz;
  let distP = length(toPortal) + 0.001;
  let gentlePull = (toPortal / distP) * (0.14 / (1.0 + distP * 0.06));

  let vel = mix(p.velSize.xyz, curl + gentlePull, 0.08);
  var pos = p.posPhase.xyz + vel * dt;

  // Keep motes wrapped softly around the active corridor
  let camZ = u.camPos.z;
  if (pos.z > camZ + 14.0) { pos.z -= 64.0; }
  if (pos.z < camZ - 50.0) { pos.z += 64.0; }
  if (abs(pos.x) > 26.0)   { pos.x = -pos.x * 0.85; }
  if (abs(pos.y) > 16.0)   { pos.y = -pos.y * 0.85; }

  p.posPhase = vec4f(pos, fract(p.posPhase.w + dt * 0.12));
  p.velSize = vec4f(vel, p.velSize.w);
  particles[idx] = p;
}
`;

  const pal = CONFIG.palette;
  const v3Lit = (a) => `vec3f(${a[0].toFixed(4)}, ${a[1].toFixed(4)}, ${a[2].toFixed(4)})`;

  const SCENE_WGSL = /* wgsl */`
${UNIFORMS_WGSL}
${FULLSCREEN_VS_WGSL}

@group(0) @binding(0) var<uniform> u: Uniforms;

const COL_ABYSS       = ${v3Lit(pal.abyss)};
const COL_NAVY_DEEP   = ${v3Lit(pal.navyDeep)};
const COL_DUST_STEEL  = ${v3Lit(pal.dustSteel)};
const COL_STEEL_BASE  = ${v3Lit(pal.steelBase)};
const COL_STEEL_SPEC  = ${v3Lit(pal.steelSpec)};
const COL_SYSTEM_BLUE = ${v3Lit(pal.systemBlue)};
const COL_ICE_GLOW    = ${v3Lit(pal.iceGlow)};
const COL_STARLIGHT   = ${v3Lit(pal.starlight)};
const PORTAL_POS      = vec3f(0.0, 0.25, -22.0);

fn hash21(p: vec2f) -> f32 {
  var q = fract(p * vec2f(123.34, 456.21));
  q += dot(q, q + 45.32);
  return fract(q.x * q.y);
}

fn hash31(p: vec3f) -> f32 {
  var q = fract(p * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

fn noise3(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let w = f * f * (3.0 - 2.0 * f);
  let n000 = hash31(i + vec3f(0.0, 0.0, 0.0));
  let n100 = hash31(i + vec3f(1.0, 0.0, 0.0));
  let n010 = hash31(i + vec3f(0.0, 1.0, 0.0));
  let n110 = hash31(i + vec3f(1.0, 1.0, 0.0));
  let n001 = hash31(i + vec3f(0.0, 0.0, 1.0));
  let n101 = hash31(i + vec3f(1.0, 0.0, 1.0));
  let n011 = hash31(i + vec3f(0.0, 1.0, 1.0));
  let n111 = hash31(i + vec3f(1.0, 1.0, 1.0));
  let nx00 = mix(n000, n100, w.x);
  let nx10 = mix(n010, n110, w.x);
  let nx01 = mix(n001, n101, w.x);
  let nx11 = mix(n011, n111, w.x);
  let nxy0 = mix(nx00, nx10, w.y);
  let nxy1 = mix(nx01, nx11, w.y);
  return mix(nxy0, nxy1, w.z);
}

fn fbm3(p: vec3f) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var q = p;
  for (var i = 0; i < 4; i++) {
    v += a * noise3(q);
    q = q * 2.04 + vec3f(13.1, -7.4, 5.2);
    a *= 0.5;
  }
  return v;
}

fn starLayer(rd: vec3f, scale: f32, thresh: f32, time: f32) -> vec3f {
  let g = rd * scale;
  let id = floor(g);
  let f = fract(g) - 0.5;
  let rnd = hash31(id);
  if (rnd < thresh) { return vec3f(0.0); }

  let off = vec3f(hash31(id + 11.7), hash31(id + 29.3), hash31(id + 53.1)) - 0.5;
  let d = length(f - off * 0.52);
  let mag = smoothstep(thresh, 1.0, rnd);
  let core = exp(-d * d * (65.0 + mag * 75.0));
  let twinkle = 0.84 + 0.16 * sin(time * (1.2 + mag * 2.4) + rnd * 62.8);
  let col = mix(COL_ICE_GLOW, COL_STARLIGHT, smoothstep(0.25, 0.9, hash31(id + 71.9)));
  return col * core * (0.28 + 1.35 * mag * mag) * twinkle;
}

fn skyVoid(rd: vec3f, time: f32) -> vec3f {
  let grad = clamp(rd.y * 0.5 + 0.5, 0.0, 1.0);
  var col = mix(COL_ABYSS, COL_NAVY_DEEP, smoothstep(0.15, 0.85, grad) * 0.72);

  // Subtle tilted cosmic dust veil
  let tilt = vec3f(rd.x * 0.88 - rd.y * 0.46, rd.x * 0.46 + rd.y * 0.88, rd.z);
  let band = exp(-tilt.y * tilt.y * 7.5);
  let dust = fbm3(tilt * 3.1 + vec3f(0.0, 0.0, time * 0.015));
  col += COL_DUST_STEEL * band * smoothstep(0.32, 0.82, dust) * 0.72;

  // Sparse 3-layer starfield
  col += starLayer(rd, 84.0,  0.986, time) * 0.95;
  col += starLayer(rd, 148.0, 0.991, time) * 0.62;
  col += starLayer(rd, 240.0, 0.995, time) * 0.34;
  return col;
}

fn rot2(a: f32) -> mat2x2f {
  let c = cos(a);
  let s = sin(a);
  return mat2x2f(c, -s, s, c);
}

fn sdTorusXY(p: vec3f, t: vec2f) -> f32 {
  let q = vec2f(length(p.xy) - t.x, p.z);
  return length(q) - t.y;
}

fn sdBox(p: vec3f, b: vec3f) -> f32 {
  let q = abs(p) - b;
  return length(max(q, vec3f(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0);
}

// Portal monolith SDF: returns vec2f(distance, materialId: 1=steel, 2=inner-glow-rim)
fn mapPortal(worldP: vec3f, time: f32) -> vec2f {
  var p = worldP - PORTAL_POS;

  // Main brushed-steel gateway ring (aperture radius ~5.1)
  let mainRing = sdTorusXY(p, vec2f(5.75, 0.62));
  // Outer beveled steel collar
  let outerRing = sdTorusXY(p, vec2f(6.48, 0.24));
  // Subtle recessed groove on inner rim
  let groove = sdTorusXY(p, vec2f(5.16, 0.14));
  var dSteel = min(mainRing, outerRing);
  dSteel = max(dSteel, -groove * 0.85);

  // 4 floating stabilizer pylons orbiting slowly
  let ang = time * 0.055;
  var pp = p;
  let rxy = rot2(ang) * pp.xy;
  pp = vec3f(rxy.x, rxy.y, pp.z);
  let ax = abs(pp.x);
  let ay = abs(pp.y);
  let pH = vec3f(ax - 7.85, pp.y, pp.z);
  let pV = vec3f(pp.x, ay - 7.85, pp.z);
  let pylonH = sdBox(pH, vec3f(0.36, 1.18, 0.44)) - 0.06;
  let pylonV = sdBox(pV, vec3f(1.18, 0.36, 0.44)) - 0.06;
  dSteel = min(dSteel, min(pylonH, pylonV));

  // Inner aperture luminous trim ring
  let dGlow = sdTorusXY(p, vec2f(5.05, 0.10));

  if (dGlow < dSteel) { return vec2f(dGlow, 2.0); }
  return vec2f(dSteel, 1.0);
}

fn calcNormal(p: vec3f, time: f32) -> vec3f {
  let e = vec2f(0.004, -0.004);
  return normalize(
    e.xyy * mapPortal(p + e.xyy, time).x +
    e.yyx * mapPortal(p + e.yyx, time).x +
    e.yxy * mapPortal(p + e.yxy, time).x +
    e.xxx * mapPortal(p + e.xxx, time).x
  );
}

fn intersectSphere(ro: vec3f, rd: vec3f, center: vec3f, radius: f32) -> vec2f {
  let oc = ro - center;
  let b = dot(oc, rd);
  let c = dot(oc, oc) - radius * radius;
  let h = b * b - c;
  if (h < 0.0) { return vec2f(-1.0); }
  let sh = sqrt(h);
  return vec2f(-b - sh, -b + sh);
}

@fragment fn fs_main(in: VSOut) -> @location(0) vec4f {
  let time = u.camPos.w;
  let fadeIn = u.beats.x;
  let portalPresence = u.beats.y;
  let shaftStrength = u.beats.z;
  let pulseProg = u.beats.w;
  let passageBloom = u.finish.x;
  let handoffMix = u.finish.y;
  let isDesktop = u.res.z > 0.5;

  // Reconstruct world-space ray
  let ndc = vec2f(in.uv.x * 2.0 - 1.0, (1.0 - in.uv.y) * 2.0 - 1.0);
  let tanHalfFov = u.camUp.w;
  let aspect = u.camRight.w;
  let rd = normalize(
    u.camFwd.xyz +
    u.camRight.xyz * (ndc.x * aspect * tanHalfFov) +
    u.camUp.xyz    * (ndc.y * tanHalfFov)
  );
  let ro = u.camPos.xyz;

  // 1. Deep space void & sparse starfield
  var col = skyVoid(rd, time);

  // 2. Raymarch portal monolith with bounding-sphere early exit
  let bs = intersectSphere(ro, rd, PORTAL_POS, 9.6);
  var hitDist = 1e5;
  var hitMat = 0.0;
  var hitPos = vec3f(0.0);

  if (bs.y > 0.0 && portalPresence > 0.001) {
    var t = max(bs.x, 0.08);
    let tEnd = bs.y;
    let maxSteps = select(36, 56, isDesktop);
    for (var i = 0; i < maxSteps; i++) {
      if (t > tEnd) { break; }
      let p = ro + rd * t;
      let m = mapPortal(p, time);
      if (m.x < 0.004) {
        hitDist = t;
        hitMat = m.y;
        hitPos = p;
        break;
      }
      t += m.x * 0.92;
    }
  }

  // Pulse wave radius for lighting & shell
  let pulseRadius = mix(5.2, 24.0, pow(pulseProg, 0.82));
  let pulseEnv = sin(pulseProg * 3.14159265) * step(0.001, pulseProg) * step(pulseProg, 0.999);

  if (hitMat > 0.5) {
    let n = calcNormal(hitPos, time);
    let v = -rd;
    let ndv = max(dot(n, v), 0.0);
    let fres = pow(1.0 - ndv, 4.0);

    // Key starlight from upper-left + aperture internal blue fill
    let keyDir = normalize(vec3f(-0.55, 0.68, 0.48));
    let ndl = max(dot(n, keyDir), 0.0);
    let h = normalize(keyDir + v);
    let spec = pow(max(dot(n, h), 0.0), 48.0);

    // Aperture rim fill light radiating outward from center
    let fromCenter = hitPos - PORTAL_POS;
    let apDir = normalize(-fromCenter);
    let apFill = max(dot(n, apDir), 0.0) * exp(-abs(fromCenter.z) * 0.65);

    // Subtle brushed-steel micro variation
    let grain = 0.88 + 0.12 * noise3(hitPos * 3.8);
    var surf = COL_STEEL_BASE * grain * (0.32 + 0.85 * ndl);
    surf += COL_STEEL_SPEC * spec * 0.82;
    surf += COL_SYSTEM_BLUE * (apFill * 0.85 + fres * 0.55);
    surf += COL_STARLIGHT * fres * 0.18;

    // Pulse illumination sweeping across steel
    let dPulse = abs(length(fromCenter) - pulseRadius);
    let pulseLit = exp(-dPulse * dPulse * 0.35) * pulseEnv;
    surf += COL_ICE_GLOW * pulseLit * 0.95;

    if (hitMat > 1.5) {
      // Inner luminous aperture trim
      let breath = 0.88 + 0.12 * sin(time * 1.15);
      surf = mix(COL_SYSTEM_BLUE, COL_STARLIGHT, 0.50) * (1.28 * breath + pulseEnv * 0.45);
    }

    // Distance atmospheric blend into deep navy
    let fog = 1.0 - exp(-hitDist * 0.011);
    col = mix(col, mix(surf, COL_NAVY_DEEP, fog * 0.55), portalPresence);
  }

  // 3. Portal Aperture luminous field & coherent Mind Presence core
  if (abs(rd.z) > 0.0001 && portalPresence > 0.001) {
    let tPlane = (PORTAL_POS.z - ro.z) / rd.z;
    if (tPlane > 0.05 && tPlane < hitDist) {
      let hp = ro + rd * tPlane;
      let r = length(hp.xy - PORTAL_POS.xy);
      if (r < 5.25) {
        let nr = r / 5.05;
        let rim = exp(-pow((nr - 0.96) * 9.5, 2.0));
        let softField = exp(-nr * nr * 2.1);
        let ripple = 0.5 + 0.5 * sin(nr * 14.0 - time * 1.6);
        let breath = 0.85 + 0.15 * sin(time * 0.9);

        var apCol = COL_SYSTEM_BLUE * (softField * 0.46 + rim * 0.78) * breath;
        apCol += COL_ICE_GLOW * (rim * 0.62 + softField * ripple * 0.14);
        apCol += COL_STARLIGHT * exp(-pow((nr - 0.98) * 20.0, 2.0)) * 0.45;

        // Mind Presence orb gently drifting near portal center
        let orbOff = vec2f(sin(time * 0.42) * 0.55, cos(time * 0.35) * 0.35);
        let dOrb = length((hp.xy - PORTAL_POS.xy) - orbOff);
        let orbCore = exp(-dOrb * dOrb * 8.5);
        let orbHalo = exp(-dOrb * 1.45) * 0.42;
        apCol += COL_STARLIGHT * orbCore * (1.85 * breath) + COL_ICE_GLOW * orbHalo;

        // Soft circular mask so it stays inside the steel ring
        let inside = 1.0 - smoothstep(4.85, 5.18, r);
        col += apCol * inside * portalPresence;
      }
    }
  }

  // 4. Volumetric light shafts radiating gently from the aperture
  if (shaftStrength > 0.001) {
    let steps = select(8, 14, isDesktop);
    let maxMarch = min(hitDist, 42.0);
    let stepLen = maxMarch / f32(steps);
    let jitter = hash21(in.uv * u.res.xy + vec2f(time * 13.7, time * 7.3));
    var vol = vec3f(0.0);
    for (var s = 0; s < steps; s++) {
      let td = (f32(s) + jitter) * stepLen;
      let sp = ro + rd * td;
      let rel = sp - PORTAL_POS;
      let radial = length(rel.xy);
      let zAhead = max(rel.z, 0.0);
      // Cone widens softly from aperture toward viewer
      let coneR = 4.6 + zAhead * 0.24;
      let inCone = exp(-pow(radial / coneR, 2.2) * 1.9) * exp(-zAhead * 0.085) * smoothstep(-1.5, 1.5, rel.z);
      // Subtle radial shaft streaks
      let ang = atan2(rel.y, rel.x);
      let rays = 0.65 + 0.35 * sin(ang * 6.0 + time * 0.18) * cos(ang * 3.0 - time * 0.12);
      vol += mix(COL_SYSTEM_BLUE, COL_ICE_GLOW, 0.35) * inCone * rays * stepLen * 0.030;
    }
    col += vol * shaftStrength * (1.0 + pulseEnv * 0.45);
  }

  // 5. Concentric Frequency Pulse Shell expanding from portal
  if (pulseEnv > 0.001) {
    let ps = intersectSphere(ro, rd, PORTAL_POS, pulseRadius);
    if (ps.y > 0.0) {
      let tShell = select(ps.y, ps.x, ps.x > 0.05);
      if (tShell > 0.05 && tShell < hitDist) {
        let sp = ro + rd * tShell;
        let sn = normalize(sp - PORTAL_POS);
        let limb = pow(1.0 - abs(dot(sn, rd)), 2.2);
        let harmonic = 0.76 + 0.24 * sin(sn.y * 16.0 - time * 3.2);
        col += mix(COL_SYSTEM_BLUE, COL_ICE_GLOW, limb) * (0.10 + limb * 1.15) * harmonic * pulseEnv * 0.92;
      }
    }
  }

  // 6. Controlled aperture-passage bloom & smooth dissolve to #04050d
  if (passageBloom > 0.001) {
    let radial = length(in.uv - vec2f(0.5));
    let centerGlow = exp(-radial * radial * 3.2);
    let bloomCol = mix(COL_SYSTEM_BLUE * 0.35, COL_ICE_GLOW * 0.62, centerGlow);
    col += bloomCol * passageBloom * (0.28 + 0.62 * centerGlow);
  }

  col = mix(COL_ABYSS, col, fadeIn);
  col = mix(col, COL_ABYSS, handoffMix);

  return vec4f(max(col, vec3f(0.0)), 1.0);
}
`;

  const PARTICLE_RENDER_WGSL = /* wgsl */`
${UNIFORMS_WGSL}

struct Particle {
  posPhase: vec4f,
  velSize:  vec4f,
};

@group(0) @binding(0) var<uniform> u: Uniforms;
@group(0) @binding(1) var<storage, read> particles: array<Particle>;

struct PVSOut {
  @builtin(position) pos: vec4f,
  @location(0) local: vec2f,
  @location(1) alpha: f32,
  @location(2) tint:  f32,
};

@vertex fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32
) -> PVSOut {
  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0,  1.0), vec2f(1.0, -1.0), vec2f( 1.0, 1.0)
  );
  let corner = quad[vid];
  let p = particles[iid];
  let wp = p.posPhase.xyz;
  let phase = p.posPhase.w;
  let baseSize = p.velSize.w;

  let toP = wp - u.camPos.xyz;
  let dist = length(toP);
  let fadeNear = smoothstep(3.5, 9.5, dist);
  let fadeFar  = 1.0 - smoothstep(26.0, 52.0, dist);
  let shimmer  = 0.65 + 0.35 * sin(u.camPos.w * 1.4 + phase * 6.28318);

  // Pulse boost when frequency shell passes through particle
  let pulseProg = u.beats.w;
  let pulseRadius = mix(4.6, 36.0, pow(pulseProg, 0.85));
  let pulseEnv = sin(pulseProg * 3.14159265) * step(0.001, pulseProg) * step(pulseProg, 0.999);
  let dPortal = length(wp - vec3f(0.0, 0.25, -22.0));
  let pulseBoost = exp(-pow(dPortal - pulseRadius, 2.0) * 0.22) * pulseEnv * 1.8;

  let worldPos = wp + (u.camRight.xyz * corner.x + u.camUp.xyz * corner.y) * baseSize;
  var out: PVSOut;
  out.pos = u.viewProj * vec4f(worldPos, 1.0);
  out.local = corner;
  let vis = u.beats.x * (1.0 - u.finish.y);
  out.alpha = fadeNear * fadeFar * shimmer * vis * (0.58 + pulseBoost);
  out.tint = fract(phase * 3.7) + pulseBoost * 0.4;
  return out;
}

@fragment fn fs_main(in: PVSOut) -> @location(0) vec4f {
  let r2 = dot(in.local, in.local);
  if (r2 > 1.0) { discard; }
  let soft = exp(-r2 * 4.2) * (1.0 - r2);
  let col = mix(vec3f(0.32, 0.56, 0.82), vec3f(0.86, 0.91, 0.98), clamp(in.tint, 0.0, 1.0));
  return vec4f(col * soft * in.alpha * 0.36, 1.0);
}
`;

  const BLOOM_DOWN_WGSL = /* wgsl */`
${FULLSCREEN_VS_WGSL}

struct BloomParams {
  texelSize: vec4f, // xy = 1/srcSize, z = threshold, w = isFirstPass
};

@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var srcSamp: sampler;
@group(0) @binding(2) var<uniform> bp: BloomParams;

fn softThresh(c: vec3f, th: f32) -> vec3f {
  let br = max(c.r, max(c.g, c.b));
  let knee = 0.35;
  let soft = clamp(br - th + knee, 0.0, 2.0 * knee);
  let contrib = max(br - th, (soft * soft) / (4.0 * knee + 1e-5)) / max(br, 1e-5);
  return c * contrib;
}

@fragment fn fs_main(in: VSOut) -> @location(0) vec4f {
  let t = bp.texelSize.xy;
  let c0 = textureSample(srcTex, srcSamp, in.uv).rgb * 0.25;
  let c1 = textureSample(srcTex, srcSamp, in.uv + vec2f(-t.x, -t.y)).rgb * 0.125;
  let c2 = textureSample(srcTex, srcSamp, in.uv + vec2f( t.x, -t.y)).rgb * 0.125;
  let c3 = textureSample(srcTex, srcSamp, in.uv + vec2f(-t.x,  t.y)).rgb * 0.125;
  let c4 = textureSample(srcTex, srcSamp, in.uv + vec2f( t.x,  t.y)).rgb * 0.125;
  let c5 = textureSample(srcTex, srcSamp, in.uv + vec2f(-2.0 * t.x, 0.0)).rgb * 0.0625;
  let c6 = textureSample(srcTex, srcSamp, in.uv + vec2f( 2.0 * t.x, 0.0)).rgb * 0.0625;
  let c7 = textureSample(srcTex, srcSamp, in.uv + vec2f(0.0, -2.0 * t.y)).rgb * 0.0625;
  let c8 = textureSample(srcTex, srcSamp, in.uv + vec2f(0.0,  2.0 * t.y)).rgb * 0.0625;
  var col = c0 + c1 + c2 + c3 + c4 + c5 + c6 + c7 + c8;
  if (bp.texelSize.w > 0.5) {
    col = softThresh(col, bp.texelSize.z);
  }
  return vec4f(col, 1.0);
}
`;

  const BLOOM_UP_WGSL = /* wgsl */`
${FULLSCREEN_VS_WGSL}

struct BloomParams {
  texelSize: vec4f, // xy = 1/srcSize
};

@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var srcSamp: sampler;
@group(0) @binding(2) var<uniform> bp: BloomParams;

@fragment fn fs_main(in: VSOut) -> @location(0) vec4f {
  let t = bp.texelSize.xy * 1.5;
  var col = textureSample(srcTex, srcSamp, in.uv).rgb * 0.25;
  col += textureSample(srcTex, srcSamp, in.uv + vec2f(-t.x, -t.y)).rgb * 0.0625;
  col += textureSample(srcTex, srcSamp, in.uv + vec2f( t.x, -t.y)).rgb * 0.0625;
  col += textureSample(srcTex, srcSamp, in.uv + vec2f(-t.x,  t.y)).rgb * 0.0625;
  col += textureSample(srcTex, srcSamp, in.uv + vec2f( t.x,  t.y)).rgb * 0.0625;
  col += textureSample(srcTex, srcSamp, in.uv + vec2f(-t.x,  0.0)).rgb * 0.125;
  col += textureSample(srcTex, srcSamp, in.uv + vec2f( t.x,  0.0)).rgb * 0.125;
  col += textureSample(srcTex, srcSamp, in.uv + vec2f( 0.0, -t.y)).rgb * 0.125;
  col += textureSample(srcTex, srcSamp, in.uv + vec2f( 0.0,  t.y)).rgb * 0.125;
  return vec4f(col, 1.0);
}
`;

  const COMPOSITE_WGSL = /* wgsl */`
${UNIFORMS_WGSL}
${FULLSCREEN_VS_WGSL}

@group(0) @binding(0) var hdrTex: texture_2d<f32>;
@group(0) @binding(1) var bloomTex: texture_2d<f32>;
@group(0) @binding(2) var linSamp: sampler;
@group(0) @binding(3) var<uniform> u: Uniforms;

fn acesFilm(x: vec3f) -> vec3f {
  let a = 2.51;
  let b = 0.03;
  let c = 2.43;
  let d = 0.59;
  let e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), vec3f(0.0), vec3f(1.0));
}

fn hash12(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

@fragment fn fs_main(in: VSOut) -> @location(0) vec4f {
  let uv = in.uv;
  let dir = uv - vec2f(0.5);
  let r2 = dot(dir, dir);

  // Very subtle edge chromatic aberration
  let ca = dir * (0.0022 * r2) * (1.0 - u.finish.y);
  let r = textureSample(hdrTex, linSamp, uv + ca).r;
  let g = textureSample(hdrTex, linSamp, uv).g;
  let b = textureSample(hdrTex, linSamp, uv - ca).b;
  var col = vec3f(r, g, b);

  let bloom = textureSample(bloomTex, linSamp, uv).rgb;
  col += bloom * u.finish.w;

  // Exposure + ACES filmic tone map
  col *= u.finish.z;
  col = acesFilm(col);

  // Gentle cinematic vignette
  let vig = 1.0 - r2 * 0.52 * (1.0 - u.finish.y);
  col *= clamp(vig, 0.45, 1.0);

  // Linear -> sRGB
  col = pow(max(col, vec3f(0.0)), vec3f(1.0 / 2.2));

  // Subtle film grain (fades out cleanly before handoff to #04050d)
  let grain = (hash12(uv * u.res.xy + vec2f(u.camPos.w * 41.0, u.camPos.w * 19.0)) - 0.5) * 0.011;
  col += grain * (1.0 - u.finish.y);

  // Exact handoff to psykter.net #04050d sRGB
  let bgSrgb = vec3f(
    ${(CONFIG.bgRgb[0] / 255).toFixed(5)},
    ${(CONFIG.bgRgb[1] / 255).toFixed(5)},
    ${(CONFIG.bgRgb[2] / 255).toFixed(5)}
  );
  col = mix(col, bgSrgb, smoothstep(0.55, 1.0, u.finish.y));

  return vec4f(clamp(col, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;


  // =========================================================================
  // 5b. PROCEDURAL AUDIO + WORDMARK MORPH
  // =========================================================================
  function safeLocalGet(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }
  function safeLocalSet(key, val) {
    try { window.localStorage.setItem(key, val); } catch (_) {}
  }

  function findHeroHeadline() {
    try {
      const el = document.querySelector(CONFIG.heroSelector);
      if (!el || !(el instanceof Element)) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return null;
      const visible = r.bottom > 8 && r.top < window.innerHeight - 8 && r.right > 8 && r.left < window.innerWidth - 8;
      if (!visible) return null;
      return el;
    } catch (_) {
      return null;
    }
  }

  function createScore() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    let ctx;
    try { ctx = new AC(); } catch (_) { return null; }

    const master = ctx.createGain();
    master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -20;
    limiter.knee.value = 8;
    limiter.ratio.value = 3;
    limiter.attack.value = 0.02;
    limiter.release.value = 0.35;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 1600;
    tone.Q.value = 0.5;
    master.connect(tone);
    tone.connect(limiter);
    limiter.connect(ctx.destination);

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    limiter.connect(analyser);
    const peakBuf = new Float32Array(analyser.fftSize);

    function pan(node, value) {
      if (typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        p.pan.value = value;
        node.connect(p);
        p.connect(master);
        return p;
      }
      node.connect(master);
      return node;
    }

    function osc(type, freq, gainValue, panValue, detune) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      if (detune) o.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = gainValue;
      o.connect(g);
      pan(g, panValue);
      o.start();
      return { o, g };
    }

    // Low sub drone + soft octave, slight stereo detune
    const subL = osc('sine', 49.0, 0.036, -0.28, 0);
    const subR = osc('sine', 49.0, 0.032, 0.32, 4);
    const fifth = osc('sine', 73.42, 0.014, 0.12, 0);
    const octave = osc('sine', 98.0, 0.008, -0.08, -3);

    // Gentle resonant "frequency pulse" tone
    const pulseOsc = ctx.createOscillator();
    pulseOsc.type = 'sine';
    pulseOsc.frequency.value = 146.83;
    const pulseFilter = ctx.createBiquadFilter();
    pulseFilter.type = 'bandpass';
    pulseFilter.frequency.value = 220;
    pulseFilter.Q.value = 1.4;
    const pulseGain = ctx.createGain();
    pulseGain.gain.value = 0;
    pulseOsc.connect(pulseFilter);
    pulseFilter.connect(pulseGain);
    pan(pulseGain, 0.05);
    pulseOsc.start();

    const pulseHi = ctx.createOscillator();
    pulseHi.type = 'sine';
    pulseHi.frequency.value = 220.0;
    const pulseHiGain = ctx.createGain();
    pulseHiGain.gain.value = 0;
    pulseHi.connect(pulseHiGain);
    pan(pulseHiGain, -0.18);
    pulseHi.start();

    // Light filtered noise shimmer
    const noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    let nseed = 9173;
    for (let i = 0; i < nd.length; i++) {
      nseed = (nseed * 1664525 + 1013904223) >>> 0;
      nd[i] = (nseed / 4294967296) * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    const noiseFilter = ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 2400;
    noiseFilter.Q.value = 0.7;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0;
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    pan(noiseGain, 0.22);
    noise.start();

    let closed = false;
    let armed = false;
    const vol = Math.max(0, Number(CONFIG.audioVolume) || 0);

    function env(t) {
      const dur = CONFIG.durationSec;
      const u = clamp(t / dur, 0, 1);
      const drone = smoothstep(0.02, 0.22, u) * (1 - smoothstep(0.78, 0.98, u));
      // Pulse launches near 4.8s (u ~= 0.40): slow attack, long release
      const pulseIn = smoothstep(0.36, 0.46, u);
      const pulseOut = 1 - smoothstep(0.62, 0.90, u);
      const pulse = pulseIn * pulseOut;
      const shimmer = smoothstep(0.16, 0.38, u) * (1 - smoothstep(0.72, 0.94, u));
      const bed = 1 - smoothstep(0.86, 1.0, u);
      return { drone, pulse, shimmer, bed };
    }

    function setGain(param, value, now, tau) {
      try { param.setTargetAtTime(value, now, tau); } catch (_) { param.value = value; }
    }

    function update(t) {
      if (closed || !armed) return;
      const e = env(t);
      const now = ctx.currentTime;
      const tau = 0.08;
      setGain(master.gain, vol * e.bed, now, 0.12);
      setGain(pulseGain.gain, 0.022 * e.pulse, now, tau);
      setGain(pulseHiGain.gain, 0.008 * e.pulse, now, tau);
      setGain(noiseGain.gain, 0.010 * e.shimmer, now, tau);
      // drone levels are fixed; master carries the swell
      void e.drone;
      setGain(subL.g.gain, 0.036 * (0.55 + 0.45 * e.drone), now, 0.15);
      setGain(subR.g.gain, 0.032 * (0.55 + 0.45 * e.drone), now, 0.15);
    }

    function measurePeak() {
      if (closed) return 0;
      analyser.getFloatTimeDomainData(peakBuf);
      let peak = 0;
      for (let i = 0; i < peakBuf.length; i++) peak = Math.max(peak, Math.abs(peakBuf[i]));
      return peak;
    }

    async function unlock() {
      if (closed) return false;
      try {
        if (ctx.state === 'suspended') await ctx.resume();
      } catch (_) {
        return false;
      }
      armed = ctx.state === 'running';
      return armed;
    }

    function fadeOutAndClose(fadeSec) {
      if (closed) return;
      const now = ctx.currentTime;
      const fade = Math.max(0.08, fadeSec || 0.35);
      try {
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(0, now, fade / 3);
      } catch (_) {}
      armed = false;
      const ctxRef = ctx;
      window.setTimeout(() => {
        closed = true;
        try { ctxRef.close(); } catch (_) {}
        debugHandle.audioClosed = true;
        debugHandle.audioState = 'closed';
      }, Math.round(fade * 1000) + 40);
    }

    function silence() {
      if (closed) return;
      const now = ctx.currentTime;
      try {
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(0, now, 0.06);
      } catch (_) {}
      armed = false;
    }

    return {
      ctx,
      unlock,
      update,
      measurePeak,
      fadeOutAndClose,
      silence,
      get closed() { return closed; },
      get state() { return closed ? 'closed' : ctx.state; },
    };
  }

  // =========================================================================
  // 6. MAIN CONTROLLER
  // =========================================================================
  async function startIntro() {
    if (!document.body) return;
    debugHandle.active = true;

    const ui = createOverlay();
    const prevOverflow = document.documentElement.style.overflow;
    if (!captureMode) {
      document.documentElement.style.overflow = 'hidden';
    }
    document.body.appendChild(ui.root);

    let finished = false;
    let rafId = 0;
    let device = null;
    let gpuResources = [];
    let score = null;
    let soundOn = false;
    let currentElapsed = 0;
    let morphTarget = null;
    let unlockArmed = false;

    function closeScore(fadeSec) {
      if (!score) return;
      const s = score;
      score = null;
      try { s.fadeOutAndClose(fadeSec); } catch (_) {}
    }

    function setSoundUi(on) {
      if (!ui.soundBtn) return;
      ui.soundBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      ui.soundBtn.setAttribute('aria-label', CONFIG.soundLabel + (on ? ' on' : ' off'));
      if (ui.soundBtn._wave) ui.soundBtn._wave.style.opacity = on ? '1' : '0';
      if (ui.soundBtn._mute) ui.soundBtn._mute.style.opacity = on ? '0' : '1';
      ui.soundBtn.style.color = on ? '#eef1ff' : 'rgba(210, 224, 242, 0.78)';
    }

    async function enableSound() {
      if (!CONFIG.audioEnabled || finished || captureMode) return false;
      if (!score) score = createScore();
      if (!score) return false;
      const ok = await score.unlock();
      if (!ok || finished) return false;
      soundOn = true;
      setSoundUi(true);
      score.update(currentElapsed);
      debugHandle.audioState = score.state;
      return true;
    }

    function disableSound() {
      soundOn = false;
      setSoundUi(false);
      if (score) score.silence();
      debugHandle.audioState = score ? score.state : 'off';
    }

    function armRememberedSound() {
      if (!CONFIG.audioEnabled || captureMode || unlockArmed) return;
      if (safeLocalGet(CONFIG.audioStorageKey) !== '1') return;
      unlockArmed = true;
      setSoundUi(true);
      const unlock = () => {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
        window.removeEventListener('touchstart', unlock, true);
        if (finished) return;
        if (safeLocalGet(CONFIG.audioStorageKey) !== '1') return;
        enableSound();
      };
      window.addEventListener('pointerdown', unlock, true);
      window.addEventListener('keydown', unlock, true);
      window.addEventListener('touchstart', unlock, true);
    }

    function applyWordmark(b) {
      const hero = morphTarget;
      const useMorph = !!hero;
      const alpha = useMorph ? b.morphWordmarkAlpha : b.wordmarkAlpha;
      ui.wmWrap.style.opacity = alpha.toFixed(4);
      ui.wmWrap.style.transform = 'translate3d(0, ' + b.wordmarkLift.toFixed(2) + 'px, 0)';

      if (!useMorph || b.morphP <= 0.0001) {
        ui.wmGroup.style.transform = 'none';
        ui.rule.style.opacity = '1';
        ui.sub.style.opacity = '1';
        debugHandle.morph = { active: false, progress: 0, found: !!hero };
        return;
      }

      // Measure the untransformed wordmark, then FLIP it toward the headline box.
      ui.wmGroup.style.transform = 'none';
      const src = ui.title.getBoundingClientRect();
      const dst = hero.getBoundingClientRect();
      if (src.width < 4 || dst.width < 4) {
        debugHandle.morph = { active: false, progress: b.morphP, found: false };
        return;
      }
      const srcFont = parseFloat(getComputedStyle(ui.title).fontSize) || src.height;
      const dstFont = parseFloat(getComputedStyle(hero).fontSize) || dst.height;
      // Match the headline's type size, not the full multi-line block width.
      const scale = clamp(dstFont / srcFont, 0.45, 1.8);
      const dx = dst.left - src.left;
      const dy = dst.top - src.top;
      const p = b.morphP;
      ui.wmGroup.style.transform =
        'translate3d(' + (dx * p).toFixed(2) + 'px, ' + (dy * p).toFixed(2) + 'px, 0) scale(' + lerp(1, scale, p).toFixed(4) + ')';

      // Subtitle and rule dissolve early so only PSYKTER arrives at the headline.
      const deco = 1 - smootherstep(0.05, 0.55, p);
      ui.rule.style.opacity = deco.toFixed(4);
      ui.sub.style.opacity = deco.toFixed(4);

      debugHandle.morph = {
        active: true,
        progress: Number(p.toFixed(4)),
        found: true,
        src: { left: src.left, top: src.top, width: src.width, height: src.height },
        dst: { left: dst.left, top: dst.top, width: dst.width, height: dst.height },
        scale,
      };
    }

    function teardown() {
      if (finished) return;
      finished = true;
      debugHandle.active = false;
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      closeScore(0.35);

      if (!captureMode && CONFIG.oncePerSession) {
        safeSessionSet(CONFIG.sessionKey, '1');
      }

      for (const res of gpuResources) {
        try { res.destroy(); } catch (_) {}
      }
      gpuResources = [];
      if (device) {
        try { device.destroy(); } catch (_) {}
        device = null;
      }
      document.documentElement.style.overflow = prevOverflow;
      if (ui.root.parentNode) {
        ui.root.parentNode.removeChild(ui.root);
      }
    }

    function runCalmFadeOut(durationSec) {
      const ms = Math.max(120, Math.round(durationSec * 1000));
      ui.root.style.transition = `opacity ${ms}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      // Force layout before changing opacity
      void ui.root.offsetWidth;
      ui.root.style.opacity = '0';
      window.setTimeout(teardown, ms + 40);
    }

    // Reduced motion: skip WebGPU and gently reveal the site
    if (prefersReducedMotion) {
      debugHandle.fallback = true;
      debugHandle.ready = true;
      ui.skipBtn.style.display = 'none';
      if (ui.soundBtn) ui.soundBtn.style.display = 'none';
      runCalmFadeOut(CONFIG.reducedMotionFadeSec);
      return;
    }

    let skipping = false;
    const mountTime = performance.now();

    function triggerSkip() {
      if (skipping || finished) return;
      skipping = true;
      debugHandle.skipped = true;
      ui.skipBtn.style.opacity = '0';
      ui.skipBtn.style.pointerEvents = 'none';
      runCalmFadeOut(CONFIG.skipFadeSec);
    }
    debugHandle.skip = triggerSkip;

    function onKeyDown(e) {
      if (e.key === 'Escape') triggerSkip();
    }
    window.addEventListener('keydown', onKeyDown);

    ui.skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerSkip();
    });

    if (ui.soundBtn) {
      setSoundUi(safeLocalGet(CONFIG.audioStorageKey) === '1');
      ui.soundBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (soundOn) {
          disableSound();
          safeLocalSet(CONFIG.audioStorageKey, '0');
        } else {
          safeLocalSet(CONFIG.audioStorageKey, '1');
          enableSound();
        }
      });
      ui.soundBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    }
    armRememberedSound();
    ui.root.addEventListener('click', () => {
      if (performance.now() - mountTime > 250) triggerSkip();
    });

    // Check WebGPU availability
    if (disableGpuTest || !navigator.gpu) {
      debugHandle.fallback = true;
      debugHandle.ready = true;
      ui.skipBtn.style.display = 'none';
      if (ui.soundBtn) ui.soundBtn.style.display = 'none';
      runCalmFadeOut(CONFIG.fallbackFadeSec);
      return;
    }

    let adapter = null;
    try {
      adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) adapter = await navigator.gpu.requestAdapter();
    } catch (_) {
      adapter = null;
    }
    if (!adapter) {
      debugHandle.fallback = true;
      debugHandle.ready = true;
      ui.skipBtn.style.display = 'none';
      if (ui.soundBtn) ui.soundBtn.style.display = 'none';
      runCalmFadeOut(CONFIG.fallbackFadeSec);
      return;
    }

    try {
      device = await adapter.requestDevice();
    } catch (_) {
      device = null;
    }
    if (!device || finished) {
      debugHandle.fallback = true;
      debugHandle.ready = true;
      ui.skipBtn.style.display = 'none';
      if (ui.soundBtn) ui.soundBtn.style.display = 'none';
      runCalmFadeOut(CONFIG.fallbackFadeSec);
      return;
    }

    device.addEventListener('uncapturederror', (ev) => {
      const msg = ev && ev.error ? ev.error.message : String(ev);
      debugHandle.errors.push('uncaptured: ' + msg);
    });

    const ctx = ui.canvas.getContext('webgpu');
    if (!ctx) {
      debugHandle.fallback = true;
      debugHandle.ready = true;
      runCalmFadeOut(CONFIG.fallbackFadeSec);
      return;
    }

    const canvasFormat = navigator.gpu.getPreferredCanvasFormat();
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ||
      Math.min(window.innerWidth, window.innerHeight) < 700 ||
      (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

    let renderScale = isMobile ? CONFIG.mobileRenderScale : CONFIG.desktopRenderScale;
    const maxDpr = isMobile ? CONFIG.maxDprMobile : CONFIG.maxDprDesktop;
    const particleCount = isMobile ? CONFIG.mobileParticles : CONFIG.desktopParticles;

    // Compile shader modules with validation
    async function makeModule(label, code) {
      const mod = device.createShaderModule({ label, code });
      const info = await mod.getCompilationInfo();
      for (const m of info.messages) {
        if (m.type === 'error') {
          debugHandle.errors.push(`${label}:${m.lineNum}:${m.linePos} ${m.message}`);
        }
      }
      return mod;
    }

    const [mCompute, mScene, mPartRender, mBloomDown, mBloomUp, mComposite] = await Promise.all([
      makeModule('particle-compute', PARTICLE_COMPUTE_WGSL),
      makeModule('scene', SCENE_WGSL),
      makeModule('particle-render', PARTICLE_RENDER_WGSL),
      makeModule('bloom-down', BLOOM_DOWN_WGSL),
      makeModule('bloom-up', BLOOM_UP_WGSL),
      makeModule('composite', COMPOSITE_WGSL),
    ]);

    if (debugHandle.errors.length > 0) {
      // Fail gracefully in production; in captureMode keep errors visible to test harness
      if (!captureMode) {
        debugHandle.fallback = true;
        runCalmFadeOut(CONFIG.fallbackFadeSec);
        return;
      }
    }

    // Buffers
    const uniformBuf = device.createBuffer({
      size: 176, // mat4 (64) + 7 * vec4 (112) = 176 bytes
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    gpuResources.push(uniformBuf);

    // Deterministic seeded particles so captures are reproducible
    const pData = new Float32Array(particleCount * 8);
    let seed = 133791;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < particleCount; i++) {
      const o = i * 8;
      pData[o + 0] = (rand() - 0.5) * 48.0;
      pData[o + 1] = (rand() - 0.5) * 28.0;
      pData[o + 2] = -36.0 + rand() * 64.0;
      pData[o + 3] = rand();
      pData[o + 4] = (rand() - 0.5) * 0.15;
      pData[o + 5] = (rand() - 0.5) * 0.12;
      pData[o + 6] = (rand() - 0.5) * 0.15;
      pData[o + 7] = 0.018 + Math.pow(rand(), 2.6) * 0.068;
    }
    const particleBuf = device.createBuffer({
      size: pData.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(particleBuf, 0, pData);
    gpuResources.push(particleBuf);

    const bloomDown1Buf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const bloomDown2Buf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const bloomUpBuf    = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    gpuResources.push(bloomDown1Buf, bloomDown2Buf, bloomUpBuf);

    const linearSampler = device.createSampler({
      magFilter: 'linear',
      minFilter: 'linear',
      addressModeU: 'clamp-to-edge',
      addressModeV: 'clamp-to-edge',
    });

    // Pipelines
    const computePipe = device.createComputePipeline({
      layout: 'auto',
      compute: { module: mCompute, entryPoint: 'cs_main' },
    });

    const scenePipe = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mScene, entryPoint: 'vs_main' },
      fragment: { module: mScene, entryPoint: 'fs_main', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' },
    });

    const particlePipe = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mPartRender, entryPoint: 'vs_main' },
      fragment: {
        module: mPartRender,
        entryPoint: 'fs_main',
        targets: [{
          format: 'rgba16float',
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
            alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
          },
        }],
      },
      primitive: { topology: 'triangle-list' },
    });

    const bloomDownPipe = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mBloomDown, entryPoint: 'vs_main' },
      fragment: { module: mBloomDown, entryPoint: 'fs_main', targets: [{ format: 'rgba16float' }] },
      primitive: { topology: 'triangle-list' },
    });

    const bloomUpPipe = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mBloomUp, entryPoint: 'vs_main' },
      fragment: {
        module: mBloomUp,
        entryPoint: 'fs_main',
        targets: [{
          format: 'rgba16float',
          blend: {
            color: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
            alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'add' },
          },
        }],
      },
      primitive: { topology: 'triangle-list' },
    });

    const targetFormat = captureMode ? 'rgba8unorm' : canvasFormat;
    const compositePipe = device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: mComposite, entryPoint: 'vs_main' },
      fragment: { module: mComposite, entryPoint: 'fs_main', targets: [{ format: targetFormat }] },
      primitive: { topology: 'triangle-list' },
    });

    // Static bind groups
    const computeBG = device.createBindGroup({
      layout: computePipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuf } },
        { binding: 1, resource: { buffer: particleBuf } },
      ],
    });
    const sceneBG = device.createBindGroup({
      layout: scenePipe.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: uniformBuf } }],
    });
    const particleBG = device.createBindGroup({
      layout: particlePipe.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniformBuf } },
        { binding: 1, resource: { buffer: particleBuf } },
      ],
    });

    // Size-dependent textures & bind groups
    let canvasW = 1, canvasH = 1;
    let hdrTex = null, bloomHalfTex = null, bloomQuarterTex = null, captureTex = null;
    let bloomDown1BG = null, bloomDown2BG = null, bloomUpBG = null, compositeBG = null;

    function rebuildTargets() {
      if (finished || !device) return;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const scale = captureMode ? 1.0 : renderScale;
      canvasW = Math.max(64, Math.floor(window.innerWidth * dpr * scale));
      canvasH = Math.max(64, Math.floor(window.innerHeight * dpr * scale));
      ui.canvas.width = canvasW;
      ui.canvas.height = canvasH;

      ctx.configure({
        device,
        format: canvasFormat,
        alphaMode: 'opaque',
      });

      for (const old of [hdrTex, bloomHalfTex, bloomQuarterTex, captureTex]) {
        if (old) { try { old.destroy(); } catch (_) {} }
      }

      const hw = Math.max(32, canvasW >> 1);
      const hh = Math.max(32, canvasH >> 1);
      const qw = Math.max(16, canvasW >> 2);
      const qh = Math.max(16, canvasH >> 2);

      const texUsage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
      hdrTex = device.createTexture({ size: [canvasW, canvasH], format: 'rgba16float', usage: texUsage });
      bloomHalfTex = device.createTexture({ size: [hw, hh], format: 'rgba16float', usage: texUsage });
      bloomQuarterTex = device.createTexture({ size: [qw, qh], format: 'rgba16float', usage: texUsage });

      if (captureMode) {
        captureTex = device.createTexture({
          size: [canvasW, canvasH],
          format: 'rgba8unorm',
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
        });
      }

      device.queue.writeBuffer(bloomDown1Buf, 0, new Float32Array([1 / canvasW, 1 / canvasH, 0.86, 1.0]));
      device.queue.writeBuffer(bloomDown2Buf, 0, new Float32Array([1 / hw, 1 / hh, 0.0, 0.0]));
      device.queue.writeBuffer(bloomUpBuf,    0, new Float32Array([1 / qw, 1 / qh, 0.0, 0.0]));

      bloomDown1BG = device.createBindGroup({
        layout: bloomDownPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: hdrTex.createView() },
          { binding: 1, resource: linearSampler },
          { binding: 2, resource: { buffer: bloomDown1Buf } },
        ],
      });
      bloomDown2BG = device.createBindGroup({
        layout: bloomDownPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: bloomHalfTex.createView() },
          { binding: 1, resource: linearSampler },
          { binding: 2, resource: { buffer: bloomDown2Buf } },
        ],
      });
      bloomUpBG = device.createBindGroup({
        layout: bloomUpPipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: bloomQuarterTex.createView() },
          { binding: 1, resource: linearSampler },
          { binding: 2, resource: { buffer: bloomUpBuf } },
        ],
      });
      compositeBG = device.createBindGroup({
        layout: compositePipe.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: hdrTex.createView() },
          { binding: 1, resource: bloomHalfTex.createView() },
          { binding: 2, resource: linearSampler },
          { binding: 3, resource: { buffer: uniformBuf } },
        ],
      });
    }

    function onResize() {
      rebuildTargets();
      morphTarget = findHeroHeadline();
    }
    window.addEventListener('resize', onResize);
    rebuildTargets();

    // Ensure dynamically recreated textures are also destroyed on teardown
    const origTeardown = teardown;
    teardown = function () {
      for (const tex of [hdrTex, bloomHalfTex, bloomQuarterTex, captureTex]) {
        if (tex) { try { tex.destroy(); } catch (_) {} }
      }
      origTeardown();
    };

    const uArr = new Float32Array(44);
    const fovRad = 44 * Math.PI / 180;
    const tanHalfFov = Math.tan(fovRad * 0.5);

    function renderFrameAt(tSec, dtSec, targetView) {
      const b = evaluateTimeline(tSec);
      const aspect = canvasW / canvasH;

      const fwd = v3Norm(v3Sub(b.lookTarget, b.camPos));
      const right = v3Norm(v3Cross(fwd, [0, 1, 0]));
      const up = v3Cross(right, fwd);
      const view = mat4LookAt(b.camPos, b.lookTarget, [0, 1, 0]);
      const proj = mat4Perspective(fovRad, aspect, 0.1, 140.0);
      const vp = mat4Mul(proj, view);

      uArr.set(vp, 0);
      uArr.set([b.camPos[0], b.camPos[1], b.camPos[2], tSec], 16);
      uArr.set([right[0], right[1], right[2], aspect], 20);
      uArr.set([up[0], up[1], up[2], tanHalfFov], 24);
      uArr.set([fwd[0], fwd[1], fwd[2], dtSec], 28);
      uArr.set([b.sceneFadeIn, b.portalPresence, b.shaftStrength, b.pulseProgress], 32);
      uArr.set([b.passageBloom, b.handoffMix, CONFIG.exposure, CONFIG.bloomStrength], 36);
      uArr.set([canvasW, canvasH, isMobile ? 0.0 : 1.0, particleCount], 40);
      device.queue.writeBuffer(uniformBuf, 0, uArr);

      const enc = device.createCommandEncoder();

      // 1. Compute particles
      const cpass = enc.beginComputePass();
      cpass.setPipeline(computePipe);
      cpass.setBindGroup(0, computeBG);
      cpass.dispatchWorkgroups(Math.ceil(particleCount / 64));
      cpass.end();

      // 2. Main scene + additive particles -> HDR target
      const rpass = enc.beginRenderPass({
        colorAttachments: [{
          view: hdrTex.createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        }],
      });
      rpass.setPipeline(scenePipe);
      rpass.setBindGroup(0, sceneBG);
      rpass.draw(3);

      rpass.setPipeline(particlePipe);
      rpass.setBindGroup(0, particleBG);
      rpass.draw(6, particleCount);
      rpass.end();

      // 3. Bloom downsample 1 (HDR -> half)
      const bd1 = enc.beginRenderPass({
        colorAttachments: [{
          view: bloomHalfTex.createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        }],
      });
      bd1.setPipeline(bloomDownPipe);
      bd1.setBindGroup(0, bloomDown1BG);
      bd1.draw(3);
      bd1.end();

      // 4. Bloom downsample 2 (half -> quarter)
      const bd2 = enc.beginRenderPass({
        colorAttachments: [{
          view: bloomQuarterTex.createView(),
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        }],
      });
      bd2.setPipeline(bloomDownPipe);
      bd2.setBindGroup(0, bloomDown2BG);
      bd2.draw(3);
      bd2.end();

      // 5. Bloom upsample (quarter -> additive into half)
      const bu = enc.beginRenderPass({
        colorAttachments: [{
          view: bloomHalfTex.createView(),
          loadOp: 'load',
          storeOp: 'store',
        }],
      });
      bu.setPipeline(bloomUpPipe);
      bu.setBindGroup(0, bloomUpBG);
      bu.draw(3);
      bu.end();

      // 6. Composite -> swapchain or capture texture
      const comp = enc.beginRenderPass({
        colorAttachments: [{
          view: targetView,
          loadOp: 'clear',
          storeOp: 'store',
          clearValue: { r: 0, g: 0, b: 0, a: 1 },
        }],
      });
      comp.setPipeline(compositePipe);
      comp.setBindGroup(0, compositeBG);
      comp.draw(3);
      comp.end();

      // Update HTML/CSS wordmark, optional headline morph, and overlay fade
      if (!morphTarget) morphTarget = findHeroHeadline();
      applyWordmark(b);
      if (!skipping) {
        const useMorph = !!morphTarget;
        ui.root.style.opacity = (useMorph ? b.morphOverlayOpacity : b.overlayOpacity).toFixed(4);
        ui.skipBtn.style.opacity = b.skipOpacity.toFixed(4);
        if (ui.soundBtn) ui.soundBtn.style.opacity = b.skipOpacity.toFixed(4);
        if (ui.controls) ui.controls.style.pointerEvents = b.skipOpacity < 0.05 ? 'none' : 'auto';
      }
      if (soundOn && score) {
        score.update(tSec);
        debugHandle.audioPeak = Math.max(debugHandle.audioPeak || 0, score.measurePeak());
        debugHandle.audioState = score.state;
      }
      currentElapsed = tSec;

      return enc;
    }

    // Offscreen readback helper for headless verification (?capture=1)
    if (captureMode) {
      debugHandle.renderAt = async function (tSec) {
        if (finished || !device || !captureTex) return false;
        const enc = renderFrameAt(tSec, 0.016, captureTex.createView());
        const bpr = Math.ceil((canvasW * 4) / 256) * 256;
        const readBuf = device.createBuffer({
          size: bpr * canvasH,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        });
        enc.copyTextureToBuffer({ texture: captureTex }, { buffer: readBuf, bytesPerRow: bpr }, [canvasW, canvasH]);
        device.queue.submit([enc.finish()]);
        await readBuf.mapAsync(GPUMapMode.READ);
        const mapped = new Uint8Array(readBuf.getMappedRange());
        const pixels = new Uint8ClampedArray(canvasW * canvasH * 4);
        for (let y = 0; y < canvasH; y++) {
          pixels.set(mapped.subarray(y * bpr, y * bpr + canvasW * 4), y * canvasW * 4);
        }
        readBuf.unmap();
        readBuf.destroy();

        if (ui.mirrorCanvas) {
          ui.mirrorCanvas.width = canvasW;
          ui.mirrorCanvas.height = canvasH;
          const mctx = ui.mirrorCanvas.getContext('2d');
          mctx.putImageData(new ImageData(pixels, canvasW, canvasH), 0, 0);
        }
        return true;
      };
      debugHandle.ready = true;
      return;
    }

    // Live animation loop with adaptive render scaling
    debugHandle.ready = true;
    const startTs = performance.now();
    let prevTs = startTs;
    let slowFrames = 0;

    function tick(now) {
      if (finished) return;
      const elapsed = (now - startTs) * 0.001;
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTs) * 0.001));
      prevTs = now;

      // Adaptive scale-down if sustained slow frames on mid laptops/phones
      if (dt > 0.038 && renderScale > CONFIG.minRenderScale && elapsed > 0.8) {
        slowFrames++;
        if (slowFrames >= 12) {
          renderScale = Math.max(CONFIG.minRenderScale, Number((renderScale - 0.15).toFixed(2)));
          slowFrames = 0;
          rebuildTargets();
        }
      } else {
        slowFrames = Math.max(0, slowFrames - 1);
      }

      if (elapsed >= CONFIG.durationSec && !skipping) {
        teardown();
        return;
      }

      try {
        const view = ctx.getCurrentTexture().createView();
        const enc = renderFrameAt(elapsed, dt, view);
        device.queue.submit([enc.finish()]);
      } catch (err) {
        debugHandle.errors.push(String(err));
        teardown();
        return;
      }

      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startIntro, { once: true });
  } else {
    startIntro();
  }
})();
