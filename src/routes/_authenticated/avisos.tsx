import { createFileRoute } from '@tanstack/react-router';
import { SecondBrainApp } from '@/components/second-brain/app';
export const Route = createFileRoute('/_authenticated/avisos')({
 validateSearch: (search: Record<string, unknown>): { tab?: 'reglas' } => search['tab'] === 'reglas' ? { tab: 'reglas' } : {},
 head: () => ({ meta: [{ title: 'Avisos · Second Brain' }, { name: 'description', content: 'Tus reglas y los avisos de cómo vas con lo que te has propuesto.' }, { property: 'og:title', content: 'Avisos · Second Brain' }, { property: 'og:description', content: 'Crea reglas de entrenos y pasos y recibe avisos visuales de tu semana.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' }] }),
 component: () => <SecondBrainApp view="alerts"/>,
});
