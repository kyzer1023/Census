import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import type { Point } from '../data/market';
import { compact, monthYear } from '../lib/format';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/tokens';
import { T } from './ui';

function useWidth(initial = 300) {
  const [width, setWidth] = useState(initial);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.max(1, e.nativeEvent.layout.width));
  return { width, onLayout };
}

/** Step chart of reported holdings: each report holds until the next one. */
export function StepChart({ points, height = 96, label }: { points: Point[]; height?: number; label: string }) {
  const { colors } = useTheme();
  const { width, onLayout } = useWidth();
  if (points.length < 2) return null;

  const pad = 8;
  const t0 = Date.parse(points[0].date);
  const t1 = Date.parse(points[points.length - 1].date);
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const plotW = width - 12;
  const x = (iso: string) => ((Date.parse(iso) - t0) / (t1 - t0 || 1)) * plotW;
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2);

  let d = `M0 ${y(points[0].value).toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    d += ` H${x(points[i].date).toFixed(1)} V${y(points[i].value).toFixed(1)}`;
  }
  const lastX = x(points[points.length - 1].date);
  const lastY = y(points[points.length - 1].value);
  const line = `${d} H${width}`;
  const area = `${line} V${height} H0 Z`;
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <View style={{ gap: 6 }}>
      <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={label}>
        <Svg width={width} height={height}>
          <Path d={area} fill={colors.upTint} />
          <Path d={line} fill="none" stroke={colors.upFill} strokeWidth={2.5} strokeLinejoin="round" />
          <Circle cx={lastX} cy={lastY} r={4.5} fill={colors.upFill} stroke={colors.surface} strokeWidth={2} />
        </Svg>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T variant="caption" muted tabular>{monthYear(first.date)} · {compact(first.value)}</T>
        <T variant="caption" muted tabular>{monthYear(last.date)} · {compact(last.value)}</T>
      </View>
    </View>
  );
}

const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

/** Monthly net flow: bars above the line are net buys, below are net sales. */
export function MonthlyBars({ values, label, notes }: {
  values: number[];
  label: string;
  /** Optional callouts: month index → text */
  notes?: Record<number, string>;
}) {
  const { colors } = useTheme();
  const { width, onLayout } = useWidth(318);
  const height = 216;
  const top = 22;
  const axisLabel = 16;
  const maxUp = Math.max(0, ...values);
  const maxDown = Math.abs(Math.min(0, ...values));
  const plotH = height - top - axisLabel - 12;
  const scale = plotH / (maxUp + maxDown || 1);
  const zero = top + maxUp * scale;
  const slot = width / values.length;
  const bar = Math.min(18, slot * 0.7);

  return (
    <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width={width} height={height}>
        <Line x1={0} y1={zero} x2={width} y2={zero} stroke={colors.border} />
        {values.map((v, i) => {
          const cx = slot * i + slot / 2;
          const h = Math.abs(v) * scale;
          const empty = v === 0;
          const barH = empty ? 2 : Math.max(2, h);
          const yTop = empty ? zero - 1 : v > 0 ? zero - barH : zero;
          const note = notes?.[i];
          return (
            <G key={i}>
              <Rect
                x={cx - bar / 2}
                y={yTop}
                width={bar}
                height={barH}
                rx={empty ? 0 : 3}
                fill={empty ? colors.neutral : v > 0 ? colors.upFill : colors.downFill}
              />
              <SvgText x={cx} y={height - 6} textAnchor="middle" fontSize={11} fill={colors.muted} fontFamily={fonts.regular}>
                {MONTH_LETTERS[i]}
              </SvgText>
              {note ? (
                <SvgText
                  x={v > 0 ? cx : cx - bar / 2 - 6}
                  y={v > 0 ? yTop - 6 : yTop + barH - 6}
                  textAnchor={v > 0 ? 'middle' : 'end'}
                  fontSize={11}
                  fill={v > 0 ? colors.up : colors.down}
                  fontFamily={fonts.regular}
                >
                  {note}
                </SvgText>
              ) : null}
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

/** Horizontal split bar, e.g. added vs reduced. */
export function SplitBar({ parts, label, height = 12 }: {
  parts: { value: number; color: string }[];
  label: string;
  height?: number;
}) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ flexDirection: 'row', height, gap: 3 }}>
      {parts.map((part, i) => (
        <View
          key={i}
          style={{
            flex: Math.max(part.value, 0.0001),
            backgroundColor: part.color,
            borderTopLeftRadius: i === 0 ? 999 : 0,
            borderBottomLeftRadius: i === 0 ? 999 : 0,
            borderTopRightRadius: i === parts.length - 1 ? 999 : 0,
            borderBottomRightRadius: i === parts.length - 1 ? 999 : 0,
          }}
        />
      ))}
    </View>
  );
}
