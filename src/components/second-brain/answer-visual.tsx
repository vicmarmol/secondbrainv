import { lazy, Suspense } from 'react';
import { visualFootnote, type ChatVisual } from '@/lib/chat-visual';
import type { Citation } from '@/types/second-brain';

// The chart library loads only when an answer actually has a chart.
const AnswerChart = lazy(() => import('./answer-chart'));

/** What goes under an answer worked out from the user's data: a chart or a short table, and always the period and last sync. */
export function AnswerVisual({ visual, citations = [], onCitation }: { visual: ChatVisual; citations?: Citation[]; onCitation?: (citation: Citation) => void }) {
 // Each row's name opens its source; tables saved before rows carried their document fall back to the citation order.
 const sourceOf = (at: number) => visual.rowIds ? citations.find(c => c.document.id === visual.rowIds?.[at]) : citations.length === visual.rows.length ? citations[at] : undefined;
 const name = (cell: string, at: number) => { const c = sourceOf(at); return !c || !onCitation ? cell : c.removed ? <>{cell}<span className="answer-row-removed">Ya no está en tu biblioteca</span></> : <button type="button" className="answer-row-link" onClick={() => onCitation(c)}>{cell}</button>; };
 return <div className="answer-visual">
  {visual.kind !== 'none' && <figure>
   <figcaption><strong>{visual.title}</strong><span>{capital(visual.period)}</span></figcaption>
   {visual.kind === 'table'
    ? <><div className="answer-table"><table><thead><tr>{visual.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead><tbody>{visual.rows.map((row, at) => <tr key={at}>{row.map((cell, index) => index === 0 ? <th key={index} scope="row">{name(cell, at)}</th> : <td key={index}>{cell}</td>)}</tr>)}</tbody></table></div>
     {visual.more > 0 && <p className="answer-more">Hay {visual.more} más que cumplen lo mismo y no caben en la tabla. Acota el periodo o pide otra medida para verlas.</p>}</>
    : <Suspense fallback={<div className="answer-chart" aria-hidden="true"/>}><AnswerChart visual={visual}/></Suspense>}
  </figure>}
  <p className="answer-footnote">{visualFootnote(visual)}</p>
 </div>;
}
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
