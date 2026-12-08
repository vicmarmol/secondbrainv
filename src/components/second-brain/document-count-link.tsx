import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { sourceParam } from '@/lib/library-links';

/** "N documentos →" (or the source's own noun, "N eventos →"): opens the Library filtered by that source. */
export function DocumentCountLink({ source, count, items = 'documentos' }: { source: string; count: number; items?: string }) {
 const label = `${count} ${items}`;
 if (!count) return <>{label}</>;
 return <Link to="/biblioteca" search={{ fuente: sourceParam(source) }} className="inline-flex items-center gap-0.5 text-primary underline-offset-2 hover:underline">{label}<ArrowRight className="size-3" aria-hidden="true"/></Link>;
}
