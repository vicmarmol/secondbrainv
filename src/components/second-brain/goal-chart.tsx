import { CartesianGrid, Line, LineChart, ReferenceLine, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import type { GoalResult } from '@/lib/goals';

const config: ChartConfig = {
 current: { label: 'Esta semana', color: 'var(--primary)' },
 previous: { label: 'Semana pasada', color: 'var(--muted-foreground)' },
 pace: { label: 'Ritmo del objetivo', color: 'var(--foreground)' },
};

/**
 * Sessions added up from Monday to Sunday: this week (only up to today), the week before and the even pace that
 * reaches the target on Sunday. Every line starts at 0 before Monday.
 */
export default function GoalChart({ days, target, today }: Pick<GoalResult, 'days' | 'target' | 'today'>) {
 let current = 0, previous = 0;
 const points = days.map((day, index) => {
  current += day.current; previous += day.previous;
  return { label: day.label, current: index <= today ? current : null, previous, pace: Math.round(target * (index + 1) / 7 * 10) / 10 };
 });
 const data = [{ label: '', current: 0, previous: 0, pace: 0 }, ...points];
 const top = Math.max(target, current, previous), step = top <= 8 ? 1 : Math.ceil(top / 6);
 const summary = `Entrenos acumulados de lunes a domingo. Esta semana llevas ${points[today]?.current ?? 0}; la semana pasada acabó en ${previous}; el objetivo es ${target}.`;
 return <ChartContainer config={config} className="answer-chart aspect-auto h-[240px] w-full" role="img" aria-label={summary}>
  <LineChart data={data} margin={{ top: 18, right: 12, left: 0, bottom: 0 }}>
   <CartesianGrid vertical={false}/>
   <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6} interval={0}/>
   <YAxis width={28} allowDecimals={false} tickLine={false} axisLine={false} domain={[0, top]} ticks={Array.from({ length: Math.floor(top / step) + 1 }, (_, index) => index * step)}/>
   <ChartTooltip cursor={false} content={<ChartTooltipContent/>}/>
   <ChartLegend content={<ChartLegendContent/>}/>
   <ReferenceLine x={days[today]?.label ?? ''} stroke="var(--primary)" strokeOpacity={0.45} strokeDasharray="2 3" label={{ value: 'Hoy', position: 'top', fontSize: 11, fill: 'var(--primary)' }}/>
   <Line dataKey="pace" type="linear" stroke="var(--color-pace)" strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray="5 4" dot={false} activeDot={false} isAnimationActive={false}/>
   <Line dataKey="previous" type="linear" stroke="var(--color-previous)" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false}/>
   <Line dataKey="current" type="linear" stroke="var(--color-current)" strokeWidth={2.5} dot={{ r: 3.5 }} isAnimationActive={false}/>
  </LineChart>
 </ChartContainer>;
}
