import { useEffect, useRef, useState } from 'react'
import { Text, View } from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'

import type { Candle } from '@/features/mecha/data-access/mecha-api'
import { C, PAGE_X, T } from '@/features/mecha/ui/instrument'
import { usd } from '@/features/mecha/ui/mecha-ui'

// A position chart, edge to edge: candles, a price axis on the right, the entry as a dashed line, the
// liquidation level as a red line over a red wash, and tags on the axis for entry, last price and liquidation.
// Falling candles are solid white and rising ones hollow, so the fall carries the weight; the candle that
// crossed the level is red.
//
// Motion: on first view (and whenever `playKey` changes) the candles are drawn one by one, the last-price tag
// riding along, and the wash flashes as the move crosses the level. Holding a finger on the chart shows a
// crosshair with that candle's time and close. Under reduce motion the chart is drawn whole and nothing flashes.

const AXIS = 64
const TAG_H = 20
const DASH = 10
const PLAY_MS = 2400
const hhmm = (t: number) => new Date(t).toISOString().slice(11, 16)

function niceTicks(lo: number, hi: number, target = 4) {
  const raw = (hi - lo) / target
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const values: number[] = []
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) values.push(+v.toFixed(6))
  return { digits: step >= 1 ? 0 : 2, values }
}

type Tag = { key: string; price: number; fill: string; ink: string; border: string }

export function WickChart({
  candles,
  entry,
  height = 300,
  level,
  playKey = 0,
}: {
  candles: Candle[]
  entry?: number
  height?: number
  level?: number
  playKey?: number
}) {
  const [width, setWidth] = useState(0)
  // How far the current play has drawn, tagged with the play it belongs to so a new play starts from zero.
  const [progress, setProgress] = useState({ key: -1, count: 0 })
  const [hover, setHover] = useState<number | null>(null)
  const reduced = useReducedMotion()
  const flash = useSharedValue(0)
  const n = candles.length
  const ready = width > 0
  const shown = reduced ? n : progress.key === playKey ? progress.count : 0

  // Draw the move candle by candle.
  useEffect(() => {
    if (!ready || n === 0 || reduced) return
    let i = 0
    const id = setInterval(
      () => {
        i += 1
        setProgress({ key: playKey, count: i })
        if (i >= n) clearInterval(id)
      },
      Math.max(16, Math.round(PLAY_MS / n)),
    )
    return () => clearInterval(id)
  }, [playKey, n, reduced, ready])

  const touchIndex = level === undefined ? -1 : candles.findIndex((c) => c.l <= level)
  const crossed = touchIndex >= 0 && shown > touchIndex
  useEffect(() => {
    if (crossed && !reduced) {
      flash.set(
        withSequence(
          withTiming(1, { duration: 120 }),
          withTiming(0, { duration: 700, easing: Easing.out(Easing.quad) }),
        ),
      )
    }
  }, [crossed, reduced, flash])
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.get() }))

  // The gesture reads the latest geometry through a ref, since it outlives a render.
  const x0 = PAGE_X / 2
  const plotW = Math.max(0, width - AXIS - x0)
  const slot = n > 0 ? plotW / n : 0
  const geom = useRef({ n, slot: 1, x0 })
  useEffect(() => {
    geom.current = { n, slot: slot || 1, x0 }
  }, [n, slot, x0])
  const indexAt = (x: number) => {
    const g = geom.current
    return Math.min(g.n - 1, Math.max(0, Math.floor((x - g.x0) / g.slot)))
  }
  const scrub = usePanGesture({
    activateAfterLongPress: 150,
    runOnJS: true,
    onActivate: (e) => setHover(indexAt(e.x)),
    onUpdate: (e) => setHover(indexAt(e.x)),
    onFinalize: () => setHover(null),
  })

  if (n === 0) return null

  const lows = candles.map((c) => c.l)
  const highs = candles.map((c) => c.h)
  const min = Math.min(...lows, level ?? Infinity)
  const max = Math.max(...highs, entry ?? -Infinity)
  const pad = (max - min) * 0.08
  // More room under the lowest point than over the highest, for the label under the low.
  const lo = min - pad * 2.5
  const hi = max + pad
  const y = (p: number) => ((hi - p) / (hi - lo)) * height

  const bodyW = Math.max(2, slot * 0.6)
  const cx = (i: number) => x0 + i * slot + slot / 2

  const lowestIndex = lows.indexOf(Math.min(...lows))
  const lowest = candles[lowestIndex]!
  const last = candles[n - 1]!
  const current = candles[Math.max(0, shown - 1)]!
  const ticks = niceTicks(lo, hi)

  // Axis tags, pushed apart when two prices sit close together. The price tag follows the drawn candles.
  const tags: (Tag & { top: number })[] = (
    [
      entry !== undefined && { key: 'entry', price: entry, fill: C.white, ink: C.text, border: C.glassEdge },
      shown > 0 && { key: 'last', price: current.c, fill: C.violet, ink: C.white, border: C.violet },
      level !== undefined && { key: 'liq', price: level, fill: C.liq, ink: C.white, border: C.liq },
    ].filter(Boolean) as Tag[]
  )
    .map((t) => ({ ...t, top: y(t.price) - TAG_H / 2 }))
    .sort((a, b) => a.top - b.top)
  for (let i = 1; i < tags.length; i++) {
    tags[i]!.top = Math.max(tags[i]!.top, tags[i - 1]!.top + TAG_H + 2)
  }
  const tickClear = (v: number) => tags.every((t) => Math.abs(y(v) - (t.top + TAG_H / 2)) > TAG_H)

  const every = Math.max(1, Math.ceil(n / 4))
  const timeLabels = candles.map((c, i) => ({ i, t: c.t })).filter(({ i }) => i % every === 0)
  const h = hover !== null && hover < shown ? candles[hover]! : null

  const summary =
    `SOL from ${hhmm(candles[0]!.t)} to ${hhmm(last.t)} UTC.` +
    (entry !== undefined ? ` Entry ${usd(entry)}.` : '') +
    (level !== undefined ? ` Liquidation ${usd(level)}.` : '') +
    ` Low ${usd(lowest.l)} at ${hhmm(lowest.t)}` +
    (level !== undefined ? `, ${lowest.l <= level ? 'under' : 'above'} the liquidation level` : '') +
    `. Last ${usd(last.c)}.`

  return (
    <View accessibilityLabel={summary} accessibilityRole="image" accessible style={{ marginHorizontal: -PAGE_X }}>
      <GestureDetector gesture={scrub}>
        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height, position: 'relative' }}>
          {ready ? (
            <>
              {ticks.values.map((v) => (
                <View key={`g${v}`} style={{ left: 0, position: 'absolute', right: 0, top: y(v) }}>
                  <View style={{ backgroundColor: C.rule, height: 1, marginRight: AXIS }} />
                  {tickClear(v) ? (
                    <Text style={[T.axis, { color: C.steel, position: 'absolute', right: 12, top: -8 }]}>
                      {v.toFixed(ticks.digits)}
                    </Text>
                  ) : null}
                </View>
              ))}

              {level !== undefined ? (
                <>
                  <View
                    style={{
                      backgroundColor: C.liqWash,
                      bottom: 0,
                      left: 0,
                      position: 'absolute',
                      right: AXIS,
                      top: y(level),
                    }}
                  />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      {
                        backgroundColor: C.liqFlash,
                        bottom: 0,
                        left: 0,
                        position: 'absolute',
                        right: AXIS,
                        top: y(level),
                      },
                      flashStyle,
                    ]}
                  />
                  <Text style={[T.axis, { color: C.liq, left: PAGE_X, position: 'absolute', top: y(level) - 20 }]}>
                    Liquidation
                  </Text>
                </>
              ) : null}

              {shown > 1 ? (
                <Svg
                  height={height}
                  pointerEvents="none"
                  style={{ left: 0, position: 'absolute', top: 0 }}
                  width={width}
                >
                  <Defs>
                    <LinearGradient id="area" x1="0" x2="0" y1="0" y2="1">
                      <Stop offset="0" stopColor={C.chart} stopOpacity="0.32" />
                      <Stop offset="1" stopColor={C.chart} stopOpacity="0" />
                    </LinearGradient>
                  </Defs>
                  <Path
                    d={`M${cx(0)} ${y(candles[0]!.c)} ${candles
                      .slice(1, shown)
                      .map((c, i) => `L${cx(i + 1)} ${y(c.c)}`)
                      .join(' ')} L${cx(shown - 1)} ${height} L${cx(0)} ${height} Z`}
                    fill="url(#area)"
                  />
                </Svg>
              ) : null}

              {candles.slice(0, shown).map((c, i) => {
                const isTouch = i === touchIndex
                const up = c.c >= c.o
                const color = isTouch ? C.liq : C.chart
                return (
                  <View key={c.t}>
                    <View
                      style={{
                        backgroundColor: color,
                        height: Math.max(1, y(c.l) - y(c.h)),
                        left: cx(i) - 0.75,
                        position: 'absolute',
                        top: y(c.h),
                        width: 1.5,
                      }}
                    />
                    <View
                      style={{
                        backgroundColor: up && !isTouch ? 'rgba(255, 255, 255, 0.75)' : color,
                        borderColor: color,
                        borderWidth: 1,
                        height: Math.max(1.5, Math.abs(y(c.o) - y(c.c))),
                        left: cx(i) - bodyW / 2,
                        position: 'absolute',
                        top: y(Math.max(c.o, c.c)),
                        width: bodyW,
                      }}
                    />
                  </View>
                )
              })}

              {entry !== undefined
                ? // Drawn as dashes: Android does not render a one-sided dashed border.
                  Array.from({ length: Math.floor((width - AXIS) / DASH) }, (_, i) => (
                    <View
                      key={`e${i}`}
                      style={{
                        backgroundColor: C.steel,
                        height: 1.5,
                        left: i * DASH,
                        position: 'absolute',
                        top: y(entry) - 0.75,
                        width: DASH / 2,
                      }}
                    />
                  ))
                : null}
              {level !== undefined ? (
                <View
                  style={{
                    backgroundColor: C.liq,
                    height: 1.5,
                    left: 0,
                    position: 'absolute',
                    right: AXIS,
                    top: y(level) - 0.75,
                  }}
                />
              ) : null}

              {shown > lowestIndex ? (
                <Animated.Text
                  entering={FadeIn.duration(250)}
                  style={[
                    T.axis,
                    {
                      color: C.text,
                      fontWeight: '500',
                      left: Math.min(Math.max(x0, cx(lowestIndex) - 60), x0 + plotW - 120),
                      position: 'absolute',
                      textAlign: 'center',
                      top: y(lowest.l) + 6,
                      width: 120,
                    },
                  ]}
                >
                  {lowest.l.toFixed(2)} at {hhmm(lowest.t)}
                </Animated.Text>
              ) : null}

              {h ? (
                <>
                  <View
                    pointerEvents="none"
                    style={{
                      backgroundColor: C.edge,
                      bottom: 0,
                      left: cx(hover!) - 0.5,
                      position: 'absolute',
                      top: 0,
                      width: 1,
                    }}
                  />
                  <View
                    pointerEvents="none"
                    style={{
                      backgroundColor: C.edge,
                      height: 1,
                      left: 0,
                      position: 'absolute',
                      right: AXIS,
                      top: y(h.c),
                    }}
                  />
                  <View
                    pointerEvents="none"
                    style={{
                      backgroundColor: C.white,
                      borderColor: C.white,
                      borderRadius: 10,
                      borderWidth: 1,
                      elevation: 3,
                      left: Math.min(Math.max(0, cx(hover!) - 64), width - AXIS - 128),
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      position: 'absolute',
                      top: 4,
                      width: 128,
                    }}
                  >
                    <Text style={[T.axis, { color: C.text, fontWeight: '700', textAlign: 'center' }]}>
                      {hhmm(h.t)} {h.c.toFixed(2)}
                    </Text>
                  </View>
                </>
              ) : null}

              {tags.map((t) => (
                <View
                  key={t.key}
                  style={{
                    alignItems: 'center',
                    backgroundColor: t.fill,
                    borderColor: t.border,
                    borderRadius: 10,
                    borderWidth: 1,
                    height: TAG_H,
                    justifyContent: 'center',
                    position: 'absolute',
                    right: 4,
                    top: t.top,
                    width: AXIS - 8,
                  }}
                >
                  <Text style={[T.axis, { color: t.ink, fontWeight: '500' }]}>{t.price.toFixed(2)}</Text>
                </View>
              ))}

              {h ? (
                <View
                  pointerEvents="none"
                  style={{
                    alignItems: 'center',
                    backgroundColor: C.white,
                    borderColor: C.violet,
                    borderRadius: 10,
                    borderWidth: 1,
                    height: TAG_H,
                    justifyContent: 'center',
                    position: 'absolute',
                    right: 4,
                    top: y(h.c) - TAG_H / 2,
                    width: AXIS - 8,
                  }}
                >
                  <Text style={[T.axis, { color: C.text, fontWeight: '500' }]}>{h.c.toFixed(2)}</Text>
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      </GestureDetector>
      <View style={{ height: 24, marginTop: 6, position: 'relative' }}>
        {ready
          ? timeLabels.map(({ i, t }) => (
              <Text key={t} style={[T.axis, { color: C.steel, left: cx(i) - 1, position: 'absolute' }]}>
                {hhmm(t)}
              </Text>
            ))
          : null}
        {ready ? <Text style={[T.axis, { color: C.steel, position: 'absolute', right: 12 }]}>UTC</Text> : null}
      </View>
    </View>
  )
}
