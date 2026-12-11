import { cn } from '@/lib/utils';

const TANGLE = 'M10 22C8 14 22 10 24 18C26 26 12 32 10 26C8 18 26 16 26 26C26 34 12 34 14 26C16 20 24 22 28 24';

/**
 * The Hilo brand. `full` is the logotype (tangle, thread and the word, set in the app's own typeface) for headers and
 * the sidebar; `mark` is the symbol alone on a blue rounded square, for small places. The word and the end dot follow
 * the text colour, so they turn white on dark backgrounds; the thread is blue, lighter in dark mode (styles.css).
 * `decorative` hides it from assistive technology when what surrounds it already names it.
 */
export function HiloLogo({ variant = 'full', height = 44, size = 32, decorative = false, animated = false, className }: { variant?: 'full' | 'mark'; /** Height of the logotype. */ height?: number; /** Side of the mark. */ size?: number; decorative?: boolean; /** Draws the thread once on load (landing header only); static under prefers-reduced-motion. */ animated?: boolean; className?: string }) {
 const label = decorative ? { 'aria-hidden': true as const } : { role: 'img', 'aria-label': 'Hilo' };
 if (variant === 'mark') return <svg {...label} viewBox="0 0 48 48" width={size} height={size} className={cn('hilo-mark', className)} xmlns="http://www.w3.org/2000/svg">
  <rect width="48" height="48" rx="13" fill="#2F62E8"/>
  <g transform="translate(-1 2)">
   <path d={`${TANGLE}L40 24`} fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/>
   <circle cx="41.5" cy="24" r="3" fill="#fff"/>
  </g>
 </svg>;
 return <svg {...label} viewBox="0 0 132 56" height={height} width={height * 132 / 56} className={cn('hilo-logo', animated && 'hilo-logo-animated', className)} xmlns="http://www.w3.org/2000/svg">
  <text x="40" y="38" fontSize="40" fontWeight="700" letterSpacing="-1.4" fill="currentColor" style={{ fontFamily: 'inherit' }}>Hilo</text>
  <g transform="translate(-3 -1) scale(1.2)">
   <path className="hilo-thread" d={`${TANGLE}C32 26 32 40 40 40L104 40`} fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" {...(animated ? { pathLength: 1 } : {})}/>
   <circle className="hilo-dot" cx="106.5" cy="40" r="2.8" fill="currentColor"/>
  </g>
 </svg>;
}
