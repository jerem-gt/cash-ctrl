import {
  Bar,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { useIsDark } from '@/hooks/useTheme';
import { axisTickProps, chartTheme, tooltipStyleProps } from '@/lib/chartTheme';
import { fmt, fmtCurrency } from '@/lib/format';

interface Props {
  data: Array<Record<string, string | number>>;
  series: Array<{ key: string; label: string; color: string }>;
}

/** Barres empilées signées : une par année, gains au-dessus de zéro et pertes en dessous. */
export default function WealthChangeBarChart({ data, series }: Readonly<Props>) {
  const theme = chartTheme(useIsDark());
  const axisTick = axisTickProps(theme);
  const points = data.map((point) => {
    const values = series.map(({ key }) => Number(point[key]));
    return {
      ...point,
      _total: values.reduce((sum, v) => sum + v, 0),
      _top: values.reduce((sum, v) => sum + Math.max(0, v), 0),
    };
  });
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart
        data={points}
        stackOffset="sign"
        margin={{ top: 18, right: 8, left: 0, bottom: 0 }}
      >
        <XAxis dataKey="year" {...axisTick} />
        <YAxis {...axisTick} tickFormatter={(v) => fmt(Number(v))} width={70} />
        <Tooltip
          formatter={(v, name) => [fmtCurrency(Number(v)), name]}
          {...tooltipStyleProps(theme)}
          cursor={{ fill: theme.cursor }}
        />
        <ReferenceLine y={0} stroke={theme.refLine} strokeWidth={1} />
        {series.map(({ key, label, color }) => (
          <Bar
            key={key}
            dataKey={key}
            name={label}
            stackId="a"
            fill={color}
            maxBarSize={120}
            isAnimationActive={false}
          />
        ))}
        {/* Ligne invisible : porte le total au sommet de chaque barre */}
        <Line
          dataKey="_top"
          stroke="none"
          dot={false}
          activeDot={false}
          tooltipType="none"
          isAnimationActive={false}
        >
          <LabelList
            dataKey="_total"
            position="top"
            formatter={(v: unknown) => fmt(Number(v ?? 0))}
            style={{ fontSize: 10, fill: theme.axisTick }}
          />
        </Line>
      </ComposedChart>
    </ResponsiveContainer>
  );
}
