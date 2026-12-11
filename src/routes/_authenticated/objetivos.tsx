import { createFileRoute, redirect } from '@tanstack/react-router';
// «Objetivos» became «Avisos»: old links keep working.
export const Route = createFileRoute('/_authenticated/objetivos')({ beforeLoad: () => { throw redirect({ to: '/avisos', replace: true }); } });
