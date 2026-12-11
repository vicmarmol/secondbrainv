import { createFileRoute } from '@tanstack/react-router';
import { SecondBrainApp } from '@/components/second-brain/app';
export const Route = createFileRoute('/_authenticated/avisos')({
 validateSearch: (search: Record<string, unknown>): { nuevo?: true; aviso?: string } => typeof search['aviso'] === 'string' && search['aviso'] ? { aviso: search['aviso'] } : search['nuevo'] === true || search['nuevo'] === 1 || search['nuevo'] === '1' ? { nuevo: true } : {},
 head: () => ({ meta: [{ title: 'Avisos · Second Brain' }, { name: 'description', content: 'Tus avisos: cada uno con su conversación, donde Second Brain te dice cómo vas.' }, { property: 'og:title', content: 'Avisos · Second Brain' }, { property: 'og:description', content: 'Crea avisos de entrenos y pasos y recibe cómo va tu semana.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
 component: () => <SecondBrainApp view="alerts"/>,
});
