// components/Lab/QuantumLab.jsx
// Quantum protocols visualization and encryption demo

import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { quantumAPI } from '../../services/api';
import socketService from '../../services/socket';

function QuantumLab() {
  const [activeTab, setActiveTab] = useState('bb84');
  const [bb84Demo, setBb84Demo] = useState(null);
  const [entanglementDemo, setEntanglementDemo] = useState(null);
  const [telemetry, setTelemetry] = useState({ summary: null, sessions: [] });
  const [telemetryLoading, setTelemetryLoading] = useState(false);
  const [entropyLength, setEntropyLength] = useState(32);
  const [entropySample, setEntropySample] = useState(null);
  const [entropyLoading, setEntropyLoading] = useState(false);
  
  // New state for advanced features
  const [chshResult, setChshResult] = useState(null);
  const [chshLoading, setChshLoading] = useState(false);
  const [chshTrials, setChshTrials] = useState(500);
  
  const [fullQkdResult, setFullQkdResult] = useState(null);
  const [fullQkdLoading, setFullQkdLoading] = useState(false);
  const [fullQkdOptions, setFullQkdOptions] = useState({
    keyLength: 256,
    useDecoy: true,
    errorCorrection: true,
    privacyAmplification: true,
    channelNoise: 0.0
  });
  
  const [qberAlerts, setQberAlerts] = useState([]);
  
  // Error states for user feedback
  const [chshError, setChshError] = useState(null);
  const [fullQkdError, setFullQkdError] = useState(null);
  
  const navigate = useNavigate();

  // Listen for QBER alerts
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      socketService.connect(token);
      
      const handleQberAlert = (data) => {
        console.log('QBER Alert received:', data);
        setQberAlerts(prev => [data, ...prev].slice(0, 10));
      };
      
      socketService.on('qber_alert', handleQberAlert);
      
      return () => {
        socketService.off('qber_alert', handleQberAlert);
      };
    }
  }, []);

  const [bb84Loading, setBb84Loading] = useState(false);

  // Run BB84 Protocol using Quantum Backend (Qiskit simulation)
  const runBB84Demo = async () => {
    setBb84Loading(true);
    setBb84Demo(null);
    try {
      // Use the quantum backend for authentic Qiskit-based simulation
      const { data } = await quantumAPI.simulateDetailed({
        numQubits: 16,
        eveEnabled: false,  // Pure BB84 without eavesdropper
        interceptionRate: 0,
        channelNoise: 0.0
      });
      
      // Transform backend response to demo format
      const aliceBits = data.transmission_log.map(q => q.alice_bit);
      const aliceBases = data.transmission_log.map(q => q.alice_basis === 0 ? '+' : 'X');
      const bobBases = data.transmission_log.map(q => q.bob_basis === 0 ? '+' : 'X');
      const bobMeasurements = data.transmission_log.map(q => q.bob_result);
      
      // Get matching indices and shared key
      const matchingIndices = [];
      const sharedKey = [];
      data.transmission_log.forEach((q, i) => {
        if (q.bases_match) {
          matchingIndices.push(i);
          sharedKey.push(q.alice_bit);
        }
      });
      
      setBb84Demo({
        aliceBits,
        aliceBases,
        bobBases,
        bobMeasurements,
        sharedKey,
        matchingIndices,
        siftingRate: data.sifting_rate ? (data.sifting_rate * 100).toFixed(1) : ((sharedKey.length / aliceBits.length) * 100).toFixed(1),
        qber: data.qber ? (data.qber * 100).toFixed(2) : '0.00',
        isQuantumBackend: true  // Flag to show this used real quantum simulation
      });
    } catch (error) {
      console.error('BB84 quantum simulation failed, using fallback:', error);
      // Fallback to client-side simulation if backend fails
      const keyLength = 16;
      const aliceBits = Array.from({ length: keyLength }, () => Math.random() > 0.5 ? 1 : 0);
      const aliceBases = Array.from({ length: keyLength }, () => Math.random() > 0.5 ? 'X' : '+');
      const bobBases = Array.from({ length: keyLength }, () => Math.random() > 0.5 ? 'X' : '+');
      
      const bobMeasurements = aliceBits.map((bit, i) => {
        if (aliceBases[i] === bobBases[i]) {
          return bit;
        } else {
          return Math.random() > 0.5 ? 1 : 0;
        }
      });

      const sharedKey = [];
      const matchingIndices = [];
      
      aliceBases.forEach((base, i) => {
        if (base === bobBases[i]) {
          sharedKey.push(aliceBits[i]);
          matchingIndices.push(i);
        }
      });

      setBb84Demo({
        aliceBits,
        aliceBases,
        bobBases,
        bobMeasurements,
        sharedKey,
        matchingIndices,
        siftingRate: (sharedKey.length / keyLength * 100).toFixed(1),
        isQuantumBackend: false  // Using client-side fallback
      });
    } finally {
      setBb84Loading(false);
    }
  };

  const [entanglementLoading, setEntanglementLoading] = useState(false);

  // Simulate Quantum Entanglement with Basis Sifting (E91-style)
  // Shows what happens when Alice and Bob measure entangled pairs in different bases
  const runEntanglementDemo = () => {
    setEntanglementLoading(true);
    
    // Simulate 12 entangled pairs with basis choices
    const pairs = 12;
    const entanglementData = [];
    
    for (let i = 0; i < pairs; i++) {
      // Generate entangled bit (Bell state |Φ+⟩ = |00⟩ + |11⟩)
      const entangledBit = Math.random() > 0.5 ? 1 : 0;
      
      // Alice and Bob independently choose measurement bases (0 = Z, 1 = X)
      const aliceBasis = Math.random() > 0.5 ? 1 : 0;
      const bobBasis = Math.random() > 0.5 ? 1 : 0;
      
      let aliceResult, bobResult;
      
      if (aliceBasis === bobBasis) {
        // Same basis: Perfect correlation (both get same bit)
        aliceResult = entangledBit;
        bobResult = entangledBit;
      } else {
        // Different basis: Random, uncorrelated results
        aliceResult = Math.random() > 0.5 ? 1 : 0;
        bobResult = Math.random() > 0.5 ? 1 : 0;
      }
      
      entanglementData.push({
        index: i,
        aliceBasis: aliceBasis === 0 ? 'Z' : 'X',
        bobBasis: bobBasis === 0 ? 'Z' : 'X',
        basesMatch: aliceBasis === bobBasis,
        aliceResult,
        bobResult,
        correlated: aliceResult === bobResult
      });
    }
    
    // Separate into matching and non-matching bases
    const matchingBases = entanglementData.filter(p => p.basesMatch);
    const differentBases = entanglementData.filter(p => !p.basesMatch);
    
    // Calculate correlations
    const matchingCorrelation = matchingBases.length > 0 
      ? (matchingBases.filter(p => p.correlated).length / matchingBases.length * 100).toFixed(1)
      : '0.0';
    const differentCorrelation = differentBases.length > 0
      ? (differentBases.filter(p => p.correlated).length / differentBases.length * 100).toFixed(1)
      : '0.0';
    const overallCorrelation = (entanglementData.filter(p => p.correlated).length / pairs * 100).toFixed(1);
    
    setEntanglementDemo({
      pairs: entanglementData,
      aliceResults: entanglementData.map(p => p.aliceResult),
      bobResults: entanglementData.map(p => p.bobResult),
      matchingBases,
      differentBases,
      matchingCorrelation,
      differentCorrelation,
      correlation: overallCorrelation,
      siftedKey: matchingBases.map(p => p.aliceResult),
      siftingRate: ((matchingBases.length / pairs) * 100).toFixed(1)
    });
    
    setEntanglementLoading(false);
  };

  const fetchTelemetry = async () => {
    setTelemetryLoading(true);
    try {
      const { data } = await quantumAPI.getTelemetry({ limit: 15 });
      setTelemetry(data);
    } catch (error) {
      console.error('Failed to load quantum telemetry:', error);
    } finally {
      setTelemetryLoading(false);
    }
  };

  const requestEntropy = async () => {
    setEntropyLoading(true);
    try {
      const { data } = await quantumAPI.requestEntropy(entropyLength);
      setEntropySample(data);
    } catch (error) {
      console.error('Failed to request entropy:', error);
    } finally {
      setEntropyLoading(false);
    }
  };

  // Run CHSH Bell Inequality Test
  const runCHSHTest = async () => {
    setChshLoading(true);
    setChshError(null);
    setChshResult(null);
    try {
      const { data } = await quantumAPI.runCHSHTest(chshTrials);
      setChshResult(data);
    } catch (error) {
      console.error('CHSH test failed:', error);
      const errorMsg = error.response?.data?.error || error.message || 'CHSH test failed. Please try again.';
      setChshError(errorMsg);
    } finally {
      setChshLoading(false);
    }
  };

  // Generate Full QKD Key
  const generateFullQKD = async () => {
    setFullQkdLoading(true);
    setFullQkdError(null);
    setFullQkdResult(null);
    try {
      const { data } = await quantumAPI.generateFullQKD(fullQkdOptions);
      setFullQkdResult(data);
    } catch (error) {
      console.error('Full QKD generation failed:', error);
      const errorMsg = error.response?.data?.error || error.message || 'QKD generation failed. Please try again.';
      setFullQkdError(errorMsg);
    } finally {
      setFullQkdLoading(false);
    }
  };

  useEffect(() => {
    fetchTelemetry();
  }, []);

  return (
    <div className="max-w-6xl mx-auto pt-4">
      {/* Back Button */}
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
        <h1 className="text-4xl font-bold">Quantum Lab</h1>
        <p className="text-xl mt-2 text-white/80">Explore Quantum Key Distribution Protocols</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 mb-8">
        <div className="quantum-card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold text-white">Live QKD Telemetry</h2>
            <button
              onClick={fetchTelemetry}
              className="px-3 py-2 bg-white/10 hover:bg-white/20 rounded-lg text-sm"
              disabled={telemetryLoading}
            >
              {telemetryLoading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
          {telemetry.summary ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 text-sm text-white/70">
                <div className="bg-white/5 rounded-lg p-3 border border-white/10">
                  <p className="text-xs uppercase tracking-wide text-white/50">Total Sessions</p>
                  <p className="text-2xl font-semibold text-white">{telemetry.summary.total_sessions}</p>
                </div>
                <div className="bg-white/5 rounded-lg p-3 border border-white/10">
                  <p className="text-xs uppercase tracking-wide text-white/50">Avg QBER</p>
                  <p className="text-2xl font-semibold text-white">{((telemetry.summary.average_error_rate || 0) * 100).toFixed(2)}%</p>
                </div>
                <div className="bg-white/5 rounded-lg p-3 border border-white/10">
                  <p className="text-xs uppercase tracking-wide text-white/50">Avg Sifting</p>
                  <p className="text-2xl font-semibold text-white">{((telemetry.summary.average_sifting_rate || 0) * 100).toFixed(1)}%</p>
                </div>
                <div className="bg-white/5 rounded-lg p-3 border border-white/10">
                  <p className="text-xs uppercase tracking-wide text-white/50">High-Security Runs</p>
                  <p className="text-2xl font-semibold text-white">{telemetry.summary.high_security_sessions}</p>
                </div>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-white/50 mb-2">Recent Sessions</p>
                <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                  {telemetry.sessions.slice(0, 5).map((session) => (
                    <div key={session.id} className="flex items-center justify-between text-xs bg-white/5 border border-white/10 rounded-lg px-3 py-2">
                      <span className="text-white/80">{session.protocol} [{session.variant || 'standard'}]</span>
                      <span className="text-white/60">QBER {((session.error_rate || 0) * 100).toFixed(2)}%</span>
                    </div>
                  ))}
                </div>
              </div>
              {telemetry.summary.variants && Object.keys(telemetry.summary.variants).length > 0 && (
                <div>
                  <p className="text-xs uppercase tracking-wide text-white/50 mb-2">Variant Mix</p>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {Object.entries(telemetry.summary.variants).map(([variant, count]) => (
                      <span key={variant} className="px-3 py-1 bg-white/5 border border-white/10 rounded-full text-white/70">
                        {variant.toUpperCase()}: {count}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-white/60 text-sm">No telemetry captured yet. Share a file to generate real BB84 statistics.</p>
          )}
        </div>

        <div className="quantum-card">
          <h2 className="text-xl font-bold text-white mb-3">Quantum RNG Service</h2>
          <p className="text-white/70 text-sm mb-4">Request simulated qubit-derived randomness to seed crypto operations.</p>
          <label className="block text-sm font-semibold text-white/70 mb-2">Sample size: {entropyLength} bytes</label>
          <input
            type="range"
            min="8"
            max="256"
            step="8"
            value={entropyLength}
            onChange={(e) => setEntropyLength(parseInt(e.target.value, 10))}
            className="w-full accent-purple-400 mb-4"
          />
          <button
            onClick={requestEntropy}
            className="quantum-btn mb-4"
            disabled={entropyLoading}
          >
            {entropyLoading ? 'Sampling...' : 'Request Entropy Sample'}
          </button>
          {entropySample && (
            <div className="bg-black/40 border border-white/10 rounded-lg p-4 text-xs text-white/70 break-words">
              <p className="mb-2 font-semibold text-white/80">Sample (base64):</p>
              <p className="font-mono text-[11px]">{entropySample.sample_b64}</p>
              <p className="mt-2 text-white/60">Log ID: {entropySample.log_id}</p>
            </div>
          )}
          <div className="mt-5 p-4 bg-white/5 border border-white/10 rounded-lg text-xs text-white/70">
            <p className="font-semibold text-white mb-1">Need full channel health?</p>
            <p>Visit the <button onClick={() => navigate('/integrity')} className="text-emerald-300 hover:text-emerald-200 underline">Quantum Integrity Center</button> to review QKD and entanglement alerts.</p>
          </div>
        </div>
      </div>

      <div className="mb-6">
        <div className="flex gap-2 md:gap-4 border-b border-white/10 flex-wrap pb-1">
          <button
            className={`px-4 md:px-6 py-3 font-medium transition-all text-sm md:text-base ${
              activeTab === 'bb84'
                ? 'border-b-2 border-blue-400 text-blue-400'
                : 'text-gray-400 hover:text-white'
            }`}
            onClick={() => setActiveTab('bb84')}
          >
            BB84 Basics
          </button>
          <button
            className={`px-4 md:px-6 py-3 font-medium transition-all text-sm md:text-base ${
              activeTab === 'verification'
                ? 'border-b-2 border-pink-400 text-pink-400'
                : 'text-gray-400 hover:text-white'
            }`}
            onClick={() => setActiveTab('verification')}
          >
            Quantum Verification
          </button>
          <button
            className={`px-4 md:px-6 py-3 font-medium transition-all text-sm md:text-base ${
              activeTab === 'fullqkd'
                ? 'border-b-2 border-green-400 text-green-400'
                : 'text-gray-400 hover:text-white'
            }`}
            onClick={() => setActiveTab('fullqkd')}
          >
            Full QKD Pipeline
          </button>
          <button
            className={`px-4 md:px-6 py-3 font-medium transition-all text-sm md:text-base ${
              activeTab === 'evedemo'
                ? 'border-b-2 border-purple-400 text-purple-400'
                : 'text-gray-400 hover:text-white'
            }`}
            onClick={() => setActiveTab('evedemo')}
          >
            Live Demo
          </button>
        </div>
      </div>

      {/* BB84 Tab */}
      {activeTab === 'bb84' && (
        <div className="quantum-card">
          <h2 className="text-2xl font-bold mb-4 text-white">BB84 Quantum Key Distribution</h2>
          <p className="text-white/80 mb-6 text-base leading-relaxed">
            The BB84 protocol allows two parties to generate a shared secret key using quantum states.
            Eavesdropping is detectable due to quantum measurement disturbance.
          </p>

          <button onClick={runBB84Demo} className="quantum-btn mb-6" disabled={bb84Loading}>
            {bb84Loading ? (
              <span className="flex items-center gap-2">
                <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Running Quantum Simulation...
              </span>
            ) : 'Run BB84 Simulation'}
          </button>

          {bb84Demo && (
            <div className="space-y-6">
              <div className="bg-gradient-to-br from-blue-900/50 to-blue-800/40 p-6 rounded-xl border border-blue-400/30 backdrop-blur-sm">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-xl text-white">Simulation Results</h3>
                  {bb84Demo.isQuantumBackend ? (
                    <span className="px-3 py-1 bg-green-500/20 text-green-300 text-xs font-semibold rounded-full">
                      Qiskit Quantum Backend
                    </span>
                  ) : (
                    <span className="px-3 py-1 bg-yellow-500/20 text-yellow-300 text-xs font-semibold rounded-full">
                      Classical Simulation
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                  <div>
                    <p className="text-sm font-semibold text-white mb-2">Alice's Bits:</p>
                    <div className="font-mono text-sm bg-black/40 p-3 rounded border border-blue-400/30 text-blue-200">
                      {bb84Demo.aliceBits.join(' ')}
                    </div>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white mb-2">Alice's Bases:</p>
                    <div className="font-mono text-sm bg-black/40 p-3 rounded border border-blue-400/30 text-blue-200">
                      {bb84Demo.aliceBases.join(' ')}
                    </div>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white mb-2">Bob's Bases:</p>
                    <div className="font-mono text-sm bg-black/40 p-3 rounded border border-blue-400/30 text-blue-200">
                      {bb84Demo.bobBases.join(' ')}
                    </div>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white mb-2">Bob's Measurements:</p>
                    <div className="font-mono text-sm bg-black/40 p-3 rounded border border-blue-400/30 text-blue-200">
                      {bb84Demo.bobMeasurements.join(' ')}
                    </div>
                  </div>
                </div>

                <div className="bg-gradient-to-br from-green-900/50 to-green-800/40 p-4 rounded-xl border border-green-400/40 mt-4">
                  <p className="font-bold text-white mb-2 text-base">Shared Secret Key (after sifting):</p>
                  <div className="font-mono text-lg bg-black/40 p-3 rounded border border-green-400/30 text-green-200">
                    {bb84Demo.sharedKey.join('')}
                  </div>
                  <div className="flex justify-between text-sm text-white/70 mt-2">
                    <span>Sifting Rate: {bb84Demo.siftingRate}% ({bb84Demo.sharedKey.length}/{bb84Demo.aliceBits.length} bits)</span>
                    {bb84Demo.qber && <span>QBER: {bb84Demo.qber}%</span>}
                  </div>
                </div>
              </div>

              <div className="bg-gradient-to-br from-purple-900/40 to-purple-800/30 p-5 rounded-xl border border-purple-400/30">
                <h4 className="font-semibold text-white mb-3 text-base">How it works:</h4>
                <ol className="list-decimal list-inside space-y-2 text-sm text-white/80 leading-relaxed">
                  <li>Alice generates random bits and encodes them in random bases (+ or X)</li>
                  <li>Bob measures using random bases</li>
                  <li>They publicly compare bases (not bits!) and keep matching ones</li>
                  <li>The remaining bits form the shared secret key</li>
                  <li>Any eavesdropping would disturb the quantum states and be detected</li>
                </ol>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quantum Verification Tab - Merged Entanglement + CHSH */}
      {activeTab === 'verification' && (
        <div className="quantum-card">
          <h2 className="text-2xl font-bold mb-4 text-white">Quantum Verification</h2>
          <p className="text-white/80 mb-6 text-base leading-relaxed">
            Verify genuine quantum behavior through entanglement demonstrations and Bell inequality tests.
            These experiments prove that quantum correlations exceed what's possible with classical physics.
          </p>

          {/* Two-column layout for both demos */}
          <div className="grid md:grid-cols-2 gap-6 mb-8">
            {/* Entanglement Demo */}
            <div className="bg-gradient-to-br from-purple-900/30 to-purple-800/20 rounded-xl p-5 border border-purple-400/20">
              <h3 className="text-lg font-bold text-purple-300 mb-3">Entanglement + Basis Sifting (E91-style)</h3>
              <p className="text-white/70 text-sm mb-4">
                Generate entangled pairs with independent basis choices. 
                Same basis = perfect correlation. Different basis = random results.
              </p>
              
              <button onClick={runEntanglementDemo} className="quantum-btn w-full mb-4" disabled={entanglementLoading}>
                {entanglementLoading ? 'Generating...' : 'Generate Entangled Pairs'}
              </button>

              {entanglementDemo && (
                <div className="space-y-3">
                  {/* Show basis choices AND measurement results */}
                  <div className="text-xs">
                    <p className="text-white/60 mb-2">Each column: Basis choice (Z/X) and Measurement result (0/1)</p>
                    <div className="grid grid-cols-12 gap-1 mb-1">
                      {entanglementDemo.pairs.slice(0, 12).map((p, i) => (
                        <div key={i} className={`text-center p-1 rounded ${p.basesMatch ? 'bg-green-900/50 border border-green-500/30' : 'bg-gray-800/50 border border-gray-600/30'}`}>
                          <div className="text-[10px] text-white/40">#{i+1}</div>
                          <div className="flex justify-between px-1">
                            <span className="text-purple-300 text-[10px]">{p.aliceBasis}</span>
                            <span className="text-blue-300 text-[10px]">{p.bobBasis}</span>
                          </div>
                          <div className="border-t border-white/10 mt-1 pt-1 flex justify-between px-1">
                            <span className="text-purple-200 font-mono">{p.aliceResult}</span>
                            <span className="text-blue-200 font-mono">{p.bobResult}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="flex gap-4 text-white/50 text-[10px] mt-2">
                      <span><span className="text-purple-300">Purple</span> = Alice</span>
                      <span><span className="text-blue-300">Blue</span> = Bob</span>
                      <span><span className="text-green-400">Green bg</span> = Same basis (kept)</span>
                    </div>
                  </div>
                  
                  {/* Results */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="bg-green-900/30 p-3 rounded border border-green-400/30 text-center">
                      <div className="text-green-300 font-bold text-xl">{entanglementDemo.matchingCorrelation}%</div>
                      <div className="text-white/60 text-xs">Same Basis Correlation</div>
                      <div className="text-white/40 text-xs">({entanglementDemo.matchingBases.length} pairs)</div>
                    </div>
                    <div className="bg-yellow-900/30 p-3 rounded border border-yellow-400/30 text-center">
                      <div className="text-yellow-300 font-bold text-xl">{entanglementDemo.differentCorrelation}%</div>
                      <div className="text-white/60 text-xs">Different Basis</div>
                      <div className="text-white/40 text-xs">({entanglementDemo.differentBases.length} pairs)</div>
                    </div>
                  </div>
                  
                  {/* Sifted Key with explanation */}
                  <div className="bg-gradient-to-r from-green-900/40 to-blue-900/40 p-3 rounded border border-green-400/30">
                    <p className="text-xs text-white/50 mb-1">Sifted Key (measurement results from matching bases only):</p>
                    <div className="font-mono text-sm text-green-200">{entanglementDemo.siftedKey.join('')}</div>
                    <p className="text-xs text-white/40 mt-1">
                      Key bits come from Alice's measurement results (0 or 1), 
                      kept only when both used the same basis.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Bell State Info */}
            <div className="bg-gradient-to-br from-blue-900/30 to-blue-800/20 rounded-xl p-5 border border-blue-400/20">
              <h3 className="text-lg font-bold text-blue-300 mb-3">Bell State Physics</h3>
              <p className="text-white/70 text-sm mb-4">
                Entangled particles exist in a superposition until measured:
              </p>
              <div className="bg-black/40 p-4 rounded border border-blue-400/30 font-mono text-center text-blue-200 text-lg mb-4">
                |Φ⁺⟩ = (|00⟩ + |11⟩) / √2
              </div>
              <div className="space-y-2 text-white/60 text-xs">
                <p><span className="text-green-300">Same basis:</span> Both particles collapse to the same state - 100% correlation</p>
                <p><span className="text-yellow-300">Different basis:</span> Results are uncorrelated - ~50% random</p>
                <p><span className="text-pink-300">Key insight:</span> This is identical to BB84 sifting! Only matching-basis measurements are kept.</p>
              </div>
            </div>
          </div>

          {/* CHSH Bell Test */}
          <div className="border-t border-white/10 pt-6">
            <h3 className="text-xl font-bold text-pink-300 mb-3">CHSH Bell Inequality Test</h3>
            <p className="text-white/70 text-sm mb-4">
              The CHSH test mathematically proves quantum entanglement by measuring correlations 
              that exceed classical limits. Classical: S ≤ 2, Quantum (Tsirelson): S ≤ 2√2 ≈ 2.828.
            </p>

            <div className="mb-4">
              <label className="block text-sm font-semibold text-white/70 mb-2">
                Trials per setting: {chshTrials}
              </label>
              <input
                type="range"
                min="100"
                max="2000"
                step="100"
                value={chshTrials}
                onChange={(e) => setChshTrials(parseInt(e.target.value, 10))}
                className="w-full accent-pink-400"
              />
            </div>

            <button onClick={runCHSHTest} className="quantum-btn mb-6" disabled={chshLoading}>
              {chshLoading ? (
                <span className="flex items-center gap-2">
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  Running Quantum Test... (10-30s)
                </span>
              ) : 'Run CHSH Bell Test'}
            </button>

            {chshError && (
              <div className="mb-6 p-4 bg-red-900/50 border border-red-400/30 rounded-xl text-red-200">
                <p className="font-semibold">Error</p>
                <p className="text-sm">{chshError}</p>
              </div>
            )}

            {chshResult && (
              <div className={`p-5 rounded-xl border backdrop-blur-sm ${
                chshResult.violation 
                  ? 'bg-gradient-to-br from-green-900/50 to-green-800/40 border-green-400/30'
                  : 'bg-gradient-to-br from-red-900/50 to-red-800/40 border-red-400/30'
              }`}>
                <div className="flex items-center gap-4 mb-4">
                  <div className={`text-3xl font-bold ${chshResult.violation ? 'text-green-300' : 'text-red-300'}`}>
                    S = {chshResult.S_absolute}
                  </div>
                  <div>
                    <p className={`font-bold ${chshResult.violation ? 'text-green-300' : 'text-red-300'}`}>
                      {chshResult.violation ? '✓ Bell Inequality VIOLATED' : '✗ No Violation'}
                    </p>
                    <p className="text-white/70 text-sm">{chshResult.interpretation}</p>
                  </div>
                </div>
                
                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div className="bg-black/30 p-2 rounded border border-white/10 text-center">
                    <p className="text-white/50 text-xs">Classical</p>
                    <p className="text-white font-mono">≤ 2.0</p>
                  </div>
                  <div className="bg-black/30 p-2 rounded border border-white/10 text-center">
                    <p className="text-white/50 text-xs">Quantum</p>
                    <p className="text-white font-mono">≤ {chshResult.quantum_bound}</p>
                  </div>
                  <div className="bg-black/30 p-2 rounded border border-white/10 text-center">
                    <p className="text-white/50 text-xs">Violation</p>
                    <p className="text-white font-mono">{chshResult.violation_significance}%</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full QKD Pipeline Tab */}
      {activeTab === 'fullqkd' && (
        <div className="quantum-card">
          <h2 className="text-2xl font-bold mb-4 text-white">Full QKD Pipeline</h2>
          <p className="text-white/80 mb-6 text-base leading-relaxed">
            Generate a QKD key with complete post-processing: BB84 raw key generation, 
            Cascade error correction, and Toeplitz privacy amplification.
          </p>

          <div className="grid grid-cols-2 gap-4 mb-6">
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">
                Key Length: {fullQkdOptions.keyLength} bits
              </label>
              <input
                type="range"
                min="64"
                max="512"
                step="64"
                value={fullQkdOptions.keyLength}
                onChange={(e) => setFullQkdOptions({
                  ...fullQkdOptions,
                  keyLength: parseInt(e.target.value, 10)
                })}
                className="w-full accent-green-400"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-white/70 mb-2">
                Channel Noise: {(fullQkdOptions.channelNoise * 100).toFixed(0)}%
              </label>
              <input
                type="range"
                min="0"
                max="15"
                step="1"
                value={fullQkdOptions.channelNoise * 100}
                onChange={(e) => setFullQkdOptions({
                  ...fullQkdOptions,
                  channelNoise: parseInt(e.target.value, 10) / 100
                })}
                className="w-full accent-green-400"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-4 mb-6">
            <label className="flex items-center gap-2 text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={fullQkdOptions.useDecoy}
                onChange={(e) => setFullQkdOptions({...fullQkdOptions, useDecoy: e.target.checked})}
                className="accent-green-400"
              />
              Decoy States
            </label>
            <label className="flex items-center gap-2 text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={fullQkdOptions.errorCorrection}
                onChange={(e) => setFullQkdOptions({...fullQkdOptions, errorCorrection: e.target.checked})}
                className="accent-green-400"
              />
              Error Correction (Cascade)
            </label>
            <label className="flex items-center gap-2 text-white/80 cursor-pointer">
              <input
                type="checkbox"
                checked={fullQkdOptions.privacyAmplification}
                onChange={(e) => setFullQkdOptions({...fullQkdOptions, privacyAmplification: e.target.checked})}
                className="accent-green-400"
              />
              Privacy Amplification
            </label>
          </div>

          <button onClick={generateFullQKD} className="quantum-btn mb-6" disabled={fullQkdLoading}>
            {fullQkdLoading ? (
              <span className="flex items-center gap-2">
                <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Generating Key... (may take 15-60s)
              </span>
            ) : 'Generate Full QKD Key'}
          </button>

          {fullQkdError && (
            <div className="mb-6 p-4 bg-red-900/50 border border-red-400/30 rounded-xl text-red-200">
              <p className="font-semibold">Error</p>
              <p className="text-sm">{fullQkdError}</p>
            </div>
          )}

          {fullQkdResult && (
            <div className="space-y-6">
              <div className={`p-6 rounded-xl border backdrop-blur-sm ${
                fullQkdResult.secure 
                  ? 'bg-gradient-to-br from-green-900/50 to-green-800/40 border-green-400/30'
                  : 'bg-gradient-to-br from-red-900/50 to-red-800/40 border-red-400/30'
              }`}>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-xl text-white">Generated Key</h3>
                  <span className={`px-3 py-1 rounded-full text-sm font-semibold ${
                    fullQkdResult.secure ? 'bg-green-500/20 text-green-300' : 'bg-red-500/20 text-red-300'
                  }`}>
                    {fullQkdResult.security_level}
                  </span>
                </div>
                
                <div className="bg-black/40 p-4 rounded border border-white/20 mb-4">
                  <p className="text-white/50 text-xs mb-1">Key (Base64)</p>
                  <p className="font-mono text-sm text-green-300 break-all">{fullQkdResult.key_b64}</p>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                  <div className="bg-black/30 p-3 rounded border border-white/10">
                    <p className="text-white/50 text-xs uppercase">Requested</p>
                    <p className="text-white/60 font-mono">{fullQkdOptions.keyLength} bits</p>
                  </div>
                  <div className="bg-black/30 p-3 rounded border border-white/10">
                    <p className="text-white/50 text-xs uppercase">Final Length</p>
                    <p className="text-white font-mono">{fullQkdResult.key_length_bits} bits</p>
                  </div>
                  <div className="bg-black/30 p-3 rounded border border-white/10">
                    <p className="text-white/50 text-xs uppercase">QBER</p>
                    <p className={`font-mono ${fullQkdResult.qber > 0.11 ? 'text-red-300' : 'text-white'}`}>
                      {(fullQkdResult.qber * 100).toFixed(2)}%
                    </p>
                  </div>
                  <div className="bg-black/30 p-3 rounded border border-white/10">
                    <p className="text-white/50 text-xs uppercase">Secure</p>
                    <p className={`font-mono ${fullQkdResult.secure ? 'text-green-300' : 'text-red-300'}`}>
                      {fullQkdResult.secure ? 'Yes' : 'No'}
                    </p>
                  </div>
                </div>
                
                {/* Explain key length difference */}
                {fullQkdResult.key_length_bits !== fullQkdOptions.keyLength && (
                  <div className="mt-3 p-3 bg-blue-900/30 border border-blue-400/20 rounded-lg text-xs text-blue-200">
                    <strong>Note:</strong> Final key length ({fullQkdResult.key_length_bits} bits) differs from requested ({fullQkdOptions.keyLength} bits) 
                    because privacy amplification adjusts the length based on the Leftover Hash Lemma to ensure information-theoretic security.
                    The formula accounts for QBER, leaked bits from error correction, and target security parameter (ε).
                  </div>
                )}
              </div>

              {fullQkdResult.error_correction && (
                <div className="bg-gradient-to-br from-blue-900/40 to-blue-800/30 p-5 rounded-xl border border-blue-400/30">
                  <h4 className="font-semibold text-white mb-3">Error Correction (Cascade)</h4>
                  <div className="grid grid-cols-3 gap-4 text-sm">
                    <div className="bg-black/30 p-2 rounded text-center">
                      <p className="text-blue-300 font-mono text-lg">{fullQkdResult.error_correction.initial_errors}</p>
                      <p className="text-white/50 text-xs">Initial Errors</p>
                    </div>
                    <div className="bg-black/30 p-2 rounded text-center">
                      <p className="text-green-300 font-mono text-lg">{fullQkdResult.error_correction.corrections_made}</p>
                      <p className="text-white/50 text-xs">Corrections Made</p>
                    </div>
                    <div className="bg-black/30 p-2 rounded text-center">
                      <p className="text-yellow-300 font-mono text-lg">{fullQkdResult.error_correction.bits_disclosed}</p>
                      <p className="text-white/50 text-xs">Bits Leaked</p>
                    </div>
                  </div>
                </div>
              )}

              {fullQkdResult.privacy_amplification && (
                <div className="bg-gradient-to-br from-purple-900/40 to-purple-800/30 p-5 rounded-xl border border-purple-400/30">
                  <h4 className="font-semibold text-white mb-3">Privacy Amplification (Toeplitz)</h4>
                  <div className="grid grid-cols-3 gap-4 text-sm">
                    <div className="bg-black/30 p-2 rounded text-center">
                      <p className="text-purple-300 font-mono text-lg">{fullQkdResult.privacy_amplification.input_length}</p>
                      <p className="text-white/50 text-xs">Input Length</p>
                    </div>
                    <div className="bg-black/30 p-2 rounded text-center">
                      <p className="text-green-300 font-mono text-lg">{fullQkdResult.privacy_amplification.output_length}</p>
                      <p className="text-white/50 text-xs">Output Length</p>
                    </div>
                    <div className="bg-black/30 p-2 rounded text-center">
                      <p className="text-yellow-300 font-mono text-lg">
                        {(fullQkdResult.privacy_amplification.compression_ratio * 100).toFixed(1)}%
                      </p>
                      <p className="text-white/50 text-xs">Compression</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Live Demo Tab - Link to Multi-Window Demo */}
      {activeTab === 'evedemo' && (
        <div className="quantum-card text-center py-12">
          <div className="text-6xl mb-6">🔐</div>
          <h2 className="text-3xl font-bold text-white mb-4">
            Interactive Quantum Demo
          </h2>
          <p className="text-white/70 text-lg mb-8 max-w-2xl mx-auto">
            Experience quantum key distribution in real-time with three separate windows - 
            one for Alice (sender), one for Bob (receiver), and one for Eve (eavesdropper).
            See exactly how quantum encryption works and why it's unbreakable!
          </p>
          
          <div className="grid md:grid-cols-3 gap-6 max-w-3xl mx-auto mb-8">
            <div className="bg-blue-900/30 rounded-xl p-5 border border-blue-400/30">
              <span className="text-4xl">👩‍💻</span>
              <h3 className="text-blue-300 font-bold mt-2">Alice</h3>
              <p className="text-white/60 text-sm">Sends encrypted messages</p>
            </div>
            <div className="bg-green-900/30 rounded-xl p-5 border border-green-400/30">
              <span className="text-4xl">👨‍💻</span>
              <h3 className="text-green-300 font-bold mt-2">Bob</h3>
              <p className="text-white/60 text-sm">Receives and verifies</p>
            </div>
            <div className="bg-red-900/30 rounded-xl p-5 border border-red-400/30">
              <span className="text-4xl">🕵️</span>
              <h3 className="text-red-300 font-bold mt-2">Eve</h3>
              <p className="text-white/60 text-sm">Attempts interception</p>
            </div>
          </div>
          
          <Link
            to="/quantum-demo"
            className="inline-flex items-center gap-2 px-8 py-4 bg-gradient-to-r from-blue-600 via-purple-600 to-red-600 rounded-xl font-bold text-white text-lg hover:opacity-90 transition-all"
          >
            Launch Quantum Demo
          </Link>
        </div>
      )}
    </div>
  );
}

export default QuantumLab;
