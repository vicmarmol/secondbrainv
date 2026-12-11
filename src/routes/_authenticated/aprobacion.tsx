import { createFileRoute } from '@tanstack/react-router';
import { ApprovalWaiting } from '@/components/second-brain/approval-waiting';
export const Route = createFileRoute('/_authenticated/aprobacion')({
 head: () => ({ meta: [{ title: 'Aprobación de tu cuenta · Hilo' }, { name: 'description', content: 'Estado de tu solicitud de acceso a Hilo.' }, { property: 'og:title', content: 'Aprobación de tu cuenta · Hilo' }, { property: 'og:description', content: 'Consulta la aprobación de tu espacio personal.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
 component: ApprovalWaiting,
});