import {
  Canvas,
  Circle,
  DashPathEffect,
  Group,
  Line,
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
  withTiming,
} from 'react-native-reanimated'

import { usePalette } from '@/features/mecha/ui/instrument'

// The chart's drawing layer, on the GPU through Skia. Labels, tags and the crosshair stay in React Native
// above it. Candles stand on the field with nothing drawn under them, so they keep 3:1 against it; the last
// price is a fixed dotted line, as exchanges mark it. Motion: one ring spreads from the level when the move
// crosses it; under reduce motion it does not run.
//
// Zoom: `zoom` and `pan` are shared values set by the chart's gestures. The candles are rebuilt as three
// paths on the UI thread for each frame of a pinch (positions spread out, bodies widen up to the slot), and
// everything that moves is clipped to the plot.

export type CandleGeo = {
  x: number
  high: number
  low: number
  bodyTop: number
  bodyHeight: number
  up: boolean
  touch: boolean
}

export function ChartCanvas({
  bodyWidth,
  candles,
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
  const C = usePalette()
  const reduced = useReducedMotion()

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
        <Path color={C.chart} path={wicks} />
        <Path color={C.chart} path={solid} />
        <Path color={C.chart} path={hollow} strokeWidth={1.2} style="stroke" />
        <Path color={C.liq} path={touchPath}>
          <Shadow blur={8} color={C.touchGlow} dx={0} dy={0} />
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
            <Line color={C.accent} opacity={0.6} p1={vec(0, last.y)} p2={vec(plotRight, last.y)} strokeWidth={1}>
              <DashPathEffect intervals={[2, 3]} />
            </Line>
            <Circle color={C.accent} cx={lastX} cy={last.y} r={3.5} />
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
