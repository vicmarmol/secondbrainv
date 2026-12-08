import { describe, expect, it } from 'vitest';
import { discardEmbeddedImages, htmlPage, readable, scriptStrings } from './html-text';
import { genericTitle, htmlDocuments, htmlTitle, isAuxiliary, isHtml, MAX_HTML_BYTES, nameDate, originalName, presentationText, REVIEW_MIN_CHARS } from './html-slides';

const T1 = '2026-12-01T10:00:00.000Z', T2 = '2026-12-05T10:00:00.000Z';
const file = (id: string, name: string, modifiedTime = T1) => ({ id, name, modifiedTime, url: `https://drive.test/${id}` });
const text = (html: string) => presentationText([htmlPage(html)]);

describe('presentaciones HTML: detección', () => {
 it('.html y .htm se detectan por la extensión; límite de 25 MB y aviso por debajo de 300 caracteres', () => {
  expect(isHtml('Clase 3.HTML')).toBe(true); expect(isHtml('index.htm')).toBe(true); expect(isHtml('notas.html.txt')).toBe(false);
  expect(MAX_HTML_BYTES).toBe(25 * 1024 * 1024); expect(REVIEW_MIN_CHARS).toBe(300);
 });
 it('imágenes, CSS, JS y fuentes son auxiliares; el resto no', () => {
  for (const [name, mime] of [['foto.PNG', 'image/png'], ['estilos.css', 'text/css'], ['reveal.js', 'text/javascript'], ['fuente.woff2', 'application/octet-stream'], ['logo', 'image/svg+xml']] as const) expect(isAuxiliary(name, mime)).toBe(true);
  for (const [name, mime] of [['datos.xlsx', 'application/vnd.ms-excel'], ['index.html', 'text/html'], ['Hoja', 'application/vnd.google-apps.spreadsheet'], ['guion.pdf', 'application/pdf']] as const) expect(isAuxiliary(name, mime)).toBe(false);
 });
});

describe('presentaciones HTML: texto', () => {
 it('descarta las imágenes incrustadas en base64 antes de procesar y conserva su texto alternativo', () => {
  const payload = 'A+/='.repeat(25_000);
  const raw = `<img src="data:image/png;base64,${payload}" alt="Mapa conceptual"><p>Contenido de la diapositiva.</p>`;
  const clean = discardEmbeddedImages(raw);
  expect(clean).toBe('<img src="" alt="Mapa conceptual"><p>Contenido de la diapositiva.</p>');
  expect(clean).not.toContain(payload);
  expect(htmlPage(raw).loose).toBe('[Imagen: Mapa conceptual]\nContenido de la diapositiva.');
 });
 it('separa las diapositivas como «Slide N: título» con texto, listas, tablas, notas y texto alternativo, sin menús, botones, scripts ni estilos', () => {
  const html = `<html><head><title>Fundamentos</title><style>.a{color:red}</style></head><body>
   <nav><a href="#">Inicio</a><a href="#">Temario</a></nav>
   <div class="reveal"><div class="slides">
    <section><h1>Historia de la IA</h1><p>De Turing a hoy.</p><ul><li>1950: test de Turing</li><li>2017: transformers</li></ul><aside class="notes">Recordar el invierno de la IA.</aside></section>
    <section><h2>Algoritmos</h2><table><tr><th>Nombre</th><th>Tipo</th></tr><tr><td>BFS</td><td>No informada</td></tr></table><img src="a.png" alt="Árbol de búsqueda"><button>Siguiente</button></section>
   </div></div><script>Reveal.initialize({ hash: true });</script></body></html>`;
  const { content, slides } = text(html);
  expect(slides).toBe(2);
  expect(content).toBe('Slide 1: Historia de la IA\nDe Turing a hoy.\n- 1950: test de Turing\n- 2017: transformers\nNotas: Recordar el invierno de la IA.\n\nSlide 2: Algoritmos\nNombre | Tipo\nBFS | No informada\n[Imagen: Árbol de búsqueda]');
 });
 it('reconoce diapositivas por clase (.slide) y deja fuera lo que las rodea', () => {
  const { content, slides } = text('<body><header class="toolbar">Curso</header><div class="slide"><h2>Uno</h2><p>a</p></div><div class="slide active"><p>Dos sin título</p><p>b</p></div><a class="next">›</a></body>');
  expect(slides).toBe(2);
  expect(content).toBe('Slide 1: Uno\na\n\nSlide 2: Dos sin título\nb');
 });
 it('una diapositiva vacía conserva su número pero no aparece', () => {
  expect(text('<section><h1>A</h1></section><section><img src="x.png"></section><section><h1>C</h1></section>')).toEqual({ content: 'Slide 1: A\n\nSlide 3: C', slides: 3 });
 });
 it('saca el texto de las diapositivas guardadas en JavaScript, sin código', () => {
  const html = `<body><div id="app"></div><script>
   // datos de la clase
   const slides = [
    { title: "Introducción", bullets: ["Qué es un agente", 'Tipos de agentes'], notes: "Preguntar a la clase" },
    { title: "Evals", html: \`<p>Cómo medir <b>calidad</b></p>\`, image: "img/evals.png" },
   ];
   function render(i) { document.getElementById('app').innerHTML = slides[i].title; }
  </script></body>`;
  const { content, slides } = text(html);
  expect(slides).toBe(2);
  expect(content).toBe('Slide 1: Introducción\nQué es un agente\nTipos de agentes\nNotas: Preguntar a la clase\n\nSlide 2: Evals\nCómo medir calidad');
 });
 it('no toma por contenido el código de una librería', () => {
  const library = `!function(e){var t="querySelector";e.init=function(){document[t](".reveal .slides").classList.add("ready")};console.warn("Unable to load plugin");${'e.x=function(a,b){return a+b};'.repeat(60)}}(window);`;
  expect(text(`<body><p>Hola a todos</p><script>${library}</script></body>`).content).toBe('Hola a todos');
 });
 it('distingue texto de selectores, rutas y listas de clases', () => {
  expect(readable('Qué es un agente', null)).toBe(true);
  expect(readable('Introducción', 'title')).toBe(true);
  expect(readable('Introducción', null)).toBe(false);
  expect(readable('btn btn-primary', null)).toBe(false);
  expect(readable('img/evals.png', 'image')).toBe(false);
  expect(readable('use strict', null)).toBe(false);
  expect(scriptStrings('var a = {"k": "uno dos", b: [\'tres\']}; // "no"')).toEqual([{ key: 'k', value: 'uno dos' }, { key: 'b', value: 'tres' }]);
 });
 it('una etiqueta pegada a su valor no se junta en una palabra; el formato dentro de una palabra sí', () => {
  expect(text('<p><span class="k">Slides</span><span>Día 1</span> y <b>pa</b>labra</p>').content).toBe('Slides Día 1 y palabra');
 });
 it('un HTML sin diapositivas queda como texto corrido', () => {
  expect(text('<body><h1>Apuntes</h1><p>Primera idea.</p><p>Segunda idea.</p></body>')).toEqual({ content: 'Apuntes\nPrimera idea.\nSegunda idea.', slides: 0 });
 });
});

describe('presentaciones HTML: agrupación, título y fecha', () => {
 it('varios HTML numerados de una carpeta son un solo documento, en orden numérico', () => {
  const docs = htmlDocuments([file('b', 'slide10.html'), file('a', 'slide2.html', T2), file('c', 'slide1.html'), file('i', 'index.html'), file('t1', 'tema1.html'), file('t2', 'tema2.html')], 'F');
  expect(docs.map(d => d.id).sort()).toEqual(['html-group:F:slide', 'i', 't1', 't2']);
  const group = docs.find(d => d.id === 'html-group:F:slide')!;
  expect(group.parts.map(p => p.name)).toEqual(['slide1.html', 'slide2.html', 'slide10.html']);
  expect(group).toMatchObject({ modifiedTime: T2, url: 'https://drive.google.com/drive/folders/F' });
  expect(originalName(group.name, group.parts)).toBe('slide1.html … slide10.html (3 archivos)');
  // Changing, adding or removing a part changes the version, so the deck is read again.
  const changed = htmlDocuments([file('b', 'slide10.html'), file('a', 'slide2.html', T2)], 'F').find(d => d.parts.length)!;
  expect(changed.version).not.toBe(group.version);
 });
 it('los archivos de un grupo se numeran seguidos, uno por diapositiva', () => {
  const pages = ['<title>Slide 1</title><h1>Portada</h1><p>Curso de IA</p>', '<body><h2>Temario</h2><ul><li>Agentes</li></ul></body>'].map(htmlPage);
  expect(presentationText(pages)).toEqual({ content: 'Slide 1: Portada\nCurso de IA\n\nSlide 2: Temario\n- Agentes', slides: 2 });
 });
 it('título: <title>, si no el primer encabezado, y si es genérico o no hay, la carpeta', () => {
  expect(htmlTitle(htmlPage('<title>Redes neuronales</title><h1>Otro</h1>'), 'Clase 4', 'index.html')).toBe('Redes neuronales');
  expect(htmlTitle(htmlPage('<title>index</title><h1>Evals en producción</h1>'), 'Clase 4', 'index.html')).toBe('Evals en producción');
  expect(htmlTitle(htmlPage('<title>Presentation</title><p>hola</p>'), 'Clase 4', 'index.html')).toBe('Clase 4');
  expect(htmlTitle(null, 'Clase 4', 'index.html')).toBe('Clase 4');
  expect(genericTitle('Slide 3')).toBe(true); expect(genericTitle('Índice de precios')).toBe(false);
 });
 it('la fecha escrita en el nombre del archivo o de la carpeta es la del documento', () => {
  expect(nameDate(['index.html', 'Módulo 1 · 2026-10-09'])).toBe('2026-10-09T12:00:00.000Z');
  expect(nameDate(['clase_20261016.html', 'Módulo 1 · 2026-10-09'])).toBe('2026-10-16T12:00:00.000Z');
  expect(nameDate(['Sesión 09-10-2026.html'])).toBe('2026-10-09T12:00:00.000Z');
  expect(nameDate(['Clase del 9 de octubre de 2026'])).toBe('2026-10-09T12:00:00.000Z');
  expect(nameDate(['slide12.html', 'Módulo 1', 'v2026-13-40'])).toBeNull();
 });
});
