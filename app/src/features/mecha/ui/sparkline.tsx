import { useState } from 'react'
import { View } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Polyline, Rect, Stop } from 'react-native-svg'

import type { Candle } from '@/features/mecha/data-access/mecha-api'
import { usePalette } from '@/features/mecha/ui/theme'

// A cover's price path: closes, the level and the touch.
export function Sparkline({
  candles,
  height = 56,
  level,
  touch,
  until,
}: {
  candles: Candle[]
  height?: number
  level: number
  touch?: { t: number; price: number }
  /** Draws only up to this moment, on the full window's scale, so a running replay grows left to right. */
  until?: number
}) {
  const C = usePalette()
  const [width, setWidth] = useState(0)
  if (candles.length < 2) return null

  const lows = candles.map((c) => c.l)
  const min = Math.min(...lows, level, touch?.price ?? Infinity)
  const max = Math.max(...candles.map((c) => c.h), level)
  const pad = (max - min) * 0.1
  const y = (p: number) => 4 + ((max + pad - p) / (max - min + pad * 2)) * (height - 8)
  const x = (i: number) => (i / (candles.length - 1)) * (width - 8) + 4
  const drawn = until === undefined ? candles : candles.filter((c) => c.t <= until)
  const points = drawn.map((c, i) => `${x(i)},${y(c.c)}`).join(' ')
  const area = drawn.length
    ? `M${x(0)} ${y(drawn[0]!.c)} ${drawn
        .slice(1)
        .map((c, i) => `L${x(i + 1)} ${y(c.c)}`)
        .join(' ')} L${x(drawn.length - 1)} ${height} L${x(0)} ${height} Z`
    : ''
  const showTouch = touch && (until === undefined || touch.t <= until)
  // The candle the touch fell in; before the first candle it sits on the first one.
  const touchIndex = touch
    ? Math.max(
        0,
        candles.findLastIndex((c) => c.t <= touch.t),
      )
    : -1

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ height }}
    >
      {width > 0 ? (
        <Svg height={height} width={width}>
          <Defs>
            <LinearGradient id="spark" x1="0" x2="0" y1="0" y2="1">
              <Stop offset="0" stopColor={C.chart} stopOpacity="0.35" />
              <Stop offset="1" stopColor={C.chart} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect fill={C.liqWash} height={height - y(level)} width={width} x={0} y={y(level)} />
          <Path d={area} fill="url(#spark)" />
          <Line stroke={C.liq} strokeDasharray="4 4" strokeWidth={1} x1={0} x2={width} y1={y(level)} y2={y(level)} />
          <Polyline fill="none" points={points} stroke={C.chart} strokeLinejoin="round" strokeWidth={2} />
          {showTouch && touch ? (
            <Circle cx={x(touchIndex)} cy={y(touch.price)} fill={C.liq} r={4} stroke={C.surface} strokeWidth={2} />
          ) : null}
        </Svg>
      ) : null}
    </View>
  )
}
