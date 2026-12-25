import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kendala saat memuat halaman.',
    };
  }

  componentDidCatch(error: Error) {
    console.error(`Tampilan mengalami kendala (${error?.name || 'Error'}).`);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F2F5F3] flex items-center justify-center p-6">
          <div className="max-w-md w-full ui-card p-8 text-center">
            <div className="w-12 h-12 rounded-xl bg-[#FDECEC] text-[#B42318] flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="font-display text-2xl font-extrabold text-[#0E1512] mb-2">
              Halaman mengalami kendala
            </h1>
            <p className="text-sm text-[#52635B] mb-6 leading-relaxed">
              Silakan muat ulang halaman untuk melanjutkan aktivitas di BizPOS.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ui-coral-btn inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2.5 rounded-xl text-sm font-bold"
            >
              <RotateCcw className="w-4 h-4" />
              Muat Ulang
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
