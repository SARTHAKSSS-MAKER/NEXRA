import { useEffect, useState } from 'react';
import { nexraApi } from './api';
import Dashboard from './pages/Dashboard';

const NAV_ITEMS = [
  {
    id: 'command',
    label: 'Command Center',
    shortLabel: 'Overview',
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 13h8V3H3v10zm10 8h8V11h-8v10zM3 21h8v-6H3v6zm10-18v6h8V3h-8z" />
      </svg>
    ),
  },
  {
    id: 'scanner',
    label: 'Transaction Scanner',
    shortLabel: 'Scanner',
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
      </svg>
    ),
  },
  {
    id: 'alerts',
    label: 'Alert Queue',
    shortLabel: 'Alerts',
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
      </svg>
    ),
  },
  {
    id: 'models',
    label: 'Model & Rules',
    shortLabel: 'Model',
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
];

function ComingNextCard({ title, description, stepTag }) {
  return (
    <div className="nexra-card rounded-2xl p-6 sm:p-8 text-center">
      <span className="inline-block rounded-full bg-[#8E4F8B]/25 px-3 py-1 font-mono text-xs font-semibold text-[#D8B4D8] ring-1 ring-[#D8B4D8]/30">
        {stepTag}
      </span>
      <h2 className="mt-3 text-xl font-bold text-[#F7EFF7]">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-[#A89888]">{description}</p>
    </div>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState('command');
  const [apiOnline, setApiOnline] = useState(null);
  const [pendingAlerts, setPendingAlerts] = useState(0);

  useEffect(() => {
    let mounted = true;
    async function checkStatus() {
      try {
        const res = await nexraApi.health();
        if (mounted) setApiOnline(Boolean(res?.ml_model && res?.scaler));
      } catch {
        if (mounted) setApiOnline(false);
      }
    }
    checkStatus();
    const timer = setInterval(checkStatus, 30000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <div className="flex min-h-[100dvh] w-full bg-[#160D17] text-[#F7EFF7]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-[#D8B4D8]/12 bg-[#1D101E]">
        <div className="flex items-center gap-3 px-6 py-6 border-b border-[#D8B4D8]/10">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#8E4F8B] to-[#562C55] text-[#F7EFF7] font-extrabold text-lg shadow-lg shadow-[#8E4F8B]/25">
            N
          </div>
          <div>
            <div className="text-base font-extrabold tracking-tight text-[#F7EFF7]">NEXRA</div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-[#A89888]">
              Risk Analytics
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1.5 px-3 py-5">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-semibold transition ${
                  active
                    ? 'bg-[#8E4F8B] text-[#F7EFF7] shadow-md shadow-[#8E4F8B]/25'
                    : 'text-[#A89888] hover:bg-[#2E1A2E]/70 hover:text-[#D8B4D8]'
                }`}
              >
                <span className="flex items-center gap-3">
                  {item.icon}
                  <span>{item.label}</span>
                </span>
                {item.id === 'alerts' && pendingAlerts > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                      active ? 'bg-[#160D17]/40 text-[#D8B4D8]' : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {pendingAlerts}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="m-4 rounded-xl border border-[#D8B4D8]/12 bg-[#160D17]/70 p-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#A89888]">ML Engine</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold">
              <span
                className={`h-2 w-2 rounded-full ${
                  apiOnline === true
                    ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]'
                    : apiOnline === false
                    ? 'bg-rose-400'
                    : 'bg-amber-400 animate-pulse'
                }`}
              />
              <span className={apiOnline ? 'text-emerald-300' : 'text-[#D8B4D8]'}>
                {apiOnline === true ? 'Online' : apiOnline === false ? 'Offline' : 'Checking'}
              </span>
            </span>
          </div>
          <p className="mt-1.5 font-mono text-[10px] text-[#A89888]/80">
            LogReg · SMOTE · Linear SHAP
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex flex-1 flex-col lg:pl-64 min-w-0">
        {/* Mobile Sticky Top Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#D8B4D8]/12 bg-[#1D101E]/95 px-4 py-3 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#8E4F8B] to-[#562C55] font-extrabold text-sm text-[#F7EFF7]">
              N
            </div>
            <div>
              <div className="text-sm font-extrabold leading-tight text-[#F7EFF7]">NEXRA</div>
              <div className="font-mono text-[9px] uppercase tracking-wider text-[#A89888]">
                Financial Risk Engine
              </div>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D8B4D8]/15 bg-[#2E1A2E]/80 px-2.5 py-1 font-mono text-[10px] font-semibold text-[#D8B4D8]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                apiOnline === true
                  ? 'bg-emerald-400'
                  : apiOnline === false
                  ? 'bg-rose-400'
                  : 'bg-amber-400 animate-pulse'
              }`}
            />
            {apiOnline === true ? 'ML Ready' : apiOnline === false ? 'API Offline' : 'Connecting'}
          </span>
        </header>

        {/* Page Content (Extra bottom padding on mobile for bottom tab bar) */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-3.5 py-5 pb-24 sm:px-6 sm:py-7 lg:pb-10">
          {activeTab === 'command' && (
            <Dashboard
              onPendingAlertsChange={setPendingAlerts}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'scanner' && (
            <ComingNextCard
              stepTag="STEP 3B — UP NEXT"
              title="Transaction Scanner & Linear SHAP"
              description="Test real unseen credit card transactions in 1 click, upload CSV batches, inspect SHAP risk drivers, or open the optional raw V1–V28 inspector."
            />
          )}

          {activeTab === 'alerts' && (
            <ComingNextCard
              stepTag="STEP 3C — UP NEXT"
              title="Alert Investigation Queue"
              description="Review flagged transactions, confirm fraud or dismiss false positives with analyst notes, and watch live SQLite metrics update."
            />
          )}

          {activeTab === 'models' && (
            <ComingNextCard
              stepTag="STEP 3D — UP NEXT"
              title="Model Intelligence, Risk Rules & Audit Export"
              description="Instant held-out Confusion Matrix, ROC-AUC, interactive Review/Block threshold sliders persisted in SQLite, and 1-click CSV audit report downloads."
            />
          )}
        </main>

        {/* Mobile Native-Style Sticky Bottom Navigation */}
        <nav className="fixed bottom-0 inset-x-0 z-40 grid grid-cols-4 border-t border-[#D8B4D8]/15 bg-[#1D101E]/95 px-1.5 py-1.5 backdrop-blur-lg lg:hidden">
          {NAV_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition ${
                  active ? 'bg-[#8E4F8B]/30 text-[#D8B4D8]' : 'text-[#A89888]'
                }`}
              >
                {item.icon}
                <span>{item.shortLabel}</span>
                {item.id === 'alerts' && pendingAlerts > 0 && (
                  <span className="absolute right-3 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[9px] font-bold text-white">
                    {pendingAlerts}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}