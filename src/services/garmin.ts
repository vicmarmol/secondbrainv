import { getGarminState } from '@/lib/garmin.functions';
export { getGarminState, saveGarminKey, disconnectGarmin } from '@/lib/garmin.functions';
export type GarminState = Awaited<ReturnType<typeof getGarminState>>;
export { beginGarminSync, stepGarminSync } from '@/lib/garmin-sync.functions';
