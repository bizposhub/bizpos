import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../../lib/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'default' | 'sidebar' | 'compact' | 'topbar';
  className?: string;
}

export function PWAInstallButton({ variant = 'default', className = '' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const buttonClasses =
    variant === 'sidebar'
      ? `min-h-[42px] w-full inline-flex items-center justify-start gap-3 px-3 rounded-xl text-sm font-semibold text-white bg-white/15 hover:bg-white/25 transition-colors ${className}`
      : variant === 'topbar'
        ? `min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white text-[#00704A] text-[11px] font-bold hover:bg-[#EAF4EF] transition-colors whitespace-nowrap shrink-0 ${className}`
        : variant === 'compact'
          ? `min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-[#D4DFD9] text-xs font-bold text-[#00704A] hover:bg-[#EAF4EF] transition-colors whitespace-nowrap shrink-0 ${className}`
          : `min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#D4DFD9] text-sm font-bold text-[#00704A] hover:bg-[#EAF4EF] transition-colors whitespace-nowrap shrink-0 ${className}`;

  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={buttonClasses}>
        {variant === 'sidebar' ? (
          <span className="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
            <Download className="w-4 h-4" />
          </span>
        ) : (
          <Download className={variant === 'topbar' ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
        )}
        <span>{variant === 'topbar' ? 'Pasang' : 'Pasang Aplikasi'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setShowIOSGuide(true)} className={buttonClasses}>
          {variant === 'sidebar' ? (
            <span className="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center shrink-0">
              <Share className="w-4 h-4" />
            </span>
          ) : (
            <Share className="w-4 h-4 shrink-0" />
          )}
          <span>Pasang di iPhone</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E1512]/50 backdrop-blur-xs p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Cara pasang BizPOS di iPhone atau iPad"
          >
            <div className="w-full max-w-sm rounded-2xl bg-white border border-[#E0E8E3] p-6 shadow-2xl text-[#0E1512]">
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-display text-lg font-bold text-[#0E1512]">
                  Pasang di iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan"
                  className="w-8 h-8 rounded-lg bg-[#F2F5F3] text-[#52635B] hover:text-[#0E1512] flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-[#52635B] list-decimal list-inside">
                <li>
                  Ketuk tombol <strong className="text-[#0E1512]">Bagikan</strong> (Share) di bilah Safari.
                </li>
                <li>
                  Gulir ke bawah lalu pilih{' '}
                  <strong className="text-[#0E1512]">Tambahkan ke Layar Utama</strong>.
                </li>
                <li>
                  Ketuk <strong className="text-[#0E1512]">Tambah</strong>. Aplikasi akan otomatis
                  memperbarui diri setiap ada versi baru.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[42px] rounded-xl bg-[#00704A] text-white text-sm font-bold hover:bg-[#005A3B] transition-colors"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
