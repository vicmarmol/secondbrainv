import { Brain, LoaderCircle } from 'lucide-react';

export function SessionLoading() {
 return <div className="session-loading" role="status" aria-label="Comprobando sesión">
  <div className="session-loading-brand"><span className="brand-mark"><Brain size={28} aria-hidden="true"/></span><span>Second Brain</span></div>
  <LoaderCircle className="session-loading-indicator" size={18} aria-hidden="true"/>
 </div>;
}