import { useState } from 'react';
import {
  ArrowRight,
  LogIn,
  QrCode,
  ReceiptText,
  Search,
  ShieldCheck,
  Store,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { HERO_IMAGE } from '../lib/constants';
import { PWAInstallButton } from './ui/PWAInstallButton';

interface LandingViewProps {
  onSignIn: () => void;
  onOpenTrack: (code: string) => void;
  onOpenCatalogSlug: (slug: string) => void;
  authLoading: boolean;
  isSignedIn: boolean;
  onEnterWorkspace: () => void;
}

const PREVIEW_FLOW_DATA = [
  { hari: 'Sen', omzet: 1450 },
  { hari: 'Sel', omzet: 1920 },
  { hari: 'Rab', omzet: 1680 },
  { hari: 'Kam', omzet: 2340 },
  { hari: 'Jum', omzet: 2980 },
  { hari: 'Sab', omzet: 3420 },
  { hari: 'Min', omzet: 2810 },
];

export function LandingView({
  onSignIn,
  onOpenTrack,
  onOpenCatalogSlug,
  authLoading,
  isSignedIn,
  onEnterWorkspace,
}: LandingViewProps) {
  const [trackInput, setTrackInput] = useState('');
  const [slugInput, setSlugInput] = useState('');

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (trackInput.trim()) onOpenTrack(trackInput.trim().toUpperCase());
  };

  const handleSlugSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (slugInput.trim()) onOpenCatalogSlug(slugInput.trim().toLowerCase());
  };

  return (
    <div className="min-h-screen bg-[#F2F5F3] text-[#0E1512] flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-md border-b border-[#E0E8E3]">
        <div className="max-w-7xl mx-auto px-5 md:px-8 h-full flex items-center justify-between gap-6">
          <a
            href="#/"
            className="font-display text-xl font-extrabold tracking-tight text-[#00704A] whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span className="w-8 h-8 rounded-lg bg-[#00704A] text-white text-xs font-extrabold flex items-center justify-center">
              BP
            </span>
            <span className="text-[#0E1512]">BizPOS</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-[#52635B]">
            <a href="#grafik" className="hover:text-[#00704A] transition-colors whitespace-nowrap shrink-0">
              Laporan
            </a>
            <a href="#alur" className="hover:text-[#00704A] transition-colors whitespace-nowrap shrink-0">
              Cara Kerja
            </a>
            <a href="#akses" className="hover:text-[#00704A] transition-colors whitespace-nowrap shrink-0">
              Peran
            </a>
            <a href="#lacak" className="hover:text-[#00704A] transition-colors whitespace-nowrap shrink-0">
              Lacak
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              disabled={authLoading}
              onClick={isSignedIn ? onEnterWorkspace : onSignIn}
              className="ui-coral-btn min-h-[40px] inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-bold active:scale-[0.98] whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {isSignedIn ? (
                <>
                  Buka Panel
                  <ArrowRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  Daftar / Masuk
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero inspired by the crisp emerald coffee reference & arched photo frame */}
        <section className="max-w-7xl mx-auto px-5 md:px-8 py-12 md:py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-bold text-[#00704A] uppercase tracking-wider animate-hero-reveal">
                Kasir web &amp; pesan meja QR untuk UMKM
              </p>
              <h1 className="animate-hero-reveal animate-hero-delay-1 font-display text-[clamp(2.3rem,4.5vw,3.75rem)] font-extrabold leading-[1.08] tracking-tight text-[#0E1512] text-balance">
                Kelola <span className="text-[#00704A]">Pesanan</span> Lebih Cepat &amp; Rapi Setiap Hari.
              </h1>
              <p className="animate-hero-reveal animate-hero-delay-2 text-[15px] md:text-base text-[#52635B] leading-relaxed max-w-[54ch]">
                Pelanggan memesan sendiri lewat QR tanpa membuat akun. Kasir memeriksa pembayaran dan mencetak struk. Pemilik memantau omzet, stok menipis, serta ringkasan penjualan harian.
              </p>

              <div className="animate-hero-reveal animate-hero-delay-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={isSignedIn ? onEnterWorkspace : onSignIn}
                  className="ui-coral-btn group min-h-[48px] inline-flex items-center justify-center gap-2.5 px-7 py-2.5 rounded-xl text-sm font-bold active:scale-[0.98] whitespace-nowrap"
                >
                  {isSignedIn ? 'Buka Ringkasan Usaha' : 'Daftar / Masuk dengan Google'}
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                </button>
                <a
                  href="#lacak"
                  className="ui-sun-btn min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap"
                >
                  Cek Pesanan
                </a>
              </div>
            </div>

            {/* Iconic arched dome frame matching the reference bottom-left screen */}
            <div className="lg:col-span-6 animate-hero-reveal animate-hero-delay-2 flex justify-center">
              <div className="relative w-full max-w-[460px] rounded-[28px] bg-white border border-[#E0E8E3] p-5 sm:p-6 shadow-[0_24px_50px_-28px_rgba(14,21,18,0.22)]">
                <div className="rounded-t-full border border-dashed border-[#00704A]/45 p-3 pb-0">
                  <div className="rounded-t-full overflow-hidden bg-[#EAF4EF] aspect-[4/3.6]">
                    <img
                      src={HERO_IMAGE}
                      alt="Suasana kafe dan meja kasir BizPOS"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-center gap-1.5 pt-4">
                  <span className="w-6 h-1.5 rounded-full bg-[#00704A]" />
                  <span className="w-2 h-1.5 rounded-full bg-[#D4DDD8]" />
                  <span className="w-2 h-1.5 rounded-full bg-[#D4DDD8]" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Sales Chart Preview & Workflow */}
        <section id="grafik" className="bg-white border-y border-[#E0E8E3]">
          <div className="max-w-7xl mx-auto px-5 md:px-8 py-16 md:py-20 space-y-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-4">
                <h2 className="font-display text-3xl font-extrabold text-[#0E1512] text-balance">
                  Rekap penjualan yang <span className="text-[#00704A]">mudah dibaca</span>
                </h2>
                <p className="text-sm text-[#52635B] leading-relaxed">
                  Pantau omzet mingguan, menu paling laku, metode bayar favorit, dan stok yang perlu segera ditambah. Buat ringkasan tertulis langsung dari angka penjualan toko Anda kapan saja.
                </p>
                <div className="grid grid-cols-2 gap-4 pt-2">
                  <div className="border-t border-[#E0E8E3] pt-3">
                    <p className="text-base font-bold text-[#0E1512]">Antrean langsung</p>
                    <p className="text-xs text-[#7A8B83] mt-0.5">Pesanan meja tampil tanpa muat ulang</p>
                  </div>
                  <div className="border-t border-[#E0E8E3] pt-3">
                    <p className="text-base font-bold text-[#00704A]">Ringkasan cepat</p>
                    <p className="text-xs text-[#7A8B83] mt-0.5">Disusun dari data toko sebenarnya</p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 ui-card-soft p-5 md:p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-sm font-bold text-[#0E1512]">Contoh grafik omzet 7 hari</h3>
                    <p className="text-xs text-[#7A8B83]">Angka ilustrasi dalam ribu rupiah</p>
                  </div>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={PREVIEW_FLOW_DATA} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="landingEmeraldGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#00704A" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#00704A" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E0E8E3" vertical={false} />
                      <XAxis dataKey="hari" stroke="#7A8B83" fontSize={12} tickLine={false} axisLine={false} />
                      <YAxis stroke="#7A8B83" fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}k`} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0E1512',
                          borderColor: '#1E2D26',
                          borderRadius: '12px',
                          color: '#FFFFFF',
                          fontSize: '12px',
                        }}
                        formatter={(val: unknown) => [`Rp ${Number(val).toLocaleString('id-ID')}.000`, 'Omzet']}
                      />
                      <Area
                        type="monotone"
                        dataKey="omzet"
                        stroke="#00704A"
                        strokeWidth={2.5}
                        fill="url(#landingEmeraldGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div id="alur" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-4">
              {[
                {
                  step: '01',
                  icon: QrCode,
                  title: 'Katalog & QR Meja',
                  desc: 'Pelanggan memesan tanpa login lewat tautan atau QR meja, lengkap dengan catatan item.',
                },
                {
                  step: '02',
                  icon: Store,
                  title: 'Antrean Pesanan',
                  desc: 'Status pesanan dan status pembayaran dicatat terpisah agar kasir tidak salah konfirmasi.',
                },
                {
                  step: '03',
                  icon: ReceiptText,
                  title: 'Pembayaran & Struk',
                  desc: 'Tunai hitung kembalian otomatis; non-tunai dikonfirmasi manual sebelum cetak struk.',
                },
                {
                  step: '04',
                  icon: ShieldCheck,
                  title: 'Stok & Laporan CSV',
                  desc: 'Stok habis terkunci otomatis, pembatalan tercatat rapi, laporan siap diekspor.',
                },
              ].map((item) => (
                <div key={item.step} className="ui-card-soft p-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#00704A]">
                      {item.step}
                    </span>
                    <span className="w-9 h-9 rounded-xl bg-[#00704A] text-white flex items-center justify-center">
                      <item.icon className="w-4 h-4" />
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[#0E1512]">{item.title}</h3>
                  <p className="text-xs text-[#52635B] leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Roles & Quick Lookup */}
        <section id="akses" className="max-w-7xl mx-auto px-5 md:px-8 py-16 md:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-7">
              <h2 className="font-display text-3xl font-extrabold text-[#0E1512] mb-6">
                Hak akses terpisah sesuai peran
              </h2>
              <div className="ui-card divide-y divide-[#E6ECE8] px-6">
                {[
                  {
                    role: 'Owner',
                    detail: 'Mengatur profil usaha, daftar menu dan harga, metode bayar, akun staf, serta melihat laporan dan ringkasan.',
                  },
                  {
                    role: 'Kasir',
                    detail: 'Mencatat transaksi langsung, menerima pesanan meja, memastikan pembayaran, dan mencetak struk.',
                  },
                  {
                    role: 'Staf',
                    detail: 'Melihat antrean dan mengubah status pengerjaan tanpa akses harga maupun laporan keuangan.',
                  },
                  {
                    role: 'Pelanggan',
                    detail: 'Membuka katalog lewat tautan atau QR meja tanpa akun, lalu memantau status pesanan.',
                  },
                ].map((r) => (
                  <div key={r.role} className="py-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4">
                    <div className="sm:col-span-3 font-bold text-sm text-[#00704A]">
                      {r.role}
                    </div>
                    <div className="sm:col-span-9 text-sm text-[#52635B] leading-relaxed">
                      {r.detail}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5">
              <div id="lacak" className="ui-dark-sheet rounded-3xl p-6 md:p-7 space-y-6 shadow-[0_24px_50px_-24px_rgba(14,21,18,0.4)]">
                <div>
                  <h3 className="font-display text-2xl font-extrabold text-white mb-1">
                    Untuk Pelanggan
                  </h3>
                  <p className="text-sm text-white/65">
                    Cek status pesanan atau buka menu toko langsung.
                  </p>
                </div>

                <form onSubmit={handleTrackSubmit} className="space-y-2.5">
                  <label htmlFor="track-code-input" className="block text-xs font-bold text-white/85">
                    Kode lacak pesanan
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="track-code-input"
                      type="text"
                      value={trackInput}
                      onChange={(e) => setTrackInput(e.target.value)}
                      placeholder="TRK7A9B2X"
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-white/10 border border-white/15 text-white placeholder:text-white/40 text-sm font-mono uppercase focus:border-[#00704A]"
                    />
                    <button
                      type="submit"
                      className="ui-coral-btn min-h-[44px] px-5 rounded-xl text-sm font-bold active:scale-[0.98] shrink-0 inline-flex items-center gap-1.5"
                    >
                      <Search className="w-4 h-4" />
                      Cek
                    </button>
                  </div>
                </form>

                <div className="h-px bg-white/10" />

                <form onSubmit={handleSlugSubmit} className="space-y-2.5">
                  <label htmlFor="slug-catalog-input" className="block text-xs font-bold text-white/85">
                    Nama tautan katalog toko
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="slug-catalog-input"
                      type="text"
                      value={slugInput}
                      onChange={(e) => setSlugInput(e.target.value)}
                      placeholder="kopi-senja"
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-white/10 border border-white/15 text-white placeholder:text-white/40 text-sm focus:border-[#00704A]"
                    />
                    <button
                      type="submit"
                      className="min-h-[44px] px-5 rounded-xl bg-white text-[#0E1512] hover:bg-[#EAF4EF] text-sm font-bold shrink-0 transition-colors"
                    >
                      Buka
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E0E8E3] bg-white">
        <div className="max-w-7xl mx-auto px-5 md:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#7A8B83]">
          <span className="font-display text-base font-extrabold text-[#00704A]">
            BizPOS
          </span>
          <span>Kasir dan pemesanan meja untuk usaha harian</span>
        </div>
      </footer>
    </div>
  );
}
