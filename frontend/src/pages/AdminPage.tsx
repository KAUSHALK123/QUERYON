import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowLeft, Database, Shield, Users } from 'lucide-react';
import { QueryonLogo } from '../components/QueryonLogo';
import {
  getAdminOverview,
  listAdminUsers,
  updateUserRole,
  updateUserStatus,
  type AdminOverviewResponse,
  type AdminUserRecord,
  type UserRole,
} from '../services/api';

export function AdminPage() {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, us] = await Promise.all([getAdminOverview(), listAdminUsers()]);
      setOverview(ov);
      setUsers(us.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin metrics.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRoleChange = async (userId: string, role: UserRole) => {
    try {
      await updateUserRole(userId, role);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update role.');
    }
  };

  const handleToggleActive = async (userId: string, nextActive: boolean) => {
    try {
      await updateUserStatus(userId, nextActive);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status.');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--workspace-bg)] text-[var(--text-primary)] p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-[22px] bg-[#202020] text-white px-6 py-4">
          <div className="flex items-center gap-3">
            <QueryonLogo className="w-7 h-7" />
            <div>
              <h1 className="text-base font-extrabold flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#D2F45C]" />
                QUERYON Admin Console
              </h1>
              <p className="text-xs text-white/60">
                Role management, aggregate usage metrics, and security audit events
              </p>
            </div>
          </div>
          <Link
            to="/app"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#D2F45C] text-[#202020]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Workspace
          </Link>
        </header>

        {error && (
          <div className="rounded-2xl border border-red-400/35 bg-red-500/10 p-4 text-sm text-red-600 dark:text-red-300">
            {error}
          </div>
        )}

        {overview && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Registered Users', val: overview.registered_users, icon: Users },
              { label: 'Active Datasets', val: overview.active_datasets, icon: Database },
              { label: 'Analytical Requests', val: overview.analytical_requests, icon: Activity },
              { label: 'LLM Calls / Tokens', val: `${overview.llm_requests} / ${overview.llm_tokens_used}`, icon: Shield },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <div
                  key={m.label}
                  className="rounded-[20px] bg-[var(--card-bg)] border border-[var(--border-subtle)] p-5"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-secondary)]">
                    {m.label}
                    <Icon className="w-4 h-4 text-[#258B87]" />
                  </div>
                  <div className="mt-2 text-2xl font-extrabold tabular-nums">{m.val}</div>
                </div>
              );
            })}
          </div>
        )}

        <div className="rounded-[22px] bg-[var(--card-bg)] border border-[var(--border-subtle)] p-6">
          <h2 className="text-base font-bold mb-4">Registered Users</h2>
          {loading ? (
            <p className="text-sm text-[var(--text-secondary)]">Loading...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="text-xs uppercase text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                    <th className="py-2.5 pr-4">Name</th>
                    <th className="py-2.5 pr-4">Email</th>
                    <th className="py-2.5 pr-4">Role</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {users.map((u) => (
                    <tr key={u.user_id}>
                      <td className="py-3 pr-4 font-semibold">{u.name}</td>
                      <td className="py-3 pr-4 text-[var(--text-secondary)]">{u.email}</td>
                      <td className="py-3 pr-4">
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.user_id, e.target.value as UserRole)}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--card-subtle)] px-2.5 py-1 text-xs font-semibold"
                        >
                          <option value="admin">admin</option>
                          <option value="analyst">analyst</option>
                          <option value="viewer">viewer</option>
                        </select>
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                            u.is_active
                              ? 'bg-emerald-500/15 text-emerald-600'
                              : 'bg-red-500/15 text-red-600'
                          }`}
                        >
                          {u.is_active ? 'Active' : 'Disabled'}
                        </span>
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u.user_id, !u.is_active)}
                          className="text-xs font-semibold px-3 py-1 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--card-subtle)]"
                        >
                          {u.is_active ? 'Disable' : 'Enable'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {overview && overview.audit_events.length > 0 && (
          <div className="rounded-[22px] bg-[var(--card-bg)] border border-[var(--border-subtle)] p-6">
            <h2 className="text-base font-bold mb-3">Recent Audit Events</h2>
            <div className="space-y-2 text-xs">
              {overview.audit_events.map((ev) => (
                <div
                  key={ev.event_id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--card-subtle)] px-3.5 py-2"
                >
                  <div>
                    <span className="font-bold">{ev.action}</span>{' '}
                    <span className="text-[var(--text-secondary)]">{ev.detail}</span>
                  </div>
                  <span className="text-[var(--text-muted)] tabular-nums">{ev.created_at.slice(0, 19)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
