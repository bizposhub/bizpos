import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../lib/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-[#0E1512] border border-[#00704A]/40 px-3.5 py-2 text-xs font-semibold text-white shadow-xl"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#8DD3B4] shrink-0" />
      <span>Sedang offline — menampilkan data tersimpan sementara.</span>
    </div>
  );
}
