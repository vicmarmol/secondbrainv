import { createFileRoute } from '@tanstack/react-router';
import { SecondBrainApp } from '@/components/second-brain/app';
export const Route = createFileRoute('/_authenticated/avisos')({
 validateSearch: (search: Record<string, unknown>): { tab?: 'reglas'; aviso?: string } => search['tab'] === 'reglas' ? { tab: 'reglas' } : typeof search['aviso'] === 'string' && search['aviso'] ? { aviso: search['aviso'] } : {},
 head: () => ({ meta: [{ title: 'Avisos · Second Brain' }, { name: 'description', content: 'Tus reglas y las conversaciones donde Second Brain te avisa de cómo vas.' }, { property: 'og:title', content: 'Avisos · Second Brain' }, { property: 'og:description', content: 'Crea reglas de entrenos y pasos y recibe avisos de tu semana.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
 component: () => <SecondBrainApp view="alerts"/>,
});
