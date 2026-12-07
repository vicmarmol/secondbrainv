import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

const plural = (n: number) => `${n} ${n === 1 ? 'documento indexado' : 'documentos indexados'}`;

/** Step "indexando" of every integration: the first read of a source. Same block on the welcome screen and inside a connection card. */
export function IndexingProgress({ indexed, variant = 'card' }: { indexed: number; variant?: 'page' | 'card' }) {
 const bar = <div className="indexing-bar" role="progressbar" aria-label="Indexando documentos"><span/></div>;
 if (variant === 'page') return <>
  <header className="welcome-heading"><h1>Estamos leyendo tus documentos</h1><p>Esto suele tardar menos de un minuto.</p></header>
  {bar}
  <p className="indexing-count">{plural(indexed)}</p>
 </>;
 return <div role="status" aria-live="polite" className="mt-3 flex flex-col items-center rounded-md border border-border p-4 text-center">
  <p className="text-sm font-medium">Estamos leyendo tus documentos</p>
  <p className="mb-3 mt-0.5 text-xs text-muted-foreground">Esto suele tardar menos de un minuto.</p>
  {bar}
  <p className="indexing-count">{plural(indexed)}</p>
 </div>;
}

/** Step "chat": the first read finished and there is something to ask about. */
export function IndexingDone({ indexed, onChat, variant = 'card' }: { indexed: number; onChat: () => void; variant?: 'page' | 'card' }) {
 if (variant === 'page') return <>
  <CheckCircle2 className="indexing-icon" aria-hidden="true"/>
  <header className="welcome-heading"><h1>Listo: {plural(indexed)}</h1><p>Ya puedes preguntarle a tu Second Brain.</p></header>
  <Button size="lg" onClick={onChat}>Empezar a preguntar<ArrowRight aria-hidden="true"/></Button>
 </>;
 return <div role="status" className="mt-3 flex flex-col items-center rounded-md border border-border p-4 text-center">
  <CheckCircle2 className="mb-2 size-6 text-primary" aria-hidden="true"/>
  <p className="text-sm font-medium">Listo: {plural(indexed)}</p>
  <p className="mb-3 mt-0.5 text-xs text-muted-foreground">Ya puedes preguntarle a tu Second Brain.</p>
  <Button size="sm" onClick={onChat}>Empezar a preguntar<ArrowRight aria-hidden="true"/></Button>
 </div>;
}
