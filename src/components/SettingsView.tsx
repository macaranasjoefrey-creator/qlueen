import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  KeyRound,
  Shield,
  Coins,
  UserCheck,
  UserX,
  Server,
} from 'lucide-react';
import { requestPasswordReset } from '../lib/firebase.ts';
import {
  adminAdjustUserCredits,
  adminListAllGenerations,
  adminListAllUsers,
  adminSetAccountStatus,
  formatFirestoreTime,
  updateUserName,
} from '../lib/studioService.ts';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  type CreditTransactionRecord,
  type GenerationRecord,
  type HealthStatus,
  type UserProfile,
} from '../types/studio.ts';

interface SettingsViewProps {
  profile: UserProfile | null;
  transactions: CreditTransactionRecord[];
  health: HealthStatus | null;
  onRefreshData: () => Promise<void>;
}

export function SettingsView({ profile, transactions, health, onRefreshData }: SettingsViewProps) {
  const isAdmin = profile?.role === 'admin' || profile?.email === BOOTSTRAPPED_ADMIN_EMAIL;
  const [tab, setTab] = useState<'account' | 'providers' | 'credits' | 'admin'>('account');
  const [displayName, setDisplayName] = useState(profile?.name || '');
  const [savingName, setSavingName] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [adminGenerations, setAdminGenerations] = useState<GenerationRecord[]>([]);
  const [creditDeltas, setCreditDeltas] = useState<Record<string, string>>({});

  useEffect(() => {
    setDisplayName(profile?.name || '');
  }, [profile?.name]);

  useEffect(() => {
    if (tab === 'admin' && isAdmin) {
      void Promise.all([adminListAllUsers(), adminListAllGenerations()]).then(([users, gens]) => {
        setAdminUsers(users);
        setAdminGenerations(gens);
      });
    }
  }, [tab, isAdmin]);

  const handleUpdateName = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || !displayName.trim()) return;
    setSavingName(true);
    setNotice('');
    setError('');
    try {
      await updateUserName(profile.uid, displayName);
      await onRefreshData();
      setNotice('Profile updated.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSavingName(false);
    }
  };

  const handleSendReset = async () => {
    if (!profile?.email) return;
    setNotice('');
    setError('');
    try {
      await requestPasswordReset(profile.email);
      setNotice(`Password reset link sent to ${profile.email}.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Settings & Studio Administration</h1>
          <p className="text-sm text-[#A1A1AA]">
            Manage your account, AI video provider readiness, credit ledger, and studio operations.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#111118] border border-white/10 rounded-xl">
          {(
            [
              { id: 'account', label: 'Account' },
              { id: 'providers', label: 'AI Providers' },
              { id: 'credits', label: 'Credit Ledger' },
              ...(isAdmin ? [{ id: 'admin', label: 'Admin Dashboard' } as const] : []),
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                tab === item.id ? 'bg-[#8B5CF6] text-white' : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2 text-xs text-emerald-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-2 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {tab === 'account' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleUpdateName} className="p-6 rounded-2xl bg-[#181820] border border-white/10 space-y-4">
            <h2 className="text-base font-semibold text-white">Profile Details</h2>
            <div className="space-y-1.5">
              <label htmlFor="settings-name" className="block text-xs font-medium text-[#A1A1AA]">
                Display Name
              </label>
              <input
                id="settings-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#111118] border border-white/10 text-sm text-white focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[#A1A1AA]">Email Address</div>
              <div className="px-3.5 py-2.5 rounded-xl bg-[#111118] border border-white/10 text-sm text-[#A1A1AA]">
                {profile?.email}
              </div>
            </div>
            <div className="text-xs text-[#A1A1AA]">
              Role: <span className="text-white capitalize">{profile?.role || 'user'}</span> · Status:{' '}
              <span className="text-white capitalize">{profile?.accountStatus || 'active'}</span>
            </div>
            <button
              type="submit"
              disabled={savingName}
              className="px-4 py-2.5 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              {savingName ? 'Saving...' : 'Save Changes'}
            </button>
          </form>

          <div className="p-6 rounded-2xl bg-[#181820] border border-white/10 space-y-4">
            <h2 className="text-base font-semibold text-white">Security & Password Recovery</h2>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              Send a secure password reset email via Firebase Authentication, or manage your Google session.
            </p>
            <button
              type="button"
              onClick={handleSendReset}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#111118] border border-white/10 hover:border-[#8B5CF6] text-xs font-medium text-white cursor-pointer"
            >
              <KeyRound className="w-4 h-4 text-[#EC4899]" />
              Send Password Reset Email
            </button>
          </div>
        </div>
      )}

      {tab === 'providers' && (
        <div className="space-y-4">
          <div className="p-5 rounded-2xl bg-[#181820] border border-white/10 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Server className="w-4 h-4 text-[#8B5CF6]" />
              Server Provider Configuration Status
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Provider API keys are configured exclusively in server environment secrets (<code className="text-white">KLING_API_KEY</code>, <code className="text-white">KLING_API_BASE_URL</code>, <code className="text-white">GEMINI_API_KEY</code>) and never stored in browser code.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(health?.providers || []).map((p) => (
              <div key={p.id} className="p-5 rounded-2xl bg-[#181820] border border-white/10 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-semibold text-white">{p.name}</h3>
                  <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${p.configured ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {p.configured ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                    {p.configured ? 'Configured' : 'Not Configured'}
                  </span>
                </div>
                <p className="text-xs text-[#A1A1AA]">{p.description}</p>
                <div className="text-xs text-white/80 bg-[#111118] border border-white/10 rounded-xl p-3">
                  {p.statusMessage}
                </div>
                <div className="text-[11px] text-[#A1A1AA] space-y-1 tabular-nums">
                  <div>Modes: {p.supportedModes.map((m) => m.replaceAll('_', ' ')).join(', ')}</div>
                  <div>Durations: {p.supportedDurations.join('s, ')}s · Resolutions: {p.supportedResolutions.join(', ')}</div>
                  <div>Aspect Ratios: {p.supportedAspectRatios.join(', ')}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'credits' && (
        <div className="space-y-4">
          <div className="p-5 rounded-2xl bg-[#181820] border border-white/10 flex items-center justify-between">
            <div>
              <div className="text-xs text-[#A1A1AA]">Current Credit Balance</div>
              <div className="text-3xl font-bold text-white tabular-nums font-display">
                {profile?.creditBalance ?? 0}
              </div>
            </div>
            <Coins className="w-7 h-7 text-[#EC4899]" />
          </div>

          <div className="rounded-2xl bg-[#181820] border border-white/10 overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-[#111118] text-xs text-[#A1A1AA]">
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Description</th>
                  <th className="py-3 px-4 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-xs">
                {transactions.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-[#A1A1AA]">No credit transactions recorded.</td>
                  </tr>
                ) : (
                  transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-3 px-4 text-[#A1A1AA] tabular-nums">{formatFirestoreTime(tx.createdAt)}</td>
                      <td className="py-3 px-4 capitalize text-white">{tx.transactionType.replaceAll('_', ' ')}</td>
                      <td className="py-3 px-4 text-[#A1A1AA]">{tx.description}</td>
                      <td className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-300'}`}>
                        {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'admin' && isAdmin && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[#181820] border border-white/10">
              <div className="text-xs text-[#A1A1AA]">Total Registered Users</div>
              <div className="text-2xl font-bold text-white tabular-nums">{adminUsers.length}</div>
            </div>
            <div className="p-4 rounded-xl bg-[#181820] border border-white/10">
              <div className="text-xs text-[#A1A1AA]">Total Studio Generations</div>
              <div className="text-2xl font-bold text-white tabular-nums">{adminGenerations.length}</div>
            </div>
            <div className="p-4 rounded-xl bg-[#181820] border border-white/10">
              <div className="text-xs text-[#A1A1AA]">Failed / Cancelled Jobs</div>
              <div className="text-2xl font-bold text-rose-400 tabular-nums">
                {adminGenerations.filter((g) => g.status === 'failed' || g.status === 'cancelled').length}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#181820] border border-white/10 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center gap-2 text-sm font-semibold text-white">
              <Shield className="w-4 h-4 text-[#EC4899]" />
              User & Credit Management
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 bg-[#111118] text-[#A1A1AA]">
                    <th className="py-3 px-4 font-medium">User</th>
                    <th className="py-3 px-4 font-medium">Role</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Credits</th>
                    <th className="py-3 px-4 font-medium text-right">Adjust Credits</th>
                    <th className="py-3 px-4 font-medium text-right">Account</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {adminUsers.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-3 px-4">
                        <div className="font-medium text-white">{u.name}</div>
                        <div className="text-[11px] text-[#A1A1AA]">{u.email}</div>
                      </td>
                      <td className="py-3 px-4 capitalize text-white">{u.role}</td>
                      <td className="py-3 px-4 capitalize text-white">{u.accountStatus}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-white">{u.creditBalance}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            value={creditDeltas[u.uid] || ''}
                            onChange={(e) => setCreditDeltas((prev) => ({ ...prev, [u.uid]: e.target.value }))}
                            placeholder="+100"
                            className="w-20 px-2 py-1 rounded-lg bg-[#111118] border border-white/10 text-xs text-white text-right tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const delta = Number(creditDeltas[u.uid]);
                              if (!Number.isFinite(delta) || delta === 0) return;
                              await adminAdjustUserCredits(u, delta, 'Admin credit grant/adjustment');
                              const updated = await adminListAllUsers();
                              setAdminUsers(updated);
                              setCreditDeltas((prev) => ({ ...prev, [u.uid]: '' }));
                              await onRefreshData();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#8B5CF6] text-white font-medium cursor-pointer"
                          >
                            Apply
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStatus = u.accountStatus === 'active' ? 'suspended' : 'active';
                            await adminSetAccountStatus(u.uid, nextStatus);
                            setAdminUsers(await adminListAllUsers());
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#111118] border border-white/10 text-white hover:border-[#8B5CF6] cursor-pointer"
                        >
                          {u.accountStatus === 'active' ? <UserX className="w-3.5 h-3.5 text-rose-400" /> : <UserCheck className="w-3.5 h-3.5 text-emerald-400" />}
                          {u.accountStatus === 'active' ? 'Suspend' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
