import { useState } from 'react';
import { Download, Loader2, RotateCcw, Save } from 'lucide-react';
import type { Business } from '../../types/pos';
import { BUSINESS_CATEGORIES } from '../../lib/constants';
import { exportBusinessBackup, updateBusinessSettings } from '../../lib/db';
import { parseUserFriendlyError } from '../../lib/firebase';
import { STORE_LOGO_UPLOAD_OPTIONS } from '../../lib/imageUpload';
import { ImageUploadField } from '../ui/ImageUploadField';

interface SettingsViewProps {
  business: Business;
  onUpdated: (next: Business) => void;
}

interface SettingsSnapshot {
  savedAt: string;
  data: {
    name: string;
    category: string;
    tagline: string;
    address: string;
    phone: string;
    logoUrl: string;
    receiptFooter: string;
    taxEnabled: boolean;
    taxRatePercent: number;
    allowCashierCancel: boolean;
    allowCashierReports: boolean;
    isActive: boolean;
    paymentMethods: Business['paymentMethods'];
  };
}

function readLocalJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocalJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or restricted mode errors.
  }
}

export function SettingsView({ business, onUpdated }: SettingsViewProps) {
  const [name, setName] = useState(business.name);
  const [category, setCategory] = useState(business.category);
  const [tagline, setTagline] = useState(business.tagline || '');
  const [address, setAddress] = useState(business.address || '');
  const [phone, setPhone] = useState(business.phone || '');
  const [logoUrl, setLogoUrl] = useState(business.logoUrl || '');
  const [receiptFooter, setReceiptFooter] = useState(business.receiptFooter || '');
  const [taxEnabled, setTaxEnabled] = useState(business.taxEnabled);
  const [taxRatePercent, setTaxRatePercent] = useState(String(business.taxRatePercent || 0));
  const [allowCashierCancel, setAllowCashierCancel] = useState(business.allowCashierCancel);
  const [allowCashierReports, setAllowCashierReports] = useState(business.allowCashierReports);
  const [isActive, setIsActive] = useState(business.isActive);
  const [pm, setPm] = useState(business.paymentMethods);
  const [saving, setSaving] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const backupMetaKey = `bizpos:last_backup:${business.id}`;
  const prevSettingsKey = `bizpos:prev_settings:${business.id}`;

  const [lastBackupAt, setLastBackupAt] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(backupMetaKey);
    } catch {
      return null;
    }
  });
  const [prevSnapshot, setPrevSnapshot] = useState<SettingsSnapshot | null>(() =>
    readLocalJson<SettingsSnapshot>(prevSettingsKey)
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSavedMsg('');
    setSaving(true);
    try {
      const snapshotBefore: SettingsSnapshot = {
        savedAt: new Date().toISOString(),
        data: {
          name: business.name,
          category: business.category,
          tagline: business.tagline || '',
          address: business.address || '',
          phone: business.phone || '',
          logoUrl: business.logoUrl || '',
          receiptFooter: business.receiptFooter || '',
          taxEnabled: business.taxEnabled,
          taxRatePercent: business.taxRatePercent || 0,
          allowCashierCancel: business.allowCashierCancel,
          allowCashierReports: business.allowCashierReports,
          isActive: business.isActive,
          paymentMethods: business.paymentMethods,
        },
      };

      const rate = Math.max(0, Math.min(30, Number(taxRatePercent) || 0));
      await updateBusinessSettings(business.id, {
        name,
        category,
        tagline,
        address,
        phone,
        logoUrl,
        receiptFooter,
        taxEnabled,
        taxRatePercent: taxEnabled ? rate : 0,
        allowCashierCancel,
        allowCashierReports,
        isActive,
        paymentMethods: pm,
      });

      writeLocalJson(prevSettingsKey, snapshotBefore);
      setPrevSnapshot(snapshotBefore);

      onUpdated({
        ...business,
        name: name.trim(),
        category,
        tagline: tagline.trim() || undefined,
        address: address.trim() || undefined,
        phone: phone.trim() || undefined,
        logoUrl: logoUrl || undefined,
        receiptFooter: receiptFooter.trim() || undefined,
        taxEnabled,
        taxRatePercent: taxEnabled ? rate : 0,
        allowCashierCancel,
        allowCashierReports,
        isActive,
        paymentMethods: pm,
      });
      setSavedMsg('Pengaturan usaha berhasil disimpan. Versi sebelumnya tetap tersimpan untuk dikembalikan kapan saja.');
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = async () => {
    setErrorMsg('');
    setSavedMsg('');
    setBackingUp(true);
    try {
      const snapshot = await exportBusinessBackup(business.id);
      const blob = new Blob([JSON.stringify(snapshot, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `cadangan-bizpos-${business.slug}-${dateStamp}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      const label = new Date().toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      setLastBackupAt(label);
      try {
        window.localStorage.setItem(backupMetaKey, label);
      } catch {
        // Ignore storage error
      }
      setSavedMsg(
        `Cadangan berhasil diunduh (${snapshot.products.length} menu, ${snapshot.orders.length} pesanan terbaru).`
      );
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Cadangan data belum berhasil dibuat. Coba sebentar lagi.'));
    } finally {
      setBackingUp(false);
    }
  };

  const handleRollbackSettings = async () => {
    if (!prevSnapshot) return;
    setErrorMsg('');
    setSavedMsg('');
    setRollingBack(true);
    try {
      const d = prevSnapshot.data;
      await updateBusinessSettings(business.id, d);
      setName(d.name);
      setCategory(d.category);
      setTagline(d.tagline);
      setAddress(d.address);
      setPhone(d.phone);
      setLogoUrl(d.logoUrl || '');
      setReceiptFooter(d.receiptFooter);
      setTaxEnabled(d.taxEnabled);
      setTaxRatePercent(String(d.taxRatePercent));
      setAllowCashierCancel(d.allowCashierCancel);
      setAllowCashierReports(d.allowCashierReports);
      setIsActive(d.isActive);
      setPm(d.paymentMethods);
      onUpdated({
        ...business,
        name: d.name,
        category: d.category,
        tagline: d.tagline || undefined,
        address: d.address || undefined,
        phone: d.phone || undefined,
        logoUrl: d.logoUrl || undefined,
        receiptFooter: d.receiptFooter || undefined,
        taxEnabled: d.taxEnabled,
        taxRatePercent: d.taxRatePercent,
        allowCashierCancel: d.allowCashierCancel,
        allowCashierReports: d.allowCashierReports,
        isActive: d.isActive,
        paymentMethods: d.paymentMethods,
      });
      setPrevSnapshot(null);
      try {
        window.localStorage.removeItem(prevSettingsKey);
      } catch {
        // Ignore storage error
      }
      setSavedMsg('Pengaturan berhasil dikembalikan ke versi sebelumnya.');
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err, 'Pengaturan sebelumnya belum bisa dipulihkan.'));
    } finally {
      setRollingBack(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-3xl">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#0E1512]">
          Pengaturan Usaha
        </h1>
        <p className="text-sm text-[#52635B]">
          Atur profil usaha, metode pembayaran non-tunai manual, pajak, dan izin kasir.
        </p>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-sm">
          {errorMsg}
        </div>
      )}
      {savedMsg && (
        <div className="p-3.5 rounded-xl bg-[#EAF4EF] border border-[#C6E0D3] text-[#005A3B] text-sm">
          {savedMsg}
        </div>
      )}

      {/* Business Profile */}
      <section className="bg-white border border-[#E0E8E3] rounded-2xl p-6 space-y-4">
        <h2 className="font-semibold text-base text-[#0E1512]">Profil Outlet</h2>
        <ImageUploadField
          label="Logo Profil Toko"
          helperText="Format JPG, PNG, atau WebP (otomatis dikompresi). Tampil di menu samping, katalog pelanggan, dan struk."
          value={logoUrl}
          onChange={setLogoUrl}
          options={STORE_LOGO_UPLOAD_OPTIONS}
          variant="circle"
          emptyLabel="Unggah Logo"
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#52635B] mb-1">Nama Usaha</label>
            <input
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#52635B] mb-1">Jenis Usaha</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
            >
              {BUSINESS_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-[#52635B] mb-1">Deskripsi Singkat</label>
          <input
            type="text"
            maxLength={160}
            value={tagline}
            onChange={(e) => setTagline(e.target.value)}
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#52635B] mb-1">Alamat</label>
            <input
              type="text"
              maxLength={240}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#52635B] mb-1">Telepon / WhatsApp</label>
            <input
              type="tel"
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm font-mono focus:border-[#00704A]"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-[#52635B] mb-1">Catatan Kaki Struk</label>
          <input
            type="text"
            maxLength={200}
            value={receiptFooter}
            onChange={(e) => setReceiptFooter(e.target.value)}
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
          />
        </div>
        <label className="flex items-center gap-2.5 text-sm pt-1 text-[#0E1512]">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            className="w-4 h-4 accent-[#00704A]"
          />
          Katalog publik aktif menerima pesanan
        </label>
      </section>

      {/* Payment Methods */}
      <section className="bg-white border border-[#E0E8E3] rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="font-semibold text-base text-[#0E1512]">Metode Pembayaran</h2>
          <p className="text-xs text-[#52635B] mt-0.5">
            Pembayaran non-tunai selalu dikonfirmasi manual oleh kasir setelah dana dipastikan diterima.
          </p>
        </div>

        <label className="flex items-center gap-2.5 text-sm font-medium text-[#0E1512]">
          <input
            type="checkbox"
            checked={pm.tunaiEnabled}
            onChange={(e) => setPm({ ...pm, tunaiEnabled: e.target.checked })}
            className="w-4 h-4 accent-[#00704A]"
          />
          Tunai (hitung kembalian otomatis)
        </label>

        <div className="space-y-2 pt-2 border-t border-[#E6ECE8]">
          <label className="flex items-center gap-2.5 text-sm font-medium text-[#0E1512]">
            <input
              type="checkbox"
              checked={pm.qrisEnabled}
              onChange={(e) => setPm({ ...pm, qrisEnabled: e.target.checked })}
              className="w-4 h-4 accent-[#00704A]"
            />
            QRIS (konfirmasi manual)
          </label>
          {pm.qrisEnabled && (
            <input
              type="text"
              maxLength={200}
              value={pm.qrisAccountInfo || ''}
              onChange={(e) => setPm({ ...pm, qrisAccountInfo: e.target.value })}
              placeholder="Instruksi pembayaran QRIS untuk pelanggan"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] bg-[#F2F5F3] text-xs focus:border-[#00704A]"
            />
          )}
        </div>

        <div className="space-y-2 pt-2 border-t border-[#E6ECE8]">
          <label className="flex items-center gap-2.5 text-sm font-medium text-[#0E1512]">
            <input
              type="checkbox"
              checked={pm.transferEnabled}
              onChange={(e) => setPm({ ...pm, transferEnabled: e.target.checked })}
              className="w-4 h-4 accent-[#00704A]"
            />
            Transfer Bank (konfirmasi manual)
          </label>
          {pm.transferEnabled && (
            <input
              type="text"
              maxLength={240}
              value={pm.transferBankInfo || ''}
              onChange={(e) => setPm({ ...pm, transferBankInfo: e.target.value })}
              placeholder="Contoh: BCA 1234567890 a.n. Kopi Lestari"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] bg-[#F2F5F3] text-xs focus:border-[#00704A]"
            />
          )}
        </div>

        <div className="space-y-2 pt-2 border-t border-[#E6ECE8]">
          <label className="flex items-center gap-2.5 text-sm font-medium text-[#0E1512]">
            <input
              type="checkbox"
              checked={pm.ewalletEnabled}
              onChange={(e) => setPm({ ...pm, ewalletEnabled: e.target.checked })}
              className="w-4 h-4 accent-[#00704A]"
            />
            Dompet Digital (konfirmasi manual)
          </label>
          {pm.ewalletEnabled && (
            <input
              type="text"
              maxLength={240}
              value={pm.ewalletInfo || ''}
              onChange={(e) => setPm({ ...pm, ewalletInfo: e.target.value })}
              placeholder="Contoh: GoPay / DANA / OVO 0812-3456-7890"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] bg-[#F2F5F3] text-xs focus:border-[#00704A]"
            />
          )}
        </div>
      </section>

      {/* Tax & Permissions */}
      <section className="bg-white border border-[#E0E8E3] rounded-2xl p-6 space-y-4">
        <h2 className="font-semibold text-base text-[#0E1512]">Pajak &amp; Kebijakan Izin</h2>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2.5 text-sm text-[#0E1512]">
            <input
              type="checkbox"
              checked={taxEnabled}
              onChange={(e) => setTaxEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#00704A]"
            />
            Aktifkan Pajak (mis. PB1 / PPN)
          </label>
          {taxEnabled && (
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={taxRatePercent}
                onChange={(e) => setTaxRatePercent(e.target.value)}
                className="w-20 min-h-[40px] px-3 rounded-lg border border-[#DCE5DF] font-mono text-sm"
              />
              <span className="text-sm text-[#52635B]">%</span>
            </div>
          )}
        </div>

        <label className="flex items-center gap-2.5 text-sm pt-2 border-t border-[#E6ECE8] text-[#0E1512]">
          <input
            type="checkbox"
            checked={allowCashierCancel}
            onChange={(e) => setAllowCashierCancel(e.target.checked)}
            className="w-4 h-4 accent-[#00704A]"
          />
          Izinkan kasir membatalkan pesanan (alasan tetap dicatat)
        </label>

        <label className="flex items-center gap-2.5 text-sm text-[#0E1512]">
          <input
            type="checkbox"
            checked={allowCashierReports}
            onChange={(e) => setAllowCashierReports(e.target.checked)}
            className="w-4 h-4 accent-[#00704A]"
          />
          Izinkan kasir melihat ringkasan omzet &amp; laporan
        </label>
      </section>

      <button
        type="submit"
        disabled={saving}
        className="ui-coral-btn min-h-[48px] inline-flex items-center gap-2 px-7 rounded-xl text-sm font-bold disabled:opacity-60"
      >
        <Save className="w-4 h-4" />
        {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
      </button>

      {/* Backup & Settings Restore */}
      <section className="bg-white border border-[#E0E8E3] rounded-2xl p-6 space-y-4">
        <div>
          <h2 className="font-semibold text-base text-[#0E1512]">Cadangan Data &amp; Pemulihan Pengaturan</h2>
          <p className="text-xs text-[#52635B] mt-0.5 leading-relaxed">
            Unduh salinan data usaha sebelum melakukan perubahan besar. Untuk mengembalikan versi aplikasi yang sedang live, gunakan riwayat rilis di panel hosting Anda.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <button
            type="button"
            disabled={backingUp}
            onClick={() => void handleDownloadBackup()}
            className="ui-sun-btn min-h-[44px] px-5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {backingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {backingUp ? 'Menyiapkan cadangan...' : 'Unduh Cadangan Data (.json)'}
          </button>

          {prevSnapshot && (
            <button
              type="button"
              disabled={rollingBack}
              onClick={() => void handleRollbackSettings()}
              className="min-h-[44px] px-5 rounded-xl bg-white border border-[#DCE5DF] text-xs font-bold text-[#0E1512] hover:bg-[#EAF4EF] hover:text-[#00704A] inline-flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {rollingBack ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
              {rollingBack ? 'Mengembalikan...' : 'Kembalikan pengaturan sebelumnya'}
            </button>
          )}
        </div>

        {lastBackupAt && (
          <p className="text-[11px] text-[#52635B]">
            Cadangan terakhir di perangkat ini: <span className="font-semibold text-[#0E1512]">{lastBackupAt}</span>
          </p>
        )}
      </section>
    </form>
  );
}
