// BobWindow.jsx
// Bob's perspective - The Receiver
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
  TimelinePane,
  QubitComparisonTable,
  EncryptionVisualizer
} from './SharedComponents';

const BobWindow = () => {
  const {
    sessionCode, role, status, participants,
    message,
    currentStep, qubits, result,
    encryptedMessage, decryptedMessage,
    demoPhase,
    // Extract these new context variables manually
    aliceBitsSample, aliceBasesSample, siftedKeySample,
    joinSession, leaveSession, sessionLog,
    bobMeasure,
    completedActions,
    error, setError, loading
  } = useDemoContext();

  const [showDetailedQubits, setShowDetailedQubits] = useState(false);
  
  const [joinCode, setJoinCode] = useState('');
  
  const steps = ['Waiting', 'Receive', 'Measure', 'Key Sift', 'Decrypt'];
  
  // Determine Bob's next action in the logical flow
  const getNextAction = () => {
    // Bob can only measure after Alice transmits
    if (!completedActions['transmit_qubits']) return null; // Waiting for Alice
    if (!completedActions['bob_measure']) return 'bob_measure';
    return null; // Done or waiting for reveal
  };
  
  const nextAction = getNextAction();
  const eveIsPresent = !!participants?.eve;
  
  // Handle joining with code
  const handleJoin = async () => {
    if (!joinCode.trim()) return;
    try {
      await joinSession(joinCode.trim(), 'bob');
    } catch (err) {
      console.error('Failed to join session:', err);
    }
  };
  
  // Render setup/join phase
  const renderSetup = () => (
    <div className="space-y-6">
      <div className="bg-black/30 rounded-xl p-8 border border-white/10 max-w-md mx-auto">
        <h3 className="text-lg font-semibold text-white mb-4 text-center">Join as Bob (Receiver)</h3>
        <p className="text-white/60 text-sm mb-6 text-center">
          Ask Alice for the session code to join the quantum transmission demo as the receiver.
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
          className="w-full mt-4 py-3 bg-green-600 rounded-lg font-medium text-white hover:bg-green-500 disabled:opacity-50"
        >
          {loading ? 'Joining...' : 'Join as Bob'}
        </button>
      </div>
    </div>
  );
  
  // Render waiting room
  const renderWaiting = () => (
    <div className="space-y-6">
      {/* Session Info */}
      <div className="bg-gradient-to-r from-green-900/30 to-blue-900/30 rounded-xl p-6 border border-green-400/20 text-center">
        <div className="text-sm text-white/70 mb-2">Session Code</div>
        <div className="text-2xl font-mono font-bold text-white">{sessionCode}</div>
      </div>
      
      {/* Participants */}
      <div className="bg-black/30 rounded-xl p-6 border border-white/10">
        <h3 className="text-lg font-semibold text-white mb-4">Participants</h3>
        <div className="grid grid-cols-3 gap-4">
          <ParticipantBadge role="alice" participant={participants.alice} isYou={role === 'alice'} />
          <ParticipantBadge role="bob" participant={participants.bob} isYou={role === 'bob'} />
          <ParticipantBadge role="eve" participant={participants.eve} isYou={role === 'eve'} optional={true} />
        </div>
        
        <p className="mt-4 text-center text-white/50 text-sm">
          {!participants.alice
            ? 'Waiting for Alice to join...'
            : 'Ready! Waiting for Alice to start the transmission...'}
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
        showEve={eveIsPresent} 
        eveActive={demoPhase === 'interception'}
        phase={demoPhase}
      />
      
      {/* Bob's Action Panel */}
      {status === 'active' && (
        <div className="bg-green-900/30 rounded-xl p-6 border border-green-400/30">
          <div className="flex items-center gap-3 mb-4">
            <span className="text-3xl">👨‍💻</span>
            <div>
              <h3 className="text-xl font-bold text-green-300">Your Actions (Bob)</h3>
              <p className="text-sm text-white/50">Receive and measure incoming qubits</p>
            </div>
          </div>
          
          {/* Status: Waiting for Alice */}
          {!completedActions['transmit_qubits'] && (
            <div className="p-4 rounded-lg border bg-black/20 border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 border-2 border-green-500/30 border-t-green-500 rounded-full animate-spin"></div>
                <div>
                  <div className="font-medium text-white">Waiting for Qubits</div>
                  <div className="text-xs text-white/50">Alice is preparing and transmitting qubits...</div>
                </div>
              </div>
            </div>
          )}
          
          {/* Step: Measure Qubits */}
          {completedActions['transmit_qubits'] && (
            <div className={`p-4 rounded-lg border transition-all ${
              nextAction === 'bob_measure' 
                ? 'bg-green-600/20 border-green-400/50' 
                : completedActions['bob_measure']
                  ? 'bg-green-900/20 border-green-400/30'
                  : 'bg-black/20 border-white/10 opacity-50'
            }`}>
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium text-white">Measure Qubits</div>
                  <div className="text-xs text-white/50">Measure each qubit with a randomly chosen basis</div>
                </div>
                {completedActions['bob_measure'] ? (
                  <span className="text-green-400 text-sm">Done</span>
                ) : nextAction === 'bob_measure' ? (
                  <button
                    onClick={async () => { try { await bobMeasure(); } catch(e){ console.error(e); } }}
                    className="px-4 py-2 bg-green-600 rounded-lg text-white font-medium hover:bg-green-500"
                  >
                    Measure
                  </button>
                ) : (
                  <span className="text-white/30 text-sm">Waiting...</span>
                )}
              </div>
            </div>
          )}
          
          {/* Status after measurement */}
          {completedActions['bob_measure'] && !completedActions['reveal_bases'] && (
            <div className="mt-3 p-4 rounded-lg border bg-black/20 border-white/10">
              <div className="flex items-center gap-3">
                <div className="w-6 h-6 border-2 border-yellow-500/30 border-t-yellow-500 rounded-full animate-spin"></div>
                <div>
                  <div className="font-medium text-white">Waiting for Basis Comparison</div>
                  <div className="text-xs text-white/50">Alice will reveal her bases to establish the shared key...</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
      
      {/* Results Panel - Only show after completion */}
      {result && (
        <div className="bg-black/30 rounded-xl p-6 border border-white/10">
          <h4 className="text-lg font-bold text-white mb-4">Reception Results</h4>
          
          {/* Encrypted message received */}
          {encryptedMessage && (
            <DataBox
              label="Encrypted Message Received"
              value={encryptedMessage}
              type="warning"
              className="mb-4"
            />
          )}

          {result.secure && siftedKeySample && siftedKeySample.length > 0 && (
             <EncryptionVisualizer message={decryptedMessage || message} keyBits={siftedKeySample} mode="decrypt" />
          )}
          
          {/* Decrypted message */}
          {result.secure && (decryptedMessage || message) && (
            (decryptedMessage || message).startsWith('[FILE]:') ? (
              <div className="bg-green-900/20 border border-green-400/30 rounded-lg p-4 mb-4">
                <div className="text-sm text-green-400 font-bold mb-2">Decrypted File</div>
                <div className="flex items-center gap-3 bg-black/40 p-3 rounded border border-white/5">
                  <span className="text-2xl font-bold text-purple-300">F</span>
                  <div className="flex-1 overflow-hidden">
                     <div className="text-white font-mono truncate">{(decryptedMessage || message).split(':')[1]}</div>
                     <div className="text-xs text-white/50">Decrypted successfully</div>
                  </div>
                  <a 
                    href={(decryptedMessage || message).split(':').slice(2).join(':')}
                    download={(decryptedMessage || message).split(':')[1]}
                    className="px-4 py-2 bg-green-600 rounded text-white text-xs font-bold hover:bg-green-500 shadow-lg shadow-green-900/20"
                  >
                    Download
                  </a>
                </div>
              </div>
            ) : (
              <DataBox
                label="Decrypted Message"
                value={decryptedMessage || message}
                type="secure"
                className="mb-4"
              />
            )
          )}
          
          {/* Your measurements */}
          {result?.your_measurements_sample && (
            <div className="mb-4 space-y-4">
              <div className="flex items-center justify-between">
                 <div className="text-sm text-white/70">Quantum Key Generation Process</div>
                 <button 
                   onClick={() => setShowDetailedQubits(!showDetailedQubits)}
                   className="text-xs text-blue-300 hover:text-blue-100 underline decoration-dotted"
                 >
                    {showDetailedQubits ? 'Hide Details' : 'Show Detailed Sifting Process'}
                 </button>
              </div>

              {/* Collapsed View */}
              {!showDetailedQubits && (
                  <div className="flex flex-wrap gap-1 p-3 bg-black/30 rounded-lg">
                    {result.your_measurements_sample.slice(0, 16).map((bit, i) => (
                      <QubitDisplay
                        key={i}
                        bit={bit}
                        basis={result?.your_bases_sample?.[i] === '+' ? 0 : 1}
                        status="measured"
                        size="sm"
                      />
                    ))}
                    <span className="text-white/30 text-xs self-center ml-2 cursor-pointer hover:text-white" onClick={() => setShowDetailedQubits(true)}>
                      + more 
                    </span>
                  </div>
              )}
              
              {/* Detailed Expanded View */}
              {showDetailedQubits && (
                  <div className="bg-black/30 rounded-lg p-3 border border-white/10 animate-fade-in-down">
                     <p className="text-xs text-white/50 mb-3 leading-relaxed">
                        Below is the <strong>Basis Reconciliation (Sifting)</strong> process. 
                        Only when Alice and Bob choose the <strong>same basis</strong> (rectilinear + or diagonal ×) 
                        is the bit kept for the final encryption key.
                     </p>
                     
                     <QubitComparisonTable 
                        aliceBits={aliceBitsSample} 
                        aliceBases={aliceBasesSample}
                        bobBases={result.your_bases_sample}
                        bobMeasurements={result.your_measurements_sample}
                        isDecoy={result.is_decoy_sample}
                     />
                  </div>
              )}
            </div>
          )}

          {/* Technical Details / Sifted Key */}
          {siftedKeySample && siftedKeySample.length > 0 && result.secure && (
             <div className="mt-4 p-4 bg-green-900/10 border border-green-400/20 rounded-lg">
                 <h5 className="text-xs font-bold text-green-300 uppercase tracking-widest mb-2">Decryption Process Details</h5>
                 <div className="text-xs text-white/60 mb-2">
                    1. <strong>Key Derivation:</strong> Sifted key bits match Alice's key.
                 </div>
                 <div className="font-mono text-xs text-green-200 bg-black/40 p-2 rounded mb-3 break-all">
                    Key: {siftedKeySample.slice(0, 64).join('')}{siftedKeySample.length > 64 ? '...' : ''}
                 </div>
                 <div className="text-xs text-white/60 mb-2">
                    2. <strong>AES-GCM Decryption:</strong> Using the shared key to decrypt the message.
                 </div>
             </div>
          )}

          {/* Privacy Amplification Stats */}
          {result?.privacy_amplification && (
             result?.amplification_stats ? (
                <div className="mt-4 p-4 bg-purple-900/10 border border-purple-400/20 rounded-lg">
                    <h5 className="text-xs font-bold text-purple-300 uppercase tracking-widest mb-2">Privacy Amplification Results</h5>
                    <div className="grid grid-cols-3 gap-4 mb-2">
                        <div className="bg-black/40 p-2 rounded border border-white/5 text-center">
                            <div className="text-[10px] text-white/50 uppercase">Original Key</div>
                            <div className="text-lg font-mono text-white">{result.amplification_stats.original_length} <span className="text-xs text-white/30">bits</span></div>
                        </div>
                        <div className="bg-black/40 p-2 rounded border border-white/5 text-center">
                            <div className="text-[10px] text-white/50 uppercase">Compressed Key</div>
                            <div className="text-lg font-mono text-green-300">{result.amplification_stats.final_length} <span className="text-xs text-white/30">bits</span></div>
                        </div>
                        <div className="bg-black/40 p-2 rounded border border-white/5 text-center">
                            <div className="text-[10px] text-white/50 uppercase">Compression</div>
                            <div className="text-lg font-mono text-blue-300">{result.amplification_stats.compression_ratio}%</div>
                        </div>
                    </div>
                    <div className="text-xs text-white/50 italic">
                        Universal hashing reduced the key size to eliminate Eve's partial information.
                    </div>
                </div>
             ) : (
                <div className="mt-4 p-4 bg-yellow-900/10 border border-yellow-400/20 rounded-lg">
                    <h5 className="text-xs font-bold text-yellow-500 uppercase tracking-widest mb-2">Privacy Amplification Skipped</h5>
                    <p className="text-xs text-white/60">
                        Amplification was enabled but key generation was interrupted or insecure.
                    </p>
                </div>
             )
          )}
          
          <QBERMeter qber={result.qber} threshold={0.11} />
          
          <div className={`mt-4 p-4 rounded-lg border ${
            result.eve_detected ? 'bg-red-900/30 border-red-400/30' : 'bg-green-900/30 border-green-400/30'
          }`}>
            <p className="text-center">
              {result.eve_detected ? (
                <span className="text-red-300">
                  <strong>Eavesdropping Detected!</strong> Key exchange aborted.
                </span>
              ) : (
                <span className="text-green-300">
                  <strong>Secure!</strong> Message received and decrypted successfully.
                </span>
              )}
            </p>
          </div>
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
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-green-900/20 to-gray-900 p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <span className="text-5xl">👨‍💻</span>
            <div>
              <h1 className="text-3xl font-bold text-green-300">Bob's Window</h1>
              <p className="text-white/60">Quantum Message Receiver</p>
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

export default BobWindow;
