import { useEffect, useState } from 'react';
import { nexraApi } from '../api';

const FEATURE_NAMES = ['Time', ...Array.from({ length: 28 }, (_, i) => `V${i + 1}`), 'Amount'];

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
    return `Stopped automatically (${txn.risk_score}/100). Strong fraud signals crossed your high-risk block limit.`;
  }
  if (txn.status === 'Review') {
    return `Held for review (${txn.risk_score}/100). Unusual card behavior detected—sent to your Alert Queue.`;
  }
  return `Approved safely (${txn.risk_score}/100). Payment signals look normal with low fraud probability.`;
}

export default function Transactions({ onScanComplete }) {
  const [mode, setMode] = useState('quick'); // 'quick' | 'batch'
  const [samples, setSamples] = useState([]);
  const [sampleFilter, setSampleFilter] = useState('all'); // 'all' | 'legit' | 'fraud'
  const [loadingSamples, setLoadingSamples] = useState(true);

  // Active scan state
  const [selectedSampleId, setSelectedSampleId] = useState('');
  const [selectedActualLabel, setSelectedActualLabel] = useState(null);
  const [features, setFeatures] = useState(() => Array(30).fill(0));
  const [showRawSignals, setShowRawSignals] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  // Batch CSV state
  const [csvFileName, setCsvFileName] = useState('');
  const [csvText, setCsvText] = useState('');
  const [batchResult, setBatchResult] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        setLoadingSamples(true);
        setError('');
        const res = await nexraApi.getSamples(sampleFilter, 18);
        if (!active) return;
        const list = res.transactions || [];
        setSamples(list);
        if (list.length > 0 && !selectedSampleId) {
          setSelectedSampleId(list[0].sample_id);
          setSelectedActualLabel(list[0].actual_label);
          setFeatures([...list[0].features]);
        }
      } catch (err) {
        if (active) setError(err.message || 'Could not load sample payments.');
      } finally {
        if (active) setLoadingSamples(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [sampleFilter]);

  async function selectAndScanSample(sample) {
    setSelectedSampleId(sample.sample_id);
    setSelectedActualLabel(sample.actual_label);
    setFeatures([...sample.features]);
    await runSingleScan(sample.features, `Quick Check (${sample.sample_id})`, sample.actual_label);
  }

  async function runSingleScan(featArray = features, source = 'Manual Scan', actualLabel = selectedActualLabel) {
    try {
      setScanning(true);
      setError('');
      const clean = featArray.map((v) => {
        const n = Number(v);
        return Number.isFinite(n) ? n : 0;
      });
      const res = await nexraApi.predictSingle(clean, source, actualLabel);
      setResult(res);
      if (onScanComplete) onScanComplete();
    } catch (err) {
      setError(err.message || 'Failed to score payment.');
    } finally {
      setScanning(false);
    }
  }

  function updateFeature(index, rawVal) {
    setFeatures((prev) => {
      const next = [...prev];
      next[index] = rawVal;
      return next;
    });
    // Editing values means ground truth is no longer the exact original sample
    setSelectedActualLabel(null);
  }

  function handleCsvFilePick(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      setCsvText(String(ev.target?.result || ''));
    };
    reader.readAsText(file);
  }

  async function runBatchCsv(rawCsv = csvText) {
    if (!rawCsv.trim()) {
      setError('Upload a CSV file first—or tap "Try Sample Batch (10 Rows)".');
      return;
    }
    try {
      setScanning(true);
      setError('');
      const res = await nexraApi.predictBatchCsv(rawCsv, 100);
      setBatchResult(res);
      if (onScanComplete) onScanComplete();
    } catch (err) {
      setError(err.message || 'Batch CSV scan failed.');
    } finally {
      setScanning(false);
    }
  }

  async function runBuiltInSampleBatch() {
    try {
      setScanning(true);
      setError('');
      const res = await nexraApi.getSamples('all', 10);
      const list = res.transactions || [];
      if (!list.length) throw new Error('No sample rows available.');

      const header = [...FEATURE_NAMES, 'Class'].join(',');
      const rows = list.map((s) => [...s.features, s.actual_class].join(','));
      const builtCsv = [header, ...rows].join('\n');

      setCsvFileName('sample_10_payments.csv');
      setCsvText(builtCsv);
      const batch = await nexraApi.predictBatchCsv(builtCsv, 100);
      setBatchResult(batch);
      if (onScanComplete) onScanComplete();
    } catch (err) {
      setError(err.message || 'Could not run sample CSV batch.');
    } finally {
      setScanning(false);
    }
  }

  function downloadSampleCsv() {
    if (!samples.length) return;
    const header = [...FEATURE_NAMES, 'Class'].join(',');
    const rows = samples.slice(0, 10).map((s) => [...s.features, s.actual_class].join(','));
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nexra_sample_payments.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Header + Clean Mode Toggle */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#F7EFF7] sm:text-3xl">
            Transaction Scanner
          </h1>
          <p className="mt-1 text-xs text-[#A89888] sm:text-sm">
            Test any individual card payment or upload a CSV file to check multiple payments at once.
          </p>
        </div>

        <div className="grid grid-cols-2 rounded-xl border border-[#D8B4D8]/15 bg-[#231324] p-1 sm:inline-flex">
          <button
            onClick={() => {
              setMode('quick');
              setError('');
            }}
            className={`min-h-[38px] rounded-lg px-4 py-1.5 text-xs font-bold transition ${
              mode === 'quick'
                ? 'bg-[#8E4F8B] text-[#F7EFF7] shadow-sm'
                : 'text-[#A89888] hover:text-[#D8B4D8]'
            }`}
          >
            Quick Check
          </button>
          <button
            onClick={() => {
              setMode('batch');
              setError('');
            }}
            className={`min-h-[38px] rounded-lg px-4 py-1.5 text-xs font-bold transition ${
              mode === 'batch'
                ? 'bg-[#8E4F8B] text-[#F7EFF7] shadow-sm'
                : 'text-[#A89888] hover:text-[#D8B4D8]'
            }`}
          >
            CSV Batch
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-400/35 bg-rose-500/15 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* ================================================================ */}
      {/* MODE 1: QUICK PAYMENT CHECK                                      */}
      {/* ================================================================ */}
      {mode === 'quick' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Pick a Real Payment Sample */}
          <div className="nexra-card rounded-2xl p-4 sm:p-5 lg:col-span-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#F7EFF7]">1. Pick a Sample Payment</h2>
                <p className="text-[11px] text-[#A89888]">Tap any card to check it instantly</p>
              </div>

              <div className="flex gap-1 rounded-lg bg-[#160D17] p-1">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'legit', label: 'Normal' },
                  { id: 'fraud', label: 'Fraud' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setSampleFilter(f.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                      sampleFilter === f.id
                        ? 'bg-[#8E4F8B] text-[#F7EFF7]'
                        : 'text-[#A89888] hover:text-[#D8B4D8]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {loadingSamples ? (
              <div className="nexra-subtle rounded-xl p-6 text-center text-xs text-[#A89888]">
                Loading real test payments...
              </div>
            ) : (
              <div className="grid max-h-[340px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-1">
                {samples.map((s) => {
                  const active = selectedSampleId === s.sample_id;
                  const isFraud = s.actual_class === 1;
                  return (
                    <button
                      key={s.sample_id}
                      disabled={scanning}
                      onClick={() => selectAndScanSample(s)}
                      className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left transition active:scale-[0.99] ${
                        active
                          ? 'border border-[#D8B4D8]/60 bg-[#8E4F8B]/25'
                          : 'nexra-subtle hover:border-[#8E4F8B]/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#F7EFF7]">
                            {formatMoney(s.amount)}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isFraud
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {isFraud ? 'Known Fraud' : 'Normal'}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-[#A89888]">
                          Sample #{s.sample_id.replace('HOLD-', '')}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-bold text-[#D8B4D8]">Scan →</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Simple Amount Override + Collapsible Raw Signals */}
            <div className="border-t border-[#D8B4D8]/12 pt-4 space-y-3">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#D8B4D8]">
                  Adjust Payment Amount ($) &amp; Re-Test
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={features[29]}
                    onChange={(e) => updateFeature(29, e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-[#D8B4D8]/20 bg-[#160D17] px-3 py-2 font-mono text-base text-[#F7EFF7] focus:border-[#8E4F8B] focus:outline-none sm:text-sm"
                  />
                  <button
                    disabled={scanning}
                    onClick={() => runSingleScan(features, 'Custom Amount Scan', null)}
                    className="min-h-[42px] shrink-0 rounded-xl bg-[#8E4F8B] px-4 py-2 text-xs font-bold text-[#F7EFF7] transition active:scale-95 hover:bg-[#A15E9E] disabled:opacity-50"
                  >
                    {scanning ? '...' : 'Check'}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowRawSignals((v) => !v)}
                className="flex w-full items-center justify-between rounded-xl border border-[#A89888]/20 bg-[#160D17]/60 px-3.5 py-2.5 text-xs font-semibold text-[#A89888] transition hover:text-[#D8B4D8]"
              >
                <span>{showRawSignals ? 'Hide Raw Card Signals (V1–V28)' : 'Inspect / Edit Raw Signals (V1–V28)'}</span>
                <span className="font-mono">{showRawSignals ? '−' : '+'}</span>
              </button>

              {showRawSignals && (
                <div className="nexra-subtle rounded-xl p-3 space-y-3">
                  <p className="text-[11px] leading-relaxed text-[#A89888]">
                    These 30 numbers are privacy-masked PCA features from the credit card dataset. You rarely need to edit them manually.
                  </p>
                  <div className="grid max-h-56 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                    {FEATURE_NAMES.map((name, idx) => (
                      <div key={name}>
                        <label className="mb-0.5 block font-mono text-[10px] text-[#A89888]">{name}</label>
                        <input
                          type="number"
                          step="any"
                          value={features[idx]}
                          onChange={(e) => updateFeature(idx, e.target.value)}
                          className="w-full rounded-lg border border-[#D8B4D8]/15 bg-[#160D17] px-2 py-1.5 font-mono text-base text-[#F7EFF7] focus:border-[#8E4F8B] focus:outline-none sm:text-xs"
                        />
                      </div>
                    ))}
                  </div>
                  <button
                    disabled={scanning}
                    onClick={() => runSingleScan(features, 'Manual Raw Scan', null)}
                    className="min-h-[40px] w-full rounded-xl bg-[#8E4F8B] py-2 text-xs font-bold text-[#F7EFF7] hover:bg-[#A15E9E] disabled:opacity-50"
                  >
                    Score Custom Signals
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Plain-English Result + Visual Risk Drivers */}
          <div className="nexra-card rounded-2xl p-4 sm:p-6 lg:col-span-7 flex flex-col justify-between">
            {!result ? (
              <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#8E4F8B]/20 text-[#D8B4D8] ring-1 ring-[#D8B4D8]/25">
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                  </svg>
                </div>
                <h3 className="mt-3 text-base font-bold text-[#F7EFF7]">Ready to Scan</h3>
                <p className="mt-1 max-w-sm text-xs text-[#A89888]">
                  Tap any payment on the left to run your ML model and see its risk score, decision, and top risk drivers.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Score & Decision Header */}
                <div className="flex flex-col gap-3 border-b border-[#D8B4D8]/12 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-extrabold text-[#F7EFF7]">{result.id}</span>
                      <span className={`rounded-full px-3 py-0.5 text-xs font-bold ${statusBadge(result.status)}`}>
                        {result.status}
                      </span>
                      {result.actual_label && (
                        <span className="rounded-full bg-[#160D17] px-2.5 py-0.5 text-[11px] font-medium text-[#A89888] ring-1 ring-[#A89888]/30">
                          Actual: {result.actual_label}
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#D8B4D8]/90">
                      {plainVerdict(result)}
                    </p>
                  </div>

                  <div className="nexra-subtle flex shrink-0 items-center justify-between gap-4 rounded-2xl px-4 py-3 sm:flex-col sm:items-end sm:gap-0.5">
                    <span className="text-[11px] font-medium text-[#A89888]">Risk Score</span>
                    <span className={`font-mono text-3xl font-extrabold ${scoreColor(result.risk_score)}`}>
                      {result.risk_score}
                      <span className="text-sm font-normal text-[#A89888]">/100</span>
                    </span>
                  </div>
                </div>

                {/* 3 Quick Summary Facts */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="nexra-subtle rounded-xl p-3">
                    <div className="text-[10px] text-[#A89888]">Amount</div>
                    <div className="mt-0.5 truncate font-mono text-sm font-bold text-[#F7EFF7]">
                      {formatMoney(result.amount)}
                    </div>
                  </div>
                  <div className="nexra-subtle rounded-xl p-3">
                    <div className="text-[10px] text-[#A89888]">Fraud Chance</div>
                    <div className="mt-0.5 font-mono text-sm font-bold text-[#D8B4D8]">
                      {result.fraud_probability_percent}%
                    </div>
                  </div>
                  <div className="nexra-subtle rounded-xl p-3">
                    <div className="text-[10px] text-[#A89888]">Risk Level</div>
                    <div className="mt-0.5 text-sm font-bold text-[#F7EFF7]">{result.risk_level}</div>
                  </div>
                </div>

                {/* Visual Top Risk Drivers (Linear SHAP) */}
                <div>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
                    <h3 className="text-sm font-bold text-[#F7EFF7]">Why NEXRA Gave This Score</h3>
                    <span className="text-[11px] text-[#A89888]">Red = raised risk · Green = lowered risk</span>
                  </div>

                  <div className="space-y-2.5">
                    {(result.top_factors || []).slice(0, 5).map((f) => {
                      const raised = f.direction === 'increases_risk';
                      const widthPct = Math.min(100, Math.max(12, f.impact_percent * 2.8));
                      return (
                        <div key={f.feature} className="nexra-subtle rounded-xl px-3.5 py-2.5">
                          <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-[#F7EFF7]">
                              {f.feature === 'Amount'
                                ? 'Payment Amount'
                                : f.feature === 'Time'
                                ? 'Transaction Timing'
                                : `Card Behavior Signal ${f.feature}`}
                            </span>
                            <span className={`font-mono text-[11px] font-bold ${raised ? 'text-rose-300' : 'text-emerald-300'}`}>
                              {raised ? '↑ Higher Risk' : '↓ Safer'} ({f.impact_percent}%)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[#160D17]">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                raised ? 'bg-rose-400' : 'bg-emerald-400'
                              }`}
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* MODE 2: CSV BATCH SCAN                                           */}
      {/* ================================================================ */}
      {mode === 'batch' && (
        <div className="space-y-5">
          <div className="nexra-card rounded-2xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#F7EFF7]">Scan a CSV File of Payments</h2>
                <p className="mt-0.5 text-xs text-[#A89888]">
                  Upload any CSV with <span className="font-mono text-[#D8B4D8]">Time, V1–V28, Amount</span> columns (up to 100 rows at once).
                </p>
              </div>
              <button
                type="button"
                onClick={downloadSampleCsv}
                className="min-h-[38px] rounded-xl border border-[#D8B4D8]/25 px-3.5 py-1.5 text-xs font-semibold text-[#D8B4D8] transition hover:bg-[#8E4F8B]/20"
              >
                Download Sample CSV
              </button>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="nexra-subtle flex min-h-[48px] flex-1 cursor-pointer items-center justify-between gap-3 rounded-xl border-dashed border-[#D8B4D8]/30 px-4 py-3 text-xs transition hover:border-[#8E4F8B]">
                <span className="truncate font-semibold text-[#D8B4D8]">
                  {csvFileName || 'Tap to choose a .csv file...'}
                </span>
                <span className="shrink-0 rounded-lg bg-[#2E1A2E] px-2.5 py-1 font-bold text-[#F7EFF7]">
                  Browse
                </span>
                <input type="file" accept=".csv,text/csv" onChange={handleCsvFilePick} className="hidden" />
              </label>

              <button
                disabled={scanning || !csvText}
                onClick={() => runBatchCsv(csvText)}
                className="min-h-[48px] rounded-xl bg-[#8E4F8B] px-5 py-2.5 text-xs font-bold text-[#F7EFF7] transition active:scale-95 hover:bg-[#A15E9E] disabled:opacity-45"
              >
                {scanning ? 'Scanning...' : 'Scan Uploaded CSV'}
              </button>

              <button
                disabled={scanning}
                onClick={runBuiltInSampleBatch}
                className="min-h-[48px] rounded-xl border border-[#D8B4D8]/30 bg-[#2E1A2E] px-4 py-2.5 text-xs font-bold text-[#D8B4D8] transition active:scale-95 hover:bg-[#3A213A] disabled:opacity-45"
              >
                Try Sample Batch (10 Rows)
              </button>
            </div>
          </div>

          {batchResult && (
            <div className="nexra-card rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="nexra-subtle rounded-xl p-3">
                  <div className="text-[11px] text-[#A89888]">Scanned</div>
                  <div className="mt-0.5 font-mono text-xl font-extrabold text-[#F7EFF7]">
                    {batchResult.processed}
                  </div>
                </div>
                <div className="nexra-subtle rounded-xl p-3">
                  <div className="text-[11px] text-[#A89888]">Approved</div>
                  <div className="mt-0.5 font-mono text-xl font-extrabold text-emerald-300">
                    {batchResult.approved}
                  </div>
                </div>
                <div className="nexra-subtle rounded-xl p-3">
                  <div className="text-[11px] text-[#A89888]">Review</div>
                  <div className="mt-0.5 font-mono text-xl font-extrabold text-amber-200">
                    {batchResult.review}
                  </div>
                </div>
                <div className="nexra-subtle rounded-xl p-3">
                  <div className="text-[11px] text-[#A89888]">Blocked</div>
                  <div className="mt-0.5 font-mono text-xl font-extrabold text-rose-300">
                    {batchResult.blocked}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {(batchResult.transactions || []).map((t) => (
                  <div
                    key={t.id}
                    className="nexra-subtle flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold text-[#F7EFF7]">{t.id}</span>
                      <span className="font-mono text-[#D8B4D8]">{formatMoney(t.amount)}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`font-mono font-bold ${scoreColor(t.risk_score)}`}>
                        {t.risk_score}/100
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadge(t.status)}`}>
                        {t.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}