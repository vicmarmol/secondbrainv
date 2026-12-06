import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
import { sourceParam } from '@/lib/library-links';

export function DocumentCountLink({ source, count }: { source: string; count: number }) {
 const label = `${count} documentos`;
 if (!count) return <>{label}</>;
 return <Link to="/biblioteca" search={{ fuente: sourceParam(source) }} className="inline-flex items-center gap-0.5 text-primary underline-offset-2 hover:underline">{label}<ArrowRight className="size-3" aria-hidden="true"/></Link>;
}
