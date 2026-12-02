import { useCallback, useEffect, useState } from 'react';
import { nexraApi } from '../api';

function formatMoney(val) {
  return `$${Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function statusBadgeClass(status) {
  if (status === 'Blocked') return 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/35';
  if (status === 'Review') return 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/35';
  return 'bg-emerald-500/18 text-emerald-300 ring-1 ring-emerald-400/30';
}

function barColor(status) {
  if (status === 'Blocked') return '#FB7185';
  if (status === 'Review') return '#FBBF24';
  return '#8E4F8B';
}

export default function Dashboard({ onPendingAlertsChange, onNavigate }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [streaming, setStreaming] = useState(false);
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
      setError(err.message || 'Could not reach NEXRA FastAPI backend.');
    } finally {
      setLoading(false);
    }
  }, [onPendingAlertsChange]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleStream(mode, count) {
    try {
      setStreaming(true);
      setError('');
      const res = await nexraApi.streamNext(mode, count);
      await loadDashboard();
      if (res?.transactions?.length) {
        setSelectedTxn(res.transactions[res.transactions.length - 1]);
      }
    } catch (err) {
      setError(err.message || 'Failed to stream transaction.');
    } finally {
      setStreaming(false);
    }
  }

  async function handleClear() {
    try {
      setStreaming(true);
      await nexraApi.clearTransactions();
      setSelectedTxn(null);
      await loadDashboard();
    } catch (err) {
      setError(err.message);
    } finally {
      setStreaming(false);
    }
  }

  if (loading) {
    return (
      <div className="nexra-card rounded-2xl p-8 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#D8B4D8]/30 border-t-[#8E4F8B]" />
        <p className="mt-3 font-mono text-xs text-[#A89888]">Loading live SQLite telemetry...</p>
      </div>
    );
  }

  const total = data?.total_transactions || 0;
  const dist = data?.risk_distribution || { low: 0, medium: 0, high: 0, critical: 0 };
  const series = data?.recent_series || [];
  const recent = data?.recent_transactions || [];
  const reviewT = data?.thresholds?.review_threshold ?? 50;
  const blockT = data?.thresholds?.block_threshold ?? 80;

  return (
    <div className="space-y-5">
      {/* Page Header + Live Stream Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#D8B4D8]/20 bg-[#2E1A2E]/90 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#D8B4D8]">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            100% Live SQLite · Held-Out Test Feed
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#F7EFF7] sm:text-3xl">
            Live Risk Command Center
          </h1>
          <p className="mt-1 text-xs text-[#A89888] sm:text-sm">
            Real-time fraud scoring using your trained Logistic Regression + SMOTE pipeline.
          </p>
        </div>

        <button
          onClick={loadDashboard}
          className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[#D8B4D8]/20 bg-[#2E1A2E] px-4 py-2 text-xs font-semibold text-[#D8B4D8] transition active:scale-95 hover:border-[#8E4F8B] sm:w-auto"
        >
          Refresh Telemetry
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          <strong>Connection Notice:</strong> {error}
        </div>
      )}

      {/* Live Transaction Stream Simulator Bar */}
      <div className="nexra-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#F7EFF7]">
              Simulate Incoming Payment Traffic
            </h2>
            <p className="mt-0.5 text-xs text-[#A89888]">
              Scores unseen held-out transactions from <span className="font-mono text-[#D8B4D8]">X_test</span> and logs real decisions to SQLite.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <button
              disabled={streaming}
              onClick={() => handleStream('mixed', 1)}
              className="min-h-[42px] rounded-xl bg-[#8E4F8B] px-3.5 py-2 text-xs font-bold text-[#F7EFF7] shadow-md shadow-[#8E4F8B]/25 transition active:scale-95 hover:bg-[#A15E9E] disabled:opacity-50"
            >
              {streaming ? 'Scoring...' : '+ Stream 1 Txn'}
            </button>
            <button
              disabled={streaming}
              onClick={() => handleStream('mixed', 5)}
              className="min-h-[42px] rounded-xl border border-[#D8B4D8]/25 bg-[#2E1A2E] px-3.5 py-2 text-xs font-bold text-[#D8B4D8] transition active:scale-95 hover:bg-[#3B223B] disabled:opacity-50"
            >
              + Burst 5 Txns
            </button>
            <button
              disabled={streaming}
              onClick={() => handleStream('fraud', 1)}
              className="min-h-[42px] rounded-xl border border-rose-400/35 bg-rose-500/15 px-3.5 py-2 text-xs font-bold text-rose-200 transition active:scale-95 hover:bg-rose-500/25 disabled:opacity-50"
            >
              Test Real Fraud
            </button>
            {total > 0 && (
              <button
                disabled={streaming}
                onClick={handleClear}
                className="min-h-[42px] rounded-xl border border-[#A89888]/25 bg-[#160D17]/70 px-3 py-2 text-xs font-semibold text-[#A89888] transition hover:border-rose-400/40 hover:text-rose-200 disabled:opacity-50"
              >
                Reset DB
              </button>
            )}
          </div>
        </div>
      </div>

      {/* KPI Grid (2x2 on mobile, 4-col on desktop) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="nexra-card rounded-2xl p-4 sm:p-5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#A89888]">
            Scored Transactions
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-[#F7EFF7] sm:text-3xl">
            {total}
          </div>
          <div className="mt-1.5 text-[11px] text-[#D8B4D8]/85">
            {data?.approved_transactions || 0} Approved · {data?.flagged_transactions || 0} Flagged
          </div>
        </div>

        <div className="nexra-card rounded-2xl p-4 sm:p-5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#A89888]">
            Amount Protected
          </div>
          <div className="mt-2 truncate font-mono text-xl font-extrabold text-emerald-300 sm:text-2xl">
            {formatMoney(data?.amount_protected)}
          </div>
          <div className="mt-1.5 text-[11px] text-[#A89888]">
            Blocked / confirmed fraud
          </div>
        </div>

        <div className="nexra-card rounded-2xl p-4 sm:p-5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#A89888]">
            Pending Alerts
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-amber-200 sm:text-3xl">
            {data?.pending_alerts || 0}
          </div>
          <button
            onClick={() => onNavigate('alerts')}
            className="mt-1.5 text-[11px] font-semibold text-[#D8B4D8] hover:underline"
          >
            Review queue →
          </button>
        </div>

        <div className="nexra-card rounded-2xl p-4 sm:p-5">
          <div className="font-mono text-[10px] uppercase tracking-wider text-[#A89888]">
            Held-Out ROC-AUC
          </div>
          <div className="mt-2 font-mono text-2xl font-extrabold text-[#D8B4D8] sm:text-3xl">
            {data?.model_roc_auc || 0}%
          </div>
          <div className="mt-1.5 text-[11px] text-[#A89888]">
            Recall: <span className="font-mono text-[#F7EFF7]">{data?.model_recall || 0}%</span>
          </div>
        </div>
      </div>

      {/* Charts Row: Live Risk Timeline + Risk Distribution */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Live Risk Score Chart */}
        <div className="nexra-card rounded-2xl p-4 sm:p-5 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#F7EFF7]">Recent Risk Score Stream</h3>
              <p className="text-[11px] text-[#A89888]">
                Last {series.length} scored transactions · Review ≥ {reviewT} · Block ≥ {blockT}
              </p>
            </div>
            <div className="flex items-center gap-3 font-mono text-[10px] text-[#A89888]">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#8E4F8B]" />Approved</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-400" />Review</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-400" />Blocked</span>
            </div>
          </div>

          {series.length === 0 ? (
            <div className="nexra-subtle flex h-44 flex-col items-center justify-center rounded-xl px-4 text-center">
              <p className="text-xs font-semibold text-[#D8B4D8]">No transactions scored yet.</p>
              <p className="mt-1 text-[11px] text-[#A89888]">
                Tap <strong className="text-[#F7EFF7]">+ Burst 5 Txns</strong> above to stream real unseen transactions.
              </p>
            </div>
          ) : (
            <div className="nexra-subtle relative h-48 w-full rounded-xl p-3">
              {/* Threshold Reference Lines */}
              <div
                className="pointer-events-none absolute inset-x-3 border-t border-dashed border-rose-400/50"
                style={{ bottom: `calc(${blockT}% * 0.84 + 18px)` }}
              >
                <span className="absolute right-0 -top-4 font-mono text-[9px] text-rose-300">
                  Block {blockT}
                </span>
              </div>
              <div
                className="pointer-events-none absolute inset-x-3 border-t border-dashed border-amber-300/40"
                style={{ bottom: `calc(${reviewT}% * 0.84 + 18px)` }}
              >
                <span className="absolute right-0 -top-4 font-mono text-[9px] text-amber-200">
                  Review {reviewT}
                </span>
              </div>

              <div className="flex h-full items-end gap-1.5 pt-4">
                {series.map((pt) => {
                  const h = Math.max(6, Math.min(100, pt.risk_score));
                  return (
                    <div key={pt.id} className="group relative flex h-full flex-1 flex-col items-center justify-end">
                      <div
                        className="w-full max-w-[26px] rounded-t-md transition-all duration-300 group-hover:brightness-125"
                        style={{
                          height: `${h}%`,
                          backgroundColor: barColor(pt.status),
                        }}
                        title={`${pt.id} | Score: ${pt.risk_score} | ${formatMoney(pt.amount)} | ${pt.status}`}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Risk Distribution Card */}
        <div className="nexra-card flex flex-col justify-between rounded-2xl p-4 sm:p-5 lg:col-span-4">
          <div>
            <h3 className="text-sm font-bold text-[#F7EFF7]">Risk Tier Distribution</h3>
            <p className="text-[11px] text-[#A89888]">Live breakdown of logged scores</p>

            <div className="mt-4 space-y-3">
              {[
                { label: 'Critical', count: dist.critical, color: 'bg-rose-400', text: 'text-rose-300' },
                { label: 'High', count: dist.high, color: 'bg-amber-400', text: 'text-amber-200' },
                { label: 'Medium', count: dist.medium, color: 'bg-[#D8B4D8]', text: 'text-[#D8B4D8]' },
                { label: 'Low', count: dist.low, color: 'bg-[#8E4F8B]', text: 'text-[#A89888]' },
              ].map((tier) => {
                const pct = total ? Math.round((tier.count / total) * 100) : 0;
                return (
                  <div key={tier.label}>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className={`font-semibold ${tier.text}`}>{tier.label}</span>
                      <span className="font-mono text-[#F7EFF7]">
                        {tier.count} <span className="text-[#A89888]">({pct}%)</span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#160D17]">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${tier.color}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between border-t border-[#D8B4D8]/12 pt-3 text-xs">
            <span className="text-[#A89888]">Avg Risk Score</span>
            <span className="font-mono text-sm font-bold text-[#D8B4D8]">
              {data?.average_risk_score || 0} / 100
            </span>
          </div>
        </div>
      </div>

      {/* Selected Transaction Quick SHAP Explainability Drawer */}
      {selectedTxn && (
        <div className="nexra-card rounded-2xl border-[#8E4F8B]/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#D8B4D8]/12 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-extrabold text-[#F7EFF7]">{selectedTxn.id}</span>
                <span className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${statusBadgeClass(selectedTxn.status)}`}>
                  {selectedTxn.status}
                </span>
                {selectedTxn.actual_label && (
                  <span className="rounded-full bg-[#160D17] px-2 py-0.5 font-mono text-[10px] text-[#A89888] ring-1 ring-[#A89888]/30">
                    Ground Truth: {selectedTxn.actual_label}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[#A89888]">
                Amount: <strong className="text-[#F7EFF7]">{formatMoney(selectedTxn.amount)}</strong> · Risk Score:{' '}
                <strong className="font-mono text-[#D8B4D8]">{selectedTxn.risk_score}/100</strong> · Why the model scored it this way:
              </p>
            </div>
            <button
              onClick={() => setSelectedTxn(null)}
              className="rounded-lg border border-[#A89888]/25 px-2.5 py-1 text-xs font-semibold text-[#A89888] hover:text-[#F7EFF7]"
            >
              Close
            </button>
          </div>

          <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(selectedTxn.top_factors || []).map((f) => {
              const up = f.direction === 'increases_risk';
              return (
                <div key={f.feature} className="nexra-subtle rounded-xl p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#F7EFF7]">{f.label}</span>
                    <span className={`font-mono text-[11px] font-bold ${up ? 'text-rose-300' : 'text-emerald-300'}`}>
                      {f.shap_value > 0 ? `+${f.shap_value}` : f.shap_value}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#A89888]">
                    <span>{up ? 'Pushes risk UP' : 'Pushes risk DOWN'}</span>
                    <span className="font-mono">{f.impact_percent}% weight</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent Activity Feed (Cards on Mobile, Clean Table on Desktop) */}
      <div className="nexra-card rounded-2xl p-4 sm:p-5">
        <div className="mb-3.5 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#F7EFF7]">Recent Activity</h3>
            <p className="text-[11px] text-[#A89888]">Tap any row to inspect its Linear SHAP risk drivers</p>
          </div>
          <span className="font-mono text-[11px] text-[#A89888]">{recent.length} latest</span>
        </div>

        {recent.length === 0 ? (
          <div className="nexra-subtle rounded-xl p-6 text-center text-xs text-[#A89888]">
            Database is clean. Stream transactions above to populate live activity.
          </div>
        ) : (
          <>
            {/* Mobile Card Stack */}
            <div className="space-y-2.5 md:hidden">
              {recent.map((txn) => (
                <button
                  key={txn.id}
                  onClick={() => setSelectedTxn(txn)}
                  className="nexra-subtle flex w-full flex-col gap-2 rounded-xl p-3.5 text-left transition active:scale-[0.99]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#F7EFF7]">{txn.id}</span>
                    <span className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${statusBadgeClass(txn.status)}`}>
                      {txn.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-bold text-[#D8B4D8]">{formatMoney(txn.amount)}</span>
                    <span className="font-mono text-[#A89888]">
                      Risk: <strong className="text-[#F7EFF7]">{txn.risk_score}</strong>/100
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#A89888]">
                    <span className="truncate">{txn.source}</span>
                    <span className="text-[#D8B4D8]">Inspect SHAP →</span>
                  </div>
                </button>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D8B4D8]/12 font-mono text-[10px] uppercase tracking-wider text-[#A89888]">
                    <th className="pb-2.5 pr-4">Txn ID</th>
                    <th className="pb-2.5 pr-4">Source</th>
                    <th className="pb-2.5 pr-4">Amount</th>
                    <th className="pb-2.5 pr-4">Risk Score</th>
                    <th className="pb-2.5 pr-4">Decision</th>
                    <th className="pb-2.5 text-right">Explainability</th>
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
                      <td className="py-3 pr-4 text-[#A89888]">{txn.source}</td>
                      <td className="py-3 pr-4 font-mono font-semibold text-[#F7EFF7]">{formatMoney(txn.amount)}</td>
                      <td className="py-3 pr-4 font-mono font-bold text-[#D8B4D8]">{txn.risk_score} / 100</td>
                      <td className="py-3 pr-4">
                        <span className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold ${statusBadgeClass(txn.status)}`}>
                          {txn.status}
                        </span>
                      </td>
                      <td className="py-3 text-right font-semibold text-[#D8B4D8]">Inspect SHAP →</td>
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