import { Bar, BarChart, CartesianGrid, LabelList, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import type { GoalResult } from '@/lib/goals';

const config: ChartConfig = { current: { label: 'Esta semana', color: 'var(--primary)' }, previous: { label: 'Semana pasada', color: 'var(--muted-foreground)' } };
const shown = (value: unknown) => typeof value === 'number' && value > 0 ? String(value) : '';

/** Sessions per day, this week next to the one before, in the app's own colours. */
export default function GoalChart({ days }: { days: GoalResult['days'] }) {
 const summary = `Entrenos por día. ${days.map(day => `${day.label}: ${day.current} esta semana, ${day.previous} la pasada`).join('; ')}`;
 return <ChartContainer config={config} className="answer-chart aspect-auto h-[230px] w-full" role="img" aria-label={summary}>
  <BarChart data={days} margin={{ top: 18, right: 6, left: 0, bottom: 0 }} barGap={2}>
   <CartesianGrid vertical={false}/>
   <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={6}/>
   <YAxis width={28} allowDecimals={false} tickLine={false} axisLine={false}/>
   <ChartTooltip cursor={false} content={<ChartTooltipContent/>}/>
   <ChartLegend content={<ChartLegendContent/>}/>
   <Bar dataKey="previous" fill="var(--color-previous)" fillOpacity={0.45} radius={4} isAnimationActive={false}><LabelList dataKey="previous" position="top" formatter={shown} className="fill-muted-foreground" fontSize={11}/></Bar>
   <Bar dataKey="current" fill="var(--color-current)" radius={4} isAnimationActive={false}><LabelList dataKey="current" position="top" formatter={shown} className="fill-foreground" fontSize={11}/></Bar>
  </BarChart>
 </ChartContainer>;
}
