import { HiloLoader } from '@/components/second-brain/hilo-loader';

export function SessionLoading() {
 return <div className="session-loading" role="status" aria-label="Comprobando sesión"><HiloLoader size={64} decorative/></div>;
}
