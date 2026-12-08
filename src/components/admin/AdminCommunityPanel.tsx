import { Download, Loader2, Mail, MessageSquare, Trash2, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, type AdminCommunityResponse } from '../../lib/api';

interface AdminCommunityPanelProps {
  adminToken: string;
}

export function AdminCommunityPanel({ adminToken }: AdminCommunityPanelProps) {
  const [tab, setTab] = useState<'comments' | 'users' | 'subscribers'>('comments');
  const [data, setData] = useState<AdminCommunityResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAdminCommunity(adminToken);
      setData(res);
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Unable to load community data.',
      });
    } finally {
      setLoading(false);
    }
  }, [adminToken]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDeleteComment = async (id: string) => {
    setDeletingId(id);
    setNotice(null);
    try {
      await api.deleteAdminComment(id, adminToken);
      setData((prev) =>
        prev ? { ...prev, comments: prev.comments.filter((c) => c.id !== id) } : prev,
      );
      setNotice({ kind: 'success', text: 'Comment removed and logged to Audit Log.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete comment.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportSubscribers = () => {
    if (!data) return;
    const rows = [
      ['Email', 'Focus Countries', 'Local-Only Filter', 'Updated At'],
      ...data.subscribers.map((s) => [
        s.email,
        s.focusCountries.join(';'),
        s.onlyLocalFirstApps ? 'yes' : 'no',
        s.updatedAt,
      ]),
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paidapphunt-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading community records...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            notice.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setTab('comments')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              tab === 'comments'
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Comments ({data?.comments.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              tab === 'users'
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Registered Users ({data?.users.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setTab('subscribers')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition ${
              tab === 'subscribers'
                ? 'bg-slate-900 text-white dark:bg-blue-600'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <Mail className="h-3.5 w-3.5" />
            Digest Subscribers ({data?.subscribers.length ?? 0})
          </button>
        </div>

        {tab === 'subscribers' && (
          <button
            type="button"
            onClick={handleExportSubscribers}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        )}
      </div>

      {/* Comments Moderation Queue */}
      {tab === 'comments' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data?.comments ?? []).length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No developer comments in the moderation queue.
              </div>
            ) : (
              data!.comments.map((cmt) => (
                <div
                  key={cmt.id}
                  className="flex flex-wrap items-start justify-between gap-4 px-5 py-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {cmt.authorName}
                      </span>
                      <span className="font-mono text-slate-500">{cmt.authorHandle}</span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {cmt.createdAt.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {cmt.body}
                    </p>
                    <p className="truncate text-[11px] text-slate-500">
                      On teardown: {cmt.teardownTitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={deletingId === cmt.id}
                    onClick={() => handleDeleteComment(cmt.id)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {deletingId === cmt.id ? 'Removing...' : 'Remove'}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Registered Users Table */}
      {tab === 'users' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/40">
                  <th className="px-5 py-2.5">Developer</th>
                  <th className="px-4 py-2.5">Email</th>
                  <th className="px-4 py-2.5 text-right">Votes</th>
                  <th className="px-4 py-2.5 text-right">Comments</th>
                  <th className="px-5 py-2.5 text-right">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.users ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500">
                      No registered indie accounts yet. Accounts created via Sign In appear here.
                    </td>
                  </tr>
                ) : (
                  data!.users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-5 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                        {u.name} <span className="font-mono font-normal text-slate-500">{u.handle}</span>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-300">
                        {u.email}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{u.voteCount}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{u.commentCount}</td>
                      <td className="px-5 py-2.5 text-right font-mono text-slate-500">
                        {u.createdAt.slice(0, 10)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Newsletter Subscribers Table */}
      {tab === 'subscribers' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500 uppercase dark:border-slate-800 dark:bg-slate-950/40">
                  <th className="px-5 py-2.5">Subscriber Email</th>
                  <th className="px-4 py-2.5">Focus Markets</th>
                  <th className="px-4 py-2.5">Local-Only Filter</th>
                  <th className="px-5 py-2.5 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.subscribers ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-slate-500">
                      No custom digest signups recorded yet (412 seeded baseline subscribers active).
                    </td>
                  </tr>
                ) : (
                  data!.subscribers.map((s) => (
                    <tr key={s.email}>
                      <td className="px-5 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                        {s.email}
                      </td>
                      <td className="px-4 py-2.5 font-mono uppercase text-slate-600 dark:text-slate-300">
                        {s.focusCountries.join(' · ')}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                        {s.onlyLocalFirstApps ? 'Local-First Only' : 'All Architectures'}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono text-slate-500">
                        {s.updatedAt.slice(0, 10)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
