import { useEffect, useRef, useState } from "react";

/**
 * Looks around inside an equirectangular panorama: drag to turn, pinch or scroll to zoom.
 * One full-screen triangle; the fragment shader turns each pixel's view ray into the panorama's
 * longitude/latitude (same layout the server writes: centre column = straight ahead, top = up).
 */

const VERT = `attribute vec2 p; varying vec2 uv; void main(){ uv = p; gl_Position = vec4(p, 0.0, 1.0); }`;
const FRAG = `precision highp float;
varying vec2 uv;
uniform sampler2D pano;
uniform float yaw, pitch, tanHalf, aspect;
const float PI = 3.14159265358979;
void main(){
  vec3 d = normalize(vec3(uv.x * tanHalf * aspect, 1.0, uv.y * tanHalf));
  float cp = cos(pitch), sp = sin(pitch);
  d = vec3(d.x, d.y * cp - d.z * sp, d.y * sp + d.z * cp);
  float cy = cos(yaw), sy = sin(yaw);
  d = vec3(d.x * cy + d.y * sy, -d.x * sy + d.y * cy, d.z);
  float lon = atan(d.x, d.y);
  float lat = asin(clamp(d.z, -1.0, 1.0));
  gl_FragColor = texture2D(pano, vec2(fract(lon / (2.0 * PI) + 0.5), 0.5 - lat / PI));
}`;

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
  return s;
}

export function PanoViewer({ src, className = "" }: { src: string; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef({ yaw: 0, pitch: 0, fov: 75 });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const gl = canvas.getContext("webgl", { antialias: false });
    if (!gl) {
      setFailed(true);
      return;
    }
    let raf = 0;
    let dirty = true;
    let disposed = false;
    const prog = gl.createProgram()!;
    try {
      gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
    } catch {
      setFailed(true);
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const [uYaw, uPitch, uTan, uAspect] = [u("yaw"), u("pitch"), u("tanHalf"), u("aspect")];

    const tex = gl.createTexture();
    let ready = false;
    const img = new Image();
    img.onload = () => {
      if (disposed) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      const pot = (n: number) => (n & (n - 1)) === 0;
      if (pot(img.width) && pot(img.height)) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      ready = true;
      dirty = true;
    };
    img.onerror = () => setFailed(true);
    img.src = src;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        dirty = true;
      }
      if (!ready || !dirty) return;
      dirty = false;
      const v = view.current;
      gl.viewport(0, 0, w, h);
      gl.uniform1f(uYaw, v.yaw);
      gl.uniform1f(uPitch, v.pitch);
      gl.uniform1f(uTan, Math.tan((v.fov * Math.PI) / 360));
      gl.uniform1f(uAspect, w / Math.max(1, h));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    raf = requestAnimationFrame(draw);

    // Drag to look, pinch / wheel to zoom.
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const turn = (dx: number, dy: number) => {
      const v = view.current;
      const perPx = ((v.fov * Math.PI) / 180) / canvas.clientHeight;
      v.yaw -= dx * perPx;
      v.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, v.pitch + dy * perPx));
      dirty = true;
    };
    const zoom = (factor: number) => {
      view.current.fov = Math.max(30, Math.min(110, view.current.fov * factor));
      dirty = true;
    };
    const down = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const move = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) turn(e.clientX - prev.x, e.clientY - prev.y);
      else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) zoom(pinch / d);
        pinch = d;
      }
    };
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinch = 0;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(e.deltaY * 0.001));
    };
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("wheel", wheel, { passive: false });

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
      gl.deleteTexture(tex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
    };
  }, [src]);

  if (failed) return <img src={src} alt="360° panorama" className={`object-contain ${className}`} />;
  return <canvas ref={canvasRef} aria-label="360° panorama: drag to look around" className={`touch-none cursor-grab ${className}`} />;
}
