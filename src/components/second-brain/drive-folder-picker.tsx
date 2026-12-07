import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { ChevronRight, Folder, Loader2, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { listDriveFolders, resolveDriveFolder, saveDriveFolders } from '@/services/drive';
import { DRIVE_SECTIONS, MAX_DRIVE_FOLDERS, addChoice, coveringChoice, folderCountLabel, joinPath, removeChoice, type DriveFolderChoice, type DriveFolderItem, type DriveSection, type FolderTarget } from '@/lib/drive-folders';

const sections = Object.keys(DRIVE_SECTIONS) as DriveSection[];
const message = (e: unknown, fallback: string) => e instanceof Error && e.message ? e.message : fallback;

/** Folder picker: one level at a time, folders only. Nothing is synced or read from here. */
export function DriveFolderPicker({ open, onOpenChange, initial, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; initial: DriveFolderChoice[]; onSaved: (folders: DriveFolderChoice[]) => void }) {
 const list = useServerFn(listDriveFolders);
 const resolve = useServerFn(resolveDriveFolder);
 const save = useServerFn(saveDriveFolders);
 const [section, setSection] = useState<DriveSection>('mine');
 const [stack, setStack] = useState<DriveFolderItem[]>([]);
 const [search, setSearch] = useState('');
 const [term, setTerm] = useState('');
 const [items, setItems] = useState<DriveFolderItem[]>([]);
 const [nextPage, setNextPage] = useState<string | null>(null);
 const [loading, setLoading] = useState(false);
 const [error, setError] = useState<string | null>(null);
 const [selection, setSelection] = useState<DriveFolderChoice[]>(initial);
 const [resolving, setResolving] = useState<string | null>(null);
 const [saving, setSaving] = useState(false);
 const request = useRef(0);
 // A folder opened from a search result has no known route here, so choosing it asks the server.
 const [viaSearch, setViaSearch] = useState(false);

 // Each opening starts from the saved selection at the top of "Mi unidad".
 useEffect(() => { if (open) { setSelection(initial); setSection('mine'); setStack([]); setViaSearch(false); setSearch(''); setTerm(''); setError(null); } }, [open, initial]);
 useEffect(() => { const timer = window.setTimeout(() => setTerm(search.trim().length >= 2 ? search.trim() : ''), 350); return () => window.clearTimeout(timer); }, [search]);

 const current = stack[stack.length - 1];
 const searching = term !== '';
 const target: FolderTarget = searching ? { kind: 'search', term }
  : current ? { kind: 'children', parentId: current.id, ...(current.driveId ? { driveId: current.driveId } : {}) }
  : section === 'mine' ? { kind: 'children', parentId: 'root' } : { kind: section };
 const targetKey = JSON.stringify(target);

 async function load(pageToken?: string) {
  const id = ++request.current;
  setLoading(true); setError(null);
  if (!pageToken) { setItems([]); setNextPage(null); }
  try {
   const page = await list({ data: { target: JSON.parse(targetKey) as FolderTarget, ...(pageToken ? { pageToken } : {}) } });
   if (id !== request.current) return;
   const driveId = current?.driveId;
   const folders = page.folders.map(folder => folder.driveId || !driveId ? folder : { ...folder, driveId });
   setItems(previous => pageToken ? [...previous, ...folders.filter(f => !previous.some(p => p.id === f.id))] : folders);
   setNextPage(page.nextPageToken);
  } catch (e) { if (id === request.current) setError(message(e, 'No se han podido cargar las carpetas.')); }
  finally { if (id === request.current) setLoading(false); }
 }
 // Subfolders are fetched only when a level is opened.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 useEffect(() => { if (open) void load(); }, [open, targetKey]);

 const ancestors = stack.map(folder => folder.id);
 const chosen = (id: string) => selection.some(choice => choice.id === id);
 async function toggle(item: DriveFolderItem) {
  setError(null);
  if (chosen(item.id)) { setSelection(s => removeChoice(s, item.id)); return; }
  if (selection.length >= MAX_DRIVE_FOLDERS) { setError(`Puedes elegir hasta ${MAX_DRIVE_FOLDERS} carpetas.`); return; }
  if (!searching && !viaSearch) { setSelection(s => addChoice(s, { id: item.id, name: item.name, path: joinPath([DRIVE_SECTIONS[section], ...stack.map(f => f.name), item.name]), ancestors })); return; }
  // A search result does not say where the folder lives; ask before adding it.
  setResolving(item.id);
  try { const found = await resolve({ data: { id: item.id } }); setSelection(s => addChoice(s, found)); }
  catch (e) { setError(message(e, 'No se ha podido añadir la carpeta.')); }
  finally { setResolving(null); }
 }
 // The folder being browsed can be chosen too, not only the ones listed inside it.
 const parents = ancestors.slice(0, -1);
 const currentCovering = current && !searching ? coveringChoice(selection, current.id, parents) : null;
 async function toggleCurrent() {
  if (!current) return;
  setError(null);
  if (chosen(current.id)) { setSelection(s => removeChoice(s, current.id)); return; }
  if (selection.length >= MAX_DRIVE_FOLDERS) { setError(`Puedes elegir hasta ${MAX_DRIVE_FOLDERS} carpetas.`); return; }
  if (!viaSearch) { setSelection(s => addChoice(s, { id: current.id, name: current.name, path: joinPath([DRIVE_SECTIONS[section], ...stack.map(f => f.name)]), ancestors: parents })); return; }
  setResolving(current.id);
  try { const found = await resolve({ data: { id: current.id } }); setSelection(s => addChoice(s, found)); }
  catch (e) { setError(message(e, 'No se ha podido añadir la carpeta.')); }
  finally { setResolving(null); }
 }
 function openFolder(item: DriveFolderItem) {
  if (searching) { setSearch(''); setTerm(''); setSection(item.driveId ? 'drives' : 'mine'); setStack([item]); setViaSearch(true); }
  else setStack(s => [...s, item]);
 }
 function changeSection(next: DriveSection) { setSearch(''); setTerm(''); setSection(next); setStack([]); setViaSearch(false); }
 async function confirm() {
  setSaving(true); setError(null);
  try { const result = await save({ data: { folders: selection.map(({ id, name, path }) => ({ id, name, path })) } }); onSaved(result.folders); onOpenChange(false); }
  catch (e) { setError(message(e, 'No se han podido guardar las carpetas.')); }
  finally { setSaving(false); }
 }

 return <Sheet open={open} onOpenChange={next => { if (!saving) onOpenChange(next); }}>
  <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
   <SheetHeader className="border-b border-border p-4 text-left">
    <SheetTitle>Elegir carpetas</SheetTitle>
    <SheetDescription>Marca la casilla para elegir una carpeta con todo su contenido. Pulsa el nombre para abrirla.</SheetDescription>
   </SheetHeader>
   <div className="space-y-3 border-b border-border p-4">
    <div className="relative">
     <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/>
     <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar carpeta por nombre" aria-label="Buscar carpeta por nombre" className="pl-8"/>
    </div>
    {!searching && <div role="tablist" aria-label="Ubicación" className="flex flex-wrap gap-1">
     {sections.map(key => <button key={key} type="button" role="tab" aria-selected={section === key} onClick={() => changeSection(key)} className={`rounded-md px-2.5 py-1 text-xs ${section === key ? 'bg-primary/10 font-medium text-primary' : 'text-muted-foreground hover:bg-muted'}`}>{DRIVE_SECTIONS[key]}</button>)}
    </div>}
    <nav aria-label="Ruta" className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground">
     {searching ? <span>Resultados de «{term}» en todo tu Drive</span> : <>
      <button type="button" className="hover:text-foreground hover:underline" onClick={() => { setStack([]); setViaSearch(false); }}>{DRIVE_SECTIONS[section]}</button>
      {stack.map((folder, index) => <span key={folder.id} className="flex min-w-0 items-center gap-1"><ChevronRight className="size-3 shrink-0"/>
       <button type="button" className="max-w-40 truncate hover:text-foreground hover:underline" onClick={() => setStack(s => s.slice(0, index + 1))}>{folder.name}</button></span>)}
     </>}
    </nav>
    {current && !searching && <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-2 text-sm">
     {resolving === current.id ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground"/>
      : <Checkbox checked={!!currentCovering || chosen(current.id)} disabled={!!currentCovering || resolving !== null} onCheckedChange={() => { void toggleCurrent(); }}/>}
     <span className="min-w-0 flex-1">Elegir esta carpeta (incluye todo su contenido)</span>
     {currentCovering && <span className="shrink-0 text-[11px] text-muted-foreground">Incluida en «{currentCovering.name}»</span>}
    </label>}
   </div>
   <div className="min-h-0 flex-1 overflow-y-auto p-2">
    <ul>
     {items.map(item => {
      const covering = searching ? null : coveringChoice(selection, item.id, ancestors);
      return <li key={item.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/60">
       {resolving === item.id ? <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground"/>
        : <Checkbox checked={!!covering || chosen(item.id)} disabled={!!covering || resolving !== null} onCheckedChange={() => { void toggle(item); }} aria-label={`Elegir ${item.name}`}/>}
       <button type="button" onClick={() => openFolder(item)} className="group flex min-w-0 flex-1 items-center gap-2 text-left text-sm" title={`Abrir ${item.name}`} aria-label={`Abrir ${item.name}`}>
        <Folder className="size-4 shrink-0 text-muted-foreground"/>
        <span className="min-w-0 flex-1 truncate group-hover:underline">{item.name}</span>
        {covering && <span className="shrink-0 text-[11px] text-muted-foreground">Incluida en «{covering.name}»</span>}
        <span className="flex shrink-0 items-center gap-0.5 rounded-md border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground group-hover:border-primary/40 group-hover:text-primary">Abrir<ChevronRight className="size-3.5"/></span>
       </button>
      </li>;
     })}
    </ul>
    {loading && <p className="flex items-center gap-2 px-2 py-3 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin"/>Cargando carpetas…</p>}
    {!loading && !error && items.length === 0 && <p className="px-2 py-3 text-sm text-muted-foreground">{searching ? 'No hay carpetas con ese nombre.' : current ? 'Esta carpeta no tiene subcarpetas.' : 'Aquí no hay carpetas.'}</p>}
    {!loading && nextPage && <Button variant="ghost" size="sm" className="mt-1 w-full" onClick={() => { void load(nextPage); }}>Cargar más</Button>}
   </div>
   <div className="space-y-3 border-t border-border p-4">
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="text-xs font-medium">{selection.length === 0 ? 'Ninguna carpeta seleccionada' : folderCountLabel(selection.length)}</div>
    {selection.length > 0 && <ul className="max-h-28 space-y-1 overflow-y-auto">
     {selection.map(choice => <li key={choice.id} className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="min-w-0 flex-1 truncate" title={choice.path}>{choice.path}</span>
      <button type="button" aria-label={`Quitar ${choice.name}`} className="shrink-0 rounded p-0.5 hover:bg-muted hover:text-foreground" onClick={() => setSelection(s => removeChoice(s, choice.id))}><X className="size-3.5"/></button>
     </li>)}
    </ul>}
    <div className="flex justify-end gap-2">
     <Button variant="ghost" size="sm" disabled={saving} onClick={() => onOpenChange(false)}>Cancelar</Button>
     <Button size="sm" disabled={saving || resolving !== null} onClick={() => { void confirm(); }}>{saving && <Loader2 className="animate-spin"/>}Guardar</Button>
    </div>
   </div>
  </SheetContent>
 </Sheet>;
}
