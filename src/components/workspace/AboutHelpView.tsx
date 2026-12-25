import { useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  HelpCircle,
  Info,
  Mail,
  Share,
  Smartphone,
} from 'lucide-react';
import { usePWAInstall } from '../../lib/usePWAInstall';

const SUPPORT_EMAIL = 'digitalserviceprint.io@gmail.com';
const APP_VERSION = 'V1.0';

interface FaqItem {
  q: string;
  a: string;
}

const FAQ_ITEMS: FaqItem[] = [
  {
    q: 'Bagaimana cara memasang BizPOS di layar utama HP?',
    a: 'Di Android (Chrome), ketuk tombol Pasang Aplikasi di atas atau ketuk ikon titik tiga (⋮) lalu pilih Tambahkan ke layar utama / Instal aplikasi. Di iPhone/iPad (Safari), ketuk tombol Bagikan lalu pilih Tambahkan ke Layar Utama.',
  },
  {
    q: 'Apakah aplikasi otomatis memperbarui diri saat ada versi baru?',
    a: 'Ya. Setiap kali ada perubahan versi terbaru, aplikasi yang sudah terpasang di HP maupun komputer akan mengunduh pembaruan secara otomatis di latar belakang.',
  },
  {
    q: 'Bagaimana cara menghubungkan printer struk Bluetooth?',
    a: 'Nyalakan printer thermal Bluetooth, lalu buka menu Printer di bilah samping. Tekan Sambungkan Printer dan pilih perangkat Anda. Gunakan browser Chrome di Android atau desktop agar fitur Bluetooth berjalan optimal.',
  },
  {
    q: 'Bagaimana cara mengaktifkan peringatan stok bahan baku?',
    a: 'Tambahkan bahan baku di menu Bahan Baku beserta batas stok minimumnya. Setelah itu, hubungkan resep bahan per porsi pada setiap menu di halaman Katalog. Kasir akan otomatis menerima peringatan saat stok menipis.',
  },
  {
    q: 'Bagaimana cara mengganti logo toko dan foto menu/kategori?',
    a: 'Owner dapat mengunggah logo toko di menu Pengaturan, serta mengunggah foto produk dan foto kategori langsung dari galeri perangkat melalui menu Katalog.',
  },
];

export function AboutHelpView() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [installNotice, setInstallNotice] = useState('');

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      setCopiedEmail(false);
    }
  };

  const handleInstallClick = async () => {
    setInstallNotice('');
    const accepted = await install();
    if (accepted) {
      setInstallNotice('BizPOS berhasil dipasang di perangkat Anda.');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#0E1512]">
          Tentang &amp; Bantuan
        </h1>
        <p className="text-sm text-[#52635B]">
          Informasi versi aplikasi, panduan pemasangan di perangkat mobile, dan kontak dukungan teknis.
        </p>
      </div>

      {/* App Identity Card */}
      <section className="bg-[#00704A] text-white rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-white text-[#00704A] font-display font-extrabold text-xl flex items-center justify-center shadow-md shrink-0">
              BP
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-2xl font-extrabold tracking-tight">
                  BizPOS
                </h2>
                <span className="px-2.5 py-0.5 rounded-lg bg-white/20 text-white font-mono text-xs font-bold">
                  {APP_VERSION}
                </span>
              </div>
              <p className="text-sm font-semibold text-white/95 mt-0.5">
                BizPOS Powered Microdata2r
              </p>
              <p className="text-xs text-white/75 mt-1">
                Kasir web &amp; katalog pesanan meja QR terpadu untuk UMKM.
              </p>
            </div>
          </div>
          <div className="sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-white/15 shrink-0">
            <p className="text-[11px] uppercase tracking-wider text-white/70 font-semibold">
              Versi Aplikasi
            </p>
            <p className="font-mono text-lg font-bold text-white">{APP_VERSION}</p>
            <p className="text-[11px] text-white/75 mt-1">Copyright 2026</p>
          </div>
        </div>
      </section>

      {/* Install Mobile App Card */}
      <section className="bg-white border border-[#E0E8E3] rounded-2xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#EAF4EF] text-[#00704A] flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold text-base text-[#0E1512]">
              Pasang di HP &amp; Tablet (Mobile App)
            </h2>
            <p className="text-xs text-[#52635B] mt-0.5 leading-relaxed">
              Gunakan BizPOS seperti aplikasi bawaan di layar utama Android maupun iPhone — lebih cepat dibuka, tampilan layar penuh, dan otomatis terupdate.
            </p>
          </div>
        </div>

        {installNotice && (
          <div className="p-3 rounded-xl bg-[#EAF4EF] border border-[#C6E0D3] text-[#005A3B] text-xs font-medium">
            {installNotice}
          </div>
        )}

        {isInstalled ? (
          <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#EAF4EF] border border-[#C6E0D3] text-[#005A3B] text-xs font-bold">
            <Check className="w-4 h-4" />
            BizPOS sudah terpasang di perangkat ini
          </div>
        ) : (
          <div className="space-y-4">
            {isInstallable && (
              <button
                type="button"
                onClick={() => void handleInstallClick()}
                className="min-h-[46px] inline-flex items-center justify-center gap-2 px-6 rounded-xl bg-[#00704A] text-white text-sm font-bold hover:bg-[#005A3B] transition-colors"
              >
                <Download className="w-4 h-4" />
                Pasang Aplikasi Sekarang
              </button>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className={`p-4 rounded-xl border ${!isIOS ? 'border-[#C6E0D3] bg-[#F6F9F7]' : 'border-[#E0E8E3] bg-white'}`}>
                <p className="text-xs font-bold text-[#0E1512] flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5 text-[#00704A]" />
                  Android (Google Chrome)
                </p>
                <ol className="mt-2 space-y-1 text-xs text-[#52635B] list-decimal list-inside leading-relaxed">
                  <li>Buka BizPOS lewat browser Chrome.</li>
                  <li>Ketuk ikon menu titik tiga (<strong className="text-[#0E1512]">⋮</strong>) di pojok kanan atas.</li>
                  <li>Pilih <strong className="text-[#0E1512]">Instal aplikasi</strong> atau <strong className="text-[#0E1512]">Tambahkan ke layar utama</strong>.</li>
                </ol>
              </div>
              <div className={`p-4 rounded-xl border ${isIOS ? 'border-[#C6E0D3] bg-[#F6F9F7]' : 'border-[#E0E8E3] bg-white'}`}>
                <p className="text-xs font-bold text-[#0E1512] flex items-center gap-1.5">
                  <Share className="w-3.5 h-3.5 text-[#00704A]" />
                  iPhone / iPad (Safari)
                </p>
                <ol className="mt-2 space-y-1 text-xs text-[#52635B] list-decimal list-inside leading-relaxed">
                  <li>Buka BizPOS lewat browser Safari.</li>
                  <li>Ketuk tombol <strong className="text-[#0E1512]">Bagikan</strong> (Share).</li>
                  <li>Pilih <strong className="text-[#0E1512]">Tambahkan ke Layar Utama</strong> lalu ketuk <strong className="text-[#0E1512]">Tambah</strong>.</li>
                </ol>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Help & Support Contact */}
      <section className="bg-white border border-[#E0E8E3] rounded-2xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#EAF4EF] text-[#00704A] flex items-center justify-center shrink-0">
            <HelpCircle className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold text-base text-[#0E1512]">
              Bantuan &amp; Dukungan Teknis
            </h2>
            <p className="text-xs text-[#52635B] mt-0.5 leading-relaxed">
              Mengalami kendala transaksi, koneksi printer Bluetooth, atau butuh bantuan pengaturan toko? Hubungi tim kami melalui email berikut.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#F6F9F7] border border-[#DCE5DF] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Mail className="w-5 h-5 text-[#00704A] shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[#52635B]">Email Bantuan</p>
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=Bantuan%20BizPOS%20V1.0`}
                className="font-mono text-sm font-bold text-[#0E1512] hover:text-[#00704A] break-all"
              >
                {SUPPORT_EMAIL}
              </a>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyEmail()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-white border border-[#DCE5DF] text-xs font-bold text-[#0E1512] hover:bg-[#EAF4EF] hover:text-[#00704A]"
            >
              {copiedEmail ? <Check className="w-3.5 h-3.5 text-[#00704A]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedEmail ? 'Tersalin' : 'Salin Email'}
            </button>
            <a
              href={`mailto:${SUPPORT_EMAIL}?subject=Bantuan%20BizPOS%20V1.0`}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#00704A] text-white text-xs font-bold hover:bg-[#005A3B]"
            >
              <Mail className="w-3.5 h-3.5" />
              Kirim Email
            </a>
          </div>
        </div>

        {/* FAQ Accordion */}
        <div className="pt-2 space-y-2">
          <p className="text-xs font-bold text-[#52635B] uppercase tracking-wider">
            Pertanyaan Umum
          </p>
          <div className="divide-y divide-[#E6ECE8] border border-[#E0E8E3] rounded-xl overflow-hidden">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="bg-white">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3 text-sm font-semibold text-[#0E1512] hover:bg-[#F6F9F7]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#52635B] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-3.5 text-xs text-[#52635B] leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer Legal Info */}
      <footer className="bg-white border border-[#E0E8E3] rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#52635B]">
        <div className="inline-flex items-center gap-2 font-semibold text-[#0E1512]">
          <Info className="w-4 h-4 text-[#00704A]" />
          <span>BizPOS Powered Microdata2r</span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px]">
          <span>Versi {APP_VERSION}</span>
          <span>·</span>
          <span>Copyright 2026</span>
        </div>
      </footer>
    </div>
  );
}
