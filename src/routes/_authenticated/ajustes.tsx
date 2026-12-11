import { createFileRoute } from '@tanstack/react-router';
import { SecondBrainApp } from '@/components/second-brain/app';
export const Route = createFileRoute('/_authenticated/ajustes')({ head: () => ({ meta: [{ title: 'Ajustes · Hilo' }, { name: 'description', content: 'Ajustes de tu espacio personal en Hilo.' }, { property: 'og:title', content: 'Ajustes · Hilo' }, { property: 'og:description', content: 'Configura tu espacio personal.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }), component: () => <SecondBrainApp view="settings"/> });
