import { streamResponse } from '@lovable.dev/ai-gateway';
import { alertFacts, introIsFaithful, proposalsOf, replyIntentSchema, slotLine, templateIntro, type AlertState, type ReplyIntent } from './alert-chat';
import type { AlertResult } from './alerts';
import { WEEKDAY_NAMES } from './goals';

const INTRO = `Eres Second Brain y le cuentas a una persona cómo va esta semana con el objetivo que se ha propuesto, como si te hubiera preguntado «¿cómo voy con mi objetivo?». Escribe 2 o 3 frases en español, tuteando, con un tono cercano y natural, nunca de informe.
Di en qué punto de la semana está (el día de hoy), cuánto lleva frente al objetivo y cómo va frente a la semana pasada a estas alturas. Termina con una frase breve de ánimo acorde al estado.
Reglas estrictas:
- Usa SOLO las cifras que recibes, escritas con dígitos y exactamente como vienen. No calcules, no redondees, no añadas porcentajes, medias ni ninguna otra cifra.
- No hagas preguntas. No uses listas, títulos ni negritas. No menciones huecos, horas, calendario, paseos ni cuánto hacer cada día: eso va después y no lo escribes tú.
- Devuelve solo el texto.`;

async function complete(request: Parameters<typeof streamResponse>[0]): Promise<string> {
 const stream = await streamResponse(request);
 let output = '';
 for await (const event of stream) if (event.type === 'response.output_text.delta') output += event.delta;
 return output;
}

/** The opening lines of an alert, worded by a model from the figures already worked out; the template when it fails or strays from them. */
export async function writeIntro(result: AlertResult): Promise<string> {
 try {
  const text = (await complete({ model: 'openai/gpt-6-astra', instructions: INTRO, input: JSON.stringify(alertFacts(result)), reasoning: { effort: 'low' } })).trim();
  return introIsFaithful(text, result) ? text : templateIntro(result);
 } catch (error) {
  console.error('Alert intro fell back to the template', error instanceof Error ? error.name : '');
  return templateIntro(result);
 }
}

const REPLY = `Lee la respuesta de un usuario en la conversación de un aviso sobre su objetivo semanal y devuelve solo el JSON pedido. No calcules ni inventes nada.
- intent "anadir": pide añadir, crear, poner o bloquear en su calendario los entrenos, los huecos o el paseo propuestos («añádelos», «sí, ponlos en el calendario», «bloquéame el paseo»).
- intent "cambiar": dice que un día o un hueco no le va bien, o pide quitarlo, moverlo o buscar otro («el viernes no puedo», «el del sábado mejor más tarde», «quita el del domingo»).
- intent "objetivo": pide cambiar la cifra del objetivo, para esta semana («esta semana solo 4», «bájalo a 50000 pasos»).
- intent "si": solo afirma o acepta, sin decir qué («sí», «vale», «adelante», «hazlo»).
- intent "no": solo rechaza o lo deja estar («no», «déjalo», «no hace falta»).
- intent "otra": cualquier otra cosa: preguntas, otros datos, otras semanas, cambiar la regla, sus franjas o sus días de aviso, crear otros eventos, guardar notas.
- days: solo con "cambiar": días de la semana en los que no puede entrenar o cuyo hueco quiere quitar del todo, como números con 0 = lunes … 6 = domingo. Si no, [].
- slots: solo con "cambiar": números (campo n) de los huecos propuestos cuya HORA no le va bien pero el día sí (quiere otra hora ese mismo día). Si rechaza el día entero, usa days y deja slots vacío. Si no, [].
- target: solo con "objetivo": la cifra que pide, tal como la dice; si no, 0.`;

/** What a reply asks for. The model only classifies and points at days, gaps or the figure said; what happens is decided in code. */
export async function readReply(message: string, state: AlertState): Promise<ReplyIntent> {
 const { result } = state;
 const input = {
  respuesta: message, regla: result.title, hoy: WEEKDAY_NAMES[result.today] ?? '',
  huecos_propuestos: proposalsOf(result).map((item, n) => ({ n, hueco: slotLine(item) })),
  pregunta_pendiente: state.pending === 'calendar' ? (result.metric === 'pasos' ? 'si bloquea el paseo en su calendario' : 'si añade los huecos al calendario') : state.pending === 'target' ? 'si cambia el objetivo de esta semana' : 'ninguna',
 };
 const output = await complete({
  model: 'openai/gpt-6-astra', instructions: REPLY, input: JSON.stringify(input), reasoning: { effort: 'low' },
  text: { format: { type: 'json_schema', name: 'alert_reply', strict: true, schema: { type: 'object', additionalProperties: false, required: ['intent', 'days', 'slots', 'target'], properties: {
   intent: { type: 'string', enum: ['anadir', 'cambiar', 'objetivo', 'si', 'no', 'otra'] }, days: { type: 'array', items: { type: 'integer' } }, slots: { type: 'array', items: { type: 'integer' } }, target: { type: 'number' },
  } } } },
 });
 let json: unknown;
 try { json = JSON.parse(output); } catch { json = null; }
 const parsed = replyIntentSchema.safeParse(json);
 if (!parsed.success) throw new Error('No he podido entender tu respuesta. Prueba a escribirla de otra forma.');
 return parsed.data;
}
