import { lazy, Suspense } from 'react';
import { visualFootnote, type ChatVisual } from '@/lib/chat-visual';

// The chart library loads only when an answer actually has a chart.
const AnswerChart = lazy(() => import('./answer-chart'));

/** What goes under an answer worked out from the user's data: a chart or a short table, and always the period and last sync. */
export function AnswerVisual({ visual }: { visual: ChatVisual }) {
 return <div className="answer-visual">
  {visual.kind !== 'none' && <figure>
   <figcaption><strong>{visual.title}</strong><span>{capital(visual.period)}</span></figcaption>
   {visual.kind === 'table'
    ? <><div className="answer-table"><table><thead><tr>{visual.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead><tbody>{visual.rows.map((row, at) => <tr key={at}>{row.map((cell, index) => index === 0 ? <th key={index} scope="row">{cell}</th> : <td key={index}>{cell}</td>)}</tr>)}</tbody></table></div>
     {visual.more > 0 && <p className="answer-more">Hay {visual.more} más que cumplen lo mismo y no caben en la tabla. Acota el periodo o pide otra medida para verlas.</p>}</>
    : <Suspense fallback={<div className="answer-chart" aria-hidden="true"/>}><AnswerChart visual={visual}/></Suspense>}
  </figure>}
  <p className="answer-footnote">{visualFootnote(visual)}</p>
 </div>;
}
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
