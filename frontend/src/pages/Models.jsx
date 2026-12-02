import { useCallback, useEffect, useState } from 'react';
import { nexraApi } from '../api';

function formatMoney(val) {
  return `$${Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function pct(val) {
  return `${(Number(val || 0) * 100).toFixed(2)}%`;
}

export default function Models() {
  const [modelData, setModelData] = useState(null);
  const [report, setReport] = useState(null);
  const [settings, setSettings] = useState({
    review_threshold: 50,
    block_threshold: 80,
    auto_block_high_risk: true,
    notifications: true,
    real_time_monitoring: true,
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showTech, setShowTech] = useState(false);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const loadAll = useCallback(async () => {
    try {
      setError('');
      const [mRes, sRes, rRes] = await Promise.all([
        nexraApi.getModels(),
        nexraApi.getSettings(),
        nexraApi.getReportSummary(),
      ]);
      setModelData(mRes);
      if (sRes) {
        setSettings({
          review_threshold: sRes.review_threshold ?? 50,
          block_threshold: sRes.block_threshold ?? 80,
          auto_block_high_risk: Boolean(sRes.auto_block_high_risk),
          notifications: Boolean(sRes.notifications ?? true),
          real_time_monitoring: Boolean(sRes.real_time_monitoring ?? true),
        });
      }
      setReport(rRes);
    } catch (err) {
      setError(err.message || 'Could not load model intelligence and rules.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  function handleReviewChange(val) {
    const num = Number(val);
    setSavedMsg('');
    setSettings((prev) => ({
      ...prev,
      review_threshold: num,
      block_threshold: prev.block_threshold <= num + 4 ? Math.min(99, num + 5) : prev.block_threshold,
    }));
  }

  function handleBlockChange(val) {
    const num = Number(val);
    setSavedMsg('');
    setSettings((prev) => ({
      ...prev,
      block_threshold: num,
      review_threshold: prev.review_threshold >= num - 4 ? Math.max(10, num - 5) : prev.review_threshold,
    }));
  }

  async function handleSaveSettings() {
    try {
      setSaving(true);
      setError('');
      setSavedMsg('');
      const res = await nexraApi.updateSettings(settings);
      if (res?.settings) {
        setSettings((prev) => ({ ...prev, ...res.settings }));
      }
      setSavedMsg('Risk rules saved! New transactions will immediately use these thresholds.');
    } catch (err) {
      setError(err.message || 'Could not save risk rules.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="nexra-card rounded-2xl p-10 text-center">
        <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-[#D8B4D8]/30 border-t-[#8E4F8B]" />
        <p className="mt-3 text-xs text-[#A89888]">Loading model metrics &amp; risk rules...</p>
      </div>
    );
  }

  const metrics = modelData?.metrics || {};
  const cm = modelData?.confusion_matrix || {};
  const dataset = modelData?.dataset || {};
  const thresholdRows = modelData?.threshold_analysis || [];
  const topWeights = (modelData?.feature_importance || []).slice(0, 8);

  const reviewT = settings.review_threshold;
  const blockT = settings.block_threshold;
  const approveWidth = reviewT;
  const reviewWidth = Math.max(0, blockT - reviewT);
  const blockWidth = Math.max(0, 100 - blockT);

  return (
    <div className="space-y-5">
      {/* Header + 1-Click CSV Audit Export */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#F7EFF7] sm:text-3xl">
            Model &amp; Risk Rules
          </h1>
          <p className="mt-1 text-xs text-[#A89888] sm:text-sm">
            Control when payments get flagged or blocked, inspect real model accuracy, and export audit logs.
          </p>
        </div>

        <a
          href={nexraApi.getCsvExportUrl()}
          download
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#8E4F8B] px-4 py-2 text-xs font-bold text-[#F7EFF7] shadow-md shadow-[#8E4F8B]/25 transition active:scale-95 hover:bg-[#A15E9E] sm:w-auto"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3" />
          </svg>
          Download Audit CSV
        </a>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {savedMsg && (
        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-3 text-xs font-medium text-emerald-200">
          {savedMsg}
        </div>
      )}

      {/* ================================================================ */}
      {/* SECTION 1: INTERACTIVE RISK RULES (PERSISTED IN SQLITE)          */}
      {/* ================================================================ */}
      <div className="nexra-card rounded-2xl p-4 sm:p-6 space-y-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-[#F7EFF7]">Decision Rules</h2>
            <p className="text-xs text-[#A89888]">
              Choose the risk score cutoffs that decide whether a payment is approved, held for review, or blocked.
            </p>
          </div>
          <span className="inline-flex w-fit items-center rounded-full border border-[#D8B4D8]/20 bg-[#160D17] px-3 py-1 font-mono text-[11px] text-[#D8B4D8]">
            Saved in Database
          </span>
        </div>

        {/* Live 3-Zone Visual Bar */}
        <div>
          <div className="flex h-4 w-full overflow-hidden rounded-full bg-[#160D17] ring-1 ring-[#D8B4D8]/15">
            <div
              className="flex items-center justify-center bg-emerald-400/80 text-[10px] font-bold text-[#160D17] transition-all"
              style={{ width: `${approveWidth}%` }}
            >
              {approveWidth >= 18 ? 'Approved' : ''}
            </div>
            <div
              className="flex items-center justify-center bg-amber-400/85 text-[10px] font-bold text-[#160D17] transition-all"
              style={{ width: `${reviewWidth}%` }}
            >
              {reviewWidth >= 18 ? 'Review' : ''}
            </div>
            <div
              className="flex items-center justify-center bg-rose-400/85 text-[10px] font-bold text-[#160D17] transition-all"
              style={{ width: `${blockWidth}%` }}
            >
              {blockWidth >= 16 ? (settings.auto_block_high_risk ? 'Blocked' : 'Review') : ''}
            </div>
          </div>
          <div className="mt-1.5 flex justify-between font-mono text-[10px] text-[#A89888]">
            <span>0 (Safe)</span>
            <span>Review ≥ {reviewT}</span>
            <span>High Risk ≥ {blockT}</span>
            <span>100</span>
          </div>
        </div>

        {/* Sliders */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="nexra-subtle rounded-xl p-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#F7EFF7]">Send to Review At</label>
              <span className="font-mono text-sm font-extrabold text-amber-200">{reviewT} / 100</span>
            </div>
            <input
              type="range"
              min={10}
              max={85}
              value={reviewT}
              onChange={(e) => handleReviewChange(e.target.value)}
              className="mt-3 h-2 w-full cursor-pointer accent-[#8E4F8B]"
            />
            <p className="mt-1.5 text-[11px] text-[#A89888]">
              Scores from {reviewT} to {blockT - 1} are flagged for manual analyst review.
            </p>
          </div>

          <div className="nexra-subtle rounded-xl p-4">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#F7EFF7]">Auto-Block At</label>
              <span className="font-mono text-sm font-extrabold text-rose-300">{blockT} / 100</span>
            </div>
            <input
              type="range"
              min={20}
              max={99}
              value={blockT}
              onChange={(e) => handleBlockChange(e.target.value)}
              className="mt-3 h-2 w-full cursor-pointer accent-rose-400"
            />
            <p className="mt-1.5 text-[11px] text-[#A89888]">
              Scores {blockT}+ are treated as critical fraud risk.
            </p>
          </div>
        </div>

        {/* Auto-Block Toggle + Save Button */}
        <div className="flex flex-col gap-3 border-t border-[#D8B4D8]/12 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex cursor-pointer items-center gap-3">
            <input
              type="checkbox"
              checked={settings.auto_block_high_risk}
              onChange={(e) => {
                setSavedMsg('');
                setSettings((prev) => ({ ...prev, auto_block_high_risk: e.target.checked }));
              }}
              className="h-5 w-5 rounded border-[#D8B4D8]/30 bg-[#160D17] accent-[#8E4F8B]"
            />
            <div>
              <div className="text-xs font-bold text-[#F7EFF7]">Auto-Block Critical Payments</div>
              <div className="text-[11px] text-[#A89888]">
                {settings.auto_block_high_risk
                  ? `Automatically blocks payments scoring ${blockT}+ before money moves.`
                  : `Off — payments scoring ${blockT}+ go to manual review instead.`}
              </div>
            </div>
          </label>

          <button
            disabled={saving}
            onClick={handleSaveSettings}
            className="min-h-[42px] w-full rounded-xl bg-[#8E4F8B] px-6 py-2 text-xs font-bold text-[#F7EFF7] shadow-md shadow-[#8E4F8B]/25 transition active:scale-95 hover:bg-[#A15E9E] disabled:opacity-50 sm:w-auto"
          >
            {saving ? 'Saving...' : 'Save Rules'}
          </button>
        </div>
      </div>

      {/* ================================================================ */}
      {/* SECTION 2: REAL HELD-OUT MODEL PERFORMANCE                       */}
      {/* ================================================================ */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Held-Out Metrics & Confusion Matrix */}
        <div className="nexra-card rounded-2xl p-4 sm:p-6 lg:col-span-7 space-y-5">
          <div>
            <h2 className="text-base font-bold text-[#F7EFF7]">AI Model Performance</h2>
            <p className="mt-0.5 text-xs text-[#A89888]">
              Real scores tested on{' '}
              <strong className="font-mono text-[#D8B4D8]">
                {Number(dataset.test_samples || 0).toLocaleString()}
              </strong>{' '}
              unseen credit card transactions ({modelData?.model_name || 'Logistic Regression'}).
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="nexra-subtle rounded-xl p-3">
              <div className="text-[11px] text-[#A89888]">ROC-AUC</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-[#D8B4D8]">
                {pct(metrics.roc_auc)}
              </div>
            </div>
            <div className="nexra-subtle rounded-xl p-3">
              <div className="text-[11px] text-[#A89888]">Fraud Caught</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-emerald-300">
                {pct(metrics.recall)}
              </div>
            </div>
            <div className="nexra-subtle rounded-xl p-3">
              <div className="text-[11px] text-[#A89888]">Accuracy</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-[#F7EFF7]">
                {pct(metrics.accuracy)}
              </div>
            </div>
            <div className="nexra-subtle rounded-xl p-3">
              <div className="text-[11px] text-[#A89888]">PR-AUC</div>
              <div className="mt-1 font-mono text-lg font-extrabold text-[#F7EFF7]">
                {pct(metrics.pr_auc)}
              </div>
            </div>
          </div>

          {/* Plain-English Confusion Matrix */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="text-xs font-bold text-[#F7EFF7]">Test Results Breakdown (Confusion Matrix)</h3>
              <span className="font-mono text-[10px] text-[#A89888]">At 50% default cutoff</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3.5">
                <div className="text-[11px] font-semibold text-emerald-200">Correctly Approved</div>
                <div className="mt-1 font-mono text-xl font-extrabold text-[#F7EFF7]">
                  {Number(cm.true_negative || 0).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[10px] text-[#A89888]">Safe payments passed (TN)</div>
              </div>

              <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3.5">
                <div className="text-[11px] font-semibold text-amber-200">False Alarms</div>
                <div className="mt-1 font-mono text-xl font-extrabold text-[#F7EFF7]">
                  {Number(cm.false_positive || 0).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[10px] text-[#A89888]">Safe payments flagged (FP)</div>
              </div>

              <div className="rounded-xl border border-rose-400/25 bg-rose-500/10 p-3.5">
                <div className="text-[11px] font-semibold text-rose-200">Missed Fraud</div>
                <div className="mt-1 font-mono text-xl font-extrabold text-[#F7EFF7]">
                  {Number(cm.false_negative || 0).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[10px] text-[#A89888]">Fraud slipped past (FN)</div>
              </div>

              <div className="rounded-xl border border-[#D8B4D8]/35 bg-[#8E4F8B]/20 p-3.5">
                <div className="text-[11px] font-semibold text-[#D8B4D8]">Fraud Caught</div>
                <div className="mt-1 font-mono text-xl font-extrabold text-[#F7EFF7]">
                  {Number(cm.true_positive || 0).toLocaleString()}
                </div>
                <div className="mt-0.5 text-[10px] text-[#A89888]">
                  Out of {dataset.test_fraud_cases || 0} real fraud cases (TP)
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Live Audit Summary & Export Card */}
        <div className="nexra-card flex flex-col justify-between rounded-2xl p-4 sm:p-6 lg:col-span-5 space-y-4">
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-[#F7EFF7]">Live Audit Summary</h2>
              <p className="mt-0.5 text-xs text-[#A89888]">
                Real-time summary of payments currently stored in your NEXRA database.
              </p>
            </div>

            <div className="space-y-2 text-xs">
              {[
                { label: 'Total Payments Logged', value: report?.total_transactions ?? 0 },
                { label: 'Approved', value: report?.approved ?? 0, tone: 'text-emerald-300' },
                { label: 'In Review', value: report?.review ?? 0, tone: 'text-amber-200' },
                { label: 'Blocked', value: report?.blocked ?? 0, tone: 'text-rose-300' },
                { label: 'Confirmed Fraud by Analyst', value: report?.confirmed_fraud ?? 0 },
                { label: 'Marked Safe (False Positive)', value: report?.false_positives ?? 0 },
                {
                  label: 'Total Volume Checked',
                  value: formatMoney(report?.total_amount_scored),
                },
                {
                  label: 'Money Protected',
                  value: formatMoney(report?.amount_blocked_or_confirmed),
                  tone: 'text-emerald-300',
                },
              ].map((row) => (
                <div
                  key={row.label}
                  className="nexra-subtle flex items-center justify-between rounded-xl px-3.5 py-2.5"
                >
                  <span className="text-[#A89888]">{row.label}</span>
                  <span className={`font-mono font-bold ${row.tone || 'text-[#F7EFF7]'}`}>
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <a
            href={nexraApi.getCsvExportUrl()}
            download
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#D8B4D8]/30 bg-[#2E1A2E] px-4 py-2.5 text-xs font-bold text-[#D8B4D8] transition active:scale-95 hover:bg-[#3A213A]"
          >
            Export Full Audit Report (.csv)
          </a>
        </div>
      </div>

      {/* ================================================================ */}
      {/* COLLAPSIBLE TECHNICAL DETAILS (FOR INTERVIEWS / DEEP DIVES)      */}
      {/* ================================================================ */}
      <div className="nexra-card rounded-2xl p-4 sm:p-5">
        <button
          type="button"
          onClick={() => setShowTech((v) => !v)}
          className="flex w-full items-center justify-between text-left"
        >
          <div>
            <h3 className="text-sm font-bold text-[#F7EFF7]">
              Technical ML Details (Threshold Curve &amp; Top Weights)
            </h3>
            <p className="text-[11px] text-[#A89888]">
              Expand to see how Precision vs. Recall changes across cutoffs and which signals weigh most.
            </p>
          </div>
          <span className="ml-3 shrink-0 rounded-lg border border-[#D8B4D8]/20 bg-[#160D17] px-3 py-1.5 font-mono text-xs font-bold text-[#D8B4D8]">
            {showTech ? 'Hide −' : 'Show +'}
          </span>
        </button>

        {showTech && (
          <div className="mt-5 grid grid-cols-1 gap-5 border-t border-[#D8B4D8]/12 pt-5 lg:grid-cols-12">
            {/* Threshold Trade-off Table */}
            <div className="lg:col-span-7 overflow-x-auto">
              <h4 className="mb-2.5 text-xs font-bold text-[#D8B4D8]">
                Precision vs. Recall by Cutoff (Held-Out Test Set)
              </h4>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#D8B4D8]/12 font-mono text-[10px] text-[#A89888]">
                    <th className="pb-2 pr-3">Cutoff</th>
                    <th className="pb-2 pr-3">Recall</th>
                    <th className="pb-2 pr-3">Precision</th>
                    <th className="pb-2 pr-3">F1</th>
                    <th className="pb-2 text-right">Flagged</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8B4D8]/8 font-mono">
                  {thresholdRows.map((row) => (
                    <tr key={row.threshold}>
                      <td className="py-2 pr-3 font-bold text-[#F7EFF7]">{row.threshold}%</td>
                      <td className="py-2 pr-3 text-emerald-300">{row.recall}%</td>
                      <td className="py-2 pr-3 text-[#D8B4D8]">{row.precision}%</td>
                      <td className="py-2 pr-3 text-[#A89888]">{row.f1}%</td>
                      <td className="py-2 text-right text-[#A89888]">
                        {Number(row.flagged_count).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Top Global Feature Weights */}
            <div className="lg:col-span-5 space-y-2">
              <h4 className="mb-2.5 text-xs font-bold text-[#D8B4D8]">
                Top 8 Learned Model Weights
              </h4>
              {topWeights.map((w) => {
                const pos = w.direction === 'increases_risk';
                return (
                  <div
                    key={w.feature}
                    className="nexra-subtle flex items-center justify-between rounded-xl px-3 py-2 text-xs"
                  >
                    <span className="font-mono font-bold text-[#F7EFF7]">{w.feature}</span>
                    <span className={`font-mono text-[11px] font-bold ${pos ? 'text-rose-300' : 'text-emerald-300'}`}>
                      {w.coefficient > 0 ? `+${w.coefficient}` : w.coefficient}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}