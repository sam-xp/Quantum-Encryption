// components/Lab/EveSimulator.jsx
// Interactive Eve (Eavesdropper) Simulation for demonstrating quantum security

import { useState, useEffect } from 'react';
import { quantumAPI } from '../../services/api';

// Qubit visualization symbols
const BASIS_SYMBOLS = {
  0: { name: 'Rectilinear', symbol: '⊕', states: ['↕', '↔'] },
  1: { name: 'Diagonal', symbol: '⊗', states: ['↗', '↘'] }
};

// QBER Meter Component
const QBERMeter = ({ qber, threshold = 0.11, animated = false }) => {
  const percentage = Math.min(qber * 100, 25); // Cap at 25% for display
  const thresholdPercentage = threshold * 100;
  
  let statusColor = 'bg-green-500';
  let statusText = 'SECURE';
  
  if (qber > threshold) {
    statusColor = 'bg-red-500';
    statusText = 'EVE DETECTED!';
  } else if (qber > threshold * 0.7) {
    statusColor = 'bg-yellow-500';
    statusText = 'CAUTION';
  }
  
  return (
    <div className="bg-black/40 rounded-xl p-4 border border-white/10">
      <div className="flex justify-between items-center mb-2">
        <span className="text-white/70 text-sm font-medium">Quantum Bit Error Rate (QBER)</span>
        <span className={`px-3 py-1 rounded-full text-xs font-bold ${statusColor} text-white ${animated && qber > threshold ? 'animate-pulse' : ''}`}>
          {statusText}
        </span>
      </div>
      
      <div className="relative h-8 bg-gradient-to-r from-green-900/50 via-yellow-900/50 to-red-900/50 rounded-lg overflow-hidden">
        {/* QBER bar */}
        <div 
          className={`absolute top-0 left-0 h-full ${statusColor} transition-all duration-500`}
          style={{ width: `${(percentage / 25) * 100}%` }}
        />
        
        {/* Threshold marker */}
        <div 
          className="absolute top-0 h-full w-0.5 bg-white/80"
          style={{ left: `${(thresholdPercentage / 25) * 100}%` }}
        >
          <div className="absolute -top-6 left-1/2 -translate-x-1/2 text-xs text-white/60 whitespace-nowrap">
            11% Threshold
          </div>
        </div>
        
        {/* Current value */}
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-white font-bold text-lg drop-shadow-lg">
            {(qber * 100).toFixed(2)}%
          </span>
        </div>
      </div>
      
      <div className="flex justify-between text-xs text-white/50 mt-1">
        <span>0%</span>
        <span>Safe Zone</span>
        <span>Danger Zone</span>
        <span>25%</span>
      </div>
    </div>
  );
};

// Channel Visualization Component
const ChannelVisualizer = ({ showEve = false, eveIntercepting = false, qubitData = null }) => {
  return (
    <div className="relative bg-gradient-to-br from-purple-900/30 to-blue-900/30 rounded-xl p-6 border border-purple-400/20">
      {/* Alice */}
      <div className="absolute left-4 top-1/2 -translate-y-1/2 text-center">
        <div className="w-16 h-16 bg-blue-500/30 rounded-full flex items-center justify-center border-2 border-blue-400">
          <span className="text-2xl font-bold text-blue-300">A</span>
        </div>
        <span className="text-sm text-blue-300 font-medium mt-1 block">Alice</span>
        {qubitData && (
          <div className="text-xs text-blue-200 mt-1">
            Bit: {qubitData.aliceBit} | {BASIS_SYMBOLS[qubitData.aliceBasis]?.symbol}
          </div>
        )}
      </div>
      
      {/* Quantum Channel */}
      <div className="mx-24 h-20 relative">
        <div className="absolute top-1/2 left-0 right-0 h-1 bg-gradient-to-r from-blue-400 via-purple-400 to-green-400 transform -translate-y-1/2">
          {/* Animated photon */}
          {qubitData && (
            <div className="absolute top-1/2 -translate-y-1/2 w-3 h-3 bg-yellow-400 rounded-full animate-pulse shadow-lg shadow-yellow-400/50"
                 style={{ left: qubitData.progress || '50%' }}>
            </div>
          )}
        </div>
        <div className="absolute top-0 left-1/2 -translate-x-1/2 text-xs text-white/50">
          Quantum Channel
        </div>
        
        {/* Eve (if present) */}
        {showEve && (
          <div className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-center transition-all ${eveIntercepting ? 'scale-110' : ''}`}>
            <div className={`w-14 h-14 rounded-full flex items-center justify-center border-2 transition-all ${
              eveIntercepting 
                ? 'bg-red-500/50 border-red-400 animate-pulse' 
                : 'bg-red-500/20 border-red-400/50'
            }`}>
              <span className="text-xl font-bold text-red-300">E</span>
            </div>
            <span className="text-xs text-red-300 font-medium mt-1 block">Eve</span>
            {eveIntercepting && qubitData?.eveAction && (
              <div className="text-xs text-red-200 mt-1 animate-pulse">
                {qubitData.eveAction.correct_guess ? 'Correct basis!' : 'Wrong basis!'}
              </div>
            )}
          </div>
        )}
      </div>
      
      {/* Bob */}
      <div className="absolute right-4 top-1/2 -translate-y-1/2 text-center">
        <div className="w-16 h-16 bg-green-500/30 rounded-full flex items-center justify-center border-2 border-green-400">
          <span className="text-2xl font-bold text-green-300">B</span>
        </div>
        <span className="text-sm text-green-300 font-medium mt-1 block">Bob</span>
        {qubitData && (
          <div className="text-xs text-green-200 mt-1">
            Basis: {BASIS_SYMBOLS[qubitData.bobBasis]?.symbol}
          </div>
        )}
      </div>
    </div>
  );
};

// Eve Statistics Panel
const EveStatsPanel = ({ stats }) => {
  if (!stats) return null;
  
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
      <div className="bg-red-900/30 rounded-lg p-3 border border-red-400/20">
        <div className="text-xs text-red-300/70 uppercase tracking-wide">Intercepted</div>
        <div className="text-xl font-bold text-red-300">{stats.qubits_intercepted || 0}</div>
      </div>
      <div className="bg-green-900/30 rounded-lg p-3 border border-green-400/20">
        <div className="text-xs text-green-300/70 uppercase tracking-wide">Correct Guesses</div>
        <div className="text-xl font-bold text-green-300">{stats.correct_basis_guesses || 0}</div>
      </div>
      <div className="bg-yellow-900/30 rounded-lg p-3 border border-yellow-400/20">
        <div className="text-xs text-yellow-300/70 uppercase tracking-wide">Errors Induced</div>
        <div className="text-xl font-bold text-yellow-300">{stats.errors_induced || 0}</div>
      </div>
      <div className="bg-purple-900/30 rounded-lg p-3 border border-purple-400/20">
        <div className="text-xs text-purple-300/70 uppercase tracking-wide">Bits Learned</div>
        <div className="text-xl font-bold text-purple-300">{stats.bits_learned || 0}</div>
      </div>
    </div>
  );
};

// Main EveSimulator Component
const EveSimulator = () => {
  // Simulation parameters
  const [interceptionRate, setInterceptionRate] = useState(50);
  const [keyLength, setKeyLength] = useState(256);
  const [channelNoise, setChannelNoise] = useState(0);
  
  // Simulation state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  
  // Load history on mount
  useEffect(() => {
    loadHistory();
  }, []);
  
  const loadHistory = async () => {
    try {
      const { data } = await quantumAPI.getEveHistory(10);
      setHistory(data.sessions || []);
    } catch (err) {
      console.error('Failed to load Eve history:', err);
    }
  };
  
  const runSimulation = async () => {
    setLoading(true);
    setError(null);
    
    try {
      const { data } = await quantumAPI.simulateEve({
        keyLength,
        interceptionRate: interceptionRate / 100,
        channelNoise: channelNoise / 100
      });
      
      setResult(data);
      loadHistory(); // Refresh history
    } catch (err) {
      console.error('Eve simulation failed:', err);
      setError(err.response?.data?.error || err.message || 'Simulation failed');
    } finally {
      setLoading(false);
    }
  };
  
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-red-900/40 to-purple-900/40 rounded-xl p-6 border border-red-400/20">
        <h2 className="text-2xl font-bold text-white mb-2 flex items-center gap-3">
          <span className="text-3xl font-bold text-red-400">E</span>
          Eve Simulator - Eavesdropping Demonstration
        </h2>
        <p className="text-white/70">
          Simulate an eavesdropper (Eve) attempting to intercept quantum key distribution.
          See how quantum mechanics makes eavesdropping detectable!
        </p>
      </div>
      
      {/* Control Panel */}
      <div className="bg-black/30 rounded-xl p-6 border border-white/10">
        <h3 className="text-lg font-semibold text-white mb-4">Simulation Parameters</h3>
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Interception Rate */}
          <div>
            <label className="block text-sm text-white/70 mb-2">
              Eve's Interception Rate: <span className="text-red-400 font-bold">{interceptionRate}%</span>
            </label>
            <input
              type="range"
              min="0"
              max="100"
              value={interceptionRate}
              onChange={(e) => setInterceptionRate(parseInt(e.target.value))}
              className="w-full accent-red-500"
            />
            <div className="flex justify-between text-xs text-white/50 mt-1">
              <span>0% (No interception)</span>
              <span>100% (Full interception)</span>
            </div>
          </div>
          
          {/* Key Length */}
          <div>
            <label className="block text-sm text-white/70 mb-2">
              Key Length: <span className="text-blue-400 font-bold">{keyLength} bits</span>
            </label>
            <input
              type="range"
              min="64"
              max="512"
              step="64"
              value={keyLength}
              onChange={(e) => setKeyLength(parseInt(e.target.value))}
              className="w-full accent-blue-500"
            />
            <div className="flex justify-between text-xs text-white/50 mt-1">
              <span>64 bits</span>
              <span>512 bits</span>
            </div>
          </div>
          
          {/* Channel Noise */}
          <div>
            <label className="block text-sm text-white/70 mb-2">
              Channel Noise: <span className="text-yellow-400 font-bold">{channelNoise}%</span>
            </label>
            <input
              type="range"
              min="0"
              max="15"
              value={channelNoise}
              onChange={(e) => setChannelNoise(parseInt(e.target.value))}
              className="w-full accent-yellow-500"
            />
            <div className="flex justify-between text-xs text-white/50 mt-1">
              <span>0% (Perfect)</span>
              <span>15% (Noisy)</span>
            </div>
          </div>
        </div>
        
        <button
          onClick={runSimulation}
          disabled={loading}
          className="mt-6 w-full py-3 bg-gradient-to-r from-red-600 to-purple-600 hover:from-red-500 hover:to-purple-500 rounded-lg font-semibold text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/>
              </svg>
              Running Quantum Simulation...
            </span>
          ) : (
            'Run Eve Simulation'
          )}
        </button>
      </div>
      
      {/* Error Display */}
      {error && (
        <div className="bg-red-900/50 border border-red-400/30 rounded-xl p-4 text-red-200">
          <p className="font-semibold">Simulation Error</p>
          <p className="text-sm">{error}</p>
        </div>
      )}
      
      {/* Results */}
      {result && (
        <div className="space-y-6">
          {/* Channel Visualization */}
          <ChannelVisualizer showEve={true} eveIntercepting={result.eve_detected} />
          
          {/* QBER Meter */}
          <QBERMeter qber={result.qber} threshold={result.qber_threshold} animated={true} />
          
          {/* Eve Stats */}
          <EveStatsPanel stats={result.eve_stats} />
          
          {/* Interpretation */}
          <div className={`rounded-xl p-6 border ${
            result.eve_detected 
              ? 'bg-red-900/30 border-red-400/30' 
              : 'bg-green-900/30 border-green-400/30'
          }`}>
            <h3 className={`text-lg font-bold mb-2 ${result.eve_detected ? 'text-red-300' : 'text-green-300'}`}>
              {result.eve_detected ? 'Eavesdropping Detected!' : 'Channel Secure'}
            </h3>
            <p className="text-white/80">{result.interpretation}</p>
          </div>
          
          {/* Detailed Results */}
          <div className="bg-black/30 rounded-xl p-6 border border-white/10">
            <h3 className="text-lg font-semibold text-white mb-4">Detailed Results</h3>
            
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
              <div>
                <span className="text-white/50">Protocol:</span>
                <span className="block text-white font-medium">{result.protocol}</span>
              </div>
              <div>
                <span className="text-white/50">Sifted Key:</span>
                <span className="block text-white font-medium">{result.key_length_sifted} bits</span>
              </div>
              <div>
                <span className="text-white/50">Sifting Rate:</span>
                <span className="block text-white font-medium">{(result.sifting_rate * 100).toFixed(1)}%</span>
              </div>
              <div>
                <span className="text-white/50">Errors:</span>
                <span className="block text-white font-medium">{result.errors_detected}</span>
              </div>
            </div>
            
            {/* Sample Data Visualization */}
            {result.visualization && (
              <div className="mt-6">
                <h4 className="text-sm font-semibold text-white/70 mb-3">Sample Qubit Exchange (first 20)</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-white/50">
                        <th className="px-2 py-1 text-left">Alice Bit</th>
                        <th className="px-2 py-1 text-left">Alice Basis</th>
                        <th className="px-2 py-1 text-left">Bob Basis</th>
                        <th className="px-2 py-1 text-left">Bob Measures</th>
                        <th className="px-2 py-1 text-left">Match?</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.visualization.alice_bits.slice(0, 10).map((bit, i) => {
                        const aliceBasis = result.visualization.alice_bases[i];
                        const bobBasis = result.visualization.bob_bases[i];
                        const bobMeasure = result.visualization.bob_measurements[i];
                        const match = aliceBasis === bobBasis;
                        return (
                          <tr key={i} className={match ? 'bg-green-900/20' : 'bg-white/5'}>
                            <td className="px-2 py-1 text-blue-300">{bit}</td>
                            <td className="px-2 py-1 text-blue-300">{BASIS_SYMBOLS[aliceBasis]?.symbol}</td>
                            <td className="px-2 py-1 text-green-300">{BASIS_SYMBOLS[bobBasis]?.symbol}</td>
                            <td className="px-2 py-1 text-green-300">{bobMeasure}</td>
                            <td className="px-2 py-1">
                              {match ? (
                                <span className="text-green-400">Keep</span>
                              ) : (
                                <span className="text-white/30">Discard</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      
      {/* Physics Explanation */}
      <div className="bg-gradient-to-br from-indigo-900/30 to-purple-900/30 rounded-xl p-6 border border-indigo-400/20">
        <h3 className="text-lg font-semibold text-white mb-3">Why Does This Work?</h3>
        <div className="space-y-3 text-white/80 text-sm">
          <p>
            <strong className="text-indigo-300">The No-Cloning Theorem:</strong> Quantum mechanics prohibits 
            creating perfect copies of unknown quantum states. Eve cannot simply copy the qubit and let 
            the original continue to Bob.
          </p>
          <p>
            <strong className="text-indigo-300">Measurement Disturbance:</strong> To read a qubit, Eve must 
            measure it. But she doesn't know which basis Alice used (⊕ or ⊗). If Eve guesses wrong (50% 
            chance), her measurement permanently disturbs the qubit.
          </p>
          <p>
            <strong className="text-indigo-300">Statistical Detection:</strong> Eve's wrong-basis measurements 
            introduce ~25% error on intercepted qubits. When Eve intercepts enough qubits, the Quantum Bit 
            Error Rate (QBER) exceeds the 11% threshold, alerting Alice and Bob.
          </p>
          <p>
            <strong className="text-indigo-300">The Security Proof:</strong> At 11% QBER, the information 
            Eve could have gained equals the secure key rate. Beyond this, she knows more than the key 
            contains—making the key worthless and triggering an abort.
          </p>
        </div>
      </div>
      
      {/* History */}
      {history.length > 0 && (
        <div className="bg-black/30 rounded-xl p-6 border border-white/10">
          <h3 className="text-lg font-semibold text-white mb-4">Recent Simulations</h3>
          <div className="space-y-2">
            {history.slice(0, 5).map((session) => (
              <div 
                key={session.id}
                className={`flex items-center justify-between p-3 rounded-lg border ${
                  session.detection?.eve_detected 
                    ? 'bg-red-900/20 border-red-400/20' 
                    : 'bg-green-900/20 border-green-400/20'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className={`text-lg font-bold ${session.detection?.eve_detected ? 'text-red-400' : 'text-green-400'}`}>
                    {session.detection?.eve_detected ? '!' : 'OK'}
                  </span>
                  <div>
                    <span className="text-white font-medium">
                      {(session.interception_rate * 100).toFixed(0)}% interception
                    </span>
                    <span className="text-white/50 text-sm ml-2">
                      QBER: {((session.detection?.qber_observed || 0) * 100).toFixed(2)}%
                    </span>
                  </div>
                </div>
                <span className="text-white/50 text-xs">
                  {new Date(session.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default EveSimulator;
