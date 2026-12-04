import {
  Canvas,
  Circle,
  DashPathEffect,
  Line,
  LinearGradient,
  Path,
  Rect,
  RoundedRect,
  Shadow,
  Skia,
  vec,
} from '@shopify/react-native-skia'
import { useEffect, useMemo } from 'react'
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

export type CandleGeo = {
  x: number
  high: number
  low: number
  bodyTop: number
  bodyHeight: number
  up: boolean
  touch: boolean
}

// A smooth line through the points (Catmull-Rom as cubic Béziers), and the area under it down to the floor.
function smoothPaths(points: { x: number; y: number }[], floor: number) {
  if (points.length < 2) return null
  const line = Skia.PathBuilder.Make()
  line.moveTo(points[0]!.x, points[0]!.y)
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] ?? points[i]!
    const p1 = points[i]!
    const p2 = points[i + 1]!
    const p3 = points[i + 2] ?? p2
    line.cubicTo(
      p1.x + (p2.x - p0.x) / 6,
      p1.y + (p2.y - p0.y) / 6,
      p2.x - (p3.x - p1.x) / 6,
      p2.y - (p3.y - p1.y) / 6,
      p2.x,
      p2.y,
    )
  }
  const area = Skia.PathBuilder.MakeFromPath(line.build())
  area
    .lineTo(points[points.length - 1]!.x, floor)
    .lineTo(points[0]!.x, floor)
    .close()
  return { area: area.detach(), line: line.detach() }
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
  plotRight,
  touchPoint,
  width,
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
  plotRight: number
  touchPoint?: { x: number; y: number }
  width: number
}) {
  const reduced = useReducedMotion()
  const paths = useMemo(() => smoothPaths(closes, height), [closes, height])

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

      {paths ? (
        <>
          <Path path={paths.area}>
            <LinearGradient
              colors={['rgba(136, 99, 228, 0.34)', 'rgba(136, 99, 228, 0)']}
              end={vec(0, height)}
              start={vec(0, 0)}
            />
          </Path>
          <Path color="rgba(136, 99, 228, 0.45)" path={paths.line} strokeWidth={1.5} style="stroke" />
        </>
      ) : null}

      {candles.map((c) => {
        const color = c.touch ? C.liq : C.chart
        return (
          <Rect key={c.x} color={color} height={Math.max(1, c.low - c.high)} width={1.5} x={c.x - 0.75} y={c.high} />
        )
      })}
      {candles.map((c) => {
        const color = c.touch ? C.liq : C.chart
        const body = {
          height: Math.max(2, c.bodyHeight),
          r: 1.5,
          width: bodyWidth,
          x: c.x - bodyWidth / 2,
          y: c.bodyTop,
        }
        if (c.touch) {
          return (
            <RoundedRect key={`b${c.x}`} color={color} {...body}>
              <Shadow blur={8} color="rgba(196, 37, 37, 0.7)" dx={0} dy={0} />
            </RoundedRect>
          )
        }
        return c.up ? (
          <RoundedRect key={`b${c.x}`} color={color} {...body} strokeWidth={1.2} style="stroke" />
        ) : (
          <RoundedRect key={`b${c.x}`} color={color} {...body} />
        )
      })}

      {entryY !== undefined ? (
        <Line color={C.steel} p1={vec(0, entryY)} p2={vec(plotRight, entryY)} strokeWidth={1.5}>
          <DashPathEffect intervals={[6, 5]} />
        </Line>
      ) : null}
      {levelY !== undefined ? (
        <Line color={C.liq} p1={vec(0, levelY)} p2={vec(plotRight, levelY)} strokeWidth={1.5} />
      ) : null}

      {touchPoint ? (
        <Circle
          color={C.liq}
          cx={touchPoint.x}
          cy={touchPoint.y}
          opacity={rippleO}
          r={rippleR}
          strokeWidth={2}
          style="stroke"
        />
      ) : null}

      {last ? (
        <>
          <Circle color={C.violet} cx={last.x} cy={last.y} opacity={haloO} r={haloR} />
          <Circle color={C.violet} cx={last.x} cy={last.y} r={4} />
          <Circle color={C.white} cx={last.x} cy={last.y} r={1.6} />
        </>
      ) : null}
    </Canvas>
  )
}
