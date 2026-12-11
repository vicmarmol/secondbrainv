import { describe, expect, it } from 'vitest';
import { NO_RULE_CHANGE, clarifyQuestion, requestsOf, alertHintLine, alertNotes, alertText, alertVisual, changeText, draftExpired, draftHours, draftLabel, draftTitle, eventsDraft, headline, introIsFaithful, lastSaid, onlyHere, overlapsAny, proposalsOf, replyHelp, replyStep, templateIntro, threadWeeks, unplacedNote, weekLabel, weekQuestionMetric, type AlertState } from './alert-chat';
import { actionText, readAction, type ChatAction } from './chat-action';
import { visualFootnote } from './chat-visual';
import { durationText } from './event-draft';
import { ruleSummary, stepsAlert, trainingAlert, type AlertResult, type RuleInput } from './alerts';
import { DEFAULT_GOAL_SETTINGS, firstGap, requestedSessions, weeklyTraining } from './goals';

// Friday 11 December 2026, 12:00 in Spain; one session done on Monday, three by now the week before.
const NOW = new Date('2026-12-11T11:00:00Z');
const DONE = ['2026-12-07T18:00:00Z', '2026-11-30T18:00:00Z', '2026-12-01T18:00:00Z', '2026-12-03T18:00:00Z'];
const SYNCED = { calendar: null, garmin: '2026-12-11T08:00:00Z' };
const week = (target: number, avoid = {}, done = DONE) => trainingAlert('6 entrenos por semana', weeklyTraining({ ...DEFAULT_GOAL_SETTINGS, target }, done, [], NOW, SYNCED, avoid));
const state = (result: AlertResult, extra: Partial<AlertState> = {}): AlertState => ({ result, week: '2026-12-07', weekTarget: null, skipDays: [], blocked: [], pending: null, pendingTarget: null, ...extra });
const STEPS = stepsAlert('70.000 pasos por semana', { target: 70_000, reminderDays: [1], reminderTime: '08:00' }, [{ day: '2026-12-07', steps: 8000 }, { day: '2026-12-08', steps: 6000 }], NOW, null);
const WALK = { start: '2026-12-11T17:00:00.000Z', end: '2026-12-11T17:45:00.000Z' };
const reply = (intent: 'anadir' | 'cambiar' | 'objetivo' | 'regla' | 'aclarar' | 'si' | 'no' | 'otra', extra = {}) => ({ intent, days: [], slots: [], target: 0, rule: NO_RULE_CHANGE, count: 0, asked: [], ...extra });
const RULE: RuleInput = { metric: 'entrenos', settings: DEFAULT_GOAL_SETTINGS };

describe('mensaje de una comprobación', () => {
 it('por detrás en entrenos: titular calculado, sin «es viernes», y los huecos van en el borrador, no en el texto', () => {
  const behind = week(6);
  expect(behind.onPace).toBe(false);
  expect(headline(behind)).toBe('Vas por detrás, 1 de 6');
  // Friday, target 3, 1 done: behind, with gaps for the 2 still missing.
  const three = week(3);
  expect(three.onPace).toBe(false); expect(headline(three)).toBe('Vas por detrás, 1 de 3'); expect(proposalsOf(three).length).toBe(2);
  expect(week(3, {}, [...DONE, '2026-12-08T18:00:00Z']).onPace).toBe(true);
  const text = alertText(templateIntro(behind), behind);
  expect(text.startsWith('**Vas por detrás, 1 de 6**\n\n')).toBe(true);
  expect(text).toContain('Llevas 1 de 6 entrenos');
  expect(text).not.toMatch(/viernes|[?¿]/);
  expect(draftLabel(behind)).toBe('Te he buscado 5 huecos');
  const fewer = week(6, { skipDays: ['2026-12-11'] });
  expect(draftLabel(fewer)).toBe('Te he buscado 4 huecos');
  expect(unplacedNote(fewer)).toBe('1 entreno no cabe');
  expect(eventsDraft('entrenos', proposalsOf(fewer), [{ id: 'c', label: 'Personal' }])).toMatchObject({ status: 'pending', draft: { title: 'Entreno · Second Brain', calendarId: 'c', events: [{ date: '2026-12-12', start: '08:00', end: '09:00' }, {}, {}, {}] } });
 });
 it('a ritmo: solo titular y frase, sin notas ni borrador', () => {
  const fine = week(1);
  expect(fine.onPace).toBe(true);
  expect(headline(fine)).toBe('Objetivo cumplido, 1 de 1');
  expect(headline(week(6, {}, [...DONE, '2026-12-08T18:00:00Z', '2026-12-09T18:00:00Z', '2026-12-10T18:00:00Z']))).toBe('Vas a ritmo, 4 de 6');
  expect(alertNotes(fine)).toBe('');
  expect(proposalsOf(fine)).toEqual([]);
 });
 it('por detrás en pasos: titular, media diaria y el paseo en el borrador', () => {
  expect(headline(STEPS)).toBe('Vas por detrás, 14.000 de 70.000');
  expect(alertNotes(STEPS)).toBe('Te faltan 56.000 pasos: unos 18.700 al día hasta el domingo.');
  const walk = { ...STEPS, walk: WALK };
  expect(draftLabel(walk)).toBe('Te he buscado un hueco para un paseo de 45 min');
  expect(eventsDraft('pasos', proposalsOf(walk), [])).toMatchObject({ draft: { title: 'Paseo · Second Brain', events: [{ date: '2026-12-11', start: '18:00', end: '18:45' }] } });
 });
 it('si Garmin no se pudo sincronizar, el pie dice desde cuándo son los datos', () => {
  const stale = alertVisual({ ...week(6), garminStale: true });
  expect(visualFootnote(stale)).toContain('No se ha podido sincronizar Garmin ahora: los datos son del 11 dic 2026, 09:00.');
  expect(visualFootnote(alertVisual(week(6)))).toContain('Última sincronización con Garmin: 11 dic 2026, 09:00.');
 });
 it('la ayuda bajo el cuadro de respuesta depende del tipo de regla', () => {
  expect(replyHelp('entrenos')).toBe('Puedes añadir los entrenos a tu calendario, cambiar huecos o ajustar el objetivo de esta semana. Nada se crea sin que lo confirmes.');
  expect(replyHelp('pasos')).toBe('Puedes bloquear un paseo en tu calendario o ajustar el objetivo de esta semana. Nada se crea sin que lo confirmes.');
 });
});

describe('paseo de una regla de pasos', () => {
 const busy = (start: string, end: string) => ({ id: 'e', title: 'Reunión', text: '', url: null, calendars: ['c'], details: { start, end, allDay: false, calendar: 'c', location: null, attendees: [], busy: true } }) as never;
 it('es el primer hueco libre de 45 min dentro de las franjas, hoy o mañana', () => {
  expect(firstGap(DEFAULT_GOAL_SETTINGS, [], NOW, 45)).toEqual({ start: '2026-12-11T17:00:00.000Z', end: '2026-12-11T17:45:00.000Z' });
  // Friday evening taken until 21:30: no 45 minutes left before 22:00, so Saturday morning.
  expect(firstGap(DEFAULT_GOAL_SETTINGS, [busy('2026-12-11T16:00:00Z', '2026-12-11T20:30:00Z')], NOW, 45)).toEqual({ start: '2026-12-12T07:00:00.000Z', end: '2026-12-12T07:45:00.000Z' });
 });
 it('no propone nada si no hay hueco hoy ni mañana, ni en un día descartado', () => {
  expect(firstGap(DEFAULT_GOAL_SETTINGS, [], NOW, 45, { skipDays: ['2026-12-11', '2026-12-12'] })).toBeNull();
 });
 it('«sí» con el borrador esperando pide el borrador; sin paseo propuesto no hay nada que añadir', () => {
  expect(replyStep(state({ ...STEPS, walk: WALK }, { pending: 'calendar' }), reply('si'), '2026-12-07')).toEqual({ kind: 'drafts' });
  expect(replyStep(state(STEPS), reply('anadir'), '2026-12-07')).toMatchObject({ kind: 'text' });
  expect(replyStep(state(STEPS), reply('otra'), '2026-12-07')).toEqual({ kind: 'text', text: onlyHere('pasos') });
 });
});

describe('borrador único con varios eventos', () => {
 const draft = (events: { date: string; start: string; end: string }[]): ChatAction => ({ type: 'event', status: 'pending', draft: { title: draftTitle('entrenos'), date: events[0]!.date, endDate: events[0]!.date, allDay: false, start: events[0]!.start, end: events[0]!.end, endProposed: false, timeMissing: false, part: null, location: null, description: null, people: [], calendars: [{ id: 'c', label: 'Personal' }], calendarId: 'c', events } });
 const three = draft([{ date: '2026-12-11', start: '18:00', end: '19:00' }, { date: '2026-12-12', start: '08:00', end: '09:00' }, { date: '2026-12-13', start: '08:00', end: '09:00' }]);
 it('lista cada evento con día, hora y duración, y se guarda como un solo borrador', () => {
  expect(draftTitle('entrenos')).toBe('Entreno · Second Brain');
  expect(draftTitle('pasos')).toBe('Paseo · Second Brain');
  expect(actionText(three)).toBe('Borrador de 3 eventos: «Entreno · Second Brain» · viernes, 11 de diciembre · 18:00–19:00 · 1 h; sábado, 12 de diciembre · 08:00–09:00 · 1 h; domingo, 13 de diciembre · 08:00–09:00 · 1 h. Pendiente de confirmar.');
  expect(readAction({ action: three })).toEqual(three);
  expect(durationText('18:00', '18:45')).toBe('45 min');
  expect(durationText('18:00', '19:30')).toBe('1 h 30 min');
 });
 it('un borrador de un solo evento del chat sigue igual', () => {
  const { events: _events, ...single } = three.draft as typeof three.draft & { events?: unknown };
  expect(actionText({ ...three, draft: single } as ChatAction)).toBe('Borrador de evento: «Entreno · Second Brain» · viernes, 11 de diciembre de 2026 · 18:00–19:00. Pendiente de confirmar.');
 });
 it('al crearse dice cuáles se han creado y cuáles no', () => {
  const done = { ...three, status: 'done', result: { url: 'https://calendar.google.com/x', calendar: 'Personal', title: 'Entreno · Second Brain', when: 'a', guests: [], indexed: true, created: ['viernes · 18:00–19:00 · 1 h', 'sábado · 08:00–09:00 · 1 h'], missed: ['domingo · 08:00–09:00 · 1 h'] } } as ChatAction;
  expect(actionText(done)).toBe('2 eventos creados en Personal: «Entreno · Second Brain» · viernes · 18:00–19:00 · 1 h; sábado · 08:00–09:00 · 1 h. No se ha podido crear: domingo · 08:00–09:00 · 1 h. Ya aparece en tu Biblioteca y en el chat.');
 });
});

describe('línea de cada conversación en Recibidos', () => {
 it('es lo último que escribió Second Brain: nunca un borrador ni la respuesta del usuario', () => {
  expect(lastSaid([
   { role: 'assistant', content: '**Vas 2 entrenos por detrás**\n\nLlevas 1 de 6 entrenos.' },
   { role: 'user', content: 'sí, añádelos' },
   { role: 'assistant', content: 'Aquí tienes **el borrador** con los 3 entrenos.' },
   { role: 'assistant', content: 'Borrador de 3 eventos: … Pendiente de confirmar.', action: {} },
  ])).toBe('Aquí tienes el borrador con los 3 entrenos.');
 });
});

describe('texto redactado por la IA', () => {
 const behind = week(6);
 it('se acepta si solo usa las cifras calculadas', () => {
  expect(introIsFaithful('Llevas 1 de 6 entrenos y la semana pasada a estas alturas ibas por 3. ¡Ánimo, que aún hay margen!', behind)).toBe(true);
 });
 it('se descarta si inventa o cambia una cifra, en dígitos o en palabras', () => {
  expect(introIsFaithful('Llevas 4 de 6 entrenos, vas un poco por detrás pero bien.', behind)).toBe(false);
  expect(introIsFaithful('Llevas 1 de 6 entrenos: te quedan cuatro por hacer esta semana.', behind)).toBe(false);
  expect(introIsFaithful('Llevas 1 de 6 entrenos, un 17% del objetivo de la semana.', behind)).toBe(false);
 });
 it('se descarta si contradice el estado calculado', () => {
  expect(introIsFaithful('Llevas 1 de 6 entrenos. Sigue así, vas bien encaminado.', behind)).toBe(false);
  expect(introIsFaithful('Llevas 1 de 6 entrenos y vas a ritmo esta semana.', behind)).toBe(false);
  const fine = week(1);
  expect(introIsFaithful('Llevas 1 de 1 entrenos, pero toca recuperar terreno estos días.', fine)).toBe(false);
  expect(introIsFaithful('Llevas 1 de 1 entrenos; vas 2 por detrás de la semana pasada a estas alturas, pero el objetivo está hecho.', fine)).toBe(true);
 });
 it('se descarta si hace preguntas o empieza diciendo qué día es', () => {
  expect(introIsFaithful('Llevas 1 de 6 entrenos. ¿Te animas a salir hoy un rato?', behind)).toBe(false);
  expect(introIsFaithful('Hoy es viernes y llevas 1 de 6 entrenos, toca apretar un poco.', behind)).toBe(false);
  expect(introIsFaithful('Es viernes y llevas 1 de 6 entrenos, toca apretar un poco.', behind)).toBe(false);
 });
});

describe('gráfico del aviso', () => {
 it('es una línea con esta semana hasta hoy, la semana pasada y el ritmo del objetivo', () => {
  const visual = alertVisual(week(6));
  expect(visual.kind).toBe('line');
  expect(visual.series?.map(line => line.name)).toEqual(['Esta semana', 'Semana pasada', 'Ritmo del objetivo']);
  expect(visual.series?.[0]?.values).toEqual([1, 1, 1, 1, 1, null, null]);
  expect(visual.series?.[1]?.values).toEqual([1, 2, 2, 3, 3, 3, 3]);
  expect(visual.series?.[2]).toMatchObject({ dashed: true, values: [0.9, 1.7, 2.6, 3.4, 4.3, 5.1, 6] });
  expect(visual.period).toBe('semana del 7 de diciembre al 13 de diciembre');
  expect(visual.today).toBe('V');
 });
});

describe('respuestas en la conversación de un aviso', () => {
 const behind = week(6);
 it('«sí» con el borrador esperando pide el borrador; nada más', () => {
  expect(replyStep(state(behind, { pending: 'calendar' }), reply('si'), '2026-12-07')).toEqual({ kind: 'drafts' });
  expect(replyStep(state(behind), reply('si'), '2026-12-07')).toEqual({ kind: 'text', text: onlyHere('entrenos') });
 });
 it('«el viernes no puedo» descarta ese día y los huecos se recalculan con las mismas reglas', () => {
  const step = replyStep(state(behind), reply('cambiar', { days: [4] }), '2026-12-07');
  expect(step).toMatchObject({ kind: 'change', skipDays: ['2026-12-11'], note: 'Entendido, sin el viernes.' });
  const again = week(6, { skipDays: ['2026-12-11'] });
  expect(again.proposals.some(item => item.start.startsWith('2026-12-11'))).toBe(false);
  expect(again.proposals.length).toBe(4);
  expect(again.unplaced).toBe(1);
 });
 it('una hora descartada no se vuelve a proponer', () => {
  const first = behind.proposals[0]!;
  const again = week(6, { blocked: [{ start: first.start, end: first.end }] });
  expect(again.proposals.some(item => item.start < first.end && item.end > first.start)).toBe(false);
 });
 it('el objetivo de la semana se cambia solo tras confirmarlo', () => {
  expect(replyStep(state(behind), reply('objetivo', { target: 4 }), '2026-12-07')).toEqual({ kind: 'askTarget', target: 4 });
  expect(replyStep(state(behind, { pending: 'target', pendingTarget: 4 }), reply('si'), '2026-12-07')).toEqual({ kind: 'setTarget', target: 4 });
  expect(replyStep(state(behind, { pending: 'target', pendingTarget: 4 }), reply('no'), '2026-12-07')).toMatchObject({ kind: 'text' });
  expect(replyStep(state(behind), reply('objetivo', { target: 40 }), '2026-12-07')).toMatchObject({ kind: 'text' });
 });
 it('cualquier otra cosa se manda al chat', () => {
  expect(replyStep(state(behind, { pending: 'calendar' }), reply('otra'), '2026-12-07')).toEqual({ kind: 'text', text: onlyHere('entrenos') });
 });
 it('un aviso de una semana anterior no cambia nada', () => {
  expect(replyStep(state(behind, { pending: 'calendar' }), reply('si'), '2026-12-14')).toMatchObject({ kind: 'text' });
 });
});

describe('línea de Avisos bajo una respuesta del chat', () => {
 it('solo en preguntas sobre entrenos o pasos de esta semana', () => {
  expect(weekQuestionMetric('¿Cómo voy con mis entrenos?')).toBe('entrenos');
  expect(weekQuestionMetric('¿Cuántos entrenos llevo esta semana?')).toBe('entrenos');
  expect(weekQuestionMetric('¿cuántos pasos llevo esta semana?')).toBe('pasos');
  expect(weekQuestionMetric('¿Cuántos pasos di ayer?')).toBeNull();
  expect(weekQuestionMetric('¿Cuántos entrenos hice el mes pasado?')).toBeNull();
  expect(weekQuestionMetric('¿Cuántos km en bici llevo esta semana?')).toBeNull();
  expect(weekQuestionMetric('¿Cuánto dormí esta semana?')).toBeNull();
 });
 it('enlaza a la conversación del aviso si lo hay, o a crear uno si no', () => {
  expect(alertHintLine('abc', true)).toBe('[Tienes un aviso para este objetivo](/avisos?aviso=abc)');
  expect(alertHintLine(null, false)).toBe('¿Quieres que te avise de cómo vas? [Crea un aviso en Avisos](/avisos?nuevo=1)');
 });
});

describe('hours already in a pending draft', () => {
 const base = { title: 'Entreno · Second Brain', date: '2026-12-11', endDate: '2026-12-11', allDay: false, start: '21:00', end: '22:00', endProposed: false, timeMissing: false, part: null, location: null, description: null, people: [], calendars: [], calendarId: null };
 const sessions: ChatAction = { type: 'event', status: 'pending', draft: { ...base, events: [{ date: '2026-12-11', start: '21:00', end: '22:00' }, { date: '2026-12-12', start: '08:00', end: '09:00' }, { date: '2026-12-14', start: '18:00', end: '19:00' }] } };
 const WEEK = '2026-12-07';
 it('counts the hours of a draft waiting to be confirmed, this week only', () => {
  expect(draftHours([sessions, null], WEEK)).toEqual([{ start: '2026-12-11T20:00:00.000Z', end: '2026-12-11T21:00:00.000Z' }, { start: '2026-12-12T07:00:00.000Z', end: '2026-12-12T08:00:00.000Z' }]);
  expect(draftHours([{ ...sessions, status: 'discarded' }, { ...sessions, status: 'done' }], WEEK)).toEqual([]);
 });
 it('a walk is not proposed over drafted sessions, and a session is not proposed over a drafted walk', () => {
  expect(firstGap(DEFAULT_GOAL_SETTINGS, [], NOW, 45)).toEqual({ start: '2026-12-11T17:00:00.000Z', end: '2026-12-11T17:45:00.000Z' });
  const early: ChatAction = { type: 'event', status: 'pending', draft: { ...base, events: [{ date: '2026-12-11', start: '18:00', end: '19:00' }] } };
  expect(firstGap(DEFAULT_GOAL_SETTINGS, [], NOW, 45, { blocked: draftHours([early], WEEK) })).toEqual({ start: '2026-12-11T18:00:00.000Z', end: '2026-12-11T18:45:00.000Z' });
  const walk: ChatAction = { type: 'event', status: 'pending', draft: { ...base, title: 'Paseo · Second Brain', start: '18:00', end: '18:45' } };
  const taken = draftHours([walk], WEEK);
  const plan = weeklyTraining(DEFAULT_GOAL_SETTINGS, DONE, [], NOW, SYNCED, { blocked: taken });
  expect(plan.proposals.length).toBeGreaterThan(0);
  expect(plan.proposals.some(item => overlapsAny(item, taken))).toBe(false);
  expect(weeklyTraining(DEFAULT_GOAL_SETTINGS, DONE, [], NOW, SYNCED).proposals.some(item => overlapsAny(item, taken))).toBe(true);
 });
});

describe('un solo borrador activo por aviso', () => {
 const behind = week(6);
 const sunday = behind.proposals.find(item => item.start.startsWith('2026-12-13'))!;
 it('«el domingo a las 8 no puedo» sustituye el borrador y el mensaje dice qué ha cambiado', () => {
  const step = replyStep(state(behind, { pending: 'calendar' }), reply('cambiar', { slots: [behind.proposals.indexOf(sunday)] }), '2026-12-07', RULE);
  expect(step).toMatchObject({ kind: 'change', blocked: [{ start: sunday.start, end: sunday.end }] });
  const again = week(6, { blocked: [{ start: sunday.start, end: sunday.end }] });
  expect(changeText(proposalsOf(behind), proposalsOf(again))).toMatch(/^Cambiado: domingo a las \d+:\d\d/);
  expect(changeText(proposalsOf(behind), proposalsOf(behind))).toBe('Los huecos siguen igual.');
  expect(changeText(proposalsOf(behind), [])).toBe('No he encontrado otro hueco libre dentro de tus franjas.');
 });
 it('un borrador sin confirmar caduca cuando su semana ha terminado', () => {
  const draft = eventsDraft('entrenos', proposalsOf(behind), [])!;
  expect(draftExpired(draft, '2026-12-07')).toBe(false);
  expect(draftExpired(draft, '2026-12-14')).toBe(true);
  expect(actionText({ ...draft, status: 'replaced' })).toContain('sustituido');
  expect(actionText({ ...draft, status: 'expired' })).toContain('caducado');
  expect(draftHours([{ ...draft, status: 'replaced' }, { ...draft, status: 'expired' }], '2026-12-07')).toEqual([]);
 });
});

describe('cambiar el aviso desde su conversación', () => {
 const behind = week(6);
 it('«cámbialo a 5 entrenos» propone la tarjeta con el cambio, sin guardar nada', () => {
  expect(replyStep(state(behind), reply('regla', { rule: { ...NO_RULE_CHANGE, target: 5 } }), '2026-12-07', RULE)).toEqual({ kind: 'rule', rule: { metric: 'entrenos', settings: { ...DEFAULT_GOAL_SETTINGS, target: 5 } } });
  expect(replyStep(state(behind), reply('regla', { rule: { ...NO_RULE_CHANGE, days: [0, 3], time: '07:00', weekdaysFrom: '07:00', weekdaysTo: '09:00' } }), '2026-12-14', RULE)).toEqual({ kind: 'rule', rule: { metric: 'entrenos', settings: { ...DEFAULT_GOAL_SETTINGS, reminderDays: [0, 3], reminderTime: '07:00', weekdays: { from: '07:00', to: '09:00' } } } });
 });
 it('no propone un aviso imposible ni uno igual al que ya hay', () => {
  expect(replyStep(state(behind), reply('regla', { rule: { ...NO_RULE_CHANGE, target: 40 } }), '2026-12-07', RULE)).toMatchObject({ kind: 'text' });
  expect(replyStep(state(behind), reply('regla', { rule: { ...NO_RULE_CHANGE, target: 6 } }), '2026-12-07', RULE)).toMatchObject({ kind: 'text' });
 });
 it('el resumen de la cabecera dice días, hora y franjas', () => {
  expect(ruleSummary(RULE)).toBe('mar, jue y sáb 8:00 · L–V 18–22 · S–D 8–15');
  expect(ruleSummary({ metric: 'pasos', settings: { target: 70_000, reminderDays: [0, 1, 2, 3, 4, 5, 6], reminderTime: '19:30' } })).toBe('cada día 19:30');
 });
});

describe('semanas de la conversación', () => {
 it('separa por semanas; las anteriores llevan su resultado para plegarse en una línea', () => {
  const old = { ...state({ ...week(6), done: 5 }), week: '2026-11-30' };
  const weeks = threadWeeks([{ createdAt: '2026-12-01T08:00:00Z' }, { createdAt: '2026-12-05T08:00:00Z', alert: old }, { createdAt: '2026-12-11T08:00:00Z', alert: state(week(6)) }, {}], '2026-12-07');
  expect(weeks.map(item => [item.week, item.current, item.result, item.messages.length])).toEqual([['2026-11-30', false, '5 de 6', 2], ['2026-12-07', true, '1 de 6', 2]]);
  expect(weekLabel('2026-11-30')).toBe('Semana del 30 nov');
 });
});

describe('pedir entrenos sin propuesta previa', () => {
 const fine = state(week(1));
 const TODAY = '2026-12-11';
 it('«añádeme 2 entrenos» pide dos huecos sin día; «uno mañana y otro el domingo» y «mañana y pasado», esos días', () => {
  expect(replyStep(fine, reply('anadir', { count: 2 }), '2026-12-07', RULE, TODAY)).toEqual({ kind: 'request', requests: [{ date: null, time: null }, { date: null, time: null }] });
  expect(replyStep(fine, reply('anadir', { count: 2, asked: [{ offset: 1, weekday: -1, time: '' }, { offset: -1, weekday: 6, time: '' }] }), '2026-12-07', RULE, TODAY)).toEqual({ kind: 'request', requests: [{ date: '2026-12-12', time: null }, { date: '2026-12-13', time: null }] });
  expect(requestsOf({ count: 0, asked: [{ offset: 1, weekday: -1, time: '' }, { offset: 2, weekday: -1, time: '10:00' }] }, TODAY)).toEqual([{ date: '2026-12-12', time: null }, { date: '2026-12-13', time: '10:00' }]);
  // A weekday already gone this week is the next one.
  expect(requestsOf({ count: 1, asked: [{ offset: -1, weekday: 0, time: '' }] }, TODAY)).toEqual([{ date: '2026-12-14', time: null }]);
 });
 it('sin día usa los primeros huecos libres; con día, el primer hueco de ese día dentro de las franjas', () => {
  expect(requestedSessions(DEFAULT_GOAL_SETTINGS, [], [], NOW, [{ date: null, time: null }, { date: null, time: null }], 60).placed.map(item => item.start)).toEqual(['2026-12-11T17:00:00.000Z', '2026-12-12T07:00:00.000Z']);
  expect(requestedSessions(DEFAULT_GOAL_SETTINGS, [], [], NOW, [{ date: '2026-12-12', time: null }, { date: '2026-12-13', time: '10:00' }], 60)).toMatchObject({ placed: [{ start: '2026-12-12T07:00:00.000Z' }, { start: '2026-12-13T09:00:00.000Z' }], notes: [], unplaced: 0 });
 });
 it('si un día no tiene hueco lo dice y propone el más cercano; dos el mismo día van separados 2 horas', () => {
  const full = requestedSessions(DEFAULT_GOAL_SETTINGS, [], [], NOW, [{ date: '2026-12-12', time: null }], 60, { skipDays: ['2026-12-12'] });
  expect(full.placed.map(item => item.day)).toEqual(['2026-12-13']);
  expect(full.notes[0]).toContain('El sábado no tiene hueco libre');
  expect(requestedSessions(DEFAULT_GOAL_SETTINGS, [], [], NOW, [{ date: '2026-12-12', time: null }, { date: '2026-12-12', time: null }], 60).placed.map(item => item.start)).toEqual(['2026-12-12T07:00:00.000Z', '2026-12-12T10:00:00.000Z']);
 });
 it('lo que tiene que ver con el aviso pero no se entiende recibe una pregunta concreta, no «Aquí solo puedo…»', () => {
  expect(replyStep(fine, reply('aclarar'), '2026-12-07', RULE, TODAY)).toEqual({ kind: 'text', text: clarifyQuestion('entrenos') });
  expect(clarifyQuestion('entrenos')).toContain('¿Qué días te vienen bien');
 });
});
