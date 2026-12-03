import { useState } from 'react'
import { Text, View } from 'react-native'

import type { Candle } from '@/features/mecha/data-access/mecha-api'
import { usd } from '@/features/mecha/ui/mecha-ui'

// Night palette (see global.css): flame for falling candles, ash outline for rising ones, ember for the level
// and the candle that crossed it.
const FLAME = '#F5A524'
const ASH = '#A4A6C8'
const EMBER = '#FF6B6B'
const NIGHT = '#12142B'

const hhmm = (t: number) => new Date(t).toISOString().slice(11, 16)

export function WickChart({ candles, height = 200, level }: { candles: Candle[]; height?: number; level?: number }) {
  const [width, setWidth] = useState(0)
  if (candles.length === 0) return null

  const lows = candles.map((c) => c.l)
  const highs = candles.map((c) => c.h)
  const min = Math.min(...lows, level ?? Infinity)
  const max = Math.max(...highs, level ?? -Infinity)
  const pad = (max - min) * 0.06
  // Extra room under the lowest point so a wick through the level reads as crossing it.
  const lo = min - pad * 3
  const hi = max + pad
  const y = (p: number) => ((hi - p) / (hi - lo)) * height

  const slot = width / candles.length
  const bodyW = Math.max(2, slot * 0.56)
  const touchIndex = level === undefined ? -1 : candles.findIndex((c) => c.l <= level)
  const lowest = candles.reduce((a, c) => (c.l < a.l ? c : a), candles[0]!)
  const last = candles[candles.length - 1]!

  const summary =
    `SOL from ${hhmm(candles[0]!.t)} to ${hhmm(last.t)} UTC. Low ${usd(lowest.l)} at ${hhmm(lowest.t)}` +
    (level !== undefined ? `, ${lowest.l <= level ? 'under' : 'above'} the ${usd(level)} liquidation level` : '') +
    `. Last ${usd(last.c)}.`

  return (
    <View accessibilityLabel={summary} accessibilityRole="image" accessible>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height, position: 'relative' }}>
        {width > 0
          ? candles.map((c, i) => {
              const crossed = i === touchIndex
              const up = c.c >= c.o
              const color = crossed ? EMBER : up ? ASH : FLAME
              const bodyTop = y(Math.max(c.o, c.c))
              const bodyH = Math.max(1.5, Math.abs(y(c.o) - y(c.c)))
              return (
                <View key={c.t}>
                  <View
                    style={{
                      backgroundColor: color,
                      height: Math.max(1, y(c.l) - y(c.h)),
                      left: i * slot + slot / 2 - 0.75,
                      position: 'absolute',
                      top: y(c.h),
                      width: 1.5,
                    }}
                  />
                  <View
                    style={{
                      backgroundColor: up && !crossed ? NIGHT : color,
                      borderColor: color,
                      borderWidth: 1,
                      height: bodyH,
                      left: i * slot + (slot - bodyW) / 2,
                      position: 'absolute',
                      top: bodyTop,
                      width: bodyW,
                    }}
                  />
                </View>
              )
            })
          : null}
        {level !== undefined && width > 0 ? (
          <>
            <View
              style={{
                borderColor: EMBER,
                borderStyle: 'dashed',
                borderTopWidth: 1.5,
                left: 0,
                position: 'absolute',
                right: 0,
                top: y(level),
              }}
            />
            <Text
              className="tabular-nums"
              style={{
                backgroundColor: NIGHT,
                color: EMBER,
                fontFamily: 'sans-serif-condensed',
                fontSize: 13,
                fontWeight: '700',
                paddingLeft: 6,
                position: 'absolute',
                right: 0,
                top: y(level) + 4,
              }}
            >
              Liquidation {usd(level)}
            </Text>
          </>
        ) : null}
      </View>
      <View className="mt-2 flex-row justify-between">
        <Text className="tabular-nums text-xs text-muted">{hhmm(candles[0]!.t)} UTC</Text>
        {touchIndex >= 0 ? (
          <Text className="tabular-nums text-xs" style={{ color: EMBER }}>
            Crossed {hhmm(candles[touchIndex]!.t)}
          </Text>
        ) : null}
        <Text className="tabular-nums text-xs text-muted">{hhmm(last.t)} UTC</Text>
      </View>
    </View>
  )
}
