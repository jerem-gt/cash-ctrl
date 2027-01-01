import {
  Line,
  LineChart,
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
  /** Un point par mois : `month` puis une valeur par clé de série (null = mois à venir). */
  data: Array<Record<string, string | number | null>>;
  series: Array<{ key: string; color: string }>;
}

/** Une courbe par année ; la première série, année principale, est plus épaisse. */
export default function MonthlyBalanceLineChart({ data, series }: Readonly<Props>) {
  const theme = chartTheme(useIsDark());
  const axisTick = axisTickProps(theme);
  return (
    <ResponsiveContainer width="100%" height={220}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <XAxis dataKey="month" {...axisTick} />
        <YAxis {...axisTick} tickFormatter={(v) => fmt(Number(v))} width={70} />
        <Tooltip
          formatter={(v) => (v == null ? '' : fmtCurrency(Number(v)))}
          {...tooltipStyleProps(theme)}
          cursor={{ stroke: theme.refLine, strokeWidth: 1 }}
        />
        <ReferenceLine y={0} stroke={theme.refLine} strokeWidth={1} />
        {series.map(({ key, color }, i) => (
          <Line
            key={key}
            dataKey={key}
            name={key}
            stroke={color}
            strokeWidth={i === 0 ? 3 : 1.5}
            // Un mois isolé (janvier en cours) ne trace aucune ligne : on montre son point
            dot={data.filter((d) => d[key] != null).length === 1 ? { r: 3, fill: color } : false}
            type="monotone"
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
