// components/Lab/QuantumIntegrity.jsx
// Dedicated view for monitoring quantum integrity alerts

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { quantumAPI } from '../../services/api';

function QuantumIntegrity() {
  const [integrity, setIntegrity] = useState({ summary: null, alerts: [] });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const navigate = useNavigate();

  const loadIntegrity = async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    try {
      const { data } = await quantumAPI.getIntegrity({ limit: 40 });
      setIntegrity({
        summary: data.summary,
        alerts: data.alerts || []
      });
    } catch (error) {
      console.error('Failed to fetch quantum integrity alerts:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadIntegrity();
  }, []);

  const { summary, alerts } = integrity;

  return (
    <div className="max-w-6xl mx-auto pt-4">
      <button
        onClick={() => navigate('/dashboard')}
        className="mb-6 flex items-center gap-2 text-white/60 hover:text-white transition-colors group"
      >
        <svg className="w-5 h-5 transition-transform group-hover:-translate-x-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        Back to Dashboard
      </button>

      <div className="quantum-header mb-8">
        <h1 className="text-4xl font-bold text-white mb-2">Quantum Integrity Center</h1>
        <p className="text-xl text-white/80">Assess BB84 health, entangled locks, and respond to anomalies in seconds.</p>
      </div>

      <div className="quantum-card mb-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-2xl font-bold text-white">Live Channel Overview</h2>
            <p className="text-white/70 text-sm">Latest QKD and entanglement telemetry scored for risk.</p>
          </div>
          <button
            onClick={() => loadIntegrity(true)}
            className="px-4 py-2 bg-white/10 hover:bg-white/20 rounded-lg text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={refreshing}
          >
            {refreshing ? 'Scanning…' : 'Recalculate'}
          </button>
        </div>

        {loading && (
          <div className="py-12 text-center text-white/70">
            <div className="w-12 h-12 border-4 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            Evaluating latest sessions…
          </div>
        )}

        {!loading && summary && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-white/5 rounded-xl p-4 border border-white/10">
              <p className="text-xs uppercase tracking-wide text-white/50">Total Alerts</p>
              <p className="text-3xl font-semibold text-white">{summary.total_alerts}</p>
            </div>
            <div className="bg-rose-500/10 rounded-xl p-4 border border-rose-400/30">
              <p className="text-xs uppercase tracking-wide text-rose-200/80">Critical</p>
              <p className="text-3xl font-semibold text-rose-100">{summary.critical}</p>
            </div>
            <div className="bg-amber-500/10 rounded-xl p-4 border border-amber-400/30">
              <p className="text-xs uppercase tracking-wide text-amber-200/80">Warnings</p>
              <p className="text-3xl font-semibold text-amber-100">{summary.warning}</p>
            </div>
            <div className="bg-sky-500/10 rounded-xl p-4 border border-sky-400/30">
              <p className="text-xs uppercase tracking-wide text-sky-200/80">Info / Checks</p>
              <p className="text-3xl font-semibold text-sky-100">{summary.info}</p>
            </div>
          </div>
        )}

        {!loading && (!summary || summary.total_alerts === 0) && (
          <div className="py-6 text-sm text-white/60">
            No issues detected. Keep monitoring as you share files or require entangled confirmations.
          </div>
        )}
      </div>

      <div className="quantum-card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xl font-bold text-white">Alert Feed</h3>
          <span className="text-xs text-white/50 uppercase tracking-wide">Newest first</span>
        </div>

        {alerts.length === 0 ? (
          <p className="text-white/60 text-sm">No active alerts. Run high-noise simulations or leave entangled locks pending to test the system.</p>
        ) : (
          <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
            {alerts.map((alert, index) => {
              const isCritical = alert.severity === 'critical';
              const isWarning = alert.severity === 'warning';
              const badgeClass = isCritical
                ? 'bg-rose-500/20 text-rose-100 border border-rose-400/40'
                : isWarning
                  ? 'bg-amber-500/20 text-amber-100 border border-amber-400/40'
                  : 'bg-sky-500/20 text-sky-100 border border-sky-400/40';

              return (
                <div key={`${alert.type}-${alert.session_id}-${index}`} className={`rounded-xl px-4 py-3 ${badgeClass}`}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] uppercase tracking-wide font-semibold">
                      {alert.type === 'qkd' ? 'QKD Session' : 'Entangled Lock'} · {alert.severity}
                    </span>
                    {alert.timestamp && (
                      <span className="text-[10px] text-white/60">{new Date(alert.timestamp).toLocaleString()}</span>
                    )}
                  </div>
                  <p className="text-sm text-white/90 leading-relaxed">{alert.reason}</p>
                  <div className="mt-2 text-xs text-white/60 space-x-4">
                    {alert.variant && <span>Variant: {alert.variant.toUpperCase()}</span>}
                    {alert.share_id && <span>Share #{alert.share_id}</span>}
                    {alert.original_file_id && <span>File #{alert.original_file_id}</span>}
                    {alert.status && <span>Status: {alert.status}</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default QuantumIntegrity;
