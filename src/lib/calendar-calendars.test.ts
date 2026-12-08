import { describe, expect, it } from 'vitest';
import { READ_ONLY_NOTE, calendarCountLabel, defaultCalendarIds, toCalendarItems } from './calendar-calendars';

const raw = [
 { id: 'es.spain#holiday@group.v.calendar.google.com', summary: 'Festivos en España', backgroundColor: '#0b8043', accessRole: 'reader' },
 { id: 'addressbook#contacts@group.v.calendar.google.com', summary: 'Cumpleaños', backgroundColor: '#33b679', accessRole: 'reader' },
 { id: 'equipo@group.calendar.google.com', summary: 'Equipo', backgroundColor: '#d50000', accessRole: 'reader' },
 { id: 'ana@example.com', summary: 'ana@example.com', accessRole: 'freeBusyReader' },
 { id: 'yo@example.com', summary: 'yo@example.com', summaryOverride: 'Personal', backgroundColor: '#039be5', accessRole: 'owner', primary: true },
 { id: 'clases@group.calendar.google.com', summary: 'Clases', backgroundColor: 'rojo', accessRole: 'writer' },
 { id: 'borrado@group.calendar.google.com', summary: 'Borrado', accessRole: 'owner', deleted: true },
];

describe('Selector de calendarios', () => {
 const items = toCalendarItems(raw);
 it('lista nombre y color de Google, con el principal primero y los generados al final', () => {
  expect(items.map(item => item.name)).toEqual(['Personal', 'Clases', 'ana@example.com', 'Equipo', 'Cumpleaños', 'Festivos en España']);
  expect(items[0]).toMatchObject({ id: 'yo@example.com', color: '#039be5', readOnly: false, special: false });
  expect(items.find(item => item.name === 'Clases')?.color).toBeNull();
 });
 it('marca como solo lectura los compartidos sin permiso de escritura', () => {
  expect(items.filter(item => item.readOnly).map(item => item.name)).toEqual(['ana@example.com', 'Equipo', 'Cumpleaños', 'Festivos en España']);
  expect(READ_ONLY_NOTE).toBe('Se puede leer, pero no crear eventos en él.');
 });
 it('incluye festivos y cumpleaños, pero sin marcar por defecto', () => {
  expect(items.some(item => item.name === 'Festivos en España' && item.special)).toBe(true);
  expect(items.some(item => item.name === 'Cumpleaños' && item.special)).toBe(true);
  expect(defaultCalendarIds(items)).toEqual(['yo@example.com', 'clases@group.calendar.google.com', 'equipo@group.calendar.google.com']);
 });
 it('cuenta los calendarios como la tarjeta de Drive cuenta carpetas', () => {
  expect(calendarCountLabel(1)).toBe('1 calendario seleccionado');
  expect(calendarCountLabel(3)).toBe('3 calendarios seleccionados');
 });
});
