import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ReferenceLine, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import type { ChatVisual } from '@/lib/chat-visual';

/** With more points than this the value labels would overlap: they stay in the tooltip instead. */
const MAX_LABELLED = 12;
/** A line's labels sit closer together than bars' on a phone. */
const MAX_LINE_LABELLED = 8;
/** Room for the rotated unit plus a five-digit tick («50.000») without one touching the other. */
const Y_AXIS_WIDTH = 74;
/** Thousands separator also for four-digit figures (1.165,3 km); the typed options predate the «always» value. */
const GROUPED = { useGrouping: 'always' } as unknown as { useGrouping: boolean };
const short = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, ...GROUPED });
/** A value and its unit stay on one line. */
const whole = (value: unknown) => String(value ?? '').replace(/ /g, '\u00a0');
const label = (value: unknown) => typeof value === 'number' ? short.format(value) : '';

/** Bars, line or horizontal bars for an answer, in the app's own colours; the axes carry the unit and what each mark is. */
export default function AnswerChart({ visual }: { visual: ChatVisual }) {
 const config: ChartConfig = { value: { label: visual.unit, color: 'var(--primary)' } };
 const data = visual.points, labelled = data.length <= MAX_LABELLED;
 const tooltip = <ChartTooltip cursor={false} content={<ChartTooltipContent hideIndicator formatter={(_value, _name, item) => <span className="font-medium text-foreground">{(item.payload as { text?: string }).text}</span>}/>}/>;
 const summary = `${visual.title}. ${data.map(point => `${point.label}: ${point.text}`).join('; ')}`;
 if (visual.kind === 'hbars') {
  return <ChartContainer config={config} className="answer-chart aspect-auto w-full" style={{ height: Math.max(150, data.length * 34 + 56) }} role="img" aria-label={summary}>
   <BarChart data={data} layout="vertical" margin={{ top: 4, right: 72, left: 4, bottom: 22 }}>
    <CartesianGrid horizontal={false}/>
    <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={label} label={{ value: visual.unit, position: 'insideBottom', offset: -12, className: 'fill-muted-foreground' }}/>
    <YAxis type="category" dataKey="label" width={92} tickLine={false} axisLine={false}/>
    {tooltip}
    <Bar dataKey="value" fill="var(--color-value)" radius={4} isAnimationActive={false}><LabelList dataKey="text" position="right" formatter={whole} className="fill-foreground" fontSize={11}/></Bar>
   </BarChart>
  </ChartContainer>;
 }
 // An array, not a fragment: the chart only recognises axes that are its direct children.
 const axes = [
  <CartesianGrid key="grid" vertical={false}/>,
  <XAxis key="x" dataKey="label" tickLine={false} axisLine={false} tickMargin={6} minTickGap={4} height={46} label={{ value: visual.axis, position: 'insideBottom', offset: 0, className: 'fill-muted-foreground' }}/>,
  <YAxis key="y" width={Y_AXIS_WIDTH} tickLine={false} axisLine={false} tickFormatter={label} label={{ value: visual.unit, angle: -90, position: 'insideLeft', offset: 2, className: 'fill-muted-foreground' }}/>,
  <ChartTooltip key="tip" cursor={false} content={<ChartTooltipContent hideIndicator formatter={(_value, _name, item) => <span className="font-medium text-foreground">{(item.payload as { text?: string }).text}</span>}/>}/>,
 ];
 // Several lines over the same days: this week thicker and in the main colour, last week in grey, the target pace dashed, and a mark on today.
 const series = visual.kind === 'line' ? visual.series ?? [] : [];
 if (series.length) {
  const colors = ['var(--primary)', 'var(--muted-foreground)', 'var(--chart-pace)', 'var(--foreground)'];
  const lines: ChartConfig = Object.fromEntries(series.map((line, index) => [`s${index}`, { label: line.name, color: colors[index] ?? 'var(--foreground)' }]));
  const rows = data.map((point, at) => ({ label: point.label, ...Object.fromEntries(series.map((line, index) => [`s${index}`, line.values[at] ?? null])) }));
  const spoken = `${visual.title}. ${series.map(line => `${line.name}: ${line.values.map((value, at) => `${data[at]?.label ?? ''} ${value === null ? 'sin datos' : short.format(value)}`).join(', ')}`).join('. ')}`;
  return <div>
   <ChartContainer config={lines} className="answer-chart aspect-auto h-[270px] w-full" role="img" aria-label={spoken}>
    <LineChart data={rows} margin={{ top: 22, right: 30, left: 0, bottom: 4 }}>
     {axes.slice(0, 3)}
     <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="line"/>}/>
     {visual.today && <ReferenceLine x={visual.today} stroke="var(--muted-foreground)" strokeOpacity={0.5} strokeDasharray="2 3" label={{ value: 'hoy', position: 'top', fontSize: 11, className: 'fill-muted-foreground' }}/>}
     {series.map((line, index) => <Line key={line.name} dataKey={`s${index}`} name={line.name} type="linear" stroke={`var(--color-s${index})`} strokeWidth={index === 0 ? 3.5 : 1.5} {...(line.dashed ? { strokeDasharray: '5 4' } : {})} dot={index === 0 ? { r: 4, fill: `var(--color-s${index})` } : false} isAnimationActive={false}/>)}
    </LineChart>
   </ChartContainer>
   <ul className="chart-legend" aria-hidden="true">{series.map((line, index) => <li key={line.name}><svg width="20" height="6"><line x1="0" y1="3" x2="20" y2="3" stroke={colors[index] ?? 'var(--foreground)'} strokeWidth={index === 0 ? 3.5 : 1.5} {...(line.dashed ? { strokeDasharray: '5 4' } : {})}/></svg>{line.name}</li>)}</ul>
  </div>;
 }
 return <ChartContainer config={config} className="answer-chart aspect-auto h-[270px] w-full" role="img" aria-label={summary}>
  {visual.kind === 'line'
   ? <LineChart data={data} margin={{ top: 22, right: 30, left: 0, bottom: 4 }}>{axes}<Line dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={2} dot={data.length <= 31 ? { r: 3, fill: 'var(--color-value)' } : false} connectNulls isAnimationActive={false}>{data.length <= MAX_LINE_LABELLED && <LabelList dataKey="value" position="top" formatter={label} className="fill-foreground" fontSize={11}/>}</Line></LineChart>
   : <BarChart data={data} margin={{ top: 22, right: 6, left: 0, bottom: 4 }}>{axes}<Bar dataKey="value" fill="var(--color-value)" radius={4} isAnimationActive={false}>{labelled && <LabelList dataKey="value" position="top" formatter={label} className="fill-foreground" fontSize={11}/>}</Bar></BarChart>}
 </ChartContainer>;
}
