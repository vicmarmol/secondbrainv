import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowRight, Brain, Check, Database, FolderOpen, KeyRound, ListChecks, Loader2, LogOut, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { loadSampleData, signOut } from '@/services';
import { beginNotionSync, stepNotionSync, syncNotion, startNotionConnect, completeNotionConnect } from '@/services/notion';
import { connectWelcomeNotion } from '@/services/welcome';
import { beginDriveSync, getDriveState, runSourceSync, stepDriveSync, type DriveState } from '@/services/drive';
import { getConnectedSources, getIndexedDocuments } from '@/services/indexing';
import { beginCalendarSync, getCalendarState, stepCalendarSync } from '@/services/calendar';
import type { CalendarChoice } from '@/lib/calendar-calendars';
import { CalendarPicker } from './calendar-picker';
import { DriveFolderPicker } from './drive-folder-picker';
import { skipIndexingForSession } from '@/lib/onboarding';
import { setViewAs } from '@/lib/view-as';
import { IndexingDone, IndexingProgress } from './connectors/indexing-progress';

type Phase = 'indexing' | 'choose' | 'done' | 'error';
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function IndexingPage() {
 const navigate = useNavigate();
 const router = useRouter();
 const queryClient = useQueryClient();
 const begin = useServerFn(beginNotionSync);
 const step = useServerFn(stepNotionSync);
 const start = useServerFn(startNotionConnect);
 const complete = useServerFn(completeNotionConnect);
 const beginDrive = useServerFn(beginDriveSync);
 const stepDrive = useServerFn(stepDriveSync);
 const driveState = useServerFn(getDriveState);
 const beginCalendar = useServerFn(beginCalendarSync);
 const stepCalendar = useServerFn(stepCalendarSync);
 const calendarState = useServerFn(getCalendarState);
 const [phase, setPhase] = useState<Phase>('indexing');
 /** Which source the choosing step and the empty result talk about (null: Notion), and what is already chosen, for its picker. */
 const [only, setOnly] = useState<'drive' | 'calendar' | null>(null);
 const driveOnly = only === 'drive';
 const calendarOnly = only === 'calendar';
 const [calendars, setCalendars] = useState<CalendarChoice[]>([]);
 const [folders, setFolders] = useState<DriveState['folders']>([]);
 const [pickerOpen, setPickerOpen] = useState(false);
 const [slow, setSlow] = useState(false);
 const [busy, setBusy] = useState<'reauth' | 'samples' | 'logout' | null>(null);
 const [actionError, setActionError] = useState<string | null>(null);
 const running = useRef(false);
 const counts = useQuery({ queryKey: ['indexing-documents'], queryFn: getIndexedDocuments, refetchInterval: phase === 'indexing' ? 2500 : false });

 const run = useCallback(async () => {
  if (running.current) return;
  running.current = true; setPhase('indexing'); setSlow(false);
  try {
   const sources = await getConnectedSources();
   let synced = sources.notion;
   if (sources.notion) await syncNotion(begin, step, () => undefined);
   // Drive and Calendar have nothing to read until folders or calendars are chosen: that step comes first, as in every connection.
   const chosenFolders = sources.drive ? (await driveState()).folders : [];
   setFolders(chosenFolders);
   if (chosenFolders.length) { await runSourceSync(beginDrive, stepDrive, () => undefined); synced = true; }
   const chosenCalendars = sources.calendar ? (await calendarState()).calendars : [];
   setCalendars(chosenCalendars);
   if (chosenCalendars.length) { await runSourceSync(beginCalendar, stepCalendar, () => undefined); synced = true; }
   const single = sources.notion ? null : chosenFolders.length ? 'drive' : chosenCalendars.length ? 'calendar' : sources.drive ? 'drive' : sources.calendar ? 'calendar' : null;
   setOnly(single);
   if (!synced && single) { setPhase('choose'); return; }
   await counts.refetch(); setPhase('done');
  }
  catch { setPhase('error'); }
  finally { running.current = false; }
 }, [begin, step, beginDrive, stepDrive, driveState, beginCalendar, stepCalendar, calendarState, counts]);
 useEffect(() => { void run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
 useEffect(() => { if (phase !== 'indexing') return; const t = window.setTimeout(() => setSlow(true), 60_000); return () => window.clearTimeout(t); }, [phase]);

 async function goChat() { await queryClient.invalidateQueries(); await router.invalidate(); await navigate({ to: '/chat', replace: true }); }
 async function leaveEarly() { skipIndexingForSession(); await goChat(); }
 async function reauthorize() {
  setBusy('reauth'); setActionError(null);
  try { await connectWelcomeNotion(start, complete, 'reauthorize'); setBusy(null); await run(); }
  catch { setActionError('No se ha completado la autorización. Se mantiene el permiso actual.'); }
  finally { setBusy(null); }
 }
 async function samples() {
  setBusy('samples'); setActionError(null);
  try { await loadSampleData(); await goChat(); }
  catch { setActionError('No se pudieron cargar los ejemplos. Inténtalo de nuevo'); }
  finally { setBusy(null); }
 }
 async function logout() {
  setBusy('logout'); setViewAs(null);
  try { await queryClient.cancelQueries(); queryClient.clear(); await signOut(); await navigate({ to: '/auth', replace: true }); }
  finally { setBusy(null); }
 }

 const indexed = counts.data?.indexed ?? 0;
 const blocked = counts.data?.inaccessible ?? 0;
 return <main className="welcome-page">
  <div className="welcome-content indexing-content">
   <div className="welcome-brand"><span className="brand-mark"><Brain size={21} aria-hidden="true"/></span>Second Brain</div>
   <ol className="welcome-steps" aria-label="Primeros pasos"><li className="welcome-step-done"><span><Check size={13} aria-hidden="true"/></span>Conecta</li><li aria-hidden="true"><ArrowRight size={14}/></li><li aria-current="step"><span>2</span>Pregunta</li></ol>
   {phase === 'indexing' && <section className="indexing-card" aria-live="polite">
    <IndexingProgress indexed={indexed} variant="page"/>
    {slow && <Button variant="link" className="indexing-link" onClick={leaveEarly}>Ir al chat mientras termina</Button>}
   </section>}
   {phase === 'done' && indexed > 0 && <section className="indexing-card">
    <IndexingDone indexed={indexed} onChat={() => { void goChat(); }} variant="page"/>
    {blocked > 0 && <p className="indexing-note">{plural(blocked, 'página no se ha podido leer porque no está compartida', 'páginas no se han podido leer porque no están compartidas')} con la integración en Notion.</p>}
   </section>}
   {phase === 'choose' && calendarOnly && <section className="indexing-card">
    <header className="welcome-heading"><h1>Elige qué calendarios quieres indexar</h1><p>Google Calendar ya está conectado. Solo se leen los calendarios que elijas.</p></header>
    <Button size="lg" onClick={() => setPickerOpen(true)}><ListChecks aria-hidden="true"/>Elegir calendarios</Button>
   </section>}
   {phase === 'done' && indexed === 0 && calendarOnly && <section className="indexing-card">
    <header className="welcome-heading"><h1>No hemos encontrado eventos</h1><p>En los calendarios elegidos no hay eventos en los últimos 12 meses ni en los próximos 6. Elige otros calendarios de tu Google Calendar.</p></header>
    <Button size="lg" onClick={() => setPickerOpen(true)} disabled={busy !== null}><ListChecks aria-hidden="true"/>Elegir calendarios</Button>
    <div className="welcome-sample"><Button variant="link" onClick={samples} disabled={busy !== null}>{busy === 'samples' ? <Loader2 className="animate-spin" aria-hidden="true"/> : <Database aria-hidden="true"/>}Probar con datos de ejemplo</Button></div>
    {actionError && <p role="alert" className="welcome-error">{actionError}</p>}
   </section>}
   {phase === 'choose' && !calendarOnly && <section className="indexing-card">
    <header className="welcome-heading"><h1>Elige qué carpetas quieres indexar</h1><p>Google Drive ya está conectado. Solo se leen las carpetas que elijas, con todo su contenido.</p></header>
    <Button size="lg" onClick={() => setPickerOpen(true)}><FolderOpen aria-hidden="true"/>Elegir carpetas</Button>
   </section>}
   {phase === 'done' && indexed === 0 && driveOnly && <section className="indexing-card">
    <header className="welcome-heading"><h1>No hemos encontrado documentos</h1><p>En las carpetas elegidas no hay archivos que se puedan indexar. Elige otras carpetas de tu Google Drive.</p></header>
    <Button size="lg" onClick={() => setPickerOpen(true)} disabled={busy !== null}><FolderOpen aria-hidden="true"/>Elegir carpetas</Button>
    <div className="welcome-sample"><Button variant="link" onClick={samples} disabled={busy !== null}>{busy === 'samples' ? <Loader2 className="animate-spin" aria-hidden="true"/> : <Database aria-hidden="true"/>}Probar con datos de ejemplo</Button></div>
    {actionError && <p role="alert" className="welcome-error">{actionError}</p>}
   </section>}
   {phase === 'done' && indexed === 0 && only === null && <section className="indexing-card">
    <header className="welcome-heading"><h1>No hemos encontrado documentos</h1><p>Normalmente ocurre porque no has compartido ninguna página en Notion. Vuelve a autorizar y elige las páginas que quieres indexar.</p></header>
    <Button size="lg" onClick={reauthorize} disabled={busy !== null}>{busy === 'reauth' ? <Loader2 className="animate-spin" aria-hidden="true"/> : <KeyRound aria-hidden="true"/>}Volver a autorizar</Button>
    <div className="welcome-sample"><Button variant="link" onClick={samples} disabled={busy !== null}>{busy === 'samples' ? <Loader2 className="animate-spin" aria-hidden="true"/> : <Database aria-hidden="true"/>}Probar con datos de ejemplo</Button></div>
    {actionError && <p role="alert" className="welcome-error">{actionError}</p>}
   </section>}
   {phase === 'error' && <section className="indexing-card">
    <header className="welcome-heading"><h1>No se ha podido completar la sincronización</h1><p>Inténtalo de nuevo. Si sigue fallando, revisa la conexión en la página de Conexiones.</p></header>
    <Button size="lg" onClick={() => void run()}><RefreshCw aria-hidden="true"/>Reintentar</Button>
   </section>}
   {calendarOnly && (phase === 'choose' || phase === 'done') && <CalendarPicker open={pickerOpen} onOpenChange={setPickerOpen} initial={calendars} onSaved={saved => { setCalendars(saved); if (saved.length) void run(); }}/>}
   {!calendarOnly && (phase === 'choose' || (phase === 'done' && driveOnly)) && <DriveFolderPicker open={pickerOpen} onOpenChange={setPickerOpen} initial={folders} onSaved={saved => { setFolders(saved); if (saved.length) void run(); }}/>}
   <footer className="welcome-footer"><Button variant="ghost" size="sm" onClick={logout} disabled={busy !== null}>{busy === 'logout' ? <Loader2 className="animate-spin" aria-hidden="true"/> : <LogOut aria-hidden="true"/>}Cerrar sesión</Button></footer>
  </div>
 </main>;
}
