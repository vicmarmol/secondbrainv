import { useState } from 'react';
import { Check, Pencil, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { RuleDraftState } from '@/lib/alert-chat';
import { daysText, ruleInputSchema, ruleTitle, type RuleInput } from '@/lib/alerts';
import { WEEKDAY_NAMES, WEEKDAY_SHORT } from '@/lib/goals';

const clock = (value: string) => value.replace(/^0/, '');
const TAGS: Record<Exclude<RuleDraftState['status'], 'pending'>, string> = { created: 'Creado ✓', saved: 'Guardado ✓', replaced: 'Sustituido' };

/**
 * The configuration card of an alert (goal, days and time of the check, hours to train), the same when it is created,
 * changed from the conversation or edited from the menu. Nothing is saved until its main button is pressed; once
 * decided it stays in the conversation with a label and no buttons.
 */
export function RuleConfigCard({ rule, status, confirmLabel, busy, startEditing = false, onConfirm, onCancel }: {
 rule: RuleInput; status: RuleDraftState['status']; confirmLabel: string; busy: boolean; startEditing?: boolean; onConfirm: (rule: RuleInput) => void; onCancel?: () => void;
}) {
 const [draft, setDraft] = useState(rule);
 const [target, setTarget] = useState(String(rule.settings.target));
 const [editing, setEditing] = useState(startEditing);
 const checked = ruleInputSchema.safeParse({ ...draft, settings: { ...draft.settings, target: Number(target) } });
 const shown = status === 'pending' && checked.success ? checked.data : status === 'pending' ? draft : rule;
 const patch = (part: Partial<RuleInput['settings']>) => setDraft({ ...draft, settings: { ...draft.settings, ...part } } as RuleInput);
 const days = draft.settings.reminderDays;
 const hours = (key: 'weekdays' | 'weekend', label: string) => draft.metric === 'entrenos' && <div className="rule-field">
  <span>{label}</span>
  <span className="flex items-center gap-2">
   <Input type="time" className="w-28" aria-label={`${label}: desde`} value={draft.settings[key].from} onChange={e => patch({ [key]: { ...draft.settings[key], from: e.target.value } })}/>
   <span className="text-muted-foreground">a</span>
   <Input type="time" className="w-28" aria-label={`${label}: hasta`} value={draft.settings[key].to} onChange={e => patch({ [key]: { ...draft.settings[key], to: e.target.value } })}/>
  </span>
 </div>;
 return <section className="save-draft rule-config" aria-label="Configuración del aviso" data-status={status}>
  <div className="save-draft-head"><strong>Configuración del aviso</strong>{status === 'pending' ? <span className="text-xs text-muted-foreground">No se guarda nada hasta que lo confirmes.</span> : <span className="draft-tag" data-status={status}>{TAGS[status]}</span>}</div>
  {status === 'pending' && editing ? <div className="space-y-3">
   <label className="rule-field"><span>{draft.metric === 'entrenos' ? 'Entrenos por semana' : 'Pasos por semana'}</span><Input type="number" inputMode="numeric" className="w-28" min={1} value={target} onChange={e => setTarget(e.target.value)}/></label>
   <div className="rule-field">
    <span>Días de aviso</span>
    <div className="flex flex-wrap gap-1" role="group" aria-label="Días de aviso">{WEEKDAY_SHORT.map((short, index) => { const on = days.includes(index); return <Button key={short} type="button" size="sm" variant={on ? 'default' : 'outline'} className="size-8 p-0" aria-pressed={on} aria-label={WEEKDAY_NAMES[index]} title={WEEKDAY_NAMES[index]} onClick={() => patch({ reminderDays: (on ? days.filter(day => day !== index) : [...days, index]).sort((a, b) => a - b) })}>{short}</Button>; })}</div>
   </div>
   <label className="rule-field"><span>Hora de aviso</span><Input type="time" className="w-28" value={draft.settings.reminderTime} onChange={e => patch({ reminderTime: e.target.value })}/></label>
   {hours('weekdays', 'Franja de lunes a viernes')}{hours('weekend', 'Franja de sábado y domingo')}
  </div> : <dl className="rule-summary">
   <div><dt>Objetivo</dt><dd>{ruleTitle(shown)}</dd></div>
   <div><dt>Aviso</dt><dd>{daysText(shown.settings.reminderDays)} a las {clock(shown.settings.reminderTime)}</dd></div>
   {shown.metric === 'entrenos' && <div><dt>Franjas</dt><dd>L–V {clock(shown.settings.weekdays.from)}–{clock(shown.settings.weekdays.to)} · S–D {clock(shown.settings.weekend.from)}–{clock(shown.settings.weekend.to)}</dd></div>}
  </dl>}
  {status === 'pending' && <>
   <p className="text-xs text-muted-foreground">{shown.metric === 'entrenos' ? 'Cada actividad de Garmin cuenta como 1 entreno, sea del deporte que sea.' : 'Suma los pasos diarios de Garmin.'} Semana de lunes a domingo, en horario de Madrid.</p>
   {!checked.success && <p className="draft-error" role="alert">{draft.metric === 'entrenos' ? 'Revisa el aviso: entre 1 y 21 entrenos, al menos un día de aviso y franjas que terminen después de empezar.' : 'Revisa el aviso: entre 1.000 y 700.000 pasos por semana y al menos un día de aviso.'}</p>}
   <div className="flex flex-wrap gap-2">
    <Button size="sm" disabled={!checked.success || busy} onClick={() => { if (checked.success) onConfirm(checked.data); }}><Check/>{busy ? 'Guardando…' : confirmLabel}</Button>
    <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(value => !value)}><Pencil/>{editing ? 'Ver resumen' : 'Editar'}</Button>
    {onCancel && <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}><X/>Cancelar</Button>}
   </div>
  </>}
 </section>;
}
