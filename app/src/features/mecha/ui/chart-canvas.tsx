import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  Line,
  LinearGradient,
  Path,
  Rect,
  rect,
  Shadow,
  Skia,
  vec,
} from '@shopify/react-native-skia'
import { useEffect } from 'react'
import {
  Easing,
  type SharedValue,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'

import { C } from '@/features/mecha/ui/instrument'

// The chart's drawing layer, on the GPU through Skia. Labels, tags and the crosshair stay in React Native
// above it. Motion: a halo breathes on the last price, and a ring spreads from the level when the move
// crosses it. Under reduce motion both hold still.
//
// Zoom: `zoom` and `pan` are shared values set by the chart's gestures. The candles are rebuilt as three
// paths on the UI thread for each frame of a pinch (positions spread out, bodies widen up to the slot),
// the area under the closes is stretched with a transform, and everything that moves is clipped to the plot.

export type CandleGeo = {
  x: number
  high: number
  low: number
  bodyTop: number
  bodyHeight: number
  up: boolean
  touch: boolean
}

// A smooth line through the closes (Catmull-Rom as cubic Béziers), placed for the current zoom and pan, and
// optionally closed down to the floor for the area under it. Runs on the UI thread every frame of a pinch.
function smoothPath(points: { x: number; y: number }[], z: number, p: number, floor?: number) {
  'worklet'
  const b = Skia.PathBuilder.Make()
  if (points.length < 2) return b.detach()
  const at = (i: number) => {
    const q = points[Math.min(points.length - 1, Math.max(0, i))]!
    return { x: p + q.x * z, y: q.y }
  }
  const first = at(0)
  b.moveTo(first.x, first.y)
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = at(i - 1)
    const p1 = at(i)
    const p2 = at(i + 1)
    const p3 = at(i + 2)
    b.cubicTo(
      p1.x + (p2.x - p0.x) / 6,
      p1.y + (p2.y - p0.y) / 6,
      p2.x - (p3.x - p1.x) / 6,
      p2.y - (p3.y - p1.y) / 6,
      p2.x,
      p2.y,
    )
  }
  if (floor !== undefined) {
    b.lineTo(at(points.length - 1).x, floor)
    b.lineTo(first.x, floor)
    b.close()
  }
  return b.detach()
}

export function ChartCanvas({
  bodyWidth,
  candles,
  closes,
  entryY,
  flash,
  grid,
  height,
  last,
  levelY,
  pan,
  plotRight,
  slot,
  touchPoint,
  width,
  zoom,
}: {
  bodyWidth: number
  candles: CandleGeo[]
  closes: { x: number; y: number }[]
  entryY?: number
  flash: SharedValue<number>
  grid: number[]
  height: number
  last?: { x: number; y: number }
  levelY?: number
  pan: SharedValue<number>
  plotRight: number
  slot: number
  touchPoint?: { x: number; y: number }
  width: number
  zoom: SharedValue<number>
}) {
  const reduced = useReducedMotion()

  const pulse = useSharedValue(0)
  useEffect(() => {
    pulse.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.out(Easing.quad) }), -1, false))
  }, [pulse])
  const haloR = useDerivedValue(() => 4 + 10 * pulse.get())
  const haloO = useDerivedValue(() => (reduced ? 0 : 0.45 * (1 - pulse.get())))

  const ripple = useSharedValue(1)
  const touched = !!touchPoint
  useEffect(() => {
    if (!touched || reduced) return
    ripple.set(0)
    ripple.set(withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) }))
  }, [touched, reduced, ripple])
  const rippleR = useDerivedValue(() => 6 + 34 * ripple.get())
  const rippleO = useDerivedValue(() => 0.7 * (1 - ripple.get()))

  // Candles as three paths (wicks, solid bodies, hollow bodies) plus the touch candle, rebuilt per frame.
  // Each derived value reads zoom and pan itself: Reanimated re-runs a derived value only for the shared values
  // its own updater reads, not for ones read inside a helper it calls.
  const bodyWidthAt = (z: number) => {
    'worklet'
    return Math.min(bodyWidth * z, slot * z * 0.7)
  }
  const wicks = useDerivedValue(() => {
    const z = zoom.get()
    const p = pan.get()
    const b = Skia.PathBuilder.Make()
    for (const c of candles) {
      if (!c.touch) b.addRect(Skia.XYWHRect(p + c.x * z - 0.75, c.high, 1.5, Math.max(1, c.low - c.high)))
    }
    return b.detach()
  })
  const bodies = (hollow: boolean, z: number, p: number) => {
    'worklet'
    const bw = bodyWidthAt(z)
    const b = Skia.PathBuilder.Make()
    for (const c of candles) {
      if (c.touch || c.up !== hollow) continue
      b.addRRect(Skia.RRectXY(Skia.XYWHRect(p + c.x * z - bw / 2, c.bodyTop, bw, Math.max(2, c.bodyHeight)), 1.5, 1.5))
    }
    return b.detach()
  }
  const solid = useDerivedValue(() => bodies(false, zoom.get(), pan.get()))
  const hollow = useDerivedValue(() => bodies(true, zoom.get(), pan.get()))
  const touchCandle = candles.find((c) => c.touch)
  const touchPath = useDerivedValue(() => {
    const b = Skia.PathBuilder.Make()
    if (touchCandle) {
      const z = zoom.get()
      const x = pan.get() + touchCandle.x * z
      const bw = bodyWidthAt(z)
      b.addRect(Skia.XYWHRect(x - 0.75, touchCandle.high, 1.5, Math.max(1, touchCandle.low - touchCandle.high)))
      b.addRRect(
        Skia.RRectXY(Skia.XYWHRect(x - bw / 2, touchCandle.bodyTop, bw, Math.max(2, touchCandle.bodyHeight)), 1.5, 1.5),
      )
    }
    return b.detach()
  })
  const areaPath = useDerivedValue(() => smoothPath(closes, zoom.get(), pan.get(), height))
  const linePath = useDerivedValue(() => smoothPath(closes, zoom.get(), pan.get()))
  const lastX = useDerivedValue(() => pan.get() + (last?.x ?? 0) * zoom.get())
  const touchX = useDerivedValue(() => pan.get() + (touchPoint?.x ?? 0) * zoom.get())
  const plot = rect(0, 0, plotRight, height)

  return (
    <Canvas pointerEvents="none" style={{ height, left: 0, position: 'absolute', top: 0, width }}>
      {grid.map((gy) => (
        <Line key={gy} color={C.rule} p1={vec(0, gy)} p2={vec(plotRight, gy)} strokeWidth={1}>
          <DashPathEffect intervals={[4, 4]} />
        </Line>
      ))}

      {levelY !== undefined ? (
        <>
          <Rect color={C.liqWash} height={height - levelY} width={plotRight} x={0} y={levelY} />
          <Rect color={C.liqFlash} height={height - levelY} opacity={flash} width={plotRight} x={0} y={levelY} />
        </>
      ) : null}

      <Group clip={plot}>
        <Path path={areaPath}>
          <LinearGradient
            colors={['rgba(136, 99, 228, 0.34)', 'rgba(136, 99, 228, 0)']}
            end={vec(0, height)}
            start={vec(0, 0)}
          />
        </Path>
        <Path color="rgba(136, 99, 228, 0.45)" path={linePath} strokeWidth={1.5} style="stroke" />
        <Path color={C.chart} path={wicks} />
        <Path color={C.chart} path={solid} />
        <Path color={C.chart} path={hollow} strokeWidth={1.2} style="stroke" />
        <Path color={C.liq} path={touchPath}>
          <Shadow blur={8} color="rgba(196, 37, 37, 0.7)" dx={0} dy={0} />
        </Path>
      </Group>

      <Group clip={plot}>
        {touchPoint ? (
          <Circle
            color={C.liq}
            cx={touchX}
            cy={touchPoint.y}
            opacity={rippleO}
            r={rippleR}
            strokeWidth={2}
            style="stroke"
          />
        ) : null}

        {last ? (
          <>
            <Circle color={C.violet} cx={lastX} cy={last.y} opacity={haloO} r={haloR} />
            <Circle color={C.violet} cx={lastX} cy={last.y} r={4} />
            <Circle color={C.white} cx={lastX} cy={last.y} r={1.6} />
          </>
        ) : null}
      </Group>

      {entryY !== undefined ? (
        <Line color={C.steel} p1={vec(0, entryY)} p2={vec(plotRight, entryY)} strokeWidth={1.5}>
          <DashPathEffect intervals={[6, 5]} />
        </Line>
      ) : null}
      {levelY !== undefined ? (
        <Line color={C.liq} p1={vec(0, levelY)} p2={vec(plotRight, levelY)} strokeWidth={1.5} />
      ) : null}
    </Canvas>
  )
}
