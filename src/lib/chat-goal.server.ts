import { streamResponse } from '@lovable.dev/ai-gateway';
import { WEEKLY_TRAINING } from './goals';
import type { Db } from './sync/types';

/** Words without which a question cannot be about the training goal: the classifier is only asked when one appears. */
const GOAL_HINT = /\bentren|\bobjetivo|\bcomo voy\b|\bque tal voy\b/;
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export const mayAskGoal = (question: string) => GOAL_HINT.test(plain(question));

/** The signed-in user has «Entreno semanal» switched on; without it no question takes the goal path. */
export async function goalActive(db: Db, userId: string): Promise<boolean> {
 const { data } = await db.from('goals').select('active').eq('user_id', userId).eq('kind', WEEKLY_TRAINING).maybeSingle();
 return data?.active === true;
}

const INSTRUCTIONS = 'Clasifica la pregunta de un usuario que tiene activo el objetivo «Entreno semanal»: un número de entrenos por semana, de lunes a domingo. goal=true SOLO si pregunta por su progreso de entreno de ESTA semana frente a ese objetivo: cómo va con el entreno o con su objetivo, cuántos entrenos lleva esta semana, cuántos le quedan o le faltan, si va bien, al día o por detrás, o cuándo puede hacer los entrenos que le quedan esta semana. goal=false si pregunta por datos de sus actividades (kilómetros, tiempos, desnivel, ritmo, una actividad concreta, listados), por otros periodos (mes, año, semanas pasadas, evolución), por datos de salud (sueño, pasos, pulsaciones), por su agenda o tiempo libre en general, por el contenido de documentos o notas, o si pide crear o guardar algo. Responde solo con el JSON pedido.';

/** Is the question about this week's training progress? The same kind of check as agenda questions: the model only classifies, every figure is worked out in code. */
export async function classifyGoal(question: string, signal: AbortSignal): Promise<boolean> {
 const stream = await streamResponse({
  model: 'openai/gpt-6-astra', instructions: INSTRUCTIONS, input: JSON.stringify({ question }), reasoning: { effort: 'low' },
  text: { format: { type: 'json_schema', name: 'goal_question', strict: true, schema: { type: 'object', properties: { goal: { type: 'boolean' } }, required: ['goal'], additionalProperties: false } } },
 }, { signal });
 let text = '';
 for await (const event of stream) if (event.type === 'response.output_text.delta') text += event.delta;
 return (JSON.parse(text) as { goal?: unknown }).goal === true;
}
