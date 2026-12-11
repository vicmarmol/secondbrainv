import { streamResponse } from '@lovable.dev/ai-gateway';
import { draftFromParsed, parsedRuleSchema, type RuleDraft } from './alerts';

const INSTRUCTIONS = `Lee la frase con la que un usuario pide una regla de aviso sobre un objetivo personal y devuelve solo el JSON pedido. No calcules ni inventes nada: copia lo que dice.
- metric: "entrenos" si el objetivo son entrenamientos, sesiones de deporte o actividades (cuántos hace); "pasos" si son pasos; "otra" para cualquier otra cosa (kilómetros, horas, sueño, peso, pulsaciones, calorías, dinero, tareas…) o si no se entiende un objetivo.
- other: si metric es "otra", el nombre breve de lo que pide medir, en minúsculas; si no, "".
- period: "semana" si la cifra es por semana o no dice periodo; "dia" si la cifra es por día; "otro" si es por mes, año u otro periodo.
- target: la cifra del objetivo tal como la dice (6, 70000…); 0 si no da ninguna.
- days: días en que quiere el aviso, como números con 0 = lunes … 6 = domingo. «Cada dos días» es [1,3,5]. «Cada día», «a diario» o «todos los días» es [0,1,2,3,4,5,6]. «Entre semana» es [0,1,2,3,4]. Días nombrados, esos. Si no dice cuándo avisar, [].
- time: hora del aviso en formato HH:MM de 24 horas si la dice («a las 7 de la tarde» es "19:00"); si no, "".`;

/** Reads the sentence into a draft rule. The model only points at what was said; defaults, limits and wording are code. Nothing is saved. */
export async function draftRule(text: string): Promise<RuleDraft> {
 const stream = await streamResponse({
  model: 'openai/gpt-6-astra', instructions: INSTRUCTIONS, input: JSON.stringify({ frase: text }), reasoning: { effort: 'low' },
  text: { format: { type: 'json_schema', name: 'alert_rule', strict: true, schema: { type: 'object', additionalProperties: false, required: ['metric', 'other', 'period', 'target', 'days', 'time'], properties: {
   metric: { type: 'string', enum: ['entrenos', 'pasos', 'otra'] }, other: { type: 'string' }, period: { type: 'string', enum: ['semana', 'dia', 'otro'] },
   target: { type: 'number' }, days: { type: 'array', items: { type: 'integer' } }, time: { type: 'string' },
  } } } },
 });
 let output = '';
 for await (const event of stream) if (event.type === 'response.output_text.delta') output += event.delta;
 let json: unknown;
 try { json = JSON.parse(output); } catch { json = null; }
 const parsed = parsedRuleSchema.safeParse(json);
 if (!parsed.success) throw new Error('No he podido entender la regla. Prueba a escribirla de otra forma.');
 return draftFromParsed(parsed.data);
}
