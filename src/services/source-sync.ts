import type { SyncProgress } from '@/lib/sync/types';
export type { SyncProgress };

/** Runs one sync of any source to the end, step by step. The view supplies router-aware calls; components never access storage or secrets. */
export async function runSourceSync(
 begin: () => Promise<string>,
 step: (input: { data: { runId: string } }) => Promise<SyncProgress>,
 onProgress: (progress: SyncProgress) => void,
) {
 const runId = await begin();
 for (;;) {
  const progress = await step({ data: { runId } });
  onProgress(progress);
  if (progress.error) throw new Error(progress.error);
  if (progress.done) return progress;
 }
}
