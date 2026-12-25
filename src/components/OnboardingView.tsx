import { useState } from 'react';
import { ArrowRight, CheckCircle2, LogOut, Store, UserCheck } from 'lucide-react';
import { BUSINESS_CATEGORIES, ROLE_LABEL, slugify } from '../lib/constants';
import { acceptStaffInvite, createBusinessWithOwner, seedStarterCatalog } from '../lib/db';
import { parseUserFriendlyError } from '../lib/firebase';
import type { Business, StaffInvite } from '../types/pos';

interface OnboardingViewProps {
  uid: string;
  email: string;
  displayName: string;
  pendingInvites: StaffInvite[];
  onBusinessReady: (business: Business) => void;
  onInviteAccepted: () => void;
  onSignOut: () => void;
}

export function OnboardingView({
  uid,
  email,
  displayName,
  pendingInvites,
  onBusinessReady,
  onInviteAccepted,
  onSignOut,
}: OnboardingViewProps) {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [category, setCategory] = useState(BUSINESS_CATEGORIES[0]);
  const [tagline, setTagline] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [includeStarterMenu, setIncludeStarterMenu] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const handleNameChange = (val: string) => {
    setName(val);
    if (!slugTouched) setSlug(slugify(val));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError('Nama usaha minimal 2 karakter.');
      return;
    }
    const cleanSlug = slugify(slug || name);
    if (cleanSlug.length < 2) {
      setError('Alamat tautan katalog minimal 2 karakter.');
      return;
    }

    setSubmitting(true);
    try {
      const biz = await createBusinessWithOwner({
        ownerUid: uid,
        ownerEmail: email,
        ownerName: displayName,
        name: name.trim(),
        slug: cleanSlug,
        category,
        tagline: tagline.trim() || undefined,
        address: address.trim() || undefined,
        phone: phone.trim() || undefined,
      });
      if (includeStarterMenu) {
        await seedStarterCatalog(biz.id);
      }
      onBusinessReady(biz);
    } catch (err) {
      setError(parseUserFriendlyError(err, 'Gagal membuat profil usaha. Silakan coba lagi.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptInvite = async (invite: StaffInvite) => {
    setError('');
    setAcceptingId(invite.id);
    try {
      await acceptStaffInvite(invite, uid, email, displayName);
      onInviteAccepted();
    } catch (err) {
      setError(parseUserFriendlyError(err, 'Gagal menerima undangan.'));
    } finally {
      setAcceptingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F2F5F3] text-[#0E1512]">
      <header className="border-b border-[#E0E8E3] bg-white">
        <div className="max-w-4xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <span className="font-display text-2xl font-extrabold text-[#00704A]">BizPOS</span>
          <div className="flex items-center gap-4">
            <span className="hidden sm:inline text-xs text-[#52635B] truncate max-w-[220px]">
              {email}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#52635B] hover:bg-[#EAF4EF] hover:text-[#00704A]"
            >
              <LogOut className="w-4 h-4" />
              Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-5 py-10 md:py-14 space-y-8">
        {pendingInvites.length > 0 && (
          <section className="bg-[#0E1512] text-white rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#5BB893]">
              <UserCheck className="w-5 h-5" />
              <h2 className="font-semibold text-base">Undangan Tim Menunggu</h2>
            </div>
            <p className="text-sm text-white/75">
              Akun Anda diundang bergabung ke usaha berikut. Terima undangan untuk mulai bertugas.
            </p>
            <div className="space-y-3">
              {pendingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="bg-[#18241F] border border-white/10 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-semibold text-white">{inv.businessName}</p>
                    <p className="text-xs text-white/65 mt-0.5">
                      Peran: {ROLE_LABEL[inv.role]} · /{inv.businessSlug}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={acceptingId === inv.id}
                    onClick={() => handleAcceptInvite(inv)}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00704A] text-white text-sm font-semibold hover:bg-[#005A3B] transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    {acceptingId === inv.id ? 'Memproses...' : 'Terima Undangan'}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="bg-white border border-[#E0E8E3] rounded-2xl p-6 md:p-8 shadow-[0_14px_34px_-18px_rgba(14,21,18,0.12)]">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-[#00704A] text-white flex items-center justify-center shrink-0">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-3xl font-bold text-[#0E1512] leading-tight">
                Buat Profil Usaha Baru
              </h1>
              <p className="text-xs text-[#52635B]">
                Lengkapi informasi dasar untuk mulai menerima pesanan dan mencatat transaksi.
              </p>
            </div>
          </div>

          {error && (
            <div className="mt-5 p-3.5 rounded-xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleCreate} className="mt-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="biz-name" className="block text-xs font-medium text-[#52635B] mb-1.5">
                  Nama Usaha *
                </label>
                <input
                  id="biz-name"
                  type="text"
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  placeholder="Contoh: Kopi Lestari"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
                />
              </div>

              <div>
                <label htmlFor="biz-category" className="block text-xs font-medium text-[#52635B] mb-1.5">
                  Jenis Usaha *
                </label>
                <select
                  id="biz-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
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
              <label htmlFor="biz-slug" className="block text-xs font-medium text-[#52635B] mb-1.5">
                Tautan Katalog Publik (slug unik) *
              </label>
              <div className="flex items-center rounded-xl border border-[#DCE5DF] bg-[#F2F5F3] overflow-hidden focus-within:border-[#00704A]">
                <span className="px-3 text-xs text-[#52635B] font-mono border-r border-[#E0E8E3] shrink-0">
                  #/katalog/
                </span>
                <input
                  id="biz-slug"
                  type="text"
                  required
                  maxLength={60}
                  value={slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    setSlug(slugify(e.target.value));
                  }}
                  placeholder="kopi-lestari"
                  className="flex-1 min-h-[46px] px-3 bg-white text-sm font-mono focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="biz-tagline" className="block text-xs font-medium text-[#52635B] mb-1.5">
                Deskripsi Singkat
              </label>
              <input
                id="biz-tagline"
                type="text"
                maxLength={160}
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                placeholder="Contoh: Kopi seduh segar & sajian hangat setiap hari"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="biz-address" className="block text-xs font-medium text-[#52635B] mb-1.5">
                  Alamat Outlet
                </label>
                <input
                  id="biz-address"
                  type="text"
                  maxLength={240}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Jl. Melati No. 12, Bandung"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
                />
              </div>
              <div>
                <label htmlFor="biz-phone" className="block text-xs font-medium text-[#52635B] mb-1.5">
                  Telepon / WhatsApp
                </label>
                <input
                  id="biz-phone"
                  type="tel"
                  maxLength={40}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0812-3456-7890"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm font-mono focus:border-[#00704A]"
                />
              </div>
            </div>

            <label className="flex items-start gap-3 p-4 rounded-xl bg-[#EAF4EF]/65 border border-[#C6E0D3] cursor-pointer">
              <input
                type="checkbox"
                checked={includeStarterMenu}
                onChange={(e) => setIncludeStarterMenu(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#00704A]"
              />
              <div className="text-sm">
                <p className="font-semibold text-[#0E1512] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#00704A]" />
                  Tambahkan menu contoh &amp; 3 meja QR siap pakai
                </p>
                <p className="text-xs text-[#52635B] mt-0.5">
                  Berisi 3 kategori dan 5 produk UMKM dengan foto siap uji coba. Bisa diubah atau dihapus kapan saja.
                </p>
              </div>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#00704A] text-white text-sm font-semibold hover:bg-[#005A3B] transition-colors disabled:opacity-60"
            >
              {submitting ? 'Menyiapkan usaha...' : 'Buat Usaha & Mulai Gunakan BizPOS'}
              {!submitting && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
