import { useEffect, useState } from 'react';
import { MailPlus, UserX } from 'lucide-react';
import type { Business, BusinessMember, MemberRole, StaffInvite } from '../../types/pos';
import {
  createStaffInvite,
  listBusinessInvites,
  listBusinessMembers,
  revokeStaffInvite,
  updateMemberRoleOrStatus,
} from '../../lib/db';
import { parseUserFriendlyError } from '../../lib/firebase';
import { RoleLabel } from '../ui/StatusBadges';

interface TeamViewProps {
  business: Business;
  currentUid: string;
}

export function TeamView({ business, currentUid }: TeamViewProps) {
  const [members, setMembers] = useState<BusinessMember[]>([]);
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'kasir' | 'staf'>('kasir');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const load = async () => {
    try {
      const [m, i] = await Promise.all([
        listBusinessMembers(business.id),
        listBusinessInvites(business.id),
      ]);
      setMembers(m);
      setInvites(i);
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err));
    }
  };

  useEffect(() => {
    void load();
  }, [business.id]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setBusy(true);
    try {
      await createStaffInvite({
        business,
        email,
        role,
        invitedByUid: currentUid,
      });
      setSuccessMsg(`Undangan berhasil dikirim untuk ${email.trim().toLowerCase()}. Minta staf masuk dengan akun Google tersebut.`);
      setEmail('');
      await load();
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (member: BusinessMember, nextRole: MemberRole) => {
    if (member.uid === currentUid) return;
    setErrorMsg('');
    try {
      await updateMemberRoleOrStatus(business.id, member.uid, { role: nextRole });
      await load();
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err));
    }
  };

  const handleToggleStatus = async (member: BusinessMember) => {
    if (member.uid === currentUid) return;
    setErrorMsg('');
    try {
      await updateMemberRoleOrStatus(business.id, member.uid, {
        status: member.status === 'active' ? 'revoked' : 'active',
      });
      await load();
    } catch (err) {
      setErrorMsg(parseUserFriendlyError(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold text-[#0E1512]">
          Tim &amp; Hak Akses
        </h1>
        <p className="text-sm text-[#52635B]">
          Undang kasir atau staf melalui alamat email Google mereka. Akses langsung dipisahkan per usaha.
        </p>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-[#FDECEC] border border-[#F8CACA] text-[#B42318] text-sm">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-[#EAF4EF] border border-[#C6E0D3] text-[#005A3B] text-sm">
          {successMsg}
        </div>
      )}

      {/* Invite Form */}
      <form
        onSubmit={handleInvite}
        className="bg-white border border-[#E0E8E3] rounded-2xl p-6 space-y-4"
      >
        <h2 className="font-semibold text-base text-[#0E1512] flex items-center gap-2">
          <MailPlus className="w-4 h-4 text-[#00704A]" />
          Undang Anggota Baru
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email.staf@gmail.com"
            className="md:col-span-6 min-h-[46px] px-4 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as 'kasir' | 'staf')}
            className="md:col-span-3 min-h-[46px] px-3.5 rounded-xl border border-[#DCE5DF] bg-white text-sm focus:border-[#00704A]"
          >
            <option value="kasir">Kasir</option>
            <option value="staf">Staf</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="md:col-span-3 min-h-[46px] rounded-xl bg-[#00704A] text-white text-sm font-semibold hover:bg-[#005A3B] disabled:opacity-60"
          >
            {busy ? 'Mengirim...' : 'Buat Undangan'}
          </button>
        </div>
      </form>

      {/* Active Members */}
      <section className="bg-white border border-[#E0E8E3] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E0E8E3]">
          <h2 className="font-semibold text-base text-[#0E1512]">Anggota Tim ({members.length})</h2>
        </div>
        <div className="divide-y divide-[#E6ECE8]">
          {members.map((m) => (
            <div key={m.uid} className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold text-sm text-[#0E1512] truncate">
                  {m.displayName} {m.uid === currentUid && <span className="text-xs font-normal text-[#7A8B83]">(Anda)</span>}
                </p>
                <p className="text-xs text-[#52635B] truncate">
                  {m.email} · {m.status === 'active' ? 'Aktif' : 'Nonaktif'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {m.uid === currentUid || m.role === 'owner' ? (
                  <RoleLabel role={m.role} />
                ) : (
                  <>
                    <select
                      value={m.role}
                      onChange={(e) => handleRoleChange(m, e.target.value as MemberRole)}
                      className="min-h-[36px] px-2.5 rounded-lg border border-[#DCE5DF] bg-white text-xs font-medium"
                    >
                      <option value="kasir">Kasir</option>
                      <option value="staf">Staf</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(m)}
                      className="min-h-[36px] inline-flex items-center gap-1 px-3 rounded-lg border border-[#F8CACA] text-[#B42318] text-xs font-medium hover:bg-[#FDECEC]"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      {m.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Pending Invites */}
      {invites.length > 0 && (
        <section className="bg-white border border-[#E0E8E3] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E0E8E3]">
            <h2 className="font-semibold text-base text-[#0E1512]">Daftar Undangan</h2>
          </div>
          <div className="divide-y divide-[#E6ECE8]">
            {invites.map((inv) => (
              <div key={inv.id} className="px-5 py-3.5 flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-[#0E1512] truncate">{inv.email}</p>
                  <p className="text-xs text-[#52635B]">
                    Peran: <RoleLabel role={inv.role} /> · Status:{' '}
                    {inv.status === 'pending'
                      ? 'Menunggu'
                      : inv.status === 'accepted'
                        ? 'Diterima'
                        : 'Dicabut'}
                  </p>
                </div>
                {inv.status === 'pending' && (
                  <button
                    type="button"
                    onClick={async () => {
                      await revokeStaffInvite(inv.id);
                      await load();
                    }}
                    className="min-h-[34px] px-3 rounded-lg border border-[#F8CACA] text-[#B42318] text-xs font-medium hover:bg-[#FDECEC]"
                  >
                    Cabut
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
