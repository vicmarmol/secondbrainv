import { cn } from '@/lib/utils';

/**
 * The app's loading indicator: the Hilo tangle draws itself, then unravels to the right, in a loop (styles.css).
 * `label` shows under it in small grey text, or beside it with `inline`. `decorative` hides it from assistive
 * technology when its container already announces the wait.
 */
export function HiloLoader({ size = 48, label, inline = false, decorative = false, className }: { size?: number; label?: string; inline?: boolean; decorative?: boolean; className?: string }) {
 const status = decorative ? {} : { role: 'status', 'aria-label': label ?? 'Cargando' };
 return <span {...status} className={cn('hilo-loader-wrap', inline && 'hilo-loader-inline', className)}>
  <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
   <path className="hilo-loader" pathLength={100} d="M10 22C8 14 22 10 24 18C26 26 12 32 10 26C8 18 26 16 26 26C26 34 12 34 14 26C16 20 24 22 28 24L44 24" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
  {label && <span className="hilo-loader-label">{label}</span>}
 </span>;
}
