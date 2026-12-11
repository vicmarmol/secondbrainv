import { createFileRoute, redirect } from '@tanstack/react-router';
export const Route = createFileRoute('/auth')({
 ssr: false,
 beforeLoad: () => { throw redirect({ to: '/login', replace: true }); },
 head: () => ({ meta: [{ title: 'Inicia sesión · Hilo' }, { name: 'description', content: 'Inicia sesión en Hilo, tu asistente personal de conocimiento.' }, { property: 'og:title', content: 'Inicia sesión · Hilo' }, { property: 'og:description', content: 'Accede a tu espacio personal de conocimiento.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
});
