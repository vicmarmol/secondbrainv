import { describe, expect, it } from 'vitest';
import { MAX_VTT_BYTES, isVtt, transcriptMeta, vttText, zoomSessionDate } from './vtt';
import { driveKind, tooLarge } from './drive-sync';

const cue = (n: number, start: string, text: string) => `${n}\n${start} --> ${start}\n${text}\n`;

describe('transcripciones .vtt', () => {
 it('se detectan por la extensión, sea cual sea el tipo MIME, con un límite de 5 MB', () => {
  expect(isVtt('GMT20261009-150347_Recording.cc.vtt')).toBe(true);
  expect(isVtt('Acta.VTT')).toBe(true);
  expect(isVtt('vtt.pdf')).toBe(false);
  for (const mime of ['text/vtt', 'text/plain', 'application/octet-stream', '']) expect(driveKind(mime, 'sesion.vtt')).toBe('transcripcion');
  expect(driveKind('text/plain', 'notas.txt')).toBeNull();
  expect(tooLarge('transcripcion', MAX_VTT_BYTES)).toBe(false);
  expect(tooLarge('transcripcion', MAX_VTT_BYTES + 1)).toBe(true);
  expect(MAX_VTT_BYTES).toBe(5 * 1024 * 1024);
 });
 it('quita cabecera, bloques NOTE, números de cue y marcas de tiempo', () => {
  const raw = `\uFEFFWEBVTT - Zoom\r\nKind: captions\r\n\r\nNOTE\r\nesto es un comentario\r\nde dos líneas\r\n\r\n${cue(1, '00:00:01.000', 'Ramón: Hola.')}\r\nNOTE otro comentario\r\n\r\n${cue(2, '00:00:04.000', 'Ana: Buenas tardes.')}`;
  expect(vttText(raw)).toBe('Ramón: Hola.\n\nAna: Buenas tardes.');
 });
 it('conserva quién habla (<v Nombre> o "Nombre:") y une las líneas seguidas de la misma persona', () => {
  const raw = ['WEBVTT', cue(1, '00:00:01.000', 'Ramón Pérez: Hola a todos.'), cue(2, '00:00:03.000', 'Ramón Pérez: Hoy vemos evals.'), cue(3, '00:00:05.000', '<v Ana García>¿Qué es <i>un eval</i>?</v>'), cue(4, '00:00:07.000', 'y cómo se mide'), cue(5, '00:00:09.000', 'Ramón Pérez: La idea es esta: medir.\nSon las 10:30 ya.')].join('\n');
  expect(vttText(raw)).toBe('Ramón Pérez: Hola a todos. Hoy vemos evals.\n\nAna García: ¿Qué es un eval? y cómo se mide\n\nRamón Pérez: La idea es esta: medir. Son las 10:30 ya.');
 });
 it('en una transcripción sin nombres, una frase con dos puntos no se toma por una persona', () => {
  const raw = ['WEBVTT', cue(1, '00:00:01.000', 'Vamos a ver el ejemplo.'), cue(2, '00:00:03.000', 'Luego dice: hola, qué tal'), cue(3, '00:00:05.000', 'y seguimos con esto.'), cue(4, '00:00:07.000', 'Otra cosa más.')].join('\n');
  expect(vttText(raw)).toBe('Vamos a ver el ejemplo. Luego dice: hola, qué tal y seguimos con esto. Otra cosa más.');
 });
 it('deja una marca de tiempo entre corchetes cada 5 minutos aproximadamente', () => {
  const raw = ['WEBVTT', cue(1, '00:00:10.000', 'Ramón: Uno.'), cue(2, '00:04:59.000', 'Ramón: Dos.'), cue(3, '00:05:02.500', 'Ramón: Tres.'), cue(4, '00:06:00.000', 'Ana: Cuatro.'), cue(5, '00:15:00.000', 'Ana: Cinco.'), cue(6, '01:00:01.000', 'Ana: Seis.')].join('\n');
  expect(vttText(raw)).toBe('Ramón: Uno. Dos.\n\n[00:05:02]\nRamón: Tres.\n\nAna: Cuatro.\n\n[00:15:00]\nAna: Cinco.\n\n[01:00:01]\nAna: Seis.');
 });
 it('una intervención muy larga sigue en otro párrafo con el nombre, para no cortar a mitad de frase', () => {
  const raw = ['WEBVTT', ...Array.from({ length: 40 }, (_, i) => cue(i + 1, `00:00:${String(i).padStart(2, '0')}.000`, `Ramón: ${'palabra '.repeat(12)}fin.`))].join('\n');
  const paragraphs = vttText(raw).split('\n\n');
  expect(paragraphs.length).toBeGreaterThan(1);
  for (const paragraph of paragraphs) { expect(paragraph.startsWith('Ramón: ')).toBe(true); expect(paragraph.endsWith('fin.')).toBe(true); expect(paragraph.length).toBeLessThan(2000); }
 });
 it('el nombre de Zoom da título y fecha de la sesión en hora de España', () => {
  expect(transcriptMeta('GMT20261009-150347_Recording.cc.vtt', 'Módulo 1 · Fundamentos de IA', '2026-11-01T10:00:00.000Z')).toEqual({ title: 'Transcripción · Módulo 1 · Fundamentos de IA · 9 oct 2026, 17:03', date: '2026-10-09T15:03:47.000Z' });
  // Winter time (GMT+1) and a session that falls on the next day in Spain.
  expect(transcriptMeta('GMT20261215-233000_Recording.transcript.vtt', 'Curso', 'x').title).toBe('Transcripción · Curso · 16 dic 2026, 00:30');
  expect(zoomSessionDate('GMT20261340-150347_Recording.vtt')).toBeNull();
 });
 it('otro nombre usa el nombre del archivo sin extensión y la fecha de modificación', () => {
  expect(transcriptMeta('Reunión de equipo.vtt', 'Actas', '2026-11-01T10:00:00.000Z')).toEqual({ title: 'Reunión de equipo', date: '2026-11-01T10:00:00.000Z' });
 });
});
