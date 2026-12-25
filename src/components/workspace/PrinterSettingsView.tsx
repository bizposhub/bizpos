import { useEffect, useMemo, useState } from 'react';
import {
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  CheckCircle2,
  Loader2,
  Printer,
  RefreshCw,
} from 'lucide-react';
import type { Business } from '../../types/pos';
import {
  bluetoothPrinter,
  buildSamplePreviewLines,
  loadPrinterSettings,
  printTestReceipt,
  savePrinterSettings,
  type BluetoothPrinterState,
  type PrinterPaperWidth,
  type PrinterSettings,
} from '../../lib/printer';

interface PrinterSettingsViewProps {
  business: Business;
}

export function PrinterSettingsView({ business }: PrinterSettingsViewProps) {
  const [settings, setSettings] = useState<PrinterSettings>(() =>
    loadPrinterSettings(business.id),
  );
  const [btState, setBtState] = useState<BluetoothPrinterState>(() => bluetoothPrinter.getState());
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setSettings(loadPrinterSettings(business.id));
  }, [business.id]);

  useEffect(() => bluetoothPrinter.subscribe(setBtState), []);

  const updateSettings = (patch: Partial<PrinterSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      savePrinterSettings(business.id, next);
      return next;
    });
    setFeedback(null);
  };

  const handleConnect = async () => {
    setFeedback(null);
    const res = await bluetoothPrinter.connect();
    if (res.ok) {
      updateSettings({ lastDeviceName: res.deviceName });
      setFeedback({
        ok: true,
        text: `Berhasil terhubung ke ${res.deviceName || 'printer Bluetooth'}.`,
      });
    } else if (res.error) {
      setFeedback({ ok: false, text: res.error });
    }
  };

  const handleDisconnect = () => {
    bluetoothPrinter.disconnect();
    setFeedback({ ok: true, text: 'Koneksi printer Bluetooth diputuskan.' });
  };

  const handleTestPrint = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await printTestReceipt(business, settings);
      setFeedback({ ok: res.ok, text: res.message });
    } finally {
      setTesting(false);
    }
  };

  const previewLines = useMemo(
    () => buildSamplePreviewLines(business, settings),
    [business, settings],
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-[#0E1512]">
          Pengaturan <span className="text-[#00704A]">Printer Struk</span>
        </h1>
        <p className="text-sm text-[#52635B]">
          Hubungkan printer thermal Bluetooth, pilih cetak otomatis atau manual, dan atur lebar kertas struk.
        </p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-sm font-medium flex items-center gap-2 ${
            feedback.ok
              ? 'bg-[#EAF4EF] border-[#C6E0D3] text-[#005A3B]'
              : 'bg-[#FDECEC] border-[#F8CACA] text-[#B42318]'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-5">
          {/* Bluetooth Connection Card */}
          <div className="ui-card p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
                    btState.connected
                      ? 'bg-[#EAF4EF] text-[#00704A]'
                      : 'bg-[#F2F5F3] text-[#52635B]'
                  }`}
                >
                  {btState.connected ? (
                    <BluetoothConnected className="w-5 h-5" />
                  ) : (
                    <Bluetooth className="w-5 h-5" />
                  )}
                </span>
                <div>
                  <h2 className="font-bold text-base text-[#0E1512]">Printer Thermal Bluetooth</h2>
                  <p className="text-xs text-[#52635B]">
                    {btState.connected
                      ? `Terhubung ke ${btState.deviceName || 'Printer Bluetooth'}`
                      : settings.lastDeviceName
                        ? `Terakhir dipakai: ${settings.lastDeviceName} (belum terhubung)`
                        : 'Belum ada printer Bluetooth terhubung'}
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                  btState.connected
                    ? 'bg-[#EAF4EF] text-[#005A3B] border-[#C6E0D3]'
                    : 'bg-[#F6F9F7] text-[#52635B] border-[#DCE5DF]'
                }`}
              >
                {btState.connected ? 'Terhubung' : 'Siap Disambungkan'}
              </span>
            </div>

            {!btState.supported && (
              <div className="p-3 rounded-xl bg-[#FDF4E7] border border-[#F2D5A7] text-[#7A4A10] text-xs leading-relaxed">
                Browser ini belum mendukung pairing Bluetooth langsung. Untuk cetak Bluetooth tanpa kabel,
                buka BizPOS di Google Chrome / Microsoft Edge (Android, Windows, atau Mac). Di iPhone/Safari,
                Anda tetap bisa mencetak lewat opsi <strong>Cetak Browser</strong>.
              </div>
            )}

            {btState.error && (
              <p className="text-xs text-[#B42318] font-medium">{btState.error}</p>
            )}

            <div className="flex flex-wrap gap-2.5">
              {btState.connected ? (
                <>
                  <button
                    type="button"
                    disabled={testing}
                    onClick={() => void handleTestPrint()}
                    className="ui-coral-btn min-h-[42px] inline-flex items-center justify-center gap-2 px-4 rounded-xl text-sm font-bold disabled:opacity-60"
                  >
                    {testing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Printer className="w-4 h-4" />}
                    Tes Cetak Struk
                  </button>
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-white border border-[#DCE5DF] text-sm font-semibold text-[#52635B] hover:text-[#B42318] hover:border-[#F8CACA]"
                  >
                    <BluetoothOff className="w-4 h-4" />
                    Putuskan
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={btState.connecting}
                  onClick={() => void handleConnect()}
                  className="ui-coral-btn min-h-[42px] inline-flex items-center justify-center gap-2 px-4 rounded-xl text-sm font-bold disabled:opacity-60"
                >
                  {btState.connecting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Bluetooth className="w-4 h-4" />
                  )}
                  {btState.connecting ? 'Mencari Printer...' : 'Hubungkan Printer Bluetooth'}
                </button>
              )}
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-white border border-[#DCE5DF] text-sm font-semibold text-[#0E1512] hover:bg-[#EAF4EF]"
              >
                <RefreshCw className="w-4 h-4" />
                Tes Cetak Browser
              </button>
            </div>
          </div>

          {/* Print Mode & Automation */}
          <div className="ui-card p-5 space-y-5">
            <h2 className="font-bold text-base text-[#0E1512]">Mode Cetak &amp; Otomatisasi</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {([
                {
                  id: 'bluetooth',
                  title: 'Printer Bluetooth',
                  desc: 'Kirim langsung ke printer thermal ESC/POS',
                },
                {
                  id: 'browser',
                  title: 'Cetak Browser',
                  desc: 'Gunakan dialog cetak standar perangkat',
                },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => updateSettings({ mode: m.id })}
                  className={`p-3.5 rounded-2xl border text-left transition-all ${
                    settings.mode === m.id
                      ? 'bg-[#EAF4EF] border-[#00704A] ring-1 ring-[#00704A]/20'
                      : 'bg-[#F6F9F7] border-[#DCE5DF] hover:border-[#00704A]/40'
                  }`}
                >
                  <p className="text-sm font-bold text-[#0E1512]">{m.title}</p>
                  <p className="text-[11px] text-[#52635B] mt-0.5">{m.desc}</p>
                </button>
              ))}
            </div>

            <div className="space-y-3 pt-1">
              <label className="flex items-start justify-between gap-4 cursor-pointer">
                <div>
                  <p className="text-sm font-bold text-[#0E1512]">Cetak Struk Otomatis</p>
                  <p className="text-xs text-[#52635B]">
                    Begitu pembayaran di kasir selesai, struk langsung tercetak otomatis tanpa klik tambahan.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoPrint}
                  onChange={(e) => updateSettings({ autoPrint: e.target.checked })}
                  className="mt-1 w-5 h-5 accent-[#00704A] rounded shrink-0"
                />
              </label>

              <label className="flex items-start justify-between gap-4 cursor-pointer">
                <div>
                  <p className="text-sm font-bold text-[#0E1512]">Cadangan ke Cetak Browser</p>
                  <p className="text-xs text-[#52635B]">
                    Jika printer Bluetooth sedang terputus, otomatis buka dialog cetak browser agar layanan tidak terhenti.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoFallbackBrowser}
                  onChange={(e) => updateSettings({ autoFallbackBrowser: e.target.checked })}
                  className="mt-1 w-5 h-5 accent-[#00704A] rounded shrink-0"
                />
              </label>

              <label className="flex items-start justify-between gap-4 cursor-pointer">
                <div>
                  <p className="text-sm font-bold text-[#0E1512]">Buka Laci Kasir Otomatis</p>
                  <p className="text-xs text-[#52635B]">
                    Kirim sinyal buka laci uang (khusus printer yang tersambung kabel RJ11 ke laci kasir).
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.openDrawer}
                  onChange={(e) => updateSettings({ openDrawer: e.target.checked })}
                  className="mt-1 w-5 h-5 accent-[#00704A] rounded shrink-0"
                />
              </label>
            </div>
          </div>

          {/* Paper & Content */}
          <div className="ui-card p-5 space-y-4">
            <h2 className="font-bold text-base text-[#0E1512]">Ukuran Kertas &amp; Isi Struk</h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#0E1512] mb-1.5">Lebar Kertas</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {([58, 80] as PrinterPaperWidth[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => updateSettings({ paperWidth: w })}
                      className={`min-h-[40px] rounded-xl text-xs font-bold border ${
                        settings.paperWidth === w
                          ? 'bg-[#00704A] text-white border-[#00704A]'
                          : 'bg-[#F6F9F7] text-[#52635B] border-[#DCE5DF]'
                      }`}
                    >
                      {w}mm
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1512] mb-1.5">Jumlah Rangkap</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {([1, 2] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => updateSettings({ copies: c })}
                      className={`min-h-[40px] rounded-xl text-xs font-bold border ${
                        settings.copies === c
                          ? 'bg-[#00704A] text-white border-[#00704A]'
                          : 'bg-[#F6F9F7] text-[#52635B] border-[#DCE5DF]'
                      }`}
                    >
                      {c}x
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0E1512] mb-1.5">Spasi Bawah</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={settings.feedLines}
                  onChange={(e) =>
                    updateSettings({
                      feedLines: Math.max(1, Math.min(8, Number(e.target.value) || 3)),
                    })
                  }
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#DCE5DF] text-sm font-mono bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {([
                { key: 'showAddress', label: 'Tampilkan alamat' },
                { key: 'showPhone', label: 'Tampilkan telepon' },
                { key: 'showCustomer', label: 'Tampilkan pelanggan' },
                { key: 'showTrackingCode', label: 'Tampilkan kode lacak' },
              ] as const).map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#F6F9F7] border border-[#E0E8E3] cursor-pointer text-xs font-semibold text-[#0E1512]"
                >
                  <input
                    type="checkbox"
                    checked={settings[opt.key]}
                    onChange={(e) => updateSettings({ [opt.key]: e.target.checked })}
                    className="w-4 h-4 accent-[#00704A] rounded"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Live Thermal Receipt Preview */}
        <aside className="lg:col-span-5 lg:sticky lg:top-6">
          <div className="ui-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-sm text-[#0E1512]">Pratinjau Kertas Thermal</h2>
              <span className="font-mono text-[11px] font-bold text-[#00704A] bg-[#EAF4EF] px-2 py-0.5 rounded-lg">
                {settings.paperWidth}mm · {settings.paperWidth === 80 ? '48' : '32'} kar
              </span>
            </div>
            <div className="bg-[#0E1512] rounded-2xl p-4 overflow-x-auto">
              <div className="bg-white rounded-lg p-4 shadow-md mx-auto w-fit max-w-full">
                <pre className="font-mono text-[11px] leading-[1.45] text-[#0E1512] whitespace-pre">
                  {previewLines.join('\n')}
                </pre>
              </div>
            </div>
            <p className="text-[11px] text-[#7A8B83] leading-relaxed">
              Pengaturan printer disimpan di perangkat ini sehingga setiap kasir atau tablet bisa dipasangkan ke printer Bluetooth masing-masing.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
