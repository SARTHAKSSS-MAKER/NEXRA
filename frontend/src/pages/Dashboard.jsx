import { useCallback, useEffect, useState } from 'react';
import { nexraApi } from '../api';

function formatMoney(val) {
  return `$${Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function statusBadge(status) {
  if (status === 'Blocked') return 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/35';
  if (status === 'Review') return 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/35';
  return 'bg-emerald-500/18 text-emerald-300 ring-1 ring-emerald-400/30';
}

function scoreColor(score) {
  if (score >= 80) return 'text-rose-300';
  if (score >= 50) return 'text-amber-200';
  return 'text-emerald-300';
}

function plainVerdict(txn) {
  if (txn.status === 'Blocked') {
    return `Automatically stopped because the risk score (${txn.risk_score}/100) crossed your high-risk block limit. Multiple hidden card signals matched known fraud patterns.`;
  }
  if (txn.status === 'Review') {
    return `Held for manual review (${txn.risk_score}/100). The payment showed unusual behavior signals that need a quick analyst check.`;
  }
  return `Approved safely (${txn.risk_score}/100). Card behavior signals looked normal with no strong signs of fraud.`;
}

function friendlySource(src) {
  if (!src) return 'Manual Check';
  if (src.startsWith('Live Stream')) return 'Sample Payment';
  return src;
}

export default function Dashboard({ onPendingAlertsChange, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selectedTxn, setSelectedTxn] = useState(null);

  const loadDashboard = useCallback(async () => {
    try {
      setError('');
      const res = await nexraApi.getDashboard();
      setData(res);
      if (onPendingAlertsChange) {
        onPendingAlertsChange(res.pending_alerts || 0);
      }
    } catch (err) {
      setError(err.message || 'Backend is not running. Start FastAPI on port 8000.');
    } finally {
      setLoading(false);
    }
  }, [onPendingAlertsChange]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function runQuickTest(mode, count) {
    try {
      setBusy(true);
      setError('');
      const res = await nexraApi.streamNext(mode, count);
      await loadDashboard();
      if (mode === 'fraud' && res?.transactions?.length) {
        setSelectedTxn(res.transactions[0]);
      }
    } catch (err) {
      setError(err.message || 'Could not score sample payments.');
    } finally {
      setBusy(false);
    }
  }

  async function handleClear() {
    try {
      setBusy(true);
      await nexraApi.clearTransactions();
      setSelectedTxn(null);
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="nexra-card rounded-2xl p-10 text-center">
        <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#D8B4D8]/30 border-t-[#8E4F8B]" />
        <p className="mt-3 text-xs text-[#A89888]">Loading fraud overview...</p>
      </div>
    );
  }

  const total = data?.total_transactions || 0;
  const approved = data?.approved_transactions || 0;
  const review = data?.review_transactions || 0;
  const blocked = data?.blocked_transactions || 0;
  const recent = data?.recent_transactions || [];

  const approvedPct = total ? Math.round((approved / total) * 100) : 0;
  const reviewPct = total ? Math.round((review / total) * 100) : 0;
  const blockedPct = total ? Math.max(0, 100 - approvedPct - reviewPct) : 0;

  return (
    <div className="space-y-5">
      {/* Clean Top Header + 2 Clear Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#F7EFF7] sm:text-3xl">
            Fraud Overview
          </h1>
          <p className="mt-1 text-xs text-[#A89888] sm:text-sm">
            Live summary of checked card payments, flagged alerts, and blocked fraud.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <button
            disabled={busy}
            onClick={() => runQuickTest('mixed', 5)}
            className="min-h-[42px] rounded-xl bg-[#8E4F8B] px-4 py-2 text-xs font-bold text-[#F7EFF7] shadow-md shadow-[#8E4F8B]/25 transition active:scale-95 hover:bg-[#A15E9E] disabled:opacity-50"
          >
            {busy ? 'Checking...' : '+ Scan 5 Payments'}
          </button>

          <button
            disabled={busy}
            onClick={() => runQuickTest('fraud', 1)}
            className="min-h-[42px] rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-200 transition active:scale-95 hover:bg-rose-500/25 disabled:opacity-50"
          >
            Test a Fraud Case
          </button>

          {total > 0 && (
            <button
              disabled={busy}
              onClick={handleClear}
              className="col-span-2 min-h-[36px] rounded-xl border border-[#A89888]/20 px-3 py-1.5 text-xs font-medium text-[#A89888] transition hover:border-rose-400/40 hover:text-rose-200 sm:col-span-1"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* 4 Simple, Jargon-Free KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="nexra-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#A89888]">Total Checked</div>
          <div className="mt-1.5 font-mono text-2xl font-extrabold text-[#F7EFF7] sm:text-3xl">
            {total}
          </div>
          <div className="mt-1 text-[11px] text-[#D8B4D8]/80">
            {approved} safe · {review + blocked} flagged
          </div>
        </div>

        <div className="nexra-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#A89888]">Money Protected</div>
          <div className="mt-1.5 truncate font-mono text-xl font-extrabold text-emerald-300 sm:text-2xl">
            {formatMoney(data?.amount_protected)}
          </div>
          <div className="mt-1 text-[11px] text-[#A89888]">Stopped before loss</div>
        </div>

        <div className="nexra-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#A89888]">Needs Review</div>
          <div className="mt-1.5 font-mono text-2xl font-extrabold text-amber-200 sm:text-3xl">
            {data?.pending_alerts || 0}
          </div>
          <button
            onClick={() => onNavigate('alerts')}
            className="mt-1 text-[11px] font-semibold text-[#D8B4D8] hover:underline"
          >
            Open Alerts →
          </button>
        </div>

        <div className="nexra-card rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#A89888]">Flagged Rate</div>
          <div className="mt-1.5 font-mono text-2xl font-extrabold text-[#D8B4D8] sm:text-3xl">
            {data?.flagged_rate || 0}%
          </div>
          <div className="mt-1 text-[11px] text-[#A89888]">
            {blocked} blocked automatically
          </div>
        </div>
      </div>

      {/* Single Clean Decision Breakdown Bar */}
      <div className="nexra-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[#F7EFF7]">Decision Breakdown</h2>
          <span className="text-[11px] text-[#A89888]">
            Review at <strong className="text-[#D8B4D8]">{data?.thresholds?.review_threshold ?? 50}</strong> · Auto-block at{' '}
            <strong className="text-rose-300">{data?.thresholds?.block_threshold ?? 80}</strong>
          </span>
        </div>

        <div className="mt-3.5 flex h-3 w-full overflow-hidden rounded-full bg-[#160D17]">
          {total > 0 ? (
            <>
              <div
                className="h-full bg-emerald-400 transition-all duration-500"
                style={{ width: `${approvedPct}%` }}
                title={`Approved: ${approved}`}
              />
              <div
                className="h-full bg-amber-400 transition-all duration-500"
                style={{ width: `${reviewPct}%` }}
                title={`Review: ${review}`}
              />
              <div
                className="h-full bg-rose-400 transition-all duration-500"
                style={{ width: `${blockedPct}%` }}
                title={`Blocked: ${blocked}`}
              />
            </>
          ) : (
            <div className="h-full w-full bg-[#2E1A2E]/60" />
          )}
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
          <div className="nexra-subtle flex items-center justify-between rounded-xl px-3 py-2">
            <span className="flex items-center gap-1.5 text-[#A89888]">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="truncate">Approved</span>
            </span>
            <strong className="font-mono text-[#F7EFF7]">{approved}</strong>
          </div>
          <div className="nexra-subtle flex items-center justify-between rounded-xl px-3 py-2">
            <span className="flex items-center gap-1.5 text-[#A89888]">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span className="truncate">Review</span>
            </span>
            <strong className="font-mono text-[#F7EFF7]">{review}</strong>
          </div>
          <div className="nexra-subtle flex items-center justify-between rounded-xl px-3 py-2">
            <span className="flex items-center gap-1.5 text-[#A89888]">
              <span className="h-2 w-2 rounded-full bg-rose-400" />
              <span className="truncate">Blocked</span>
            </span>
            <strong className="font-mono text-[#F7EFF7]">{blocked}</strong>
          </div>
        </div>
      </div>

      {/* Plain-English "Why?" Inspector (Only appears when user clicks a payment) */}
      {selectedTxn && (
        <div className="nexra-card rounded-2xl border-[#8E4F8B]/70 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-extrabold text-[#F7EFF7]">{selectedTxn.id}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadge(selectedTxn.status)}`}>
                  {selectedTxn.status}
                </span>
                <span className="font-mono text-xs font-bold text-[#D8B4D8]">
                  {formatMoney(selectedTxn.amount)}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#D8B4D8]/90">
                {plainVerdict(selectedTxn)}
              </p>
            </div>
            <button
              onClick={() => setSelectedTxn(null)}
              className="shrink-0 rounded-lg border border-[#A89888]/25 px-2.5 py-1 text-xs font-semibold text-[#A89888] hover:text-[#F7EFF7]"
            >
              Close
            </button>
          </div>

          <div className="mt-4 border-t border-[#D8B4D8]/12 pt-3.5">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-1">
              <span className="text-xs font-bold text-[#F7EFF7]">Top 3 Signals Behind This Decision</span>
              <span className="text-[11px] text-[#A89888]">V1–V28 are privacy-masked card behavior signals</span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {(selectedTxn.top_factors || []).slice(0, 3).map((f) => {
                const raised = f.direction === 'increases_risk';
                return (
                  <div key={f.feature} className="nexra-subtle rounded-xl p-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#F7EFF7]">
                        {f.feature === 'Amount' ? 'Amount' : f.feature === 'Time' ? 'Time' : `Signal ${f.feature}`}
                      </span>
                      <span className={`text-[11px] font-bold ${raised ? 'text-rose-300' : 'text-emerald-300'}`}>
                        {raised ? 'Raised Risk' : 'Lowered Risk'}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#160D17]">
                      <div
                        className={`h-full rounded-full ${raised ? 'bg-rose-400' : 'bg-emerald-400'}`}
                        style={{ width: `${Math.min(100, Math.max(15, f.impact_percent * 3))}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Recent Payments List */}
      <div className="nexra-card rounded-2xl p-4 sm:p-5">
        <div className="mb-3.5 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#F7EFF7]">Recent Payments</h2>
            <p className="text-[11px] text-[#A89888]">Tap any payment to see why it was approved or blocked</p>
          </div>
          {recent.length > 0 && (
            <span className="font-mono text-xs text-[#A89888]">Latest {recent.length}</span>
          )}
        </div>

        {recent.length === 0 ? (
          <div className="nexra-subtle rounded-xl px-4 py-8 text-center">
            <p className="text-sm font-semibold text-[#D8B4D8]">No payments checked yet</p>
            <p className="mt-1 text-xs text-[#A89888]">
              Tap <strong className="text-[#F7EFF7]">+ Scan 5 Payments</strong> or{' '}
              <strong className="text-rose-200">Test a Fraud Case</strong> at the top to see NEXRA in action.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="space-y-2.5 md:hidden">
              {recent.map((txn) => (
                <button
                  key={txn.id}
                  onClick={() => setSelectedTxn(txn)}
                  className="nexra-subtle flex w-full flex-col gap-2 rounded-xl p-3.5 text-left transition active:scale-[0.99]"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#F7EFF7]">{txn.id}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadge(txn.status)}`}>
                      {txn.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-[#F7EFF7]">{formatMoney(txn.amount)}</span>
                    <span className="text-[#A89888]">
                      Risk: <strong className={`font-mono ${scoreColor(txn.risk_score)}`}>{txn.risk_score}/100</strong>
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#A89888]">
                    <span>{friendlySource(txn.source)}</span>
                    <span className="font-semibold text-[#D8B4D8]">Why? →</span>
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D8B4D8]/12 text-[11px] font-semibold text-[#A89888]">
                    <th className="pb-2.5 pr-4">Payment ID</th>
                    <th className="pb-2.5 pr-4">Amount</th>
                    <th className="pb-2.5 pr-4">Risk Score</th>
                    <th className="pb-2.5 pr-4">Decision</th>
                    <th className="pb-2.5 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8B4D8]/8">
                  {recent.map((txn) => (
                    <tr
                      key={txn.id}
                      onClick={() => setSelectedTxn(txn)}
                      className="cursor-pointer transition hover:bg-[#8E4F8B]/12"
                    >
                      <td className="py-3 pr-4 font-mono font-bold text-[#F7EFF7]">{txn.id}</td>
                      <td className="py-3 pr-4 font-mono font-semibold text-[#F7EFF7]">{formatMoney(txn.amount)}</td>
                      <td className={`py-3 pr-4 font-mono font-bold ${scoreColor(txn.risk_score)}`}>
                        {txn.risk_score} / 100
                      </td>
                      <td className="py-3 pr-4">
                        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadge(txn.status)}`}>
                          {txn.status}
                        </span>
                      </td>
                      <td className="py-3 text-right font-semibold text-[#D8B4D8]">Why? →</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}