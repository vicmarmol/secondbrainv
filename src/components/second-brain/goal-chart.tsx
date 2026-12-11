import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { formatNumber } from '@/lib/alerts';
import type { GoalResult } from '@/lib/goals';

const config: ChartConfig = {
 current: { label: 'Esta semana', color: 'var(--primary)' },
 previous: { label: 'Semana pasada', color: 'var(--muted-foreground)' },
 pace: { label: 'Ritmo del objetivo', color: 'var(--chart-pace)' },
};
const PACE_DASH = '5 4';
const legend = [{ key: 'current', label: 'Esta semana', dash: undefined }, { key: 'previous', label: 'Semana pasada', dash: undefined }, { key: 'pace', label: 'Ritmo del objetivo', dash: PACE_DASH }] as const;
const short = (value: number) => value >= 1000 ? `${String(Math.round(value / 100) / 10).replace('.', ',')}k` : String(value);

/**
 * A weekly figure added up from Monday to Sunday: this week (only up to today), the week before and the even pace
 * that reaches the target on Sunday, dashed in its own colour. Every line starts at 0 before Monday. The same chart
 * serves sessions and steps; the legend draws each line as the chart does.
 */
export default function GoalChart({ days, target, today, unit = 'entrenos' }: Pick<GoalResult, 'days' | 'target' | 'today'> & { unit?: 'entrenos' | 'pasos' }) {
 let current = 0, previous = 0;
 const whole = unit === 'entrenos';
 const points = days.map((day, index) => {
  current += day.current; previous += day.previous;
  const pace = target * (index + 1) / 7;
  return { label: day.label, current: index <= today ? current : null, previous, pace: whole ? Math.round(pace * 10) / 10 : Math.round(pace) };
 });
 const data = [{ label: '', current: 0, previous: 0, pace: 0 }, ...points];
 const top = Math.max(target, current, previous), step = top <= 8 ? 1 : Math.ceil(top / 6);
 const name = whole ? 'Entrenos' : 'Pasos';
 const summary = `${name} acumulados de lunes a domingo. Esta semana llevas ${formatNumber(points[today]?.current ?? 0)}; la semana pasada acabó en ${formatNumber(previous)}; el objetivo es ${formatNumber(target)}.`;
 return <div>
  <ChartContainer config={config} className="answer-chart aspect-auto h-[220px] w-full" role="img" aria-label={summary}>
   <LineChart data={data} margin={{ top: 18, right: 12, left: 0, bottom: 0 }}>
    <CartesianGrid vertical={false}/>
    <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} interval={0}/>
    {whole
     ? <YAxis width={28} allowDecimals={false} tickLine={false} axisLine={false} domain={[0, top]} ticks={Array.from({ length: Math.floor(top / step) + 1 }, (_, index) => index * step)}/>
     : <YAxis width={40} allowDecimals={false} tickLine={false} axisLine={false} domain={[0, top]} tickFormatter={short}/>}
    <ChartTooltip cursor={false} content={<ChartTooltipContent/>}/>
    <ReferenceLine x={days[today]?.label ?? ''} stroke="var(--primary)" strokeOpacity={0.45} strokeDasharray="2 3" label={{ value: 'Hoy', position: 'top', fontSize: 11, fill: 'var(--primary)' }}/>
    <Line dataKey="pace" type="linear" stroke="var(--color-pace)" strokeWidth={1.75} strokeDasharray={PACE_DASH} dot={false} activeDot={false} isAnimationActive={false}/>
    <Line dataKey="previous" type="linear" stroke="var(--color-previous)" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false}/>
    <Line dataKey="current" type="linear" stroke="var(--color-current)" strokeWidth={2.5} dot={{ r: 3.5 }} isAnimationActive={false}/>
   </LineChart>
  </ChartContainer>
  <ul className="chart-legend" aria-hidden="true">{legend.map(item => <li key={item.key}><svg width="22" height="8" viewBox="0 0 22 8"><line x1="1" y1="4" x2="21" y2="4" stroke={config[item.key]?.color} strokeWidth="2" strokeLinecap="round" strokeDasharray={item.dash}/></svg>{item.label}</li>)}</ul>
 </div>;
}
