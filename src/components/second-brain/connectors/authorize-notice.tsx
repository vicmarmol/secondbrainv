import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import type { AuthorizeNotice } from './types';

/**
 * Optional step before "autorizar": tells the user what the provider's window will show.
 * "Continuar" must start the authorisation inside its click, so the browser allows the consent window.
 */
export function AuthorizeNoticeDialog({ notice, open, onOpenChange, onContinue }: { notice: AuthorizeNotice; open: boolean; onOpenChange: (open: boolean) => void; onContinue: () => void }) {
 return <AlertDialog open={open} onOpenChange={onOpenChange}><AlertDialogContent>
  <AlertDialogHeader>
   <AlertDialogTitle>{notice.title}</AlertDialogTitle>
   <AlertDialogDescription>{notice.text}</AlertDialogDescription>
  </AlertDialogHeader>
  <p className="rounded-md border border-border bg-muted/40 p-3 text-sm"><span className="font-medium">Cómo seguir: </span>{notice.how}</p>
  <AlertDialogFooter>
   <AlertDialogCancel>Cancelar</AlertDialogCancel>
   <AlertDialogAction onClick={onContinue}>{notice.confirm}</AlertDialogAction>
  </AlertDialogFooter>
 </AlertDialogContent></AlertDialog>;
}
