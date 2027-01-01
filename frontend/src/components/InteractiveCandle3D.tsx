import { useEffect, useRef } from 'react'
import { RotateCcw } from 'lucide-react'

interface InteractiveCandle3DProps {
  open: number
  high: number
  low: number
  close: number
}

interface Vec3 {
  x: number
  y: number
  z: number
}

function rotatePoint(p: Vec3, yaw: number, pitch: number): Vec3 {
  // Rotate around Y axis (yaw)
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const x1 = p.x * cy - p.z * sy
  const z1 = p.x * sy + p.z * cy

  // Rotate around X axis (pitch)
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const y2 = p.y * cp - z1 * sp
  const z2 = p.y * sp + z1 * cp

  return { x: x1, y: y2, z: z2 }
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1
  return { x: v.x / len, y: v.y / len, z: v.z / len }
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

interface BoxFace {
  verts: Vec3[]
  avgZ: number
  shade: number
  specular: number
  isWick: boolean
  isTopOrBottom: boolean
}

function buildBoxFaces(
  hw: number,
  hd: number,
  yBottom: number,
  yTop: number,
  yaw: number,
  pitch: number,
  lightDir: Vec3,
  isWick: boolean,
): BoxFace[] {
  // Y-up in 3D space
  const raw: Vec3[] = [
    { x: -hw, y: yBottom, z: -hd }, // 0: back-left-bot
    { x: hw, y: yBottom, z: -hd },  // 1: back-right-bot
    { x: hw, y: yTop, z: -hd },     // 2: back-right-top
    { x: -hw, y: yTop, z: -hd },    // 3: back-left-top
    { x: -hw, y: yBottom, z: hd },  // 4: front-left-bot
    { x: hw, y: yBottom, z: hd },   // 5: front-right-bot
    { x: hw, y: yTop, z: hd },      // 6: front-right-top
    { x: -hw, y: yTop, z: hd },     // 7: front-left-top
  ]
  const pts = raw.map((v) => rotatePoint(v, yaw, pitch))

  const indices: { idx: [number, number, number, number]; cap: boolean }[] = [
    { idx: [4, 5, 6, 7], cap: false }, // front (+z)
    { idx: [1, 0, 3, 2], cap: false }, // back (-z)
    { idx: [5, 1, 2, 6], cap: false }, // right (+x)
    { idx: [0, 4, 7, 3], cap: false }, // left (-x)
    { idx: [7, 6, 2, 3], cap: true },  // top (+y)
    { idx: [0, 1, 5, 4], cap: true },  // bottom (-y)
  ]

  const viewDir: Vec3 = { x: 0, y: 0, z: 1 }
  const halfVec = normalize({
    x: lightDir.x + viewDir.x,
    y: lightDir.y + viewDir.y,
    z: lightDir.z + viewDir.z,
  })

  const faces: BoxFace[] = []
  for (const f of indices) {
    const verts = f.idx.map((i) => pts[i])
    const e1 = sub(verts[1], verts[0])
    const e2 = sub(verts[2], verts[0])
    const normal = normalize(cross(e1, e2))
    // Cull back-facing polygons
    if (normal.z <= -0.05) continue

    const diffuse = Math.max(0, dot(normal, lightDir))
    const rim = Math.max(0, 1 - Math.abs(normal.z)) * 0.22
    const shade = Math.min(1.18, 0.36 + diffuse * 0.68 + rim)
    const spec = Math.pow(Math.max(0, dot(normal, halfVec)), 20)
    const avgZ = (verts[0].z + verts[1].z + verts[2].z + verts[3].z) / 4

    faces.push({
      verts,
      avgZ,
      shade,
      specular: spec,
      isWick,
      isTopOrBottom: f.cap,
    })
  }
  return faces
}

function rgbLit(
  base: [number, number, number],
  shade: number,
  specular: number,
  alpha = 0.94,
): string {
  const specBoost = specular * 145
  const r = Math.min(255, Math.round(base[0] * shade + specBoost))
  const g = Math.min(255, Math.round(base[1] * shade + specBoost))
  const b = Math.min(255, Math.round(base[2] * shade + specBoost))
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

const DEFAULT_YAW = 0.56
const DEFAULT_PITCH = -0.26

/**
 * Real 60fps interactive 3D extruded glass-and-metal candlestick rendered on HiDPI 2D canvas.
 * Supports click-and-drag 3D orbiting with inertia damping, real-time OHLC morphing,
 * directional face-normal lighting, floating reference floor grid, and Reset View.
 */
export function InteractiveCandle3D({
  open,
  high,
  low,
  close,
}: InteractiveCandle3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const ohlcRef = useRef({ open, high, low, close })
  ohlcRef.current = { open, high, low, close }

  const stateRef = useRef({
    yaw: DEFAULT_YAW,
    pitch: DEFAULT_PITCH,
    velYaw: 0,
    velPitch: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    lastInteractMs: 0,
    targetReset: false,
  })

  const handleResetView = () => {
    stateRef.current.velYaw = 0
    stateRef.current.velPitch = 0
    stateRef.current.targetReset = true
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const lightDir = normalize({ x: -0.55, y: 0.78, z: 0.72 })

    let rafId = 0
    let width = 0
    let height = 0

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = Math.max(180, Math.floor(rect.width))
      height = Math.max(200, Math.floor(rect.height))
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const onPointerDown = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId)
      const st = stateRef.current
      st.dragging = true
      st.targetReset = false
      st.lastX = e.clientX
      st.lastY = e.clientY
      st.velYaw = 0
      st.velPitch = 0
      st.lastInteractMs = performance.now()
    }

    const onPointerMove = (e: PointerEvent) => {
      const st = stateRef.current
      if (!st.dragging) return
      const dx = e.clientX - st.lastX
      const dy = e.clientY - st.lastY
      st.lastX = e.clientX
      st.lastY = e.clientY

      const dYaw = dx * 0.011
      const dPitch = dy * 0.009
      st.yaw += dYaw
      st.pitch = Math.max(-0.85, Math.min(0.65, st.pitch + dPitch))
      st.velYaw = dYaw
      st.velPitch = dPitch
      st.lastInteractMs = performance.now()
    }

    const onPointerUp = (e: PointerEvent) => {
      try {
        canvas.releasePointerCapture(e.pointerId)
      } catch {
        // ignore
      }
      stateRef.current.dragging = false
      stateRef.current.lastInteractMs = performance.now()
    }

    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerUp)

    const render = (now: number) => {
      const st = stateRef.current
      const { open: o, high: h, low: l, close: c } = ohlcRef.current

      if (st.targetReset) {
        st.yaw += (DEFAULT_YAW - st.yaw) * 0.14
        st.pitch += (DEFAULT_PITCH - st.pitch) * 0.14
        if (Math.abs(st.yaw - DEFAULT_YAW) < 0.003 && Math.abs(st.pitch - DEFAULT_PITCH) < 0.003) {
          st.yaw = DEFAULT_YAW
          st.pitch = DEFAULT_PITCH
          st.targetReset = false
        }
      } else if (!st.dragging) {
        st.yaw += st.velYaw
        st.pitch = Math.max(-0.85, Math.min(0.65, st.pitch + st.velPitch))
        st.velYaw *= 0.91
        st.velPitch *= 0.91

        // Subtle auto-idle sway when untouched
        if (!reducedMotion && now - st.lastInteractMs > 1800 && Math.abs(st.velYaw) < 0.001) {
          const idleYaw = DEFAULT_YAW + Math.sin(now * 0.00075) * 0.24
          const idlePitch = DEFAULT_PITCH + Math.cos(now * 0.00055) * 0.06
          st.yaw += (idleYaw - st.yaw) * 0.02
          st.pitch += (idlePitch - st.pitch) * 0.02
        }
      }

      ctx.clearRect(0, 0, width, height)

      const cx = width * 0.46
      const cy = height * 0.52
      const fov = 420
      const camZ = 330

      const project = (pt: Vec3) => {
        const scale = fov / (camZ - pt.z)
        return {
          x: cx + pt.x * scale,
          y: cy - pt.y * scale,
          scale,
        }
      }

      // Map 0..100 price -> 3D world Y (-72 .. +76)
      const mapY = (val: number) => -72 + (val / 100) * 148
      const yHigh = mapY(h)
      const yLow = mapY(l)
      const yBodyTop = mapY(Math.max(o, c))
      const yBodyBot = mapY(Math.min(o, c))
      const safeBodyTop = Math.max(yBodyTop, yBodyBot + 4)

      const isBull = c > o
      const isBear = c < o
      const bodyRgb: [number, number, number] = isBull
        ? [16, 185, 129]
        : isBear
          ? [244, 63, 94]
          : [148, 163, 184]
      const wickRgb: [number, number, number] = isBull
        ? [110, 231, 183]
        : isBear
          ? [253, 164, 175]
          : [203, 213, 225]
      const edgeStroke = isBull
        ? 'rgba(167, 243, 208, 0.58)'
        : isBear
          ? 'rgba(254, 205, 211, 0.55)'
          : 'rgba(226, 232, 240, 0.45)'

      // 1. Floating 3D Perspective Reference Grid below the candle
      const floorY = -88
      const gridHalf = 66
      const gridSteps = 4
      ctx.lineWidth = 1
      ctx.strokeStyle = 'rgba(148, 185, 255, 0.13)'
      for (let i = -gridSteps; i <= gridSteps; i++) {
        const g = (i / gridSteps) * gridHalf
        const a1 = project(rotatePoint({ x: g, y: floorY, z: -gridHalf }, st.yaw, st.pitch))
        const a2 = project(rotatePoint({ x: g, y: floorY, z: gridHalf }, st.yaw, st.pitch))
        ctx.beginPath()
        ctx.moveTo(a1.x, a1.y)
        ctx.lineTo(a2.x, a2.y)
        ctx.stroke()

        const b1 = project(rotatePoint({ x: -gridHalf, y: floorY, z: g }, st.yaw, st.pitch))
        const b2 = project(rotatePoint({ x: gridHalf, y: floorY, z: g }, st.yaw, st.pitch))
        ctx.beginPath()
        ctx.moveTo(b1.x, b1.y)
        ctx.lineTo(b2.x, b2.y)
        ctx.stroke()
      }

      // Soft contact shadow directly underneath candle on floor plane
      const shadowCenter = project(rotatePoint({ x: 0, y: floorY, z: 0 }, st.yaw, st.pitch))
      const shadowGrad = ctx.createRadialGradient(
        shadowCenter.x,
        shadowCenter.y,
        3,
        shadowCenter.x,
        shadowCenter.y,
        42,
      )
      shadowGrad.addColorStop(
        0,
        isBull
          ? 'rgba(16, 185, 129, 0.28)'
          : isBear
            ? 'rgba(244, 63, 94, 0.28)'
            : 'rgba(56, 189, 248, 0.20)',
      )
      shadowGrad.addColorStop(0.55, 'rgba(2, 6, 18, 0.55)')
      shadowGrad.addColorStop(1, 'rgba(2, 6, 18, 0)')
      ctx.fillStyle = shadowGrad
      ctx.beginPath()
      ctx.ellipse(shadowCenter.x, shadowCenter.y, 44, 15, 0, 0, Math.PI * 2)
      ctx.fill()

      // 2. Assemble 3D Geometry: Lower Wick + Body Prism + Upper Wick
      const faces: BoxFace[] = []

      if (yBodyBot > yLow + 0.5) {
        faces.push(
          ...buildBoxFaces(4.2, 4.2, yLow, yBodyBot, st.yaw, st.pitch, lightDir, true),
        )
      }

      faces.push(
        ...buildBoxFaces(22, 22, yBodyBot, safeBodyTop, st.yaw, st.pitch, lightDir, false),
      )

      if (yHigh > safeBodyTop + 0.5) {
        faces.push(
          ...buildBoxFaces(4.2, 4.2, safeBodyTop, yHigh, st.yaw, st.pitch, lightDir, true),
        )
      }

      // Depth-sort back to front (Painter's algorithm)
      faces.sort((a, b) => a.avgZ - b.avgZ)

      for (const face of faces) {
        const projected = face.verts.map(project)
        ctx.beginPath()
        ctx.moveTo(projected[0].x, projected[0].y)
        for (let i = 1; i < projected.length; i++) {
          ctx.lineTo(projected[i].x, projected[i].y)
        }
        ctx.closePath()

        const rgb = face.isWick ? wickRgb : bodyRgb
        const alpha = face.isWick ? 0.94 : face.isTopOrBottom ? 0.97 : 0.91
        ctx.fillStyle = rgbLit(rgb, face.shade, face.specular, alpha)
        ctx.fill()

        ctx.strokeStyle = face.isWick ? 'rgba(241, 245, 249, 0.25)' : edgeStroke
        ctx.lineWidth = face.isWick ? 0.75 : 1.1
        ctx.stroke()
      }

      // 3. Projected 3D Telemetry Callout Ticks (H / O / C / L)
      const drawTag = (yWorld: number, label: string, color: string, rightSide: boolean) => {
        const anchor = project(
          rotatePoint({ x: rightSide ? 24 : -24, y: yWorld, z: 0 }, st.yaw, st.pitch),
        )
        const tx = rightSide ? Math.min(width - 54, anchor.x + 28) : Math.max(54, anchor.x - 28)
        const ty = anchor.y

        ctx.strokeStyle = 'rgba(148, 185, 255, 0.35)'
        ctx.lineWidth = 1
        ctx.setLineDash([2, 2])
        ctx.beginPath()
        ctx.moveTo(anchor.x, anchor.y)
        ctx.lineTo(rightSide ? tx - 4 : tx + 4, ty)
        ctx.stroke()
        ctx.setLineDash([])

        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(anchor.x, anchor.y, 2.5, 0, Math.PI * 2)
        ctx.fill()

        ctx.font = '600 10.5px "Plus Jakarta Sans", -apple-system, sans-serif'
        ctx.textAlign = rightSide ? 'left' : 'right'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = color
        ctx.fillText(label, tx, ty)
      }

      drawTag(yHigh, `High $${h}`, '#38BDF8', true)
      drawTag(yLow, `Low $${l}`, '#38BDF8', true)
      drawTag(mapY(o), `Open $${o}`, '#CBD5E1', false)
      const closeOffset = Math.abs(o - c) < 7 ? (c >= o ? 9 : -9) : 0
      drawTag(
        mapY(c) + closeOffset,
        `Close $${c}`,
        isBull ? '#34D399' : isBear ? '#FB7185' : '#F1F5F9',
        false,
      )

      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)

    return () => {
      window.cancelAnimationFrame(rafId)
      ro.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
    }
  }, [])

  return (
    <div className="relative w-full h-[270px] flex flex-col">
      <div className="flex items-center justify-between px-4 pt-3 z-10 pointer-events-none">
        <span className="text-[11px] font-medium text-[#94A3B8]">
          3D Candle · Drag to spin
        </span>
        <button
          type="button"
          onClick={handleResetView}
          className="pointer-events-auto inline-flex items-center gap-1 px-2.5 h-7 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-[11px] font-medium text-[#CBD5E1] hover:text-white transition-colors"
          title="Reset 3D angle"
        >
          <RotateCcw className="w-3 h-3" strokeWidth={1.75} />
          <span>Reset</span>
        </button>
      </div>

      <canvas
        ref={canvasRef}
        aria-label="Interactive 3D candlestick — drag to spin"
        className="w-full flex-1 cursor-grab active:cursor-grabbing touch-none"
      />
    </div>
  )
}
