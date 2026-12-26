import { useEffect, useMemo, useRef, useState } from 'react';

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;
varying vec2 v_uv;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_horizonY;
uniform vec2 u_sunUV;
uniform float u_elev;
uniform float u_night;
uniform float u_morning;
uniform float u_warmth;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.05 + vec2(11.3, 7.1);
    a *= 0.5;
  }
  return v;
}

vec3 computeSkyBase(vec2 uv, float aspect) {
  float h = clamp((uv.y - u_horizonY) / max(0.001, 1.0 - u_horizonY), 0.0, 1.0);

  // Stage palettes: high day -> mid -> golden/amber -> deep dusk -> night
  vec3 dayZenith = vec3(0.11, 0.25, 0.45);
  vec3 dayHorizon = vec3(0.54, 0.68, 0.78);

  vec3 mornZenith = vec3(0.14, 0.22, 0.36);
  vec3 mornHorizon = vec3(0.76, 0.58, 0.44);

  vec3 goldZenith = vec3(0.11, 0.10, 0.16);
  vec3 goldHorizon = vec3(0.78, 0.42, 0.16);

  vec3 duskZenith = vec3(0.05, 0.04, 0.07);
  vec3 duskHorizon = vec3(0.46, 0.19, 0.09);

  vec3 nightZenith = vec3(0.025, 0.024, 0.038);
  vec3 nightHorizon = vec3(0.075, 0.068, 0.095);

  float dayFactor = smoothstep(0.25, 0.9, u_elev);
  vec3 zenith = mix(goldZenith, dayZenith, dayFactor);
  vec3 horiz = mix(goldHorizon, dayHorizon, dayFactor);

  // Approaching touch (elev 0.0..0.18) warms deeply before fading to night
  float touchBand = smoothstep(0.28, 0.0, u_elev) * (1.0 - u_night);
  zenith = mix(zenith, duskZenith, touchBand * 0.75);
  horiz = mix(horiz, duskHorizon, touchBand * 0.70);

  // Morning (no deadline) subtle fresh dawn wash
  zenith = mix(zenith, mornZenith, u_morning * 0.85);
  horiz = mix(horiz, mornHorizon, u_morning * 0.75);

  // Night transition when overdue
  zenith = mix(zenith, nightZenith, u_night);
  horiz = mix(horiz, nightHorizon, u_night);

  vec3 col = mix(horiz, zenith, pow(h, 0.62));

  // Forward atmospheric scatter around solar azimuth
  vec2 delta = (uv - u_sunUV) * vec2(aspect, 1.0);
  float dist = length(delta);
  vec3 scatterTint = mix(vec3(1.0, 0.88, 0.68), vec3(1.0, 0.52, 0.20), u_warmth);
  float wideGlow = exp(-dist * mix(2.4, 3.6, u_elev)) * mix(0.65, 0.35, u_elev) * (1.0 - u_night * 0.92);
  col += scatterTint * wideGlow;

  return col;
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_resolution.x / max(1.0, u_resolution.y);

  if (uv.y >= u_horizonY) {
    // SKY + SOLAR GLOW + LAYERED CLOUDS + STARS
    vec3 col = computeSkyBase(uv, aspect);

    // Subtle stars visible in overdue/night sky
    if (u_night > 0.05) {
      float starFade = smoothstep(u_horizonY + 0.03, u_horizonY + 0.35, uv.y) * u_night;
      vec2 grid = uv * vec2(aspect * 165.0, 165.0);
      vec2 id = floor(grid);
      vec2 lv = fract(grid) - 0.5;
      float rnd = hash21(id);
      if (rnd > 0.972) {
        float dStar = length(lv);
        float twinkle = 0.65 + 0.35 * sin(u_time * 1.4 + rnd * 60.0);
        float starBright = smoothstep(0.28, 0.02, dStar) * twinkle * starFade;
        col += vec3(0.95, 0.92, 0.86) * starBright * 0.85;
      }
    }

    // Solar disc & corona (luminous core brighter than halo)
    vec2 sunDelta = (uv - u_sunUV) * vec2(aspect, 1.0);
    float d = length(sunDelta);
    float sunRadius = mix(0.032, 0.025, clamp(u_elev, 0.0, 1.0));
    float aboveH = smoothstep(u_horizonY - 0.012, u_horizonY + 0.006, uv.y);

    vec3 haloColor = mix(vec3(1.0, 0.95, 0.84), vec3(1.0, 0.64, 0.24), u_warmth);
    vec3 coreColor = mix(vec3(1.0, 0.90, 0.68), vec3(1.0, 0.99, 0.95), clamp(u_elev * 0.75 + 0.25, 0.0, 1.0));
    float corona = exp(-d * mix(18.0, 12.0, u_warmth)) * (1.0 - u_night) * 0.85;
    float disc = smoothstep(sunRadius + 0.005, sunRadius - 0.002, d) * (1.0 - u_night);
    col += haloColor * corona * aboveH;
    col = mix(col, max(col, coreColor * 1.15), disc * aboveH);

    // Layered fBm cloud decks (high wispy stratum + mid horizon banks)
    float highMask = smoothstep(u_horizonY + 0.04, u_horizonY + 0.28, uv.y) * smoothstep(1.0, 0.65, uv.y);
    float lowMask = smoothstep(u_horizonY + 0.01, u_horizonY + 0.14, uv.y) * smoothstep(u_horizonY + 0.34, u_horizonY + 0.10, uv.y);
    vec2 cUv1 = vec2(uv.x * aspect * 2.1 + u_time * 0.006, (uv.y - u_horizonY) * 7.5);
    vec2 cUv2 = vec2(uv.x * aspect * 3.6 - u_time * 0.004, (uv.y - u_horizonY) * 13.0 + 4.2);
    float n1 = fbm(cUv1);
    float n2 = fbm(cUv2);
    float cloudHigh = smoothstep(0.46, 0.76, n1 * 0.65 + n2 * 0.35) * highMask;
    float cloudLow = smoothstep(0.42, 0.72, n2 * 0.60 + n1 * 0.40) * lowMask;
    float clouds = clamp(cloudHigh * 0.75 + cloudLow * 0.9, 0.0, 1.0);

    // Cloud shading & warm rim illumination near solar glow
    float rim = exp(-d * 3.0) * (1.0 - u_night * 0.92);
    vec3 cloudShadow = mix(vec3(0.11, 0.11, 0.15), vec3(0.28, 0.34, 0.42), clamp(u_elev, 0.0, 1.0));
    cloudShadow = mix(cloudShadow, vec3(0.025, 0.025, 0.038), u_night);
    vec3 cloudLit = mix(vec3(0.96, 0.95, 0.92), vec3(1.0, 0.62, 0.28), u_warmth);
    vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(rim * 0.95 + n2 * 0.26 * (1.0 - u_night), 0.0, 1.0));
    col = mix(col, cloudCol, clouds * mix(0.72, 0.50, clamp(u_elev, 0.0, 1.0)));

    // Subtle film vignette darkening gently near top & bottom
    float topFade = smoothstep(1.0, 0.72, uv.y);
    col *= mix(0.76, 1.0, topFade);

    gl_FragColor = vec4(col, 1.0);
  } else {
    // PERSPECTIVE WATER & SOLAR/SKY REFLECTION
    float dy = max(0.0025, u_horizonY - uv.y);
    float z = 0.28 / dy;
    float wx = (uv.x - 0.5) * z * aspect;

    // Perspective wave ripples
    float w1 = sin(wx * 2.2 + z * 3.4 - u_time * 1.15);
    float w2 = sin(wx * 4.7 - z * 5.2 + u_time * 0.85);
    float w3 = fbm(vec2(wx * 0.9, z * 1.4 - u_time * 0.35)) - 0.5;
    float waveSlopeX = (w1 * 0.45 + w2 * 0.30 + w3 * 0.8) * clamp(dy * 3.8, 0.08, 0.9);
    float waveSlopeY = (cos(z * 4.8 - u_time * 1.3) * 0.55 + w3) * clamp(dy * 4.2, 0.06, 0.95);

    // Reflected sample point above the horizon
    vec2 reflUv = vec2(
      clamp(uv.x + waveSlopeX * 0.065, 0.0, 1.0),
      clamp(u_horizonY + dy * 0.78 + waveSlopeY * 0.022, u_horizonY + 0.001, 0.99)
    );
    vec3 skyRefl = computeSkyBase(reflUv, aspect);

    // Base water body darkness (darkens gently toward foreground bottom)
    vec3 deepWater = mix(vec3(0.05, 0.08, 0.12), vec3(0.035, 0.032, 0.045), 1.0 - clamp(u_elev, 0.0, 1.0));
    deepWater = mix(deepWater, vec3(0.02, 0.02, 0.025), u_night);

    float fresnel = pow(1.0 - clamp(dy * 2.4, 0.0, 1.0), 2.8);
    vec3 water = mix(deepWater, skyRefl * 0.85, clamp(0.18 + fresnel * 0.76, 0.0, 0.95));

    // Specular shimmering reflection track aligned with solar azimuth (fades cleanly at night)
    float trackSpread = mix(0.042, 0.125, clamp(dy * 2.2, 0.0, 1.0));
    float dxSun = (uv.x - u_sunUV.x + waveSlopeX * 0.09) * aspect;
    float glintMask = exp(-(dxSun * dxSun) / (trackSpread * trackSpread));
    float sparkle = smoothstep(0.12, 0.58, abs(w1 * 0.55 + w2 * 0.45 + waveSlopeY * 0.45));
    vec3 glintColor = mix(vec3(1.0, 0.94, 0.82), vec3(1.0, 0.62, 0.24), u_warmth);
    water += glintColor * glintMask * sparkle * (1.0 - u_night) * mix(0.88, 0.55, dy);

    // Horizon mist seam blending sky to sea cleanly
    float seam = exp(-dy * 95.0);
    vec3 seamCol = computeSkyBase(vec2(uv.x, u_horizonY + 0.002), aspect);
    water = mix(water, seamCol, seam * 0.75);

    // Ground the bottom edge into solid #0B0A09 so below-horizon page sections flow cleanly
    float bottomBlend = smoothstep(u_horizonY * 0.55, 0.0, uv.y);
    water = mix(water, vec3(0.043, 0.039, 0.035), bottomBlend * 0.92);

    gl_FragColor = vec4(water, 1.0);
  }
}
`;

export function computeSkyParameters(minutesLeft, isMobile = false, compact = false) {
  const horizonY = compact ? 0.36 : isMobile ? 0.70 : 0.45;
  const sunX = compact ? 0.82 : isMobile ? 0.74 : 0.74;

  // Morning sky when there is no deadline
  if (minutesLeft === null || minutesLeft === undefined) {
    return {
      stage: 'morning',
      horizonY,
      sunUV: [sunX, horizonY + (compact ? 0.28 : 0.22)],
      elev: 0.42,
      night: 0.0,
      morning: 1.0,
      warmth: 0.28
    };
  }

  const m = Number(minutesLeft);
  if (Number.isNaN(m)) {
    return computeSkyParameters(null, isMobile, compact);
  }

  let elev = 1.0;
  let night = 0.0;
  let warmth = 0.1;

  if (m >= 1440) {
    // 24h+ : top and brightest
    elev = 1.0;
    warmth = 0.08;
    night = 0.0;
  } else if (m >= 360) {
    // 24h -> 6h : smoothly descend to mid-sky
    const t = (m - 360) / (1440 - 360);
    elev = 0.55 + t * 0.45;
    warmth = 0.28 - t * 0.20;
    night = 0.0;
  } else if (m >= 60) {
    // 6h -> 1h : mid-sky down to low & golden
    const t = (m - 60) / (360 - 60);
    elev = 0.16 + t * 0.39;
    warmth = 0.85 - t * 0.57;
    night = 0.0;
  } else if (m >= 15) {
    // 1h -> 15m : low & golden down to touching the sea
    const t = (m - 15) / (60 - 15);
    elev = 0.02 + t * 0.14;
    warmth = 0.96 - t * 0.11;
    night = 0.0;
  } else if (m >= 0) {
    // 15m -> 0m : touching the sea horizon and beginning nightfall
    const t = m / 15;
    elev = -0.04 + t * 0.06;
    warmth = 0.72 + t * 0.24;
    night = (1 - t) * 0.55;
  } else {
    // Overdue (< 0m) : smooth transition into full night sky
    const overdueT = Math.min(1, Math.abs(m) / 20);
    elev = -0.04 - overdueT * 0.24;
    warmth = (1 - overdueT) * 0.72;
    night = 0.55 + overdueT * 0.45;
  }

  const maxSpan = compact ? 0.48 : isMobile ? 0.24 : 0.39;
  const sunY = horizonY + elev * maxSpan;
  const stage =
    m < 0
      ? 'overdue'
      : m <= 15
      ? '15m'
      : m <= 60
      ? '1h'
      : m <= 360
      ? '6h'
      : '24h';

  return {
    stage,
    horizonY,
    sunUV: [sunX, sunY],
    elev,
    night,
    morning: 0.0,
    warmth
  };
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function HorizonCanvas({ minutesLeft = null, compact = false }) {
  const canvasRef = useRef(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches || false
      : false
  );

  const skyParams = useMemo(
    () => computeSkyParameters(minutesLeft, isMobile, compact),
    [minutesLeft, isMobile, compact]
  );
  const paramsRef = useRef(skyParams);
  paramsRef.current = skyParams;

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 1024);
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onMq = (e) => setReducedMotion(Boolean(e.matches));
    window.addEventListener('resize', onResize);
    mq?.addEventListener?.('change', onMq);
    return () => {
      window.removeEventListener('resize', onResize);
      mq?.removeEventListener?.('change', onMq);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl =
      canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' }) ||
      canvas.getContext('experimental-webgl');

    if (!gl) {
      setWebglFailed(true);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      setWebglFailed(true);
      return;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setWebglFailed(true);
      return;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(prog, 'a_pos');
    const uRes = gl.getUniformLocation(prog, 'u_resolution');
    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uHorizon = gl.getUniformLocation(prog, 'u_horizonY');
    const uSunUV = gl.getUniformLocation(prog, 'u_sunUV');
    const uElev = gl.getUniformLocation(prog, 'u_elev');
    const uNight = gl.getUniformLocation(prog, 'u_night');
    const uMorning = gl.getUniformLocation(prog, 'u_morning');
    const uWarmth = gl.getUniformLocation(prog, 'u_warmth');

    let raf = 0;
    const startMs = performance.now();

    const drawFrame = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(2, Math.floor(rect.width * dpr));
      const targetH = Math.max(2, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

      const p = paramsRef.current;
      const elapsed = reducedMotion ? 0 : (performance.now() - startMs) * 0.001;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uHorizon, p.horizonY);
      gl.uniform2f(uSunUV, p.sunUV[0], p.sunUV[1]);
      gl.uniform1f(uElev, p.elev);
      gl.uniform1f(uNight, p.night);
      gl.uniform1f(uMorning, p.morning);
      gl.uniform1f(uWarmth, p.warmth);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      if (!reducedMotion) {
        raf = requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    const onResize = () => {
      if (reducedMotion) drawFrame();
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [reducedMotion, skyParams]);

  // Fallback CSS horizon gradient if WebGL is unavailable in the user's browser
  if (webglFailed) {
    const fallbackBg =
      skyParams.night > 0.6
        ? 'linear-gradient(180deg, #07060a 0%, #141220 48%, #09080c 50%, #0b0a09 100%)'
        : skyParams.warmth > 0.65
        ? 'linear-gradient(180deg, #1b1521 0%, #9b5122 46%, #32180c 50%, #0b0a09 100%)'
        : 'linear-gradient(180deg, #1d3c69 0%, #86a4bc 46%, #142130 50%, #0b0a09 100%)';
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ background: fallbackBg }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full block"
    />
  );
}
