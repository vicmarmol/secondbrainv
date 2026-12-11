import { streamResponse } from '@lovable.dev/ai-gateway';
import { alertFacts, introIsFaithful, proposalsOf, replyIntentSchema, slotLine, templateIntro, type AlertState, type ReplyIntent } from './alert-chat';
import { ruleSummary, ruleTitle, type AlertResult, type RuleInput } from './alerts';
import { WEEKDAY_NAMES } from './goals';

const INTRO = `Eres Second Brain y hablas como un entrenador personal cercano. La persona ya ha leído un titular en negrita con el estado de su semana (campo titular_ya_mostrado). Escribe UNA o DOS frases cortas en español, tuteando, que lo completen: cuánto lleva frente al objetivo y cómo va frente a la semana pasada a estas alturas, con un empujón acorde al estado.
Reglas estrictas:
- El campo estado manda: si es «por detrás», no digas que va bien, a ritmo ni «sigue así»; si es «a ritmo» u «objetivo cumplido», no digas que va por detrás del objetivo ni que tiene que recuperar.
- No repitas el titular. No digas qué día es hoy ni empieces por «Hoy es…», «Es viernes…» o parecido.
- Usa SOLO las cifras que recibes, escritas con dígitos y exactamente como vienen. No calcules, no redondees, no añadas porcentajes, medias ni ninguna otra cifra.
- No hagas preguntas. No uses listas, títulos ni negritas. No menciones huecos, horas, calendario, paseos ni cuánto hacer cada día: eso va después y no lo escribes tú.
- Devuelve solo el texto.`;

async function complete(request: Parameters<typeof streamResponse>[0]): Promise<string> {
 const stream = await streamResponse(request);
 let output = '';
 for await (const event of stream) if (event.type === 'response.output_text.delta') output += event.delta;
 return output;
}

/** The one or two lines under the headline of a check, worded by a model from the figures already worked out; the template when it fails or strays from them. */
export async function writeIntro(result: AlertResult): Promise<string> {
 try {
  const text = (await complete({ model: 'openai/gpt-6-astra', instructions: INTRO, input: JSON.stringify(alertFacts(result)), reasoning: { effort: 'low' } })).trim();
  return introIsFaithful(text, result) ? text : templateIntro(result);
 } catch (error) {
  console.error('Alert intro fell back to the template', error instanceof Error ? error.name : '');
  return templateIntro(result);
 }
}

const REPLY = `Lee la respuesta de un usuario en la conversación de un aviso sobre su objetivo semanal y devuelve solo el JSON pedido. No calcules ni inventes nada. Interprétala con los últimos mensajes del hilo (ultimos_mensajes_del_hilo): una respuesta corta como «mañana y pasado» o «sí» contesta a lo último que dijo Second Brain; si Second Brain preguntó qué días le vienen bien y responde con días, es "anadir" con esos días.
- intent "anadir": pide añadir, crear, poner, bloquear o reservar entrenos, huecos o un paseo en su calendario, haya o no una propuesta anterior («añádelos», «añádeme 2 entrenos», «quiero uno mañana y otro el domingo», «mañana y pasado», «bloquéame el paseo el sábado a las 10»).
- intent "cambiar": dice que un día o un hueco no le va bien, o pide quitarlo, moverlo o buscar otro («el viernes no puedo», «el del sábado mejor más tarde», «quita el del domingo»).
- intent "objetivo": pide cambiar la cifra del objetivo y dice expresamente que es para esta semana («esta semana solo 4», «por esta semana déjalo en 50000 pasos»).
- intent "regla": pide cambiar el aviso en sí, de forma permanente o sin decir que sea solo esta semana: su objetivo («cámbialo a 5 entrenos», «súbelo a 80000 pasos»), los días o la hora en que avisa («avísame los lunes a las 7») o las franjas para entrenar («entre semana de 7 a 9»).
- intent "si": solo afirma o acepta, sin decir qué («sí», «vale», «adelante», «hazlo»).
- intent "no": solo rechaza o lo deja estar («no», «déjalo», «no hace falta»).
- intent "aclarar": habla de sus entrenos, huecos, calendario, objetivo o de este aviso, pero no se entiende qué quiere hacer o le falta decir qué días o cuántos («quiero entrenar más», «ponme algo»).
- intent "otra": SOLO si no tiene nada que ver con entrenos, pasos, huecos, calendario, el objetivo ni este aviso (otros datos, notas, documentos, otros eventos).
- days: solo con "cambiar": días de la semana en los que no puede entrenar o cuyo hueco quiere quitar del todo, como números con 0 = lunes … 6 = domingo. Si no, [].
- slots: solo con "cambiar": números (campo n) de los huecos propuestos cuya HORA no le va bien pero el día sí (quiere otra hora ese mismo día). Si rechaza el día entero, usa days y deja slots vacío. Si no, [].
- target: solo con "objetivo": la cifra que pide, tal como la dice; si no, 0.
- count: solo con "anadir": cuántos entrenos pide, si lo dice («2 entrenos», «uno… y otro…» son 2); si no dice número, 0.
- asked: solo con "anadir": un elemento por cada día que nombra para entrenar o pasear, en el orden dicho. offset: días desde hoy si lo dice de forma relativa (hoy 0, mañana 1, pasado mañana 2); si no, -1. weekday: si nombra el día de la semana, su número con 0 = lunes … 6 = domingo; si no, -1. time: hora en HH:MM de 24 horas si la dice para ese día; si no, "". Si no nombra días, [].
- rule: solo con "regla", y solo lo que pide cambiar; lo demás, vacío. target: la nueva cifra del objetivo por semana (0 si no la cambia). days: nuevos días de aviso como números 0 = lunes … 6 = domingo ([] si no los cambia; «cada dos días» es [1,3,5]). time: nueva hora de aviso en HH:MM de 24 horas ("" si no la cambia). weekdaysFrom y weekdaysTo: nueva franja para entrenar de lunes a viernes en HH:MM ("" si no cambia). weekendFrom y weekendTo: lo mismo para sábado y domingo. Con cualquier otro intent, rule lleva 0, [] y "".`;

/** What a reply asks for. The model only classifies and points at days, gaps or the figure said; what happens is decided in code. */
export async function readReply(message: string, state: AlertState, rule: RuleInput, history: { role: string; content: string }[] = []): Promise<ReplyIntent> {
 const { result } = state;
 const input = {
  respuesta: message, ultimos_mensajes_del_hilo: history.map(item => ({ quien: item.role === 'user' ? 'usuario' : 'Second Brain', texto: item.content.slice(0, 400) })), aviso: `${ruleTitle(rule)} (${ruleSummary(rule)})`, hoy: WEEKDAY_NAMES[result.today] ?? '',
  huecos_propuestos: proposalsOf(result).map((item, n) => ({ n, hueco: slotLine(item) })),
  pregunta_pendiente: state.pending === 'calendar' ? (result.metric === 'pasos' ? 'hay un borrador del paseo esperando confirmación' : 'hay un borrador de los entrenos esperando confirmación') : state.pending === 'target' ? 'si cambia el objetivo de esta semana' : 'ninguna',
 };
 const output = await complete({
  model: 'openai/gpt-6-astra', instructions: REPLY, input: JSON.stringify(input), reasoning: { effort: 'low' },
  text: { format: { type: 'json_schema', name: 'alert_reply', strict: true, schema: { type: 'object', additionalProperties: false, required: ['intent', 'days', 'slots', 'target', 'rule', 'count', 'asked'], properties: {
   count: { type: 'number' }, asked: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['offset', 'weekday', 'time'], properties: { offset: { type: 'integer' }, weekday: { type: 'integer' }, time: { type: 'string' } } } },
   intent: { type: 'string', enum: ['anadir', 'cambiar', 'objetivo', 'regla', 'aclarar', 'si', 'no', 'otra'] }, days: { type: 'array', items: { type: 'integer' } }, slots: { type: 'array', items: { type: 'integer' } }, target: { type: 'number' },
   rule: { type: 'object', additionalProperties: false, required: ['target', 'days', 'time', 'weekdaysFrom', 'weekdaysTo', 'weekendFrom', 'weekendTo'], properties: {
    target: { type: 'number' }, days: { type: 'array', items: { type: 'integer' } }, time: { type: 'string' }, weekdaysFrom: { type: 'string' }, weekdaysTo: { type: 'string' }, weekendFrom: { type: 'string' }, weekendTo: { type: 'string' } } },
  } } } },
 });
 let json: unknown;
 try { json = JSON.parse(output); } catch { json = null; }
 const parsed = replyIntentSchema.safeParse(json);
 if (!parsed.success) throw new Error('No he podido entender tu respuesta. Prueba a escribirla de otra forma.');
 return parsed.data;
}
