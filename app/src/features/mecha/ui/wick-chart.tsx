import { useState } from 'react'
import { Text, View } from 'react-native'

import type { Candle } from '@/features/mecha/data-access/mecha-api'
import { C, PAGE_X, T } from '@/features/mecha/ui/instrument'
import { usd } from '@/features/mecha/ui/mecha-ui'

// A position chart, edge to edge: candles, a price axis on the right, the entry as a dashed line, the
// liquidation level as a red line over a red wash, and tags on the axis for entry, last price and liquidation.
// Falling candles are solid white and rising ones hollow, so the fall carries the weight; the candle that
// crossed the level is red.

const AXIS = 64
const TAG_H = 20
const DASH = 10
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
}: {
  candles: Candle[]
  entry?: number
  height?: number
  level?: number
}) {
  const [width, setWidth] = useState(0)
  if (candles.length === 0) return null

  const lows = candles.map((c) => c.l)
  const highs = candles.map((c) => c.h)
  const min = Math.min(...lows, level ?? Infinity)
  const max = Math.max(...highs, entry ?? -Infinity)
  const pad = (max - min) * 0.08
  // More room under the lowest point than over the highest, for the label under the low.
  const lo = min - pad * 2.5
  const hi = max + pad
  const y = (p: number) => ((hi - p) / (hi - lo)) * height

  const x0 = PAGE_X / 2
  const plotW = Math.max(0, width - AXIS - x0)
  const slot = plotW / candles.length
  const bodyW = Math.max(2, slot * 0.6)
  const cx = (i: number) => x0 + i * slot + slot / 2

  const touchIndex = level === undefined ? -1 : candles.findIndex((c) => c.l <= level)
  const lowestIndex = lows.indexOf(Math.min(...lows))
  const lowest = candles[lowestIndex]!
  const last = candles[candles.length - 1]!
  const ticks = niceTicks(lo, hi)

  // Axis tags, pushed apart when two prices sit close together.
  const tags: (Tag & { top: number })[] = (
    [
      entry !== undefined && { key: 'entry', price: entry, fill: C.bg, ink: C.text, border: C.edge },
      { key: 'last', price: last.c, fill: C.text, ink: C.bg, border: C.text },
      level !== undefined && { key: 'liq', price: level, fill: C.liq, ink: C.bg, border: C.liq },
    ].filter(Boolean) as Tag[]
  )
    .map((t) => ({ ...t, top: y(t.price) - TAG_H / 2 }))
    .sort((a, b) => a.top - b.top)
  for (let i = 1; i < tags.length; i++) {
    tags[i]!.top = Math.max(tags[i]!.top, tags[i - 1]!.top + TAG_H + 2)
  }
  const tickClear = (v: number) => tags.every((t) => Math.abs(y(v) - (t.top + TAG_H / 2)) > TAG_H)

  const every = Math.max(1, Math.ceil(candles.length / 4))
  const timeLabels = candles.map((c, i) => ({ i, t: c.t })).filter(({ i }) => i % every === 0)

  const summary =
    `SOL from ${hhmm(candles[0]!.t)} to ${hhmm(last.t)} UTC.` +
    (entry !== undefined ? ` Entry ${usd(entry)}.` : '') +
    (level !== undefined ? ` Liquidation ${usd(level)}.` : '') +
    ` Low ${usd(lowest.l)} at ${hhmm(lowest.t)}` +
    (level !== undefined ? `, ${lowest.l <= level ? 'under' : 'above'} the liquidation level` : '') +
    `. Last ${usd(last.c)}.`

  return (
    <View accessibilityLabel={summary} accessibilityRole="image" accessible style={{ marginHorizontal: -PAGE_X }}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height, position: 'relative' }}>
        {width > 0 ? (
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
                <Text style={[T.axis, { color: C.liq, left: PAGE_X, position: 'absolute', top: y(level) - 20 }]}>
                  Liquidation
                </Text>
              </>
            ) : null}

            {candles.map((c, i) => {
              const crossed = i === touchIndex
              const up = c.c >= c.o
              const color = crossed ? C.liq : up ? C.steel : C.text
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
                      backgroundColor: up && !crossed ? C.bg : color,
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

            <Text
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
            </Text>

            {tags.map((t) => (
              <View
                key={t.key}
                style={{
                  alignItems: 'center',
                  backgroundColor: t.fill,
                  borderColor: t.border,
                  borderRadius: 3,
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
          </>
        ) : null}
      </View>
      <View style={{ height: 24, marginTop: 6, position: 'relative' }}>
        {width > 0
          ? timeLabels.map(({ i, t }) => (
              <Text key={t} style={[T.axis, { color: C.steel, left: cx(i) - 1, position: 'absolute' }]}>
                {hhmm(t)}
              </Text>
            ))
          : null}
        {width > 0 ? <Text style={[T.axis, { color: C.steel, position: 'absolute', right: 12 }]}>UTC</Text> : null}
      </View>
    </View>
  )
}
