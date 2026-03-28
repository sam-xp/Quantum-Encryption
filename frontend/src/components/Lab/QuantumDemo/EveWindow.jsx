// EveWindow.jsx
// Eve's perspective - The Eavesdropper (Optional participant)
// Clean, streamlined UI for quantum demo

import { useState } from 'react';
import { useDemoContext } from './DemoContext';
import {
  QubitDisplay,
  StepProgress,
  DataBox,
  ParticipantBadge,
  StatusBadge,
  QBERMeter,
  LoadingSpinner,
  ErrorBox,
  ChannelVisualization,
  TimelinePane
} from './SharedComponents';

const EveAttackTable = ({ actions, aliceBases, bobMeasurements, aliceBits }) => {
    if (!actions || !aliceBases) return null;
    
    // Sort actions by index just in case
    const sortedActions = [...actions].sort((a,b) => a.index - b.index);
    
    return (
        <div className="overflow-x-auto mt-4 bg-black/40 rounded-lg border border-red-500/20">
             <table className="w-full text-xs border-collapse">
                <thead>
                    <tr className="text-white/50 border-b border-white/10">
                        <th className="p-2 text-left">Qubit</th>
                        <th className="p-2 text-center text-blue-300">Alice (Truth)</th>
                        <th className="p-2 text-center text-red-300">Your Attack</th>
                        <th className="p-2 text-center">Analysis</th>
                        <th className="p-2 text-center text-green-300">Bob's Result</th>
                    </tr>
                </thead>
                <tbody>
                    {sortedActions.slice(0, 16).map((action, i) => {
                       const idx = action.index;
                       const truth = aliceBases[idx]; 
                       const guess = action.eve_basis;
                       // Handle different basis formats
                       const truthSymbol = (truth === '+' || truth === 0) ? '+' : '×';
                       const guessSymbol = (guess === '+' || guess === 0) ? '+' : '×';
                       
                       const match = truthSymbol === guessSymbol;
                       // Error induced if Bob measured, and measured differently than Alice sent
                       // Note: This is simplified. Bob assumes same basis as Alice for key bits.
                       const errorInduced = (bobMeasurements && bobMeasurements[idx] !== undefined) && (String(bobMeasurements[idx]) !== String(aliceBits[idx]));
                       
                       return (
                           <tr key={idx} className={`border-b border-white/5 ${match ? 'hover:bg-green-900/10' : 'hover:bg-red-900/10 bg-red-900/5'}`}>
                               <td className="p-2 font-mono text-white/30">#{idx+1}</td>
                               <td className="p-2 text-center">
                                   <div className="flex flex-col items-center">
                                       <span className="font-mono font-bold text-blue-200">{aliceBits ? aliceBits[idx] : '?'}</span>
                                       <span className="text-[10px] bg-blue-900/40 px-1 rounded text-blue-300">{truthSymbol}</span>
                                   </div>
                               </td>
                               <td className="p-2 text-center">
                                   <div className="flex flex-col items-center">
                                       <span className="font-mono font-bold text-red-200">{action.measured_bit}</span>
                                       <span className={`text-[10px] px-1 rounded ${match ? 'bg-green-900/40 text-green-300 border border-green-500/30' : 'bg-red-900/40 text-red-300 border border-red-500/30'}`}>
                                         {guessSymbol}
                                       </span>
                                   </div>
                               </td>
                               <td className="p-2 text-center">
                                   {match ? (
                                        <div className="text-green-400 text-[10px]">
                                            <div>Basis Match</div>
                                            <div className="text-green-600/70">No Trace Left</div>
                                        </div>
                                   ) : (
                                        <div className="text-red-400 text-[10px]">
                                            <div className="font-bold">WRONG BASIS</div>
                                            <div className="text-red-400/70">Bit Randomized</div>
                                        </div>
                                   )}
                               </td>
                               <td className="p-2 text-center font-mono">
                                   <div className="flex flex-col items-center">
                                       <span className={errorInduced ? "text-red-500 font-bold" : "text-white/50"}>
                                            {bobMeasurements && bobMeasurements[idx] !== undefined ? bobMeasurements[idx] : '?'}
                                       </span>
                                       {errorInduced && <span className="text-[9px] text-red-500 uppercase font-bold">Error Detected</span>}
                                   </div>
                               </td>
                           </tr>
                       )
                    })}
                </tbody>
             </table>
        </div>
    )
}

const EveWindow = () => {
  const {
    sessionCode, role, status, participants,
    currentStep, qubits, result, eveStats,
    encryptedMessage,
    demoPhase,
    joinSession, leaveSession, sessionLog,
    eveInterceptNow,
    completedActions,
    // Analysis data
    aliceBitsSample, aliceBasesSample, bobBasesSample, bobMeasurementsSample,
    error, setError, loading
  } = useDemoContext();
  
  const [joinCode, setJoinCode] = useState('');
  const [interceptionRate, setInterceptionRate] = useState(50);
  const [showAnalysis, setShowAnalysis] = useState(false);
  
  const steps = ['Lurking', 'Wait', 'Intercept', 'Forward', 'Detection?'];
  
  // Determine Eve's next action in the logical flow
  const getNextAction = () => {
    // Eve can only intercept after Alice transmits but before Bob measures
    if (!completedActions['transmit_qubits']) return null; // Waiting for transmission
    if (completedActions['bob_measure']) return null; // Too late
    if (!completedActions['eve_intercept']) return 'eve_intercept';
    return null;
  };
  
  const nextAction = getNextAction();
  const canStillIntercept = completedActions['transmit_qubits'] && !completedActions['bob_measure'] && !completedActions['eve_intercept'];
  
  // Handle joining with code
  const handleJoin = async () => {
    if (!joinCode.trim()) return;
    try {
      await joinSession(joinCode.trim(), 'eve');
    } catch (err) {
      console.error('Failed to join session:', err);
    }
  };
  
  // Render setup/join phase
  const renderSetup = () => (
    <div className="space-y-6">
      <div className="bg-black/30 rounded-xl p-8 border border-red-500/20 max-w-md mx-auto">
        <h3 className="text-lg font-semibold text-white mb-4 text-center">Join as Eve (Eavesdropper)</h3>
        <p className="text-white/60 text-sm mb-6 text-center">
          Join an existing session to attempt intercepting the quantum communication. 
          Your presence is optional but will demonstrate how quantum cryptography detects eavesdropping.
        </p>
        <div className="flex gap-2">
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="EVE-XXXX"
            className="flex-1 px-4 py-3 bg-black/40 border border-white/20 rounded-lg text-white uppercase text-center text-xl tracking-wider"
          />
        </div>
        <button
          onClick={handleJoin}
          disabled={loading || !joinCode.trim()}
          className="w-full mt-4 py-3 bg-red-600 rounded-lg font-medium text-white hover:bg-red-500 disabled:opacity-50"
        >
          {loading ? 'Joining...' : 'Join as Eve'}
        </button>
      </div>
    </div>
  );
  
  // Render waiting room
  const renderWaiting = () => (
    <div className="space-y-6">
      {/* Session Info */}
      <div className="bg-gradient-to-r from-red-900/30 to-purple-900/30 rounded-xl p-6 border border-red-400/20 text-center">
        <div className="text-sm text-white/70 mb-2">Session Code</div>
        <div className="text-2xl font-mono font-bold text-white">{sessionCode}</div>
      </div>
      
      {/* Participants */}
      <div className="bg-black/30 rounded-xl p-6 border border-white/10">
        <h3 className="text-lg font-semibold text-white mb-4">Participants</h3>
        <div className="grid grid-cols-3 gap-4">
          <ParticipantBadge role="alice" participant={participants.alice} isYou={role === 'alice'} />
          <ParticipantBadge role="bob" participant={participants.bob} isYou={role === 'bob'} />
          <ParticipantBadge role="eve" participant={participants.eve} isYou={role === 'eve'} />
        </div>
        
        <p className="mt-4 text-center text-white/50 text-sm">
          {!participants.alice || !participants.bob
            ? 'Waiting for Alice and Bob to join...'
            : 'Ready! Waiting for Alice to start the transmission...'}
        </p>
      </div>
      
      {/* Eve's strategy hint */}
      <div className="bg-red-900/20 rounded-xl p-4 border border-red-400/20">
        <h4 className="text-sm font-bold text-red-300 mb-2">Your Mission</h4>
        <p className="text-xs text-white/60">
          When Alice transmits qubits, you'll have a chance to intercept them. 
          However, quantum mechanics means you can't measure qubits without potentially disturbing them.
          If you guess the wrong basis, you'll introduce errors that Alice and Bob can detect!
        </p>
      </div>
      
      <button
        onClick={leaveSession}
        className="w-full py-3 bg-white/10 rounded-lg text-white/70 hover:text-white"
      >
        Leave Session
      </button>
    </div>
  );
  
  // Render active demo
  const renderActive = () => (
    <div className="space-y-6">
      <StepProgress current={currentStep} steps={steps} />
      
      <ChannelVisualization 
        qubits={qubits} 
        showEve={true} 
        eveActive={demoPhase === 'interception' || canStillIntercept}
        phase={demoPhase}
      />
      
      {/* Eve's Action Panel */}
      {status === 'active' && (
        <div className="bg-red-900/30 rounded-xl p-6 border border-red-400/30">
          <div className="flex items-center gap-3 mb-4">
            <span className="text-3xl">🕵️</span>
            <div>
              <h3 className="text-xl font-bold text-red-300">Your Actions (Eve)</h3>
              <p className="text-sm text-white/50">Intercept qubits during transmission</p>
            </div>
          </div>
          
          {/* Status: Waiting for transmission */}
          {!completedActions['transmit_qubits'] && (
            <div className="p-4 rounded-lg border bg-black/20 border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 border-2 border-red-500/30 border-t-red-500 rounded-full animate-spin"></div>
                <div>
                  <div className="font-medium text-white">Lurking...</div>
                  <div className="text-xs text-white/50">Waiting for Alice to transmit qubits through the channel</div>
                </div>
              </div>
            </div>
          )}
          
          {/* Intercept opportunity */}
          {canStillIntercept && (
            <div className="p-4 rounded-lg border bg-red-600/20 border-red-400/50">
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium text-white">Intercept Now!</div>
                    <div className="text-xs text-white/50">Qubits are in transit - this is your only chance!</div>
                  </div>
                </div>
                
                <div>
                  <label className="block text-xs text-white/70 mb-2">
                    Interception Rate: <span className="text-red-400 font-bold">{interceptionRate}%</span>
                  </label>
                  <input
                    type="range"
                    min="10"
                    max="100"
                    value={interceptionRate}
                    onChange={(e) => setInterceptionRate(parseInt(e.target.value))}
                    className="w-full accent-red-500"
                  />
                  <div className="text-xs text-white/40 mt-1">
                    Higher rate = more information but more detectable errors
                  </div>
                </div>
                
                <button
                  onClick={async () => { 
                    try { await eveInterceptNow(interceptionRate / 100); } 
                    catch(e){ console.error(e); } 
                  }}
                  className="w-full py-3 bg-red-600 rounded-lg text-white font-bold hover:bg-red-500 animate-pulse"
                >
                  Intercept Qubits
                </button>
              </div>
            </div>
          )}
          
          {/* Already intercepted */}
          {completedActions['eve_intercept'] && (
            <div className="p-4 rounded-lg border bg-green-900/20 border-green-400/30">
              <div className="flex items-center gap-3">
                <span className="text-green-400 font-bold">OK</span>
                <div>
                  <div className="font-medium text-white">Interception Complete</div>
                  <div className="text-xs text-white/50">You measured some qubits. Waiting for results...</div>
                </div>
              </div>
            </div>
          )}
          
          {/* Missed the window */}
          {completedActions['bob_measure'] && !completedActions['eve_intercept'] && (
            <div className="p-4 rounded-lg border bg-yellow-900/20 border-yellow-400/30">
              <div className="flex items-center gap-3">
                <span className="text-yellow-400 font-bold">!</span>
                <div>
                  <div className="font-medium text-white">Opportunity Missed</div>
                  <div className="text-xs text-white/50">Bob already measured the qubits - too late to intercept!</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      
      {/* Results Panel */}
      {result && (
        <div className="bg-black/30 rounded-xl p-6 border border-white/10">
          <h4 className="text-lg font-bold text-white mb-4">Interception Results</h4>
          
          {/* What Eve intercepted */}
          {result?.eve_actions && result.eve_actions.length > 0 && (
            <div className="mb-4">
              <div className="text-sm text-white/70 mb-2">Your Basis Guesses</div>
              <div className="flex flex-wrap gap-1 p-3 bg-black/30 rounded-lg">
                {result.eve_actions.slice(0, 16).map((action, i) => (
                  <div key={i} className="relative">
                    <QubitDisplay
                      bit={action.measured_bit}
                      basis={action.eve_basis === '+' ? 0 : 1}
                      status={action.correct_basis ? 'matched' : 'error'}
                      size="sm"
                    />
                    <span className={`absolute -top-1 -right-1 w-3 h-3 rounded-full text-[8px] flex items-center justify-center ${
                      action.correct_basis ? 'bg-green-500' : 'bg-red-500'
                    }`}>
                      {action.correct_basis ? '+' : '-'}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-white/50 mt-2">
                Green = correct basis guess, Red = wrong basis (introduced errors)
              </p>
            </div>
          )}
          
          {/* Eve's stats */}
          {(eveStats || result?.eve_stats) && (
            <div className="grid grid-cols-2 gap-4 mb-4">
              <DataBox 
                label="Qubits Intercepted" 
                value={(eveStats || result.eve_stats).qubits_intercepted || 0} 
                type="info" 
              />
              <DataBox 
                label="Correct Guesses" 
                value={`${(eveStats || result.eve_stats).correct_basis_guesses || 0} (~50%)`} 
                type="info" 
              />
              <DataBox 
                label="Errors Induced" 
                value={(eveStats || result.eve_stats).errors_induced || 0} 
                type="danger" 
              />
              <DataBox 
                label="Bits Learned" 
                value={(eveStats || result.eve_stats).bits_learned || 0} 
                type="warning" 
              />
            </div>
          )}

          {/* Detailed Attack Analysis */}
          {result?.eve_actions && (
             <div className="mb-4">
                 <button 
                   onClick={() => setShowAnalysis(!showAnalysis)}
                   className="w-full py-2 bg-red-900/20 hover:bg-red-900/40 border border-red-500/30 rounded text-red-200 text-xs font-bold transition-colors mb-2"
                 >
                    {showAnalysis ? 'Hide Attack Analysis' : 'Show Detailed Attack Analysis'}
                 </button>
                 
                 {showAnalysis && (
                     <div className="animate-fade-in-down">
                         <div className="bg-red-900/10 p-3 rounded border border-red-500/10 text-[11px] text-red-200/70 mb-2">
                             <strong>How Detection Works:</strong> When you measure a qubit in the WRONG basis (e.g. Alice sent +, you measured ×), you collapse the quantum state. 
                             Even if you send a new bit to Bob, it has a 50% chance of being wrong when Bob measures it in the correct basis.
                             These errors increase the Quantum Bit Error Rate (QBER), alerting Alice and Bob.
                         </div>
                         <EveAttackTable 
                            actions={result.eve_actions}
                            aliceBases={aliceBasesSample}
                            aliceBits={aliceBitsSample}
                            bobMeasurements={bobMeasurementsSample}
                         />
                     </div>
                 )}
             </div>
          )}
          
          <QBERMeter qber={result.qber} threshold={0.11} />
          
          <div className={`mt-4 p-4 rounded-lg border ${
            result.eve_detected ? 'bg-red-900/30 border-red-400/30' : 'bg-green-900/30 border-green-400/30'
          }`}>
            <p className="text-center">
              {result.eve_detected ? (
                <span className="text-red-300">
                  <strong>You Were Detected!</strong> Your interception caused too many errors (QBER &gt; 11%).
                </span>
              ) : (
                <span className="text-green-300">
                  <strong>Undetected!</strong> Either you did not intercept or got lucky with basis guesses.
                </span>
              )}
            </p>
          </div>
        </div>
      )}
      
      {/* Encrypted message (Eve can only see ciphertext) */}
      {encryptedMessage && result && (
        <div className="bg-black/30 rounded-xl p-4 border border-white/10">
          <div className="text-sm text-white/70 mb-2">Intercepted Ciphertext (Encrypted)</div>
          <div className="p-3 bg-black/40 rounded font-mono text-xs text-white/50 break-all">
            {encryptedMessage}
          </div>
          <p className="text-xs text-red-300/60 mt-2">
            Warning: Without the full key, you cannot decrypt this message!
          </p>
        </div>
      )}
      
      {/* Leave button */}
      {status === 'completed' && (
        <button
          onClick={leaveSession}
          className="w-full py-3 bg-white/10 rounded-lg text-white/70 hover:text-white"
        >
          Leave Session
        </button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-red-900/20 to-gray-900 p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <span className="text-5xl">🕵️</span>
            <div>
              <h1 className="text-3xl font-bold text-red-300">Eve's Window</h1>
              <p className="text-white/60">Quantum Eavesdropper</p>
            </div>
          </div>
          <StatusBadge status={status} />
        </div>
        
        {/* Error display */}
        {error && <ErrorBox error={error} onDismiss={() => setError(null)} />}
        
        {/* Loading */}
        {loading && <LoadingSpinner text="Processing..." />}
        
        {/* Main content based on status */}
        {!loading && (
          <>
            {status === 'disconnected' && renderSetup()}
            {(status === 'waiting' || status === 'ready') && renderWaiting()}
            {(status === 'active' || status === 'completed') && renderActive()}
          </>
        )}
      </div>
      {(status === 'active' || status === 'completed') && <TimelinePane events={sessionLog} role={role} />}
    </div>
  );
};

export default EveWindow;
