import { useCallback, useEffect, useState } from 'react';
import { nexraApi } from '../api';

function formatMoney(val) {
  return `$${Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function analystBadge(status) {
  if (status === 'Confirmed Fraud') {
    return 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/35';
  }
  if (status === 'False Positive') {
    return 'bg-emerald-500/18 text-emerald-300 ring-1 ring-emerald-400/30';
  }
  return 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/35';
}

function analystLabel(status) {
  if (status === 'Pending') return 'Needs Review';
  if (status === 'False Positive') return 'Marked Safe';
  return status;
}

function decisionBadge(status) {
  if (status === 'Blocked') return 'text-rose-300';
  if (status === 'Review') return 'text-amber-200';
  return 'text-emerald-300';
}

function signalName(feature) {
  if (feature === 'Amount') return 'Payment Amount';
  if (feature === 'Time') return 'Transaction Timing';
  return `Card Signal ${feature}`;
}

export default function Alerts({ onAlertsUpdated, onNavigate }) {
  const [alerts, setAlerts] = useState([]);
  const [filter, setFilter] = useState('All'); // 'All' | 'Pending' | 'Confirmed Fraud' | 'False Positive'
  const [expandedId, setExpandedId] = useState(null);
  const [notesById, setNotesById] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const loadAlerts = useCallback(async () => {
    try {
      setError('');
      const list = await nexraApi.getAlerts();
      const rows = Array.isArray(list) ? list : [];
      setAlerts(rows);

      setNotesById((prev) => {
        const next = { ...prev };
        for (const item of rows) {
          if (next[item.id] === undefined) {
            next[item.id] = item.analyst_notes || '';
          }
        }
        return next;
      });

      setExpandedId((current) => {
        if (current && rows.some((r) => r.id === current)) return current;
        const firstPending = rows.find((r) => r.analyst_status === 'Pending');
        return firstPending ? firstPending.id : rows[0]?.id || null;
      });
    } catch (err) {
      setError(err.message || 'Could not load alerts from backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  async function handleDecision(txnId, nextStatus) {
    try {
      setSavingId(txnId);
      setError('');
      setFeedback('');
      const note = notesById[txnId] || '';
      await nexraApi.resolveAlert(txnId, nextStatus, note);
      await loadAlerts();
      if (onAlertsUpdated) await onAlertsUpdated();
      setFeedback(
        nextStatus === 'Confirmed Fraud'
          ? `${txnId} confirmed as fraud and kept blocked.`
          : nextStatus === 'False Positive'
          ? `${txnId} marked safe and approved.`
          : `${txnId} reopened for review.`
      );
    } catch (err) {
      setError(err.message || 'Could not update alert.');
    } finally {
      setSavingId(null);
    }
  }

  const counts = {
    All: alerts.length,
    Pending: alerts.filter((a) => a.analyst_status === 'Pending').length,
    'Confirmed Fraud': alerts.filter((a) => a.analyst_status === 'Confirmed Fraud').length,
    'False Positive': alerts.filter((a) => a.analyst_status === 'False Positive').length,
  };

  const visibleAlerts =
    filter === 'All' ? alerts : alerts.filter((a) => a.analyst_status === filter);

  if (loading) {
    return (
      <div className="nexra-card rounded-2xl p-10 text-center">
        <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#D8B4D8]/30 border-t-[#8E4F8B]" />
        <p className="mt-3 text-xs text-[#A89888]">Loading flagged alerts...</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#F7EFF7] sm:text-3xl">
            Alert Queue
          </h1>
          <p className="mt-1 text-xs text-[#A89888] sm:text-sm">
            Review suspicious or auto-blocked payments, add notes, and confirm or release them.
          </p>
        </div>

        <button
          onClick={loadAlerts}
          className="min-h-[40px] w-full rounded-xl border border-[#D8B4D8]/20 bg-[#2E1A2E] px-4 py-2 text-xs font-semibold text-[#D8B4D8] transition active:scale-95 hover:border-[#8E4F8B] sm:w-auto"
        >
          Refresh Queue
        </button>
      </div>

      {/* Filter Pills */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {[
          { id: 'All', label: 'All Alerts' },
          { id: 'Pending', label: 'Needs Review' },
          { id: 'Confirmed Fraud', label: 'Confirmed Fraud' },
          { id: 'False Positive', label: 'Marked Safe' },
        ].map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`flex min-h-[40px] items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition sm:justify-center ${
                active
                  ? 'bg-[#8E4F8B] text-[#F7EFF7] shadow-md shadow-[#8E4F8B]/25'
                  : 'border border-[#D8B4D8]/15 bg-[#231324] text-[#A89888] hover:text-[#D8B4D8]'
              }`}
            >
              <span className="truncate">{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] ${
                  active ? 'bg-[#160D17]/40 text-[#F7EFF7]' : 'bg-[#160D17] text-[#D8B4D8]'
                }`}
              >
                {counts[tab.id]}
              </span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-3 text-xs font-medium text-emerald-200">
          {feedback}
        </div>
      )}

      {/* Empty State */}
      {visibleAlerts.length === 0 ? (
        <div className="nexra-card rounded-2xl px-5 py-12 text-center">
          <p className="text-base font-bold text-[#F7EFF7]">
            {alerts.length === 0 ? 'No flagged payments yet' : `No alerts under "${filter}"`}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs text-[#A89888]">
            {alerts.length === 0
              ? 'When NEXRA flags a suspicious or high-risk payment, it automatically appears here for investigation.'
              : 'Try switching to another filter tab above.'}
          </p>
          {alerts.length === 0 && onNavigate && (
            <button
              onClick={() => onNavigate('scanner')}
              className="mt-4 min-h-[42px] rounded-xl bg-[#8E4F8B] px-5 py-2 text-xs font-bold text-[#F7EFF7] transition active:scale-95 hover:bg-[#A15E9E]"
            >
              Go to Scanner →
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleAlerts.map((item) => {
            const isOpen = expandedId === item.id;
            const isSaving = savingId === item.id;

            return (
              <div
                key={item.id}
                className={`nexra-card overflow-hidden rounded-2xl transition ${
                  isOpen ? 'border-[#8E4F8B]/70' : ''
                }`}
              >
                {/* Summary Row (Always Visible) */}
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : item.id)}
                  className="flex w-full flex-col gap-3 p-4 text-left sm:flex-row sm:items-center sm:justify-between sm:p-5"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-[#F7EFF7]">
                        {item.id}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${analystBadge(
                          item.analyst_status
                        )}`}
                      >
                        {analystLabel(item.analyst_status)}
                      </span>
                      <span className={`font-mono text-[11px] font-bold ${decisionBadge(item.status)}`}>
                        · {item.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#A89888]">
                      <span>
                        Amount: <strong className="font-mono text-[#F7EFF7]">{formatMoney(item.amount)}</strong>
                      </span>
                      <span>
                        Risk:{' '}
                        <strong className="font-mono text-rose-300">
                          {item.risk_score}/100
                        </strong>
                      </span>
                      {item.created_at && <span>{formatTime(item.created_at)}</span>}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    {item.actual_label && (
                      <span className="rounded-lg bg-[#160D17] px-2.5 py-1 font-mono text-[10px] text-[#A89888] ring-1 ring-[#A89888]/25">
                        Test Label: {item.actual_label}
                      </span>
                    )}
                    <span className="shrink-0 rounded-lg border border-[#D8B4D8]/20 bg-[#160D17]/70 px-3 py-1.5 text-xs font-semibold text-[#D8B4D8]">
                      {isOpen ? 'Hide' : 'Investigate'}
                    </span>
                  </div>
                </button>

                {/* Expanded Investigation Workspace */}
                {isOpen && (
                  <div className="border-t border-[#D8B4D8]/12 bg-[#160D17]/45 p-4 sm:p-5 space-y-4">
                    {/* Top 3 Reasons */}
                    <div>
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1">
                        <span className="text-xs font-bold text-[#F7EFF7]">
                          Top Signals That Triggered This Alert
                        </span>
                        <span className="text-[11px] text-[#A89888]">
                          Fraud Probability: <strong className="font-mono text-[#D8B4D8]">{item.fraud_probability_percent}%</strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        {(item.top_factors || []).slice(0, 3).map((f) => {
                          const raised = f.direction === 'increases_risk';
                          return (
                            <div key={f.feature} className="nexra-subtle rounded-xl p-3">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-[#F7EFF7]">
                                  {signalName(f.feature)}
                                </span>
                                <span
                                  className={`text-[10px] font-bold ${
                                    raised ? 'text-rose-300' : 'text-emerald-300'
                                  }`}
                                >
                                  {raised ? '↑ Risk' : '↓ Safe'}
                                </span>
                              </div>
                              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#160D17]">
                                <div
                                  className={`h-full rounded-full ${
                                    raised ? 'bg-rose-400' : 'bg-emerald-400'
                                  }`}
                                  style={{
                                    width: `${Math.min(100, Math.max(15, f.impact_percent * 2.8))}%`,
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Analyst Note Input */}
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-[#D8B4D8]">
                        Analyst Note (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={notesById[item.id] ?? ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="e.g., Verified with cardholder — unauthorized purchase, keep blocked."
                        className="w-full rounded-xl border border-[#D8B4D8]/20 bg-[#160D17] px-3.5 py-2.5 text-base text-[#F7EFF7] placeholder-[#A89888]/60 focus:border-[#8E4F8B] focus:outline-none sm:text-xs"
                      />
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <button
                        disabled={isSaving}
                        onClick={() => handleDecision(item.id, 'Confirmed Fraud')}
                        className="min-h-[42px] flex-1 rounded-xl bg-rose-500/85 px-4 py-2 text-xs font-bold text-white transition active:scale-95 hover:bg-rose-500 disabled:opacity-50"
                      >
                        {isSaving ? 'Saving...' : 'Confirm Fraud (Keep Blocked)'}
                      </button>

                      <button
                        disabled={isSaving}
                        onClick={() => handleDecision(item.id, 'False Positive')}
                        className="min-h-[42px] flex-1 rounded-xl border border-emerald-400/40 bg-emerald-500/18 px-4 py-2 text-xs font-bold text-emerald-200 transition active:scale-95 hover:bg-emerald-500/30 disabled:opacity-50"
                      >
                        {isSaving ? 'Saving...' : 'Mark Safe (Approve Payment)'}
                      </button>

                      {item.analyst_status !== 'Pending' && (
                        <button
                          disabled={isSaving}
                          onClick={() => handleDecision(item.id, 'Pending')}
                          className="min-h-[42px] rounded-xl border border-[#A89888]/30 px-4 py-2 text-xs font-semibold text-[#A89888] transition hover:text-[#F7EFF7] disabled:opacity-50"
                        >
                          Reopen
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}