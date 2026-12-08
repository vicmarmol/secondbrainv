import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { listCalendars, saveCalendars } from '@/services/calendar';
import { MAX_CALENDARS, READ_ONLY_NOTE, calendarCountLabel, defaultCalendarIds, type CalendarChoice, type CalendarItem } from '@/lib/calendar-calendars';

const message = (e: unknown, fallback: string) => e instanceof Error && e.message ? e.message : fallback;

/** Calendar picker: the connected account's calendars with a checkbox each. Nothing is synced or read from here. */
export function CalendarPicker({ open, onOpenChange, initial, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; initial: CalendarChoice[]; onSaved: (calendars: CalendarChoice[]) => void }) {
 const list = useServerFn(listCalendars);
 const save = useServerFn(saveCalendars);
 const [items, setItems] = useState<CalendarItem[] | null>(null);
 const [selection, setSelection] = useState<string[]>([]);
 const [error, setError] = useState<string | null>(null);
 const [saving, setSaving] = useState(false);
 const request = useRef(0);

 async function load() {
  const id = ++request.current;
  setItems(null); setError(null);
  try {
   const { calendars } = await list();
   if (id !== request.current) return;
   setItems(calendars);
   // Each opening starts from the saved selection; the first time, from the calendars ticked by default.
   setSelection(initial.length ? initial.map(choice => choice.id).filter(saved => calendars.some(c => c.id === saved)) : defaultCalendarIds(calendars).slice(0, MAX_CALENDARS));
  } catch (e) { if (id === request.current) { setItems([]); setError(message(e, 'No se han podido cargar los calendarios.')); } }
 }
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(() => { if (open) void load(); }, [open, initial]);

 function toggle(id: string) {
  setError(null);
  if (selection.includes(id)) { setSelection(s => s.filter(other => other !== id)); return; }
  if (selection.length >= MAX_CALENDARS) { setError(`Puedes elegir hasta ${MAX_CALENDARS} calendarios.`); return; }
  setSelection(s => [...s, id]);
 }
 async function confirm() {
  setSaving(true); setError(null);
  try { const result = await save({ data: { ids: selection } }); onSaved(result.calendars); onOpenChange(false); }
  catch (e) { setError(message(e, 'No se han podido guardar los calendarios.')); }
  finally { setSaving(false); }
 }

 const loading = items === null;
 return <Sheet open={open} onOpenChange={next => { if (!saving) onOpenChange(next); }}>
  <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
   <SheetHeader className="border-b border-border p-4 text-left">
    <SheetTitle>Elegir calendarios</SheetTitle>
    <SheetDescription>Marca la casilla de cada calendario que quieras indexar.</SheetDescription>
   </SheetHeader>
   <div className="min-h-0 flex-1 overflow-y-auto p-2">
    <ul>
     {(items ?? []).map(item => <li key={item.id}>
      <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-muted/60">
       <Checkbox className="mt-0.5" checked={selection.includes(item.id)} onCheckedChange={() => toggle(item.id)} aria-label={`Elegir ${item.name}`}/>
       <span aria-hidden="true" className="mt-1 size-3 shrink-0 rounded-full border border-border" style={item.color ? { backgroundColor: item.color } : undefined}/>
       <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2 text-sm"><span className="min-w-0 truncate">{item.name}</span>
         {item.readOnly && <span className="shrink-0 rounded-md border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">Solo lectura</span>}</span>
        {item.readOnly && <span className="block text-xs text-muted-foreground">{READ_ONLY_NOTE}</span>}
       </span>
      </label>
     </li>)}
    </ul>
    {loading && <p className="flex items-center gap-2 px-2 py-3 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin"/>Cargando calendarios…</p>}
    {!loading && !error && items.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">Aquí no hay calendarios.</p>}
    {!loading && error && items.length === 0 && <Button variant="ghost" size="sm" className="mt-1 w-full" onClick={() => { void load(); }}>Reintentar</Button>}
   </div>
   <div className="space-y-3 border-t border-border p-4">
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="text-xs font-medium">{selection.length === 0 ? 'Ningún calendario seleccionado' : calendarCountLabel(selection.length)}</div>
    <div className="flex justify-end gap-2">
     <Button variant="ghost" size="sm" disabled={saving} onClick={() => onOpenChange(false)}>Cancelar</Button>
     <Button size="sm" disabled={saving || loading || (!!error && items.length === 0)} onClick={() => { void confirm(); }}>{saving && <Loader2 className="animate-spin"/>}Guardar</Button>
    </div>
   </div>
  </SheetContent>
 </Sheet>;
}
