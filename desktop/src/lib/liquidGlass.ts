// Original Liquid Glass surface engine: WebGL2 SDF rounded-rect refraction with CSS backdrop-filter fallback.
// Shared context? Uses lightweight per-surface WebGL2 canvas only when supported and motion is allowed;
// renders on demand (zero rAF when idle) and falls back cleanly to CSS backdrop-filter everywhere else.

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
}

export const GLASS_PRESETS: Record<GlassPreset, Required<Omit<GlassOptions, "preset">>> = {
  clear: {
    blurAmount: 0.08,
    refraction: 0.69,
    chromAberration: 0.05,
    edgeHighlight: 0.06,
    specular: 0.55,
    fresnel: 1.0,
    cornerRadius: 20,
    zRadius: 40,
    brightness: 0.02,
    saturation: 1.28,
    shadowOpacity: 0.3,
    shadowSpread: 28,
    floating: false,
    button: false,
    bevelMode: 0,
    distortion: 0.45,
    opacity: 0.55,
  },
  frosted: {
    blurAmount: 0.25,
    refraction: 0.42,
    chromAberration: 0.03,
    edgeHighlight: 0.08,
    specular: 0.45,
    fresnel: 0.9,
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
    opacity: 0.72,
  },
  dark: {
    blurAmount: 0.25,
    refraction: 0.55,
    chromAberration: 0.04,
    edgeHighlight: 0.05,
    specular: 0.4,
    fresnel: 1.0,
    cornerRadius: 50,
    zRadius: 40,
    brightness: -0.3,
    saturation: 1.22,
    shadowOpacity: 0.42,
    shadowSpread: 38,
    floating: false,
    button: false,
    bevelMode: 0,
    distortion: 0.35,
    opacity: 0.78,
  },
  button: {
    blurAmount: 0.14,
    refraction: 0.62,
    chromAberration: 0.04,
    edgeHighlight: 0.1,
    specular: 0.7,
    fresnel: 1.05,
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
    specular: 0.85,
    fresnel: 1.25,
    cornerRadius: 50,
    zRadius: 48,
    brightness: 0.04,
    saturation: 1.4,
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
uniform float u_refract;
uniform float u_chrom;
uniform float u_edge;
uniform float u_spec;
uniform float u_fresnel;
uniform float u_bright;
uniform float u_bevelMode;
uniform float u_press;
uniform vec2 u_pointer;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + vec2(r);
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

void main() {
  vec2 halfSize = u_res * 0.5;
  vec2 p = v_uv * u_res - halfSize;
  float r = min(u_radius, min(halfSize.x, halfSize.y));
  float d = sdRoundBox(p, halfSize - vec2(1.0), r);
  float mask = 1.0 - smoothstep(-1.0, 1.0, d);
  if (mask <= 0.001) discard;

  float depth = clamp(-d / max(u_zRadius, 1.0), 0.0, 1.0);
  float bevel = mix(
    pow(1.0 - depth, 2.2),
    sqrt(max(0.0, 1.0 - depth * depth)),
    clamp(u_bevelMode, 0.0, 1.0)
  ) * (1.0 - 0.55 * u_press);

  vec2 n2 = normalize(p + vec2(0.0001));
  float edgeBand = smoothstep(0.0, 1.0, bevel);
  float rim = pow(clamp(1.0 - abs(d) / max(10.0, u_zRadius * 0.45), 0.0, 1.0), 2.8);

  vec2 lightDir = normalize(u_pointer - vec2(0.5) + vec2(-0.35, 0.45));
  float spec = pow(max(dot(n2, lightDir), 0.0), 6.0) * rim * u_spec;
  float fresnel = pow(edgeBand, 1.6) * 0.22 * u_fresnel;

  // Subtle chromatic rim dispersion tinted like real optical glass.
  float ca = u_chrom * edgeBand * (0.4 + 0.6 * u_refract);
  vec3 tint = vec3(
    1.0 + ca * 1.4,
    1.0 + ca * 0.2,
    1.0 - ca * 1.1
  );

  vec3 glassCol = tint * (u_edge + fresnel) + vec3(spec);
  glassCol += vec3(max(0.0, u_bright) * 0.15);
  float alpha = clamp((u_edge * 0.55 + fresnel * 0.42 + spec * 0.55) * mask, 0.0, 0.42);
  outColor = vec4(glassCol, alpha);
}`;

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

function resolveOptions(opts: GlassOptions): Required<Omit<GlassOptions, "preset">> {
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

/**
 * Attaches an original Liquid Glass surface onto any DOM container.
 * Uses CSS backdrop-filter + adaptive WebGL2 SDF bevel overlay with zero idle rAF frames.
 */
export function createGlassSurface(root: HTMLElement, initial: GlassOptions = {}): GlassSurfaceHandle {
  let opts = resolveOptions(initial);
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  let pointer = { x: 0.28, y: 0.16 };
  let press = 0;

  const setRelative = getComputedStyle(root).position === "static";
  if (setRelative) root.style.position = "relative";
  root.classList.add("lg-surface");
  const applyCss = () => {
    const blurPx = Math.round(6 + opts.blurAmount * 52);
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
  };
  applyCss();

  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGL2RenderingContext | null = null;
  let program: WebGLProgram | null = null;
  let ro: ResizeObserver | null = null;

  if (!reduced) {
    canvas = document.createElement("canvas");
    canvas.className = "lg-canvas";
    canvas.setAttribute("aria-hidden", "true");
    try {
      gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
    } catch {
      gl = null;
    }
    if (gl) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      if (vs && fs) {
        program = gl.createProgram();
        if (program) {
          gl.attachShader(program, vs);
          gl.attachShader(program, fs);
          gl.linkProgram(program);
          if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const buf = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
            const loc = gl.getAttribLocation(program, "a_pos");
            gl.enableVertexAttribArray(loc);
            gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
            root.prepend(canvas);
          } else {
            gl.deleteProgram(program);
            program = null;
          }
        }
        gl.deleteShader(vs);
        gl.deleteShader(fs);
      }
    }
  }

  const draw = () => {
    if (!gl || !canvas || !program) return;
    const rect = root.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program);
    gl.uniform2f(gl.getUniformLocation(program, "u_res"), w, h);
    gl.uniform1f(gl.getUniformLocation(program, "u_radius"), opts.cornerRadius * dpr);
    gl.uniform1f(gl.getUniformLocation(program, "u_zRadius"), opts.zRadius * dpr);
    gl.uniform1f(gl.getUniformLocation(program, "u_refract"), opts.refraction);
    gl.uniform1f(gl.getUniformLocation(program, "u_chrom"), opts.chromAberration);
    gl.uniform1f(gl.getUniformLocation(program, "u_edge"), opts.edgeHighlight);
    gl.uniform1f(gl.getUniformLocation(program, "u_spec"), opts.specular);
    gl.uniform1f(gl.getUniformLocation(program, "u_fresnel"), opts.fresnel);
    gl.uniform1f(gl.getUniformLocation(program, "u_bright"), opts.brightness);
    gl.uniform1f(gl.getUniformLocation(program, "u_bevelMode"), opts.bevelMode);
    gl.uniform1f(gl.getUniformLocation(program, "u_press"), press);
    gl.uniform2f(gl.getUniformLocation(program, "u_pointer"), pointer.x, pointer.y);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const onMove = (e: PointerEvent) => {
    const rect = root.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer = {
      x: (e.clientX - rect.left) / rect.width,
      y: 1 - (e.clientY - rect.top) / rect.height,
    };
    draw();
  };
  const onDown = () => {
    if (!opts.button) return;
    press = 1;
    draw();
  };
  const onUp = () => {
    if (!press) return;
    press = 0;
    draw();
  };

  if (program && canvas) {
    draw();
    root.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("pointerup", onUp, { passive: true });
    ro = new ResizeObserver(draw);
    ro.observe(root);
  }

  return {
    setOptions(next) {
      opts = resolveOptions({ ...opts, ...next });
      applyCss();
      draw();
    },
    refresh: draw,
    destroy() {
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      ro?.disconnect();
      if (canvas?.parentElement === root) root.removeChild(canvas);
      root.classList.remove("lg-surface");
      if (setRelative) root.style.removeProperty("position");
      if (gl && program) gl.deleteProgram(program);
    },
  };
}
