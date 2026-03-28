// AliceWindow.jsx
// Alice's perspective - The Sender
// Clean, streamlined UI for quantum demo

import { useState, useRef, useEffect } from 'react';
import { useDemoContext } from './DemoContext';
import {
  QubitDisplay,
  StepProgress,
  DataBox,
  ParticipantBadge,
  SessionCodeDisplay,
  StatusBadge,
  QBERMeter,
  LoadingSpinner,
  ErrorBox,
  ChannelVisualization,
  TimelinePane,
  QubitComparisonTable,
  EncryptionVisualizer
} from './SharedComponents';

const AliceWindow = () => {
  const {
    sessionId, sessionCode, role, status, isHost, participants,
    message, setMessage,
    // Configuration
    useDecoyStates, setUseDecoyStates, privacyAmplification, setPrivacyAmplification,
    currentStep, qubits, encryptedMessage,
    demoPhase,
    qber, eveDetected, isSecure, result,
    createSession, joinSession, runDemo, leaveSession, endSession, resetDemo,
    alicePrepareQubits, aliceEncryptMessage, aliceTransmitQubits, aliceRevealBases,
    aliceShareFile,
    sessionLog,
    completedActions,
    // Comparison Data
    aliceBitsSample, aliceBasesSample, bobBasesSample, bobMeasurementsSample, siftedKeySample,
    error, setError, loading
  } = useDemoContext();
  
  const [localLoading, setLocalLoading] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  // Local message state to prevent reset issues from polling
  const [localMessage, setLocalMessage] = useState('');
  // Store pending file for proper upload
  const [pendingFile, setPendingFile] = useState(null);
  const messageInitialized = useRef(false);
  const lastSessionId = useRef(null);
  // Add ref for file input
  const fileInputRef = useRef(null);
  
  // Reset local state when session changes
  useEffect(() => {
    if (sessionId !== lastSessionId.current) {
      lastSessionId.current = sessionId;
      setLocalMessage('');
      setPendingFile(null);
      messageInitialized.current = false;
    }
  }, [sessionId]);
  
  // Sync local message only once when demo starts (but ignore [FILE]: format)
  // Only sync if we've already processed the session change
  useEffect(() => {
    if (status === 'active' && !messageInitialized.current && message && !message.startsWith('[FILE]:') && sessionId === lastSessionId.current) {
      setLocalMessage(message);
      messageInitialized.current = true;
    }
  }, [status, message, sessionId]);
  
  const steps = ['Setup', 'Prepare', 'Encrypt', 'Transmit', 'Verify'];
  
  // Determine which action is NEXT in the strict logical flow
  const getNextAction = () => {
    if (completedActions['reveal_bases']) return null; // All done
    if (!completedActions['prepare_qubits']) return 'prepare_qubits';
    if (!completedActions['encrypt_message']) return 'encrypt_message';
    if (!completedActions['transmit_qubits']) return 'transmit_qubits';
    // After transmit, wait for Bob to measure, then reveal
    if (completedActions['bob_measure'] && !completedActions['reveal_bases']) return 'reveal_bases';
    return null; // Waiting for others
  };
  
  const nextAction = getNextAction();
  
  // Handle creating a session
  const handleCreate = async () => {
    try {
      await createSession('alice');
    } catch (err) {
      console.error('Failed to create session:', err);
    }
  };
  
  // Handle joining with code
  const handleJoin = async () => {
    if (!joinCode.trim()) return;
    try {
      await joinSession(joinCode.trim(), 'alice');
    } catch (err) {
      console.error('Failed to join session:', err);
    }
  };
  
  // Handle starting the demo
  const handleStart = async () => {
    if (!isHost) return;
    setLocalLoading(true);
    try {
      await runDemo();
      messageInitialized.current = false; // Reset for new demo
    } catch (err) {
      console.error('Failed to start demo:', err);
    } finally {
      setLocalLoading(false);
    }
  };
  
  // Copy session code
  const copyCode = () => {
    navigator.clipboard.writeText(sessionCode);
  };
  
  // Check if Eve is participating
  const eveIsPresent = !!participants?.eve;
  
  // Render setup phase (create/join)
  const renderSetup = () => (
    <div className="space-y-6">
      <div className="grid md:grid-cols-2 gap-6">
        {/* Create new session */}
        <div className="bg-black/30 rounded-xl p-6 border border-white/10">
          <h3 className="text-lg font-semibold text-white mb-4">🆕 Create New Demo</h3>
          <p className="text-white/60 text-sm mb-4">
            Start a new quantum transmission demo as Alice. Share the code with Bob (required) and optionally Eve.
          </p>
          <button
            onClick={handleCreate}
            disabled={loading}
            className="w-full py-3 bg-blue-600 rounded-lg font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {loading ? 'Creating...' : 'Create Session as Alice'}
          </button>
        </div>
        
        {/* Join existing session */}
        <div className="bg-black/30 rounded-xl p-6 border border-white/10">
          <h3 className="text-lg font-semibold text-white mb-4">Join Existing Demo</h3>
          <p className="text-white/60 text-sm mb-4">
            Join a demo that someone else started.
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="EVE-XXXX"
              className="flex-1 px-4 py-3 bg-black/40 border border-white/20 rounded-lg text-white uppercase"
            />
            <button
              onClick={handleJoin}
              disabled={loading || !joinCode.trim()}
              className="px-6 py-3 bg-purple-600 rounded-lg font-medium text-white hover:bg-purple-500 disabled:opacity-50"
            >
              Join
            </button>
          </div>
        </div>
      </div>
    </div>
  );
  
  // Render waiting room - Clean version
  const renderWaiting = () => (
    <div className="space-y-6">
      <SessionCodeDisplay code={sessionCode} onCopy={copyCode} />
      
      {/* Participants */}
      <div className="bg-black/30 rounded-xl p-6 border border-white/10">
        <h3 className="text-lg font-semibold text-white mb-4">Participants</h3>
        <div className="grid grid-cols-3 gap-4">
          <ParticipantBadge role="alice" participant={participants.alice} isYou={role === 'alice'} />
          <ParticipantBadge role="bob" participant={participants.bob} isYou={role === 'bob'} />
          <ParticipantBadge role="eve" participant={participants.eve} isYou={role === 'eve'} optional={true} />
        </div>
        
        {!participants.bob ? (
          <p className="mt-4 text-center text-yellow-300/70 text-sm">
            Waiting for Bob to join... (Eve is optional)
          </p>
        ) : (
          <p className="mt-4 text-center text-green-300/70 text-sm">
            Ready to start! {!participants.eve && '(No eavesdropper - secure channel)'}
          </p>
        )}
      </div>
      
      {/* Start button - only requires Bob */}
      {isHost && participants.alice && participants.bob && (
        <div className="space-y-4">
           {/* Advanced Options */}
           <div className="bg-blue-900/20 rounded-lg p-4 border border-blue-400/20">
              <h4 className="text-sm font-bold text-blue-300 mb-3 uppercase tracking-wider">Advanced Security Protocols</h4>
              <div className="flex flex-col gap-3">
                 <label className="flex items-center gap-3 cursor-pointer group">
                    <input 
                        type="checkbox" 
                        checked={useDecoyStates}
                        onChange={(e) => setUseDecoyStates(e.target.checked)}
                        className="w-5 h-5 rounded border-white/20 bg-black/40 text-blue-500 focus:ring-blue-500 focus:ring-offset-0"
                    />
                    <div>
                        <div className="font-medium text-white group-hover:text-blue-200 transition-colors">Decoy State Protocol</div>
                        <div className="text-xs text-white/50">Injects non-key qubits to detect Eve with 99.9% confidence even at low interception rates.</div>
                    </div>
                 </label>
                 
                 <label className="flex items-center gap-3 cursor-pointer group">
                    <input 
                        type="checkbox" 
                        checked={privacyAmplification}
                        onChange={(e) => setPrivacyAmplification(e.target.checked)}
                        className="w-5 h-5 rounded border-white/20 bg-black/40 text-blue-500 focus:ring-blue-500 focus:ring-offset-0"
                    />
                    <div>
                        <div className="font-medium text-white group-hover:text-blue-200 transition-colors">Privacy Amplification</div>
                        <div className="text-xs text-white/50">Post-processing step that shrinks the key to mathematically eliminate any information Eve might have gained.</div>
                    </div>
                 </label>
              </div>
           </div>

           <button
             onClick={handleStart}
             disabled={localLoading}
             className="w-full py-4 bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl font-bold text-white text-lg hover:opacity-90 disabled:opacity-50"
           >
             {localLoading ? 'Starting...' : 'Start Quantum Transmission'}
           </button>
        </div>
      )}
      
      <button
        onClick={leaveSession}
        className="w-full py-3 bg-white/10 rounded-lg text-white/70 hover:text-white"
      >
        Leave Session
      </button>
    </div>
  );
  
  // Render active demo - Clean, action-gated UI
  const renderActive = () => (
    <div className="space-y-6">
      <StepProgress current={currentStep} steps={steps} />
      
      <ChannelVisualization 
        qubits={qubits} 
        showEve={eveIsPresent} 
        eveActive={demoPhase === 'interception'}
        phase={demoPhase}
      />

      {/* Alice's Action Panel - Shows only the NEXT required action */}
      {status === 'active' && (
        <div className="bg-blue-900/30 rounded-xl p-6 border border-blue-400/30">
          <div className="flex items-center gap-3 mb-4">
            <span className="text-3xl">👩‍💻</span>
            <div>
              <h3 className="text-xl font-bold text-blue-300">Your Actions (Alice)</h3>
              <p className="text-sm text-white/50">Follow the steps in order</p>
            </div>
          </div>
          
          {/* Step 1: Prepare Qubits */}
          <div className={`p-4 rounded-lg border mb-3 transition-all ${
            nextAction === 'prepare_qubits' 
              ? 'bg-blue-600/20 border-blue-400/50' 
              : completedActions['prepare_qubits']
                ? 'bg-green-900/20 border-green-400/30'
                : 'bg-black/20 border-white/10 opacity-50'
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-white">1. Prepare Qubits</div>
                <div className="text-xs text-white/50">Generate random quantum bits with random bases</div>
              </div>
              {completedActions['prepare_qubits'] ? (
                <span className="text-green-400 text-sm">Done</span>
              ) : nextAction === 'prepare_qubits' ? (
                <button
                  onClick={async () => { try { await alicePrepareQubits(); } catch(e){ console.error(e); } }}
                  className="px-4 py-2 bg-blue-600 rounded-lg text-white font-medium hover:bg-blue-500"
                >
                  Prepare
                </button>
              ) : (
                <span className="text-white/30 text-sm">Waiting...</span>
              )}
            </div>
          </div>
          
          {/* Step 2: Encrypt Message / File */}
          <div className={`p-4 rounded-lg border mb-3 transition-all ${
            nextAction === 'encrypt_message' 
              ? 'bg-purple-600/20 border-purple-400/50' 
              : completedActions['encrypt_message']
                ? 'bg-green-900/20 border-green-400/30'
                : 'bg-black/20 border-white/10 opacity-50'
          }`}>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-medium text-white">2. Encrypt Message / File</div>
                  <div className="text-xs text-white/50">Enter a message or upload to encrypt</div>
                </div>
                {completedActions['encrypt_message'] && (
                  <span className="text-green-400 text-sm">Done</span>
                )}
              </div>
              
              {nextAction === 'encrypt_message' && (
                <div className="space-y-3">
                  <div className="flex flex-col gap-2">
                    <label className="text-xs text-blue-300 font-medium tracking-wider uppercase">Option A: Text Message</label>
                    <textarea
                      value={pendingFile ? '' : localMessage}
                      onChange={(e) => setLocalMessage(e.target.value)}
                      placeholder={pendingFile ? "File attached (remove to type message)" : "Enter secret message..."}
                      disabled={!!pendingFile}
                      className="w-full px-4 py-3 bg-black/40 border border-white/20 rounded-lg text-white resize-none focus:border-purple-400 focus:outline-none transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      rows={2}
                    />
                  </div>
                  
                  <div className="relative flex py-1 items-center">
                    <div className="flex-grow border-t border-white/10"></div>
                    <span className="flex-shrink-0 mx-4 text-white/30 text-xs">OR</span>
                    <div className="flex-grow border-t border-white/10"></div>
                  </div>
                  
                  <div className="flex flex-col gap-2">
                    <label className="text-xs text-blue-300 font-medium tracking-wider uppercase">Option B: Upload File (Supports Images)</label>
                    <label className="flex items-center justify-center w-full px-4 py-3 bg-black/40 border border-white/20 border-dashed rounded-lg text-white cursor-pointer hover:bg-white/5 hover:border-purple-400 transition-all group">
                      <div className="flex items-center gap-3">
                        <span className="text-2xl group-hover:scale-110 transition-transform">📁</span>
                        <div className="text-sm text-white/70 group-hover:text-white">
                          <span className="font-medium">Click to select file</span>
                          <span className="block text-xs text-white/30">Max 1MB</span>
                        </div>
                      </div>
                      <input 
                        type="file" 
                        className="hidden" 
                        onChange={(e) => {
                          const file = e.target.files[0];
                          if (file) {
                            // Limit file size for demo (700KB limit handled by upload API)
                            if (file.size > 10 * 1024 * 1024) {
                              alert('File too large (max 10MB)');
                              return;
                            }
                            // Store file object for proper upload later
                            setPendingFile(file);
                            setLocalMessage(`[FILE]:${file.name}`);
                          }
                        }}
                      />
                    </label>
                  </div>

                  {pendingFile && (
                    <div className="flex items-center gap-2 p-2 bg-purple-900/30 rounded border border-purple-500/30 text-xs text-purple-200">
                      <span className="text-purple-300">[File]</span>
                      <span className="truncate max-w-[200px] font-mono">{pendingFile.name}</span>
                      <button 
                        onClick={() => { setLocalMessage(''); setPendingFile(null); }}
                        className="p-1 hover:text-white ml-auto"
                        title="Remove file"
                      >
                        x
                      </button>
                    </div>
                  )}

                  <button
                    onClick={async () => {
                      if (!localMessage.trim() && !pendingFile) return;
                      try { 
                        setLocalLoading(true);
                        if (pendingFile) {
                          // Use proper file upload flow
                          await aliceShareFile(pendingFile);
                          setPendingFile(null);
                          setLocalMessage('');
                        } else {
                          // Text message
                          await aliceEncryptMessage(localMessage);
                        }
                      } catch(e) { 
                        console.error(e);
                        setError(e.message || 'Failed to share');
                      } finally {
                        setLocalLoading(false);
                      }
                    }}
                    disabled={(!localMessage && !pendingFile) || localLoading}
                    className="w-full py-2 bg-gradient-to-r from-purple-600 to-blue-600 rounded-lg text-white font-medium hover:opacity-90 disabled:opacity-50 shadow-lg shadow-purple-900/20"
                  >
                    {localLoading ? (pendingFile ? 'Uploading...' : 'Encrypting...') : (pendingFile ? 'Upload & Share Securely' : 'Encrypt & Secure')}
                  </button>
                </div>
              )}
            </div>
          </div>
          
          {/* Step 3: Transmit Qubits */}
          <div className={`p-4 rounded-lg border mb-3 transition-all ${
            nextAction === 'transmit_qubits' 
              ? 'bg-cyan-600/20 border-cyan-400/50' 
              : completedActions['transmit_qubits']
                ? 'bg-green-900/20 border-green-400/30'
                : 'bg-black/20 border-white/10 opacity-50'
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-white">3. Transmit Qubits</div>
                <div className="text-xs text-white/50">Send qubits through the quantum channel to Bob</div>
              </div>
              {completedActions['transmit_qubits'] ? (
                <span className="text-green-400 text-sm">Done</span>
              ) : nextAction === 'transmit_qubits' ? (
                <button
                  onClick={async () => { try { await aliceTransmitQubits(); } catch(e){ console.error(e); } }}
                  className="px-4 py-2 bg-cyan-600 rounded-lg text-white font-medium hover:bg-cyan-500"
                >
                  Transmit
                </button>
              ) : (
                <span className="text-white/30 text-sm">Waiting...</span>
              )}
            </div>
          </div>
          
          {/* Step 4: Reveal Bases (after Bob measures) */}
          <div className={`p-4 rounded-lg border transition-all ${
            nextAction === 'reveal_bases' 
              ? 'bg-yellow-600/20 border-yellow-400/50' 
              : completedActions['reveal_bases']
                ? 'bg-green-900/20 border-green-400/30'
                : 'bg-black/20 border-white/10 opacity-50'
          }`}>
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-white">4. Reveal Bases</div>
                <div className="text-xs text-white/50">
                  {completedActions['transmit_qubits'] && !completedActions['bob_measure']
                    ? 'Waiting for Bob to measure...'
                    : 'Compare bases with Bob to establish shared key'}
                </div>
              </div>
              {completedActions['reveal_bases'] ? (
                <span className="text-green-400 text-sm">Done</span>
              ) : nextAction === 'reveal_bases' ? (
                <button
                  onClick={async () => { try { await aliceRevealBases(); } catch(e){ console.error(e); } }}
                  className="px-4 py-2 bg-yellow-600 rounded-lg text-white font-medium hover:bg-yellow-500"
                >
                  Reveal
                </button>
              ) : (
                <span className="text-white/30 text-sm">Waiting...</span>
              )}
            </div>
          </div>
        </div>
      )}
      
      {/* Results Panel - Only show after completion */}
      {result && (
        <div className="bg-black/30 rounded-xl p-6 border border-white/10">
          <h4 className="text-lg font-bold text-white mb-4">Transmission Results</h4>
          
          {encryptedMessage && (
            <DataBox
              label="Your Message (Encrypted)"
              value={encryptedMessage}
              type="warning"
              className="mb-4"
            />
          )}
          
          {result?.your_bits_sample && (
            <div className="mb-4">
              <div className="flex items-center justify-between mb-2">
                 <div className="text-sm text-white/70">Your Quantum Key Bits</div>
                 <button 
                   onClick={() => setShowDetails(!showDetails)}
                   className="text-xs text-blue-300 hover:text-blue-100 underline decoration-dotted"
                 >
                    {showDetails ? 'Hide Details' : 'Show Detailed Sifting Process'}
                 </button>
              </div>

              {!showDetails && (
                  <div className="flex flex-wrap gap-1 p-3 bg-black/30 rounded-lg">
                    {result.your_bits_sample.slice(0, 16).map((bit, i) => (
                      <QubitDisplay
                        key={i}
                        bit={bit}
                        basis={result?.your_bases_sample?.[i] === '+' ? 0 : 1}
                        status="sent"
                        size="sm"
                      />
                    ))}
                    <span className="text-white/30 text-xs self-center ml-2 cursor-pointer hover:text-white" onClick={() => setShowDetails(true)}>
                      + {Math.max(0, (result?.key_length_sifted || 0) - 16)} more
                    </span>
                  </div>
              )}

              {showDetails && (
                  <div className="bg-black/30 rounded-lg p-3 border border-white/10 animate-fade-in-down mt-2">
                     <p className="text-xs text-white/50 mb-3 leading-relaxed">
                        Alice (You) sent bits using specific bases. Bob measured them. 
                        Bits are only kept when bases match. If they match but the bit is different, it's an error (likely due to interception).
                     </p>
                     
                     <QubitComparisonTable 
                        aliceBits={aliceBitsSample} 
                        aliceBases={aliceBasesSample}
                        bobBases={bobBasesSample}
                        bobMeasurements={bobMeasurementsSample}
                        isDecoy={result.is_decoy_sample}
                     />
                  </div>
              )}
            </div>
          )}

          {/* Technical Details / Sifted Key */}
          {siftedKeySample && siftedKeySample.length > 0 && (
             <div className="mt-4 p-4 bg-blue-900/10 border border-blue-400/20 rounded-lg">
                 <h5 className="text-xs font-bold text-blue-300 uppercase tracking-widest mb-2">Encryption Process Details</h5>
                 <div className="text-xs text-white/60 mb-2">
                    1. <strong>Sifted Key Generation:</strong> Key bits derived from matching bases.
                 </div>
                 <div className="font-mono text-xs text-blue-200 bg-black/40 p-2 rounded mb-3 break-all">
                    Key: {siftedKeySample.slice(0, 64).join('')}{siftedKeySample.length > 64 ? '...' : ''}
                 </div>
                 <div className="text-xs text-white/60 mb-2">
                    2. <strong>AES-GCM Encryption:</strong> This key is used to encrypt your message.
                 </div>
                 <div className="flex gap-2 text-[10px] font-mono text-white/40">
                    <span>Algorithm: AES-256-GCM</span>
                    <span>•</span>
                    <span>IV: Random 12 bytes</span>
                    <span>•</span>
                    <span>Auth Tag: 16 bytes</span>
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
                        Amplification was enabled but could not be performed. This occurs if:
                        <ul className="list-disc ml-4 mt-1 space-y-1">
                            <li>The channel was not secure (Eavesdropper detected)</li>
                            <li>The remaining key was too short after sifting</li>
                        </ul>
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
                  <strong>Eavesdropping Detected!</strong> QBER exceeded threshold.
                </span>
              ) : (
                <span className="text-green-300">
                  <strong>Secure!</strong> Message delivered safely to Bob.
                </span>
              )}
            </p>
          </div>
        </div>
      )}
      
      {/* Action buttons after completion */}
      {status === 'completed' && (
        <div className="flex gap-4">
          {isHost && (
            <button
              onClick={resetDemo}
              className="flex-1 py-3 bg-purple-600 rounded-lg font-medium text-white hover:bg-purple-500"
            >
              Run Another Demo
            </button>
          )}
          <button
            onClick={isHost ? endSession : leaveSession}
            className="flex-1 py-3 bg-white/10 rounded-lg text-white/70 hover:text-white"
          >
            {isHost ? 'End Session' : 'Leave Session'}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-blue-900/30 to-gray-900 p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4">
            <span className="text-5xl">👩‍💻</span>
            <div>
              <h1 className="text-3xl font-bold text-blue-300">Alice's Window</h1>
              <p className="text-white/60">Quantum Message Sender</p>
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

export default AliceWindow;
