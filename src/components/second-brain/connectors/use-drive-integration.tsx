import { useCallback, useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { beginDriveSync, completeDriveConnect, disconnectDrive, getDriveState, startDriveConnect, stepDriveSync, type DriveState } from '@/services/drive';
import { driveSummaryLines, driveSummaryOf, driveTypeLabel, unsupportedLabel } from '@/lib/drive-sync';
import { folderCountLabel } from '@/lib/drive-folders';
import { authorizeDrive } from '../drive-authorize';
import { DriveFolderPicker } from '../drive-folder-picker';
import type { SourceIntegration, SourceIntegrationInput } from './types';

/** Google Drive: what to index is chosen in our own folder picker, opened right after authorising and from "Editar". */
export function useDriveIntegration({ lastRun, onSelectionSaved }: SourceIntegrationInput): SourceIntegration {
 const fetchState = useServerFn(getDriveState);
 const begin = useServerFn(beginDriveSync);
 const step = useServerFn(stepDriveSync);
 const startConnect = useServerFn(startDriveConnect);
 const completeConnect = useServerFn(completeDriveConnect);
 const disconnect = useServerFn(disconnectDrive);
 const [state, setState] = useState<DriveState | null>(null);
 const [loadError, setLoadError] = useState<string | null>(null);
 const [pickerOpen, setPickerOpen] = useState(false);
 const [listOpen, setListOpen] = useState(false);
 const reload = useCallback(async () => { setState(await fetchState()); }, [fetchState]);
 useEffect(() => { reload().catch(() => setLoadError('No se ha podido comprobar la conexión de Google Drive.')); }, [reload]);

 const connected = state?.connected === true;
 const folders = state?.folders ?? [];
 const summary = lastRun ? driveSummaryOf(lastRun.progress) : null;
 const unsupported = folders.length ? summary?.unsupported ?? 0 : 0;
 const listed = summary?.unsupportedFiles ?? [];
 return {
  name: 'Google Drive', libraryParam: 'drive', tagline: 'Tus documentos y PDFs · Solo lectura',
  loaded: state !== null, loadError, connected, canDisconnect: connected,
  account: state?.email ?? null, connectedAt: state?.connectedAt ?? null, needsReauth: state?.needsReauth === true,
  notices: unsupported > 0 ? [{ id: 'unsupported', text: unsupportedLabel(unsupported), action: { label: 'Ver cuáles', onClick: () => setListOpen(true) } }] : [],
  indexed: {
   summary: folders.length ? folderCountLabel(folders.length) : null,
   items: folders.map(folder => ({ id: folder.id, label: folder.path })),
   prompt: folders.length ? null : { text: 'Elige qué carpetas quieres indexar', action: 'Elegir carpetas' },
  },
  selection: 'picker', canSync: folders.length > 0,
  progressLabel: progress => `${progress.processed} ${progress.processed === 1 ? 'archivo revisado' : 'archivos revisados'}`,
  // The per-type breakdown is saved with the run, which the card has reloaded by the time the sync ends.
  resultLines: progress => summary ? driveSummaryLines(summary) : [`${progress.newDocuments} documentos nuevos · ${progress.updatedDocuments} actualizados`],
  disconnectDescription: `Se retirará el permiso de Second Brain en tu cuenta de Google${state?.email ? ` (${state.email})` : ''} y se borrará de aquí. Tus archivos de Drive no se modifican.`,
  authorize: () => authorizeDrive(startConnect, completeConnect),
  editSelection() { setPickerOpen(true); },
  begin, step, disconnect, reload,
  extras: <>
   {connected && <DriveFolderPicker open={pickerOpen} onOpenChange={setPickerOpen} initial={folders} onSaved={saved => {
    setState(current => current ? { ...current, folders: saved } : current);
    toast.success(saved.length ? 'Carpetas guardadas. Sincronizando…' : 'Sin carpetas seleccionadas');
    onSelectionSaved();
   }}/>}
   <Dialog open={listOpen} onOpenChange={setListOpen}><DialogContent>
    <DialogHeader><DialogTitle>Archivos no compatibles</DialogTitle><DialogDescription>Están en tus carpetas elegidas, pero de momento solo se indexan documentos y presentaciones de Google y PDF.</DialogDescription></DialogHeader>
    {listed.length === 0
     ? <p className="text-sm text-muted-foreground">La lista de nombres estará disponible después de la próxima sincronización.</p>
     : <ul className="max-h-80 space-y-1.5 overflow-y-auto text-sm">{listed.map((file, index) => <li key={`${index}-${file.name}`} className="flex items-baseline justify-between gap-3"><span className="min-w-0 break-words">{file.name}</span><span className="shrink-0 text-xs text-muted-foreground">{driveTypeLabel(file.mimeType, file.name)}</span></li>)}</ul>}
    {listed.length > 0 && unsupported > listed.length && <p className="text-xs text-muted-foreground">Y {unsupported - listed.length} más.</p>}
   </DialogContent></Dialog>
  </>,
 };
}
