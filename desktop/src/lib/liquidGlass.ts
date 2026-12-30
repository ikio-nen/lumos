// Original Lumos Liquid Glass surface engine (100% original code & GLSL).
// Single SHARED WebGL2 context across all glass surfaces (blitted to lightweight 2D canvases)
// to prevent Chromium WebGL context exhaustion. Falls back cleanly to CSS backdrop-filter.
// Zero idle requestAnimationFrame loops — renders strictly on mount, resize, option change, or pointer input.
import { useEffect, type RefObject } from "react";

export type GlassPreset = "clear" | "frosted" | "dark" | "button" | "dome";

export interface GlassOptions {
  preset?: GlassPreset;
  blurAmount?: number;
  refraction?: number;
  chromAberration?: number;
  edgeHighlight?: number;
  specular?: number;
  fresnel?: number;
  cornerRadius?: number;
  zRadius?: number;
  brightness?: number;
  saturation?: number;
  shadowOpacity?: number;
  shadowSpread?: number;
  floating?: boolean;
  button?: boolean;
  bevelMode?: number;
  distortion?: number;
  opacity?: number;
  /** Caller override (e.g. app Reduce Motion or Low GPU mode). */
  disabled?: boolean;
}

export const GLASS_PRESETS: Record<GlassPreset, Required<Omit<GlassOptions, "preset" | "disabled">>> = {
  clear: {
    blurAmount: 0.08,
    refraction: 0.69,
    chromAberration: 0.05,
    edgeHighlight: 0.06,
    specular: 0.58,
    fresnel: 1.0,
    cornerRadius: 24,
    zRadius: 40,
    brightness: 0.02,
    saturation: 1.28,
    shadowOpacity: 0.3,
    shadowSpread: 28,
    floating: false,
    button: false,
    bevelMode: 0,
    distortion: 0.45,
    opacity: 0.56,
  },
  frosted: {
    blurAmount: 0.25,
    refraction: 0.42,
    chromAberration: 0.03,
    edgeHighlight: 0.08,
    specular: 0.48,
    fresnel: 0.92,
    cornerRadius: 30,
    zRadius: 40,
    brightness: 0.0,
    saturation: 1.35,
    shadowOpacity: 0.32,
    shadowSpread: 32,
    floating: false,
    button: false,
    bevelMode: 0,
    distortion: 0.28,
    opacity: 0.74,
  },
  dark: {
    blurAmount: 0.25,
    refraction: 0.55,
    chromAberration: 0.04,
    edgeHighlight: 0.05,
    specular: 0.42,
    fresnel: 1.0,
    cornerRadius: 50,
    zRadius: 40,
    brightness: -0.3,
    saturation: 1.22,
    shadowOpacity: 0.44,
    shadowSpread: 38,
    floating: false,
    button: false,
    bevelMode: 0,
    distortion: 0.35,
    opacity: 0.8,
  },
  button: {
    blurAmount: 0.14,
    refraction: 0.62,
    chromAberration: 0.04,
    edgeHighlight: 0.1,
    specular: 0.72,
    fresnel: 1.08,
    cornerRadius: 999,
    zRadius: 28,
    brightness: 0.06,
    saturation: 1.32,
    shadowOpacity: 0.26,
    shadowSpread: 18,
    floating: false,
    button: true,
    bevelMode: 0,
    distortion: 0.32,
    opacity: 0.68,
  },
  dome: {
    blurAmount: 0.06,
    refraction: 1.2,
    chromAberration: 0.09,
    edgeHighlight: 0.12,
    specular: 0.88,
    fresnel: 1.28,
    cornerRadius: 50,
    zRadius: 48,
    brightness: 0.04,
    saturation: 1.42,
    shadowOpacity: 0.36,
    shadowSpread: 34,
    floating: true,
    button: false,
    bevelMode: 1,
    distortion: 0.85,
    opacity: 0.52,
  },
};

export interface GlassSurfaceHandle {
  setOptions: (next: Partial<GlassOptions>) => void;
  refresh: () => void;
  destroy: () => void;
}

type ResolvedOptions = Required<Omit<GlassOptions, "preset" | "disabled">>;

const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

uniform vec2 u_res;
uniform float u_radius;
uniform float u_zRadius;
uniform float u_blur;
uniform float u_refract;
uniform float u_chrom;
uniform float u_edge;
uniform float u_spec;
uniform float u_fresnel;
uniform float u_bright;
uniform float u_sat;
uniform float u_bevelMode;
uniform float u_distortion;
uniform float u_press;
uniform float u_hover;
uniform vec2 u_pointer;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

// Procedural optical backdrop luminance approximation for self-contained glass caustics
// (real backdrop pixels are blurred underneath via CSS backdrop-filter).
float opticalField(vec2 uv, float blurTap) {
  vec2 c = uv - 0.5;
  float sweep = 0.5 + 0.5 * sin(c.x * 5.2 - c.y * 3.8 + blurTap * 1.4);
  float topGlow = exp(-pow(uv.y - 0.94, 2.0) * 16.0);
  float botShade = exp(-pow(uv.y - 0.04, 2.0) * 14.0) * 0.25;
  return clamp(sweep * 0.14 + topGlow * 0.36 + botShade * 0.1, 0.0, 0.65);
}

vec3 applySaturation(vec3 col, float sat) {
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  return mix(vec3(lum), col, sat);
}

void main() {
  vec2 halfSize = u_res * 0.5;
  vec2 p = v_uv * u_res - halfSize;
  float r = min(u_radius, min(halfSize.x, halfSize.y));
  vec2 inner = max(halfSize - vec2(1.0), vec2(1.0));
  float d = sdRoundBox(p, inner, r);
  float mask = 1.0 - smoothstep(-1.0, 1.0, d);
  if (mask <= 0.001) discard;

  // Analytic SDF gradient gives crisp corner normals for bevel & dome refraction.
  float eps = 1.5;
  vec2 grad = normalize(vec2(
    sdRoundBox(p + vec2(eps, 0.0), inner, r) - sdRoundBox(p - vec2(eps, 0.0), inner, r),
    sdRoundBox(p + vec2(0.0, eps), inner, r) - sdRoundBox(p - vec2(0.0, eps), inner, r)
  ) + vec2(0.0001));

  float depth = clamp(-d / max(u_zRadius, 1.0), 0.0, 1.0);
  float flatScale = 1.0 - 0.62 * u_press;
  float superBevel = pow(1.0 - depth, 2.2);
  float domeCurve = sqrt(max(0.0, 1.0 - depth * depth));
  float bevel = mix(superBevel, domeCurve, clamp(u_bevelMode, 0.0, 1.0)) * flatScale;

  // UV refraction & RGB chromatic dispersion offsets along bevel normal.
  vec2 refrOffset = grad * bevel * u_refract * (0.015 + u_distortion * 0.025);
  float ca = u_chrom * bevel * (0.35 + 0.65 * u_refract);
  vec2 uvR = v_uv - refrOffset * (1.0 + ca * 2.2);
  vec2 uvG = v_uv - refrOffset;
  vec2 uvB = v_uv - refrOffset * (1.0 - ca * 2.0);

  // 5-tap blur energy approximation for frosted softness.
  float bSpread = 0.008 + u_blur * 0.045;
  vec3 refrCol = vec3(
    (opticalField(uvR, 0.0) + opticalField(uvR + vec2(bSpread, 0.0), 0.3) + opticalField(uvR - vec2(bSpread, 0.0), -0.3) + opticalField(uvR + vec2(0.0, bSpread), 0.2) + opticalField(uvR - vec2(0.0, bSpread), -0.2)) * 0.2,
    (opticalField(uvG, 0.0) + opticalField(uvG + vec2(bSpread, 0.0), 0.3) + opticalField(uvG - vec2(bSpread, 0.0), -0.3) + opticalField(uvG + vec2(0.0, bSpread), 0.2) + opticalField(uvG - vec2(0.0, bSpread), -0.2)) * 0.2,
    (opticalField(uvB, 0.0) + opticalField(uvB + vec2(bSpread, 0.0), 0.3) + opticalField(uvB - vec2(bSpread, 0.0), -0.3) + opticalField(uvB + vec2(0.0, bSpread), 0.2) + opticalField(uvB - vec2(0.0, bSpread), -0.2)) * 0.2
  );

  // Subtle chromatic rim fringe.
  vec3 chromaTint = vec3(1.0 + ca * 1.65, 1.0 + ca * 0.25, 1.0 - ca * 1.35);

  vec3 surfaceNormal = normalize(vec3(grad * bevel * 1.8, max(0.25, 1.0 - bevel * 0.7)));
  vec3 lightDir = normalize(vec3((u_pointer - vec2(0.5)) * 1.6 + vec2(-0.32, 0.52), 0.78));
  float rimWidth = max(6.0, u_zRadius * 0.42);
  float rim = pow(clamp(1.0 - abs(d) / rimWidth, 0.0, 1.0), 2.4);
  float spec = pow(max(dot(surfaceNormal, lightDir), 0.0), 10.0) * (0.35 + rim * 0.85) * u_spec;
  float topHairline = pow(clamp(1.0 - abs(d) / max(3.5, rimWidth * 0.24), 0.0, 1.0), 2.0) * clamp(grad.y * 0.5 + 0.55, 0.0, 1.0);
  float fresnel = pow(bevel, 1.55) * 0.26 * u_fresnel;

  vec3 glassCol = refrCol * 0.55 + chromaTint * (u_edge + fresnel + topHairline * (u_edge + 0.08)) + vec3(spec);
  glassCol += vec3(max(0.0, u_bright) * 0.16 + u_hover * 0.055);
  glassCol = applySaturation(glassCol, u_sat);

  float alphaBase = u_edge * 0.62 + fresnel * 0.48 + spec * 0.58 + topHairline * 0.26 + u_hover * 0.06;
  float alpha = clamp(alphaBase * (1.0 - 0.14 * u_press) * mask, 0.0, 0.44);
  outColor = vec4(glassCol * alpha + glassCol * 0.28 * mask, alpha);
}`;

interface SharedUniforms {
  u_res: WebGLUniformLocation | null;
  u_radius: WebGLUniformLocation | null;
  u_zRadius: WebGLUniformLocation | null;
  u_blur: WebGLUniformLocation | null;
  u_refract: WebGLUniformLocation | null;
  u_chrom: WebGLUniformLocation | null;
  u_edge: WebGLUniformLocation | null;
  u_spec: WebGLUniformLocation | null;
  u_fresnel: WebGLUniformLocation | null;
  u_bright: WebGLUniformLocation | null;
  u_sat: WebGLUniformLocation | null;
  u_bevelMode: WebGLUniformLocation | null;
  u_distortion: WebGLUniformLocation | null;
  u_press: WebGLUniformLocation | null;
  u_hover: WebGLUniformLocation | null;
  u_pointer: WebGLUniformLocation | null;
}

interface SharedRenderer {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  uniforms: SharedUniforms;
  lost: boolean;
  surfaces: Set<() => void>;
}

let shared: SharedRenderer | null = null;
let webglUnavailable = false;
let contextCreateCount = 0;
let activeSurfaceCount = 0;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function buildProgram(gl: WebGL2RenderingContext): { program: WebGLProgram; uniforms: SharedUniforms } | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const u = (name: keyof SharedUniforms) => gl.getUniformLocation(program, name);
  return {
    program,
    uniforms: {
      u_res: u("u_res"),
      u_radius: u("u_radius"),
      u_zRadius: u("u_zRadius"),
      u_blur: u("u_blur"),
      u_refract: u("u_refract"),
      u_chrom: u("u_chrom"),
      u_edge: u("u_edge"),
      u_spec: u("u_spec"),
      u_fresnel: u("u_fresnel"),
      u_bright: u("u_bright"),
      u_sat: u("u_sat"),
      u_bevelMode: u("u_bevelMode"),
      u_distortion: u("u_distortion"),
      u_press: u("u_press"),
      u_hover: u("u_hover"),
      u_pointer: u("u_pointer"),
    },
  };
}

function getSharedRenderer(): SharedRenderer | null {
  if (shared && !shared.lost) return shared;
  if (webglUnavailable) return null;
  if (shared && shared.lost) return null;

  const canvas = document.createElement("canvas");
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: "low-power",
    });
  } catch {
    gl = null;
  }
  if (!gl) {
    webglUnavailable = true;
    return null;
  }
  const built = buildProgram(gl);
  if (!built) {
    webglUnavailable = true;
    return null;
  }

  contextCreateCount += 1;
  const renderer: SharedRenderer = {
    canvas,
    gl,
    program: built.program,
    uniforms: built.uniforms,
    lost: false,
    surfaces: new Set(),
  };

  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    renderer.lost = true;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    const rebuilt = buildProgram(renderer.gl);
    if (!rebuilt) {
      webglUnavailable = true;
      return;
    }
    renderer.program = rebuilt.program;
    renderer.uniforms = rebuilt.uniforms;
    renderer.lost = false;
    renderer.surfaces.forEach((redraw) => redraw());
  });

  shared = renderer;
  return renderer;
}

export function getGlassContextStats() {
  return {
    contextCount: contextCreateCount,
    surfaceCount: activeSurfaceCount,
    mode: shared && !shared.lost ? ("webgl2-shared" as const) : ("css-fallback" as const),
  };
}

function resolveOptions(opts: GlassOptions): ResolvedOptions {
  const base = GLASS_PRESETS[opts.preset ?? "frosted"];
  return {
    blurAmount: opts.blurAmount ?? base.blurAmount,
    refraction: opts.refraction ?? base.refraction,
    chromAberration: opts.chromAberration ?? base.chromAberration,
    edgeHighlight: opts.edgeHighlight ?? base.edgeHighlight,
    specular: opts.specular ?? base.specular,
    fresnel: opts.fresnel ?? base.fresnel,
    cornerRadius: opts.cornerRadius ?? base.cornerRadius,
    zRadius: opts.zRadius ?? base.zRadius,
    brightness: opts.brightness ?? base.brightness,
    saturation: opts.saturation ?? base.saturation,
    shadowOpacity: opts.shadowOpacity ?? base.shadowOpacity,
    shadowSpread: opts.shadowSpread ?? base.shadowSpread,
    floating: opts.floating ?? base.floating,
    button: opts.button ?? base.button,
    bevelMode: opts.bevelMode ?? base.bevelMode,
    distortion: opts.distortion ?? base.distortion,
    opacity: opts.opacity ?? base.opacity,
  };
}

const MAX_SHARED_DIM = 1600;

/**
 * Attaches an original Lumos Liquid Glass surface onto any DOM container.
 * Uses CSS backdrop-filter + a SINGLE shared WebGL2 context blitted onto a lightweight 2D canvas.
 * Zero idle rAF frames.
 */
export function createGlassSurface(root: HTMLElement, initial: GlassOptions = {}): GlassSurfaceHandle {
  let opts = resolveOptions(initial);
  const reduced =
    Boolean(initial.disabled) ||
    (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

  let pointer = { x: 0.28, y: 0.82 };
  let press = 0;
  let hover = 0;
  let dragOffset = { x: 0, y: 0 };
  let dragOrigin: { px: number; py: number; ox: number; oy: number } | null = null;
  let destroyed = false;

  const computedPos = getComputedStyle(root).position;
  const setRelative = computedPos === "static";
  if (setRelative) root.style.position = "relative";
  root.classList.add("lg-surface");
  activeSurfaceCount += 1;

  const applyCss = () => {
    const blurPx = Math.round(6 + opts.blurAmount * 56);
    const bright = Math.max(0.55, Math.min(1.25, 1 + opts.brightness * 0.6));
    const sat = Math.max(0.8, Math.min(2.0, opts.saturation));
    root.style.setProperty("--lg-radius", `${Math.min(opts.cornerRadius, 999)}px`);
    root.style.setProperty("--lg-blur", `${blurPx}px`);
    root.style.setProperty("--lg-sat", sat.toFixed(2));
    root.style.setProperty("--lg-bright", bright.toFixed(2));
    root.style.setProperty("--lg-opacity", opts.opacity.toFixed(2));
    root.style.setProperty("--lg-edge", (0.08 + opts.edgeHighlight).toFixed(2));
    root.style.setProperty("--lg-shadow-op", opts.shadowOpacity.toFixed(2));
    root.style.setProperty("--lg-shadow-spread", `${opts.shadowSpread}px`);
    root.dataset.lgMode = opts.button ? "button" : opts.floating ? "floating" : "panel";
    root.dataset.lgEngine = !reduced && getSharedRenderer() ? "webgl2-shared" : "css";
  };

  let displayCanvas: HTMLCanvasElement | null = null;
  let ctx2d: CanvasRenderingContext2D | null = null;
  let ro: ResizeObserver | null = null;
  let renderer: SharedRenderer | null = null;

  if (!reduced) {
    renderer = getSharedRenderer();
    if (renderer) {
      displayCanvas = document.createElement("canvas");
      displayCanvas.className = "lg-canvas";
      displayCanvas.setAttribute("aria-hidden", "true");
      ctx2d = displayCanvas.getContext("2d");
      if (ctx2d) {
        root.prepend(displayCanvas);
      } else {
        displayCanvas = null;
      }
    }
  }
  applyCss();

  const draw = () => {
    if (destroyed || !renderer || renderer.lost || !displayCanvas || !ctx2d) return;
    const rect = root.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;

    // Adaptive DPR cap of 2 and max offscreen size to stay cool on laptop GPUs.
    const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
    const scaleCap = Math.min(
      1,
      MAX_SHARED_DIM / Math.max(rect.width * rawDpr, rect.height * rawDpr, 1),
    );
    const dpr = Math.max(0.5, rawDpr * scaleCap);
    const w = Math.max(2, Math.round(rect.width * dpr));
    const h = Math.max(2, Math.round(rect.height * dpr));

    if (displayCanvas.width !== w || displayCanvas.height !== h) {
      displayCanvas.width = w;
      displayCanvas.height = h;
    }
    if (renderer.canvas.width < w || renderer.canvas.height < h) {
      renderer.canvas.width = Math.max(renderer.canvas.width, w);
      renderer.canvas.height = Math.max(renderer.canvas.height, h);
    }

    const { gl, program, uniforms } = renderer;
    gl.viewport(0, 0, w, h);
    gl.scissor(0, 0, w, h);
    gl.enable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.SCISSOR_TEST);

    gl.useProgram(program);
    gl.uniform2f(uniforms.u_res, w, h);
    gl.uniform1f(uniforms.u_radius, opts.cornerRadius * dpr);
    gl.uniform1f(uniforms.u_zRadius, opts.zRadius * dpr);
    gl.uniform1f(uniforms.u_blur, opts.blurAmount);
    gl.uniform1f(uniforms.u_refract, opts.refraction);
    gl.uniform1f(uniforms.u_chrom, opts.chromAberration);
    gl.uniform1f(uniforms.u_edge, opts.edgeHighlight);
    gl.uniform1f(uniforms.u_spec, opts.specular);
    gl.uniform1f(uniforms.u_fresnel, opts.fresnel);
    gl.uniform1f(uniforms.u_bright, opts.brightness);
    gl.uniform1f(uniforms.u_sat, opts.saturation);
    gl.uniform1f(uniforms.u_bevelMode, opts.bevelMode);
    gl.uniform1f(uniforms.u_distortion, opts.distortion);
    gl.uniform1f(uniforms.u_press, press);
    gl.uniform1f(uniforms.u_hover, hover);
    gl.uniform2f(uniforms.u_pointer, pointer.x, pointer.y);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // WebGL bottom-left origin -> Canvas 2D top-left origin.
    const sy = renderer.canvas.height - h;
    ctx2d.clearRect(0, 0, w, h);
    ctx2d.drawImage(renderer.canvas, 0, sy, w, h, 0, 0, w, h);
  };

  const onEnter = () => {
    if (!opts.button) return;
    hover = 1;
    root.dataset.lgHover = "1";
    draw();
  };
  const onLeave = () => {
    if (!hover) return;
    hover = 0;
    delete root.dataset.lgHover;
    draw();
  };
  const onMove = (e: PointerEvent) => {
    if (dragOrigin) {
      const dx = e.clientX - dragOrigin.px;
      const dy = e.clientY - dragOrigin.py;
      dragOffset = { x: dragOrigin.ox + dx, y: dragOrigin.oy + dy };
      root.style.setProperty("--lg-dx", `${Math.round(dragOffset.x)}px`);
      root.style.setProperty("--lg-dy", `${Math.round(dragOffset.y)}px`);
      root.style.translate = `${Math.round(dragOffset.x)}px ${Math.round(dragOffset.y)}px`;
    }
    const rect = root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer = {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height)),
    };
    draw();
  };
  const onDown = (e: PointerEvent) => {
    if (opts.button) {
      press = 1;
      root.dataset.lgPress = "1";
      draw();
    }
    if (opts.floating && !(e.target as HTMLElement)?.closest?.("button, input, select, textarea, a")) {
      dragOrigin = { px: e.clientX, py: e.clientY, ox: dragOffset.x, oy: dragOffset.y };
      root.dataset.lgDragging = "1";
    }
  };
  const onUp = () => {
    let dirty = false;
    if (press) {
      press = 0;
      delete root.dataset.lgPress;
      dirty = true;
    }
    if (dragOrigin) {
      dragOrigin = null;
      delete root.dataset.lgDragging;
    }
    if (dirty) draw();
  };

  if (renderer && ctx2d) {
    renderer.surfaces.add(draw);
    draw();
    root.addEventListener("pointerenter", onEnter, { passive: true });
    root.addEventListener("pointerleave", onLeave, { passive: true });
    root.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    ro = new ResizeObserver(draw);
    ro.observe(root);
  } else if (opts.floating) {
    root.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
  }

  return {
    setOptions(next) {
      opts = resolveOptions({ ...opts, ...next });
      applyCss();
      draw();
    },
    refresh: draw,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      activeSurfaceCount = Math.max(0, activeSurfaceCount - 1);
      renderer?.surfaces.delete(draw);
      root.removeEventListener("pointerenter", onEnter);
      root.removeEventListener("pointerleave", onLeave);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      ro?.disconnect();
      if (displayCanvas?.parentElement === root) root.removeChild(displayCanvas);
      root.classList.remove("lg-surface");
      delete root.dataset.lgMode;
      delete root.dataset.lgEngine;
      delete root.dataset.lgHover;
      delete root.dataset.lgPress;
      delete root.dataset.lgDragging;
      if (setRelative) root.style.removeProperty("position");
      if (opts.floating) root.style.removeProperty("translate");
    },
  };
}

/** Ergonomic React hook for attaching a shared-WebGL2 liquid glass surface. */
export function useGlassSurface(
  ref: RefObject<HTMLElement | null>,
  options: GlassOptions,
  enabled = true,
) {
  const { preset, cornerRadius, opacity, floating, button, bevelMode, disabled } = options;
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const handle = createGlassSurface(el, {
      preset,
      cornerRadius,
      opacity,
      floating,
      button,
      bevelMode,
      disabled,
    });
    return () => handle.destroy();
  }, [ref, enabled, preset, cornerRadius, opacity, floating, button, bevelMode, disabled]);
}
