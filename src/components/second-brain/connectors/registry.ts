import type { Source } from '@/types/second-brain';
import type { UseSourceIntegration } from './types';
import { useCalendarIntegration } from './use-calendar-integration';
import { useDriveIntegration } from './use-drive-integration';
import { useGarminIntegration } from './use-garmin-integration';
import { useNotionIntegration } from './use-notion-integration';

/** Every integration with a real connection. A new source is added here and nowhere else in the Connections page. */
export const sourceIntegrations: Partial<Record<Source, UseSourceIntegration>> = {
 Notion: useNotionIntegration,
 Drive: useDriveIntegration,
 Calendar: useCalendarIntegration,
 Garmin: useGarminIntegration,
};
