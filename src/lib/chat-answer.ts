import { z } from 'zod';
export const answerSchema = z.object({ text: z.string(), document_ids: z.array(z.string()), relation: z.enum(['ninguna', 'detalle', 'incompatible']), conflicts: z.array(z.object({ document_id: z.string(), version: z.string() })), difference: z.string() });
export type Answer = z.infer<typeof answerSchema>;
export const MAX_RESULTS = 8;
export const MAX_EXCERPT = 3000;
export const searchTermsSchema = z.object({ terms: z.array(z.string().trim().min(1).max(120)).min(1).max(24), phrases: z.array(z.string().trim().min(1).max(120)).max(4) });

const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const stopwords = new Set('a al algo algun alguna algunos algunas ante bajo como con contra cual cuales cuando cuanto cuanta cuantos cuantas de del desde donde durante e el ella ellos en entre era es esa ese eso esta estas este estos hay he la las le les lo los mas me mi mis no nos o para pero por que quien se si sin sobre su sus tengo tiene tienen tu tus un una unos unas y ya or'.split(' '));
export function questionWords(question: string) {
 return [...new Set(normalize(question).match(/[\p{L}\p{N}]+/gu) ?? [])].filter(word => !stopwords.has(word) && (word.length > 1 || /^\d+$/.test(word)));
}
/** Only explicitly identified names may be phrases; all other terms are independent OR words. */
export function keywordQuery(terms: string[], phrases: string[] = []) {
 const validated = searchTermsSchema.parse({ terms, phrases });
 const clean = [...new Set(validated.terms.flatMap(questionWords))];
 const names = [...new Set((validated.phrases ?? []).map(name => normalize(name).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()).filter(name => name && !name.split(' ').some(word => word === 'or')))];
 const parts = [...clean, ...names.map(name => `"${name}"`)];
 if (!parts.length) throw new Error('No se han podido extraer temas de la pregunta.');
 return parts.join(' OR ');
}
/** What a document is within a session: what was shown (slides) or what was said (transcript). */
export type SourceRole = 'presentación' | 'transcripción';
export function sourceRole(type: string): SourceRole | null {
 if (type === 'transcripcion') return 'transcripción';
 return type === 'presentacion' || type === 'presentacion_html' || type === 'pdf' ? 'presentación' : null;
}
/** Slides and transcripts of one session complement each other; only incompatible claims are a disagreement. */
export const SOURCE_RULES = [
 'Cada documento puede indicar role: «presentación» (lo que se mostró: diapositivas, PDF o HTML) o «transcripción» (lo que se dijo).',
 'La presentación y la transcripción de una misma sesión (mismo tema o fecha) son complementarias: combínalas en una sola respuesta. Para cifras, nombres y datos exactos toma como referencia la presentación; para explicaciones, ejemplos y opiniones del ponente, la transcripción.',
 'Hay contradicción SOLO si dos fuentes afirman cosas incompatibles sobre el mismo hecho (una dice A y otra lo contrario) y ambas no pueden ser ciertas a la vez.',
 'NO es contradicción que una fuente dé más detalle, redondee, simplifique, resuma, cuente lo mismo con otra unidad o desglose, o que la transcripción recoja un número mal oído o dicho de memoria: intégralo en el texto, por ejemplo «el ponente habló de unos 372 problemas; la transparencia precisa que son 722 manuscritos en 372 familias de resultados».',
 'Antes de marcar una contradicción pregúntate: ¿pueden ser ciertas las dos afirmaciones a la vez? Si pueden (cuentan cosas distintas, como problemas, manuscritos o familias de resultados; una es aproximada; una cifra hablada varía ligeramente de la escrita), no hay contradicción.',
 'Clasifica en relation cómo se relacionan las fuentes: «ninguna» si no difieren, «detalle» si una precisa, redondea, simplifica o cuenta distinto que la otra, «incompatible» solo si no pueden ser ciertas a la vez.',
 'Solo con relation «incompatible» devuelve ambas versiones en conflicts, con sus document_id, y explica la diferencia en difference; incluye fuente y fecha en el texto. En cualquier otro caso conflicts y difference deben quedar vacíos y el texto integra ambas fuentes con naturalidad, sin presentarlas como un desacuerdo ni poner en duda una por la otra.',
].join(' ');
export function validateAnswer(answer: Answer, ids: string[]) {
 const allowed = new Set(ids);
 if (!answer.text.trim()) throw new Error('El modelo no ha devuelto una respuesta. No se ha guardado ninguna respuesta vacía.');
 if (answer.document_ids.some(id => !allowed.has(id)) || answer.conflicts.some(c => !allowed.has(c.document_id))) throw new Error('El modelo devolvió una fuente no recuperada. No se ha guardado la respuesta.');
 // A disagreement needs two different sources making incompatible claims; anything less is detail.
 const real = answer.relation === 'incompatible' && new Set(answer.conflicts.map(c => c.document_id)).size >= 2;
 const conflicts = real ? answer.conflicts : [];
 return { ...answer, conflicts, difference: real ? answer.difference : '', document_ids: [...new Set([...answer.document_ids, ...conflicts.map(c => c.document_id)])] };
}

export function boundedRetrieval<T extends { excerpt: string }>(documents: T[]): T[] { return documents.slice(0, MAX_RESULTS).map(d => ({ ...d, excerpt: d.excerpt.slice(0, MAX_EXCERPT) })); }
