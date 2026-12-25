import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, Plus, Trash2 } from 'lucide-react';
import type { Business, DiningTable, MemberRole } from '../../types/pos';
import { buildCatalogUrl } from '../../lib/constants';
import { addDiningTable, deleteDiningTable, listDiningTables } from '../../lib/db';
import { parseUserFriendlyError } from '../../lib/firebase';

interface QrViewProps {
  business: Business;
  role: MemberRole;
  onOpenCatalog: (slug: string, table?: string) => void;
}

function QrPreview({ url, filename }: { url: string; filename: string }) {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {
      width: 320,
      margin: 2,
      color: {
        dark: '#0E1512',
        light: '#FFFFFF',
      },
    })
      .then((res) => {
        if (active) setDataUrl(res);
      })
      .catch(() => {
        console.error('Kode QR belum bisa dibuat.');
      });
    return () => {
      active = false;
    };
  }, [url]);

  if (!dataUrl) {
    return <div className="w-48 h-48 rounded-xl bg-[#EAF4EF] mx-auto" />;
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="p-3 rounded-2xl bg-white border border-[#E0E8E3]">
        <img src={dataUrl} alt={`QR ${filename}`} className="w-44 h-44" />
      </div>
      <a
        href={dataUrl}
        download={`${filename}.png`}
        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-[#DCE5DF] text-xs font-medium text-[#0E1512] hover:bg-[#EAF4EF] hover:text-[#00704A]"
      >
        <Download className="w-3.5 h-3.5" />
        Unduh PNG
      </a>
    </div>
  );
}

export function QrView({ business, role, onOpenCatalog }: QrViewProps) {
  const isOwner = role === 'owner';
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [newTableLabel, setNewTableLabel] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const mainUrl = buildCatalogUrl(business.slug);

  useEffect(() => {
    void listDiningTables(business.id).then(setTables).catch(() => setTables([]));
  }, [business.id]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleAddTable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !newTableLabel.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const tbl = await addDiningTable(business.id, newTableLabel);
      setTables((prev) => [...prev, tbl].sort((a, b) => a.label.localeCompare(b.label, 'id')));
      setNewTableLabel('');
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTable = async (tableId: string) => {
    if (!isOwner) return;
    try {
      await deleteDiningTable(business.id, tableId);
      setTables((prev) => prev.filter((t) => t.id !== tableId));
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#0E1512]">
          Tautan &amp; QR Katalog
        </h1>
        <p className="text-sm text-[#52635B]">
          Bagikan tautan atau cetak QR agar pelanggan memesan langsung tanpa login. QR meja bersifat opsional.
        </p>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-sm">
          {errorMsg}
        </div>
      )}

      {/* Main Store QR */}
      <section className="bg-white border border-[#E0E8E3] rounded-2xl p-6 md:p-8 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
        <div className="md:col-span-5 flex justify-center">
          <QrPreview url={mainUrl} filename={`qr-katalog-${business.slug}`} />
        </div>
        <div className="md:col-span-7 space-y-4">
          <p className="text-xs font-semibold text-[#00704A]">QR Katalog Utama</p>
          <h2 className="font-display text-3xl font-bold text-[#0E1512]">
            {business.name}
          </h2>
          <p className="text-sm text-[#52635B] leading-relaxed">
            Cocok dipasang di meja kasir, bio media sosial, atau spanduk outlet agar pelanggan langsung melihat menu terbaru.
          </p>

          <div className="p-3 rounded-xl bg-[#F2F5F3] border border-[#E0E8E3] font-mono text-xs text-[#0E1512] break-all">
            {mainUrl}
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => handleCopy('main', mainUrl)}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 rounded-xl border border-[#DCE5DF] text-sm font-medium text-[#0E1512] hover:bg-[#EAF4EF] hover:text-[#00704A]"
            >
              {copiedKey === 'main' ? <Check className="w-4 h-4 text-[#00704A]" /> : <Copy className="w-4 h-4" />}
              {copiedKey === 'main' ? 'Tersalin' : 'Salin Tautan'}
            </button>
            <button
              type="button"
              onClick={() => onOpenCatalog(business.slug)}
              className="min-h-[44px] inline-flex items-center gap-2 px-5 rounded-xl bg-[#00704A] text-white text-sm font-semibold hover:bg-[#005A3B]"
            >
              <ExternalLink className="w-4 h-4" />
              Pratinjau Katalog
            </button>
          </div>
        </div>
      </section>

      {/* Optional Table QRs */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#0E1512]">
              QR Meja (Opsional)
            </h2>
            <p className="text-xs text-[#52635B]">
              Nomor meja akan terisi otomatis ketika pelanggan memindai QR meja ini.
            </p>
          </div>

          {isOwner && (
            <form onSubmit={handleAddTable} className="flex gap-2">
              <input
                type="text"
                required
                maxLength={30}
                value={newTableLabel}
                onChange={(e) => setNewTableLabel(e.target.value)}
                placeholder="Mis: Meja 04 / VIP 1"
                className="min-h-[42px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#00704A] text-white text-sm font-semibold whitespace-nowrap hover:bg-[#005A3B]"
              >
                <Plus className="w-4 h-4" />
                Tambah
              </button>
            </form>
          )}
        </div>

        {tables.length === 0 ? (
          <div className="bg-white border border-[#E0E8E3] rounded-2xl p-8 text-center text-sm text-[#52635B]">
            Belum ada QR meja dibuat. Anda tetap dapat menggunakan QR Katalog Utama.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {tables.map((t) => {
              const tableUrl = buildCatalogUrl(business.slug, t.label);
              return (
                <div
                  key={t.id}
                  className="bg-white border border-[#E0E8E3] rounded-2xl p-5 flex flex-col items-center gap-3"
                >
                  <div className="w-full flex items-center justify-between">
                    <span className="font-semibold text-base text-[#0E1512]">{t.label}</span>
                    {isOwner && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTable(t.id)}
                        aria-label={`Hapus ${t.label}`}
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-[#B42318] hover:bg-[#FDECEC]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <QrPreview url={tableUrl} filename={`qr-${business.slug}-${t.label.replace(/\s+/g, '-')}`} />
                  <div className="flex gap-2 w-full pt-1">
                    <button
                      type="button"
                      onClick={() => handleCopy(t.id, tableUrl)}
                      className="flex-1 min-h-[38px] rounded-lg border border-[#DCE5DF] text-xs font-medium text-[#0E1512] hover:bg-[#EAF4EF]"
                    >
                      {copiedKey === t.id ? 'Tersalin' : 'Salin'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCatalog(business.slug, t.label)}
                      className="flex-1 min-h-[38px] rounded-lg bg-[#0E1512] text-white text-xs font-medium hover:bg-[#1D2B25]"
                    >
                      Uji Meja
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
