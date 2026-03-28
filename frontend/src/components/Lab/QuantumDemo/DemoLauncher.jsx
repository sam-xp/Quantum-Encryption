// DemoLauncher.jsx
// Main entry point for the multi-window quantum demo
// Allows selecting a role or opening all windows for demonstration

import { useState } from 'react';
import { DemoProvider } from './DemoContext';
import AliceWindow from './AliceWindow';
import BobWindow from './BobWindow';
import EveWindow from './EveWindow';

const RoleSelector = ({ onSelectRole, onOpenAllWindows }) => {
  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-purple-900/30 to-gray-900 flex items-center justify-center p-6">
      <div className="max-w-4xl w-full">
        {/* Header */}
        <div className="text-center mb-12">
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-4">
            Quantum Encryption Demo
          </h1>
          <p className="text-xl text-white/70">
            Experience quantum key distribution in real-time across multiple windows
          </p>
        </div>
        
        {/* Description */}
        <div className="bg-black/30 rounded-xl p-6 border border-white/10 mb-8">
          <h2 className="text-lg font-semibold text-white mb-3">How This Demo Works</h2>
          <div className="text-white/70 space-y-2">
            <p>
              This simulation demonstrates <strong className="text-purple-300">BB84 Quantum Key Distribution</strong> - 
              the protocol that makes quantum encryption theoretically unbreakable.
            </p>
            <p>
              Three participants each have their own window:
            </p>
            <ul className="list-disc list-inside ml-4 space-y-1">
              <li><strong className="text-blue-300">Alice</strong> - Sends a secret message using quantum-encrypted keys</li>
              <li><strong className="text-green-300">Bob</strong> - Receives and decrypts the message, verifying integrity</li>
              <li><strong className="text-red-300">Eve</strong> - Attempts to intercept, but physics prevents success!</li>
            </ul>
            <p className="mt-4 text-sm">
              Each window can be opened on a <strong>separate device or browser tab</strong> to simulate 
              a real distributed quantum communication scenario.
            </p>
          </div>
        </div>
        
        {/* Role Selection */}
        <h3 className="text-lg font-semibold text-white text-center mb-6">Select Your Role</h3>
        
        <div className="grid md:grid-cols-3 gap-6 mb-8">
          {/* Alice */}
          <button
            onClick={() => onSelectRole('alice')}
            className="group bg-blue-900/30 hover:bg-blue-900/50 border-2 border-blue-400/30 hover:border-blue-400 rounded-xl p-6 transition-all text-left"
          >
            <div className="text-5xl mb-4 group-hover:scale-110 transition-transform">👩‍💻</div>
            <h3 className="text-xl font-bold text-blue-300 mb-2">Alice (Sender)</h3>
            <p className="text-white/60 text-sm">
              Create a session and send quantum-encrypted messages to Bob. 
              You'll generate the quantum key and encrypt your secret message.
            </p>
            <div className="mt-4 text-blue-400 text-sm font-medium group-hover:translate-x-2 transition-transform">
              Start as Alice →
            </div>
          </button>
          
          {/* Bob */}
          <button
            onClick={() => onSelectRole('bob')}
            className="group bg-green-900/30 hover:bg-green-900/50 border-2 border-green-400/30 hover:border-green-400 rounded-xl p-6 transition-all text-left"
          >
            <div className="text-5xl mb-4 group-hover:scale-110 transition-transform">👨‍💻</div>
            <h3 className="text-xl font-bold text-green-300 mb-2">Bob (Receiver)</h3>
            <p className="text-white/60 text-sm">
              Join Alice's session to receive messages. 
              You'll measure qubits, establish the shared key, and verify message integrity.
            </p>
            <div className="mt-4 text-green-400 text-sm font-medium group-hover:translate-x-2 transition-transform">
              Start as Bob →
            </div>
          </button>
          
          {/* Eve */}
          <button
            onClick={() => onSelectRole('eve')}
            className="group bg-red-900/30 hover:bg-red-900/50 border-2 border-red-400/30 hover:border-red-400 rounded-xl p-6 transition-all text-left"
          >
            <div className="text-5xl mb-4 group-hover:scale-110 transition-transform">🕵️</div>
            <h3 className="text-xl font-bold text-red-300 mb-2">Eve (Eavesdropper)</h3>
            <p className="text-white/60 text-sm">
              Try to intercept the quantum channel! 
              Learn why quantum physics makes eavesdropping detectable.
            </p>
            <div className="mt-4 text-red-400 text-sm font-medium group-hover:translate-x-2 transition-transform">
              Start as Eve →
            </div>
          </button>
        </div>
        
        {/* Open All Windows Button */}
        <div className="border-t border-white/10 pt-8">
          <button
            onClick={onOpenAllWindows}
            className="w-full py-4 bg-gradient-to-r from-blue-600 via-purple-600 to-red-600 rounded-xl font-bold text-white text-lg hover:opacity-90 transition-all"
          >
            Open All Three Windows (For Demonstration)
          </button>
          <p className="text-center text-white/50 text-sm mt-3">
            Opens Alice, Bob, and Eve windows in separate browser tabs. 
            Great for presenting the full demo on one screen.
          </p>
        </div>
      </div>
    </div>
  );
};

const DemoLauncher = () => {
  const [selectedRole, setSelectedRole] = useState(null);
  
  const handleSelectRole = (role) => {
    setSelectedRole(role);
  };
  
  const handleOpenAllWindows = () => {
    // Open Bob and Eve in new windows, stay on Alice
    const baseUrl = window.location.origin;
    window.open(`${baseUrl}/quantum-demo/bob`, '_blank', 'width=800,height=900');
    window.open(`${baseUrl}/quantum-demo/eve`, '_blank', 'width=800,height=900');
    setSelectedRole('alice');
  };
  
  const handleBack = () => {
    setSelectedRole(null);
  };
  
  // If no role selected, show the selector
  if (!selectedRole) {
    return <RoleSelector onSelectRole={handleSelectRole} onOpenAllWindows={handleOpenAllWindows} />;
  }
  
  // Render the appropriate window based on role
  const roleComponents = {
    alice: AliceWindow,
    bob: BobWindow,
    eve: EveWindow
  };
  
  const RoleComponent = roleComponents[selectedRole];
  
  return (
    <DemoProvider role={selectedRole}>
      <div className="relative">
        {/* Back button */}
        <button
          onClick={handleBack}
          className="fixed top-4 left-4 z-50 px-4 py-2 bg-black/50 backdrop-blur rounded-lg text-white/70 hover:text-white flex items-center gap-2"
        >
          ← Back to Role Selection
        </button>
        
        <RoleComponent />
      </div>
    </DemoProvider>
  );
};

// Individual role components for direct routing
export const AlicePage = () => (
  <DemoProvider role="alice">
    <AliceWindow />
  </DemoProvider>
);

export const BobPage = () => (
  <DemoProvider role="bob">
    <BobWindow />
  </DemoProvider>
);

export const EvePage = () => (
  <DemoProvider role="eve">
    <EveWindow />
  </DemoProvider>
);

export default DemoLauncher;
