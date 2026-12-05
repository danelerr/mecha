import Ionicons from '@expo/vector-icons/Ionicons'
import { useEffect, useRef, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

import type { Candle } from '@/features/mecha/data-access/mecha-api'
import { ChartCanvas } from '@/features/mecha/ui/chart-canvas'
import { CONTROL_R, MOTION, PAGE_X, T, usePalette } from '@/features/mecha/ui/instrument'
import { usd } from '@/features/mecha/ui/mecha-ui'

// A position chart, edge to edge: candles, a price axis on the right, the entry as a dashed line, the
// liquidation level as a red line over a red wash, and tags on the axis for entry, last price and liquidation.
// Falling candles are solid and rising ones hollow, so the fall carries the weight; the candle that crossed
// the level is red and glows. The drawing itself is on the GPU (chart-canvas.tsx); this file lays out the
// labels, tags and crosshair above it.
//
// Motion: on first view (and whenever `playKey` changes) the candles are drawn one by one, the last-price tag
// riding along, and the wash flashes as the move crosses the level. Holding a finger on the chart shows a
// crosshair with that candle's time and close. Under reduce motion the chart is drawn whole and nothing flashes.
//
// Zoom: pinch to zoom in on time, around the fingers; drag sideways to move while zoomed; double tap to zoom 2x
// around the tapped moment and back out. The zoom runs on the UI thread (Reanimated shared values read by the Skia layer and the
// time labels), so it follows the fingers without going through React.
//
// The story: when the move touches the level, a note under the low says what the cover pays there, and once the
// whole move is drawn a note at the end says where the price came back to. Read together with the red line,
// the chart explains the product without the text around it.

const AXIS = 64
const TAG_H = 20
const PLAY_MS = 2400
const MAX_ZOOM = 5
const NOTE_W = 176

// Keeps the zoomed content covering the plot: no empty space at either end.
function clampPan(p: number, z: number, right: number) {
  'worklet'
  return Math.min(0, Math.max(right - right * z, p))
}

// A time label that moves with the zoom. Labels marked fine appear only once zoomed in enough to fit them.
function TimeLabel({
  fine,
  pan,
  right,
  text,
  x,
  zoom,
}: {
  fine: boolean
  pan: SharedValue<number>
  right: number
  text: string
  x: number
  zoom: SharedValue<number>
}) {
  const C = usePalette()
  const style = useAnimatedStyle(() => {
    const left = pan.get() + x * zoom.get()
    const fits = !fine || zoom.get() >= 1.8
    return { opacity: fits && left >= 0 && left <= right - 36 ? 1 : 0, transform: [{ translateX: left }] }
  })
  return (
    <Animated.Text style={[T.axis, { color: C.steel, left: -1, position: 'absolute' }, style]}>{text}</Animated.Text>
  )
}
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
  onPlay,
  payout,
  playKey = 0,
}: {
  candles: Candle[]
  entry?: number
  height?: number
  level?: number
  /** Shows a "Watch the drop" button under the chart that plays the move again. */
  onPlay?: () => void
  /** What the cover pays, for the note at the touch. */
  payout?: number
  playKey?: number
}) {
  const C = usePalette()
  const [width, setWidth] = useState(0)
  // How far the current play has drawn, tagged with the play it belongs to so a new play starts from zero.
  const [progress, setProgress] = useState({ key: -1, count: 0 })
  const [hover, setHover] = useState<{ i: number; p: number; z: number } | null>(null)
  const [zoomed, setZoomed] = useState(false)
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

  // The gesture reads the latest geometry through a ref, since it outlives a render.
  const x0 = PAGE_X / 2
  const plotW = Math.max(0, width - AXIS - x0)
  const slot = n > 0 ? plotW / n : 0
  const geom = useRef({ n, slot: 1, x0 })
  const slotSV = useSharedValue(1)
  useEffect(() => {
    geom.current = { n, slot: slot || 1, x0 }
    slotSV.set(slot || 1)
  }, [n, slot, x0, slotSV])
  // Zoom and pan, as shared values for the UI thread.
  const zoom = useSharedValue(1)
  const pan = useSharedValue(0)
  const startZoom = useSharedValue(1)
  const startPan = useSharedValue(0)
  const startFocal = useSharedValue(0)
  const pinching = useSharedValue(false)
  const right = useSharedValue(0)
  useEffect(() => {
    right.set(Math.max(0, width - AXIS))
  }, [width, right])

  const hoverAt = (x: number) => {
    const g = geom.current
    const z = zoom.get()
    const p = pan.get()
    const i = Math.min(g.n - 1, Math.max(0, Math.floor(((x - p) / z - g.x0) / g.slot)))
    return { i, p, z }
  }
  const scrub = usePanGesture({
    activateAfterLongPress: 150,
    runOnJS: true,
    onActivate: (e) => setHover(hoverAt(e.x)),
    onUpdate: (e) => setHover(hoverAt(e.x)),
    onFinalize: () => setHover(null),
  })
  const pinch = usePinchGesture({
    onActivate: (e) => {
      'worklet'
      pinching.set(true)
      startZoom.set(zoom.get())
      startPan.set(pan.get())
      startFocal.set(e.focalX)
    },
    onUpdate: (e) => {
      'worklet'
      const z = Math.min(MAX_ZOOM, Math.max(1, startZoom.get() * e.scale))
      // The moment that was under the fingers stays under them, as they spread and as they move.
      const p = e.focalX - ((startFocal.get() - startPan.get()) * z) / startZoom.get()
      zoom.set(z)
      pan.set(clampPan(p, z, right.get()))
    },
    onFinalize: () => {
      'worklet'
      pinching.set(false)
      scheduleOnRN(setZoomed, zoom.get() > 1.02)
    },
  })
  const drag = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    maxPointers: 1,
    onActivate: () => {
      'worklet'
      startPan.set(pan.get())
    },
    onUpdate: (e) => {
      'worklet'
      if (zoom.get() <= 1 || pinching.get()) return
      pan.set(clampPan(startPan.get() + e.translationX, zoom.get(), right.get()))
    },
  })
  const resetZoom = () => {
    zoom.set(withTiming(1, MOTION.slide))
    pan.set(withTiming(0, MOTION.slide))
    setZoomed(false)
  }
  // Double tap zooms 2x around the tapped moment, and back out: zoom with one finger, without a pinch.
  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (e) => {
      'worklet'
      const z = zoom.get() > 1.02 ? 1 : 2
      zoom.set(withTiming(z, MOTION.slide))
      pan.set(withTiming(z === 1 ? 0 : clampPan(-e.x, 2, right.get()), MOTION.slide))
      scheduleOnRN(setZoomed, z > 1)
    },
  })
  const zoomGestures = useSimultaneousGestures(pinch, drag)
  const gestures = useCompetingGestures(scrub, zoomGestures, doubleTap)
  const lowIndex = n ? candles.reduce((best, c, i) => (c.l < candles[best]!.l ? i : best), 0) : 0
  // The notes follow their candle through zoom and pan, kept inside the plot, and hide once it scrolls away.
  const lowStyle = useAnimatedStyle(() => {
    const sl = slotSV.get()
    const x = pan.get() + (x0 + lowIndex * sl + sl / 2) * zoom.get()
    const left = Math.min(Math.max(0, x - NOTE_W / 2), right.get() - NOTE_W)
    return { opacity: x >= 0 && x <= right.get() ? 1 : 0, transform: [{ translateX: left }] }
  })
  // The recovery note sits over the hole the fall leaves, its right edge just before the first candle that got
  // back to the final price: below the entry line, above the fall, clear of the candles on both sides.
  const lastClose = n ? candles[n - 1]!.c : 0
  const backIndex = n ? candles.findIndex((c, i) => i > lowIndex && c.h >= lastClose) : -1
  const anchorIndex = backIndex > 0 ? backIndex : n - 1
  const endStyle = useAnimatedStyle(() => {
    const sl = slotSV.get()
    const x = pan.get() + (x0 + anchorIndex * sl) * zoom.get() - 6
    const left = Math.min(Math.max(0, x - NOTE_W), right.get() - NOTE_W)
    return { opacity: x >= 0 && x <= right.get() + 1 ? 1 : 0, transform: [{ translateX: left }] }
  })

  if (n === 0) return null

  const lows = candles.map((c) => c.l)
  const highs = candles.map((c) => c.h)
  const min = Math.min(...lows, level ?? Infinity)
  const max = Math.max(...highs, entry ?? -Infinity)
  const pad = (max - min) * 0.08
  // More room under the lowest point than over the highest, for the two-line note under the low.
  const lo = min - pad * 3.4
  const hi = max + pad
  const y = (p: number) => ((hi - p) / (hi - lo)) * height

  const bodyW = Math.max(2, slot * 0.6)
  const cx = (i: number) => x0 + i * slot + slot / 2

  const lowestIndex = lows.indexOf(Math.min(...lows))
  const lowest = candles[lowestIndex]!
  const last = candles[n - 1]!
  const current = candles[Math.max(0, shown - 1)]!
  const touchedLevel = level !== undefined && lowest.l <= level
  // Came back above the level after touching it: the case a cover settled at expiry would not pay.
  const recovered = touchedLevel && level !== undefined && last.c > level && shown >= n
  const noteTop = y(entry ?? max) + 8
  const ticks = niceTicks(lo, hi)

  // Axis tags, pushed apart when two prices sit close together. The price tag follows the drawn candles.
  const tags: (Tag & { top: number })[] = (
    [
      entry !== undefined && { key: 'entry', price: entry, fill: C.surface, ink: C.text, border: C.glassEdge },
      shown > 0 && { key: 'last', price: current.c, fill: C.violet, ink: C.white, border: C.violet },
      level !== undefined && { key: 'liq', price: level, fill: C.liqFill, ink: C.white, border: C.liqFill },
    ].filter(Boolean) as Tag[]
  )
    .map((t) => ({ ...t, top: y(t.price) - TAG_H / 2 }))
    .sort((a, b) => a.top - b.top)
  for (let i = 1; i < tags.length; i++) {
    tags[i]!.top = Math.max(tags[i]!.top, tags[i - 1]!.top + TAG_H + 2)
  }
  const tickClear = (v: number) => tags.every((t) => Math.abs(y(v) - (t.top + TAG_H / 2)) > TAG_H)

  // Labels every quarter of the range, and twice as many once zoomed in.
  const every = Math.max(1, Math.ceil(n / 4))
  const fineEvery = Math.max(1, Math.round(every / 2))
  const timeLabels = candles
    .map((c, i) => ({ fine: i % every !== 0, i, t: c.t }))
    .filter(({ i }) => i % fineEvery === 0)
  const h = hover !== null && hover.i < shown ? candles[hover.i]! : null
  const hx = hover ? hover.p + cx(hover.i) * hover.z : 0

  const summary =
    `SOL from ${hhmm(candles[0]!.t)} to ${hhmm(last.t)} UTC.` +
    (entry !== undefined ? ` Entry ${usd(entry)}.` : '') +
    (level !== undefined ? ` Liquidation ${usd(level)}.` : '') +
    ` Low ${usd(lowest.l)} at ${hhmm(lowest.t)}` +
    (level !== undefined ? `, ${lowest.l <= level ? 'under' : 'above'} the liquidation level` : '') +
    `. Last ${usd(last.c)}.`

  return (
    <View style={{ marginHorizontal: -PAGE_X }}>
      <GestureDetector gesture={gestures}>
        <View
          accessibilityLabel={summary}
          accessibilityRole="image"
          accessible
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={{ height, position: 'relative' }}
        >
          {ready ? (
            <>
              <ChartCanvas
                bodyWidth={bodyW}
                candles={candles.slice(0, shown).map((c, i) => ({
                  bodyHeight: Math.abs(y(c.o) - y(c.c)),
                  bodyTop: y(Math.max(c.o, c.c)),
                  high: y(c.h),
                  low: y(c.l),
                  touch: i === touchIndex,
                  up: c.c >= c.o,
                  x: cx(i),
                }))}
                entryY={entry !== undefined ? y(entry) : undefined}
                flash={flash}
                grid={ticks.values.map(y)}
                height={height}
                last={shown > 0 ? { x: cx(shown - 1), y: y(current.c) } : undefined}
                levelY={level !== undefined ? y(level) : undefined}
                pan={pan}
                plotRight={width - AXIS}
                slot={slot}
                touchPoint={crossed && level !== undefined ? { x: cx(touchIndex), y: y(level) } : undefined}
                width={width}
                zoom={zoom}
              />
              {ticks.values.map((v) => (
                <View key={`g${v}`} style={{ left: 0, position: 'absolute', right: 0, top: y(v) }}>
                  {tickClear(v) ? (
                    <Text style={[T.axis, { color: C.steel, position: 'absolute', right: 12, top: -8 }]}>
                      {v.toFixed(ticks.digits)}
                    </Text>
                  ) : null}
                </View>
              ))}

              {level !== undefined ? (
                <>
                  <Text style={[T.axis, { color: C.liq, left: PAGE_X, position: 'absolute', top: y(level) - 20 }]}>
                    Liquidation
                  </Text>
                </>
              ) : null}

              {shown > lowestIndex ? (
                <Animated.View
                  entering={FadeIn.duration(250)}
                  pointerEvents="none"
                  style={[{ left: 0, position: 'absolute', top: y(lowest.l) + 6, width: NOTE_W }, lowStyle]}
                >
                  <Text
                    style={[
                      T.axis,
                      { color: touchedLevel ? C.liq : C.text, fontWeight: '600', textAlign: 'center' },
                    ]}
                  >
                    {touchedLevel ? 'Touched ' : 'Low '}
                    {lowest.l.toFixed(2)} at {hhmm(lowest.t)}
                  </Text>
                  {touchedLevel ? (
                    <Text style={[T.axis, { color: C.accent, fontWeight: '700', textAlign: 'center' }]}>
                      {payout ? `Mecha pays ${payout} mUSDC here` : 'Mecha pays here'}
                    </Text>
                  ) : null}
                </Animated.View>
              ) : null}

              {recovered ? (
                <Animated.View
                  entering={FadeIn.duration(400)}
                  pointerEvents="none"
                  style={[{ left: 0, position: 'absolute', top: noteTop, width: NOTE_W }, endStyle]}
                >
                  <Text style={[T.axis, { color: C.text, fontWeight: '600', textAlign: 'right' }]}>
                    Back to {last.c.toFixed(2)} by {hhmm(last.t)}
                  </Text>
                  <Text style={[T.axis, { color: C.steel, textAlign: 'right' }]}>The long was liquidated anyway</Text>
                </Animated.View>
              ) : null}

              {h ? (
                <>
                  <View
                    pointerEvents="none"
                    style={{
                      backgroundColor: C.edge,
                      bottom: 0,
                      left: hx - 0.5,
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
                      backgroundColor: C.surface,
                      borderColor: C.glassEdge,
                      borderRadius: 4,
                      borderWidth: 1,
                      elevation: 3,
                      left: Math.min(Math.max(0, hx - 64), width - AXIS - 128),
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

              {zoomed ? (
                <Animated.View
                  entering={FadeIn.duration(150)}
                  exiting={FadeOut.duration(150)}
                  style={{ left: PAGE_X, position: 'absolute', top: 6 }}
                >
                  <Pressable
                    accessibilityLabel="Show the whole move"
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={resetZoom}
                    style={({ pressed }) => ({
                      backgroundColor: C.surface,
                      borderColor: C.glassEdge,
                      borderRadius: CONTROL_R,
                      borderWidth: 1,
                      opacity: pressed ? 0.7 : 1,
                      paddingHorizontal: 12,
                      paddingVertical: 5,
                    })}
                  >
                    <Text style={[T.label, { color: C.accent, fontWeight: '600' }]}>Whole move</Text>
                  </Pressable>
                </Animated.View>
              ) : null}

              {tags.map((t) => (
                <View
                  key={t.key}
                  style={{
                    alignItems: 'center',
                    backgroundColor: t.fill,
                    borderColor: t.border,
                    borderRadius: 2,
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
                    backgroundColor: C.surface,
                    borderColor: C.accent,
                    borderRadius: 2,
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
          ? timeLabels.map(({ fine, i, t }) => (
              <TimeLabel key={t} fine={fine} pan={pan} right={width - AXIS} text={hhmm(t)} x={cx(i)} zoom={zoom} />
            ))
          : null}
        {ready ? <Text style={[T.axis, { color: C.steel, position: 'absolute', right: 12 }]}>UTC</Text> : null}
      </View>
      <View
        style={{
          alignItems: 'center',
          columnGap: 16,
          flexDirection: 'row',
          flexWrap: 'wrap',
          paddingHorizontal: PAGE_X,
          paddingTop: 2,
          rowGap: 8,
        }}
      >
        {onPlay ? (
          <Pressable
            accessibilityRole="button"
            hitSlop={6}
            onPress={() => {
              resetZoom()
              onPlay()
            }}
            style={({ pressed }) => ({
              alignItems: 'center',
              backgroundColor: C.glass,
              borderColor: C.glassEdge,
              borderRadius: CONTROL_R,
              borderWidth: 1,
              flexDirection: 'row',
              gap: 6,
              minHeight: 36,
              opacity: pressed ? 0.7 : 1,
              paddingHorizontal: 14,
            })}
          >
            <Ionicons color={C.accent} name="play" size={14} />
            <Text style={[T.label, { color: C.accent, fontWeight: '700' }]}>Watch the drop</Text>
          </Pressable>
        ) : null}
        <Text style={[T.label, { color: C.steel, flexShrink: 1 }]}>Pinch or double tap to zoom, hold to read a candle</Text>
      </View>
    </View>
  )
}
