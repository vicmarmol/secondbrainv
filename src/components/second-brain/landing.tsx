import { useEffect, useRef, useState } from 'react';
import { HiloLogo } from './hilo-logo';
import { Link } from '@tanstack/react-router';
import { ArrowRight, ArrowUp, Check, Clock, Link2, LockKeyhole, ShieldCheck, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SourceLogo } from './source-logo';

function AccessButton({ className = '' }: { className?: string }) {
 return <Button size="lg" asChild className={className}><Link to="/registro">Solicitar acceso<ArrowRight aria-hidden="true"/></Link></Button>;
}

const exampleQuestion = '¿Tengo hueco para entrenar esta semana?';
const typingEnds = 240 + exampleQuestion.length * 40;
const questionSent = typingEnds + 300;
const answerStarts = questionSent + 1000;
const firstCitation = answerStarts + 450;
const secondCitation = firstCitation + 450;
const actionStarts = secondCitation + 450;
const cycleDuration = actionStarts + 400 + 6000;

function ChatExample() {
 const containerRef = useRef<HTMLDivElement>(null);
 const [visible, setVisible] = useState(false);
 const [reducedMotion, setReducedMotion] = useState(false);
 const [elapsed, setElapsed] = useState(0);
 useEffect(() => {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const updateMotion = () => setReducedMotion(media.matches);
  updateMotion();
  media.addEventListener('change', updateMotion);
  const observer = new IntersectionObserver(entries => {
   setVisible(entries.some(entry => entry.isIntersecting));
  }, { threshold: 0.15 });
  if (containerRef.current) observer.observe(containerRef.current);
  return () => { observer.disconnect(); media.removeEventListener('change', updateMotion); };
 }, []);
 useEffect(() => {
  setElapsed(0);
  if (!visible || reducedMotion) return;
  const started = performance.now();
  const timer = window.setInterval(() => setElapsed((performance.now() - started) % cycleDuration), 40);
  return () => window.clearInterval(timer);
 }, [visible, reducedMotion]);
 const shown = (time: number) => reducedMotion || elapsed >= time;
 const typedQuestion = !reducedMotion && elapsed < questionSent
  ? exampleQuestion.slice(0, Math.max(0, Math.floor((elapsed - 240) / 40))) : '';
 return <div ref={containerRef} className="landing-chat" aria-label="Ejemplo de conversación">
  <div className="landing-chat-content">
   <div className="landing-user-question landing-chat-reveal" data-visible={shown(questionSent)} aria-hidden={!shown(questionSent)}>{exampleQuestion}</div>
   <div className="landing-thinking" data-visible={!reducedMotion && elapsed >= questionSent && elapsed < answerStarts} aria-hidden="true"><span/><span/><span/></div>
   <p className="landing-answer landing-chat-reveal" data-visible={shown(answerStarts)} aria-hidden={!shown(answerStarts)}>Llevas <strong>3 de 6 entrenos</strong> esta semana <span className="landing-reference">[1]</span>. Tienes huecos libres el <strong>miércoles de 18:30 a 20:00</strong> y el <strong>sábado de 9:00 a 11:00</strong> <span className="landing-reference">[2]</span>.</p>
   <div className="landing-citations"><span className="landing-chat-reveal" data-visible={shown(firstCitation)} aria-hidden={!shown(firstCitation)}><SourceLogo source="garmin" size="sm"/>1 · Garmin · Actividades</span><span className="landing-chat-reveal" data-visible={shown(secondCitation)} aria-hidden={!shown(secondCitation)}><SourceLogo source="calendar" size="sm"/>2 · Google Calendar</span></div>
   <div className="landing-chat-action landing-chat-reveal" data-visible={shown(actionStarts)} aria-hidden={!shown(actionStarts)}><p>¿Bloqueo los dos huecos en tu calendario?</p><div><Button variant="outline" size="sm" type="button">Ahora no</Button><Button size="sm" type="button">Crear eventos</Button></div></div>
  </div>
  <div className="landing-chat-bottom"><span className={`landing-example-input${typedQuestion ? ' is-typing' : ''}`}><span className="landing-example-placeholder">Pregunta lo que quieras…</span><span className="landing-example-typed" aria-hidden="true">{typedQuestion}</span></span><span className="landing-send"><ArrowUp size={16} aria-hidden="true"/></span></div>
 </div>;
}

const benefits = [
 { Icon: Clock, title: 'Ahorra tiempo', text: 'Una pregunta en lugar de abrir cuatro apps y recordar dónde lo guardaste.' },
 { Icon: Link2, title: 'Cada dato con su fuente', text: 'Comprueba de dónde sale cada respuesta con un clic.' },
 { Icon: TriangleAlert, title: 'Avisa de contradicciones', text: 'Si dos fuentes no coinciden, lo ves antes de decidir.' },
];

const integrations = [
 { source: 'notion', name: 'Notion', description: 'Notas, decisiones y bases de datos' },
 { source: 'drive', name: 'Google Drive', description: 'Documentos, PDF y presentaciones' },
 { source: 'calendar', name: 'Google Calendar', description: 'Agenda, reuniones y huecos libres' },
 { source: 'garmin', name: 'Garmin Connect', description: 'Entrenos, sueño, pulso y pasos' },
];

const steps = [
 { number: '01', title: 'Conecta tus herramientas', text: 'Autoriza en un par de clics y elige qué carpetas, páginas o calendarios se indexan.' },
 { number: '02', title: 'Tira de hilo', text: 'Pregunta como hablarías. Hilo busca entre tus herramientas y te responde con sus fuentes, y un gráfico cuando hay datos que comparar.' },
 { number: '03', title: 'Actúa sin salir del chat', text: 'Guarda notas y crea eventos en tus herramientas, siempre con borrador y confirmación.' },
];

const crossSourceQuestions = [
 { sources: ['Calendar', 'Garmin'], question: '¿Tengo hueco para entrenar esta semana?', explanation: 'Compara tus entrenos con tu objetivo y te propone huecos libres en tu agenda.' },
 { sources: ['Calendar', 'Notion', 'Drive'], question: 'Prepárame la reunión de mañana', explanation: 'Junta quién viene, lo que se decidió la última vez y el documento de trabajo.' },
 { sources: ['Garmin'], question: 'Compara mis horas en bici con las del año pasado', explanation: 'Te responde con un gráfico, mes a mes, en lugar de una tabla.' },
];

export function LandingPage() {
 return <div className="landing-page">
  <header className="landing-header"><div className="landing-header-inner landing-container"><div className="landing-brand"><HiloLogo height={44} animated/></div><nav aria-label="Navegación principal"><Button variant="ghost" asChild><Link to="/login">Iniciar sesión</Link></Button><Button size="lg" asChild className="landing-header-access"><Link to="/registro">Solicitar acceso</Link></Button></nav></div></header>
  <main>
   <section className="landing-hero landing-container" aria-labelledby="landing-title">
    <div className="landing-hero-copy"><h1 id="landing-title">Tus notas, tu agenda y tus entrenos, <span>en una sola conversación</span></h1><p className="landing-subtitle">Pregunta como hablarías. Hilo tira del hilo y busca en todas tus herramientas, te responde citando de dónde sale cada dato y te avisa si dos fuentes no coinciden.</p><div className="landing-hero-access"><AccessButton className="landing-hero-cta"/><p className="landing-trial">7 días de prueba · Sin tarjeta</p></div></div>
    <ChatExample/>
   </section>
   <section className="landing-integrations" id="integraciones" aria-labelledby="landing-integrations-title"><div className="landing-container"><div className="landing-integrations-heading"><h2 id="landing-integrations-title">Conecta las herramientas que ya usas</h2><p>Tú eliges qué se indexa. Tus documentos se quedan donde están.</p></div><div className="landing-integration-grid">{integrations.map(({ source, name, description }) => <article className="landing-integration-card" key={source}><SourceLogo source={source} size="lg"/><h3>{name}</h3><p>{description}</p></article>)}</div><p className="landing-integrations-soon">Próximamente: Granola · Dropbox · Gmail</p></div></section>
   <section className="landing-questions" aria-labelledby="landing-questions-title"><div className="landing-container"><div className="landing-questions-heading"><h2 id="landing-questions-title">Preguntas que ninguna app responde sola</h2><p>El asistente de cada herramienta solo ve esa herramienta. Hilo las cruza.</p></div><div className="landing-question-grid">{crossSourceQuestions.map(({ sources, question, explanation }) => <article className="landing-question-card" key={question}><div className="landing-question-sources">{sources.map(source => <span key={source}>{source}</span>)}</div><h3>«{question}»</h3><p>{explanation}</p></article>)}</div></div></section>
   <section className="landing-benefits landing-container" aria-label="Beneficios"><div className="landing-section-heading"><h2>Lo que sabes, a una pregunta de distancia</h2></div><div className="landing-benefit-grid">{benefits.map(({ Icon, title, text }) => <article className="landing-benefit" key={title}><span className="landing-benefit-icon"><Icon size={20} aria-hidden="true"/></span><h3>{title}</h3><p>{text}</p></article>)}</div></section>
   <section className="landing-how" id="como-funciona" aria-labelledby="landing-how-title"><div className="landing-container"><div className="landing-section-heading"><h2 id="landing-how-title">Cómo funciona</h2></div><ol className="landing-steps">{steps.map(({ number, title, text }) => <li className="landing-step" key={number}><span className="landing-step-number">{number}</span><h3>{title}</h3><p>{text}</p></li>)}</ol></div></section>
   <section className="landing-close landing-container"><h2>¿No sabes dónde está la información que necesitas? Tira de&nbsp;hilo.</h2><ul className="landing-trust">{[{ Icon: ShieldCheck, text: 'Solo tú ves tus datos' }, { Icon: LockKeyhole, text: 'Credenciales cifradas' }, { Icon: Check, text: 'Tú eliges qué se indexa' }].map(({ Icon, text }, index) => <li key={text}>{index > 0 && <span className="landing-trust-separator" aria-hidden="true">·</span>}<Icon size={14} aria-hidden="true"/><span>{text}</span></li>)}</ul><AccessButton/><p>El acceso se aprueba manualmente</p></section>
  </main>
  <footer className="landing-footer landing-container"><span>© Hilo</span></footer>
 </div>;
}