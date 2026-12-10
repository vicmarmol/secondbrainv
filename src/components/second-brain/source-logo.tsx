import type { ReactNode } from 'react';
import { sourceDisplayName } from '@/lib/library-links';
import { cn } from '@/lib/utils';

export type SourceLogoSize = 'sm' | 'md' | 'lg';

const sizes: Record<SourceLogoSize, number> = { sm: 16, md: 20, lg: 28 };
const officialNames = { notion: 'Notion', drive: 'Google Drive', calendar: 'Google Calendar', garmin: 'Garmin Connect' } as const;

type SourceLogoProps = {
 source: string;
 size?: SourceLogoSize;
 showName?: boolean;
 className?: string;
};

function sourceKind(source: string): 'notion' | 'drive' | 'calendar' | 'garmin' | 'neutral' {
 const value = source.trim().toLowerCase().replaceAll('_', ' ');
 if (value === 'notion') return 'notion';
 if (value === 'drive' || value === 'google drive') return 'drive';
 if (value === 'calendar' || value === 'google calendar') return 'calendar';
 if (value === 'garmin' || value === 'garmin connect') return 'garmin';
 return 'neutral';
}

function NotionMark() {
 return <path fill="currentColor" d="M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.327-.98-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.122v13.953c0 .746.373 1.026 1.213.98l14.523-.84c.841-.046.935-.56.935-1.166V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.746.327-.746.976zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.607.327-1.166.514-1.634.514-.747 0-.934-.234-1.494-.933l-4.577-7.186v6.952l1.448.327s0 .84-1.168.84l-3.22.186c-.094-.187 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.454-.233 4.764 7.279v-6.44l-1.215-.14c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.254 2.986c.7.514.934.653.934 1.166v16.006c0 .84-.327 1.306-1.306 1.446l-15.213.887c-.887.047-1.4-.14-1.866-.7L1.15 19.137c-.467-.653-.7-1.213-.7-1.866V2.758c0-.84.54-1.54 1.486-1.723z"/>;
}

function DriveMark() {
 return <>
  <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="var(--drive-blue)"/>
  <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0-1.2 4.5h27.5z" fill="var(--drive-green)"/>
  <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="var(--drive-red)"/>
  <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="var(--drive-dark-green)"/>
  <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="var(--drive-light-blue)"/>
  <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="var(--drive-yellow)"/>
 </>;
}

function CalendarMark() {
 return <>
  <rect x="3" y="4" width="42" height="40" rx="6" fill="var(--calendar-blue)"/>
  <path d="M39 4h3a3 3 0 0 1 3 3v5h-6z" fill="var(--calendar-green)"/>
  <path d="M39 12h6v12h-6z" fill="var(--calendar-yellow)"/>
  <path d="M39 24h6v13a7 7 0 0 1-7 7h-6l7-7z" fill="var(--calendar-red)"/>
  <path d="M3 10a6 6 0 0 1 6-6h30v8H3z" fill="var(--calendar-light-blue)"/>
  <text x="23" y="32" fill="var(--primary-foreground)" fontFamily="Arial, sans-serif" fontSize="21" fontWeight="700" textAnchor="middle">31</text>
 </>;
}

function GarminMark() {
 return <path d="M24 3 46 42H2Z" fill="var(--garmin-blue)"/>;
}

function NeutralMark() {
 return <path d="M8 7V3m8 4V3M5 7h14v4a7 7 0 0 1-7 7v3m-4 0h8" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>;
}

/** Official inline marks, kept local so source icons need no remote image or runtime service. */
export function SourceLogo({ source, size = 'md', showName = false, className }: SourceLogoProps) {
 const kind = sourceKind(source);
 const name = kind === 'neutral' ? sourceDisplayName(source) : officialNames[kind];
 const pixels = sizes[size];
 const viewBox = kind === 'drive' ? '0 0 87.3 78' : kind === 'calendar' || kind === 'garmin' ? '0 0 48 48' : '0 0 24 24';
 const marks: Record<typeof kind, ReactNode> = {
  notion: <NotionMark/>, drive: <DriveMark/>, calendar: <CalendarMark/>, garmin: <GarminMark/>, neutral: <NeutralMark/>,
 };
 return <span
  className={cn('source-logo', className)}
  data-source={kind}
  role={showName ? undefined : 'img'}
  aria-label={showName ? undefined : name}
  title={showName ? undefined : name}
 >
  <svg width={pixels} height={pixels} viewBox={viewBox} aria-hidden="true" focusable="false">{marks[kind]}</svg>
  {showName && <span className="source-logo-name">{name}</span>}
 </span>;
}
