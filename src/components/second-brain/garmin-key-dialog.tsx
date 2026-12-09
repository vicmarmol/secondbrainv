import { useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { saveGarminKey } from '@/services/garmin';
import { GARMIN_TEXT, garminKeySchema } from '@/lib/garmin';

/**
 * Step "autorizar" of Garmin Connect: instead of a provider window, the user pastes their personal key.
 * The same form connects and replaces a key; the key goes straight to the server and is never kept in the page.
 */
export function GarminKeyDialog({ mode, onClose, onSaved }: { mode: 'connect' | 'reauthorize' | null; onClose: () => void; onSaved: () => void }) {
 const save = useServerFn(saveGarminKey);
 const [key, setKey] = useState('');
 const [error, setError] = useState<string | null>(null);
 const [saving, setSaving] = useState(false);
 // Every opening starts empty: a pasted key never survives the form.
 useEffect(() => { if (mode) { setKey(''); setError(null); } }, [mode]);
 const replacing = mode === 'reauthorize';

 async function submit(event: React.FormEvent) {
  event.preventDefault();
  const parsed = garminKeySchema.safeParse({ key });
  if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Revisa la clave.'); return; }
  setSaving(true); setError(null);
  try {
   const result = await save({ data: parsed.data });
   if (!result.ok) { setError(replacing ? `${result.error} Se mantiene la clave actual.` : result.error); return; }
   setKey(''); onSaved();
  } catch (e) { setError(e instanceof Error && e.message ? e.message : 'No se ha podido guardar la clave. Inténtalo de nuevo.'); }
  finally { setSaving(false); }
 }

 return <Dialog open={mode !== null} onOpenChange={open => { if (!open && !saving) { setKey(''); onClose(); } }}>
  <DialogContent>
   <DialogHeader>
    <DialogTitle>{replacing ? 'Reemplazar clave de Garmin Connect' : 'Conectar Garmin Connect'}</DialogTitle>
    <DialogDescription>{GARMIN_TEXT.instructions}</DialogDescription>
   </DialogHeader>
   <form onSubmit={event => { void submit(event); }} className="grid gap-4">
    <div className="grid gap-1.5">
     <Label htmlFor="garmin-key">Clave API personal</Label>
     <Input id="garmin-key" type="password" autoComplete="off" spellCheck={false} value={key} disabled={saving} onChange={event => { setKey(event.target.value); setError(null); }} placeholder="Pega aquí tu clave"/>
    </div>
    <p className="rounded-md border border-border bg-muted/40 p-3 text-sm">{GARMIN_TEXT.responsibility}</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <DialogFooter>
     <Button type="button" variant="outline" disabled={saving} onClick={() => { setKey(''); onClose(); }}>Cancelar</Button>
     <Button type="submit" disabled={saving || !key.trim()}>{saving && <Loader2 className="animate-spin"/>}{saving ? 'Comprobando con Garmin…' : replacing ? 'Reemplazar clave' : 'Conectar'}</Button>
    </DialogFooter>
   </form>
  </DialogContent>
 </Dialog>;
}
