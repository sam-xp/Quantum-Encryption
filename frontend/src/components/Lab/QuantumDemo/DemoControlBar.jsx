// DemoControlBar.jsx
// Step-by-step timeline control bar for quantum demo visualization

import { useDemoContext } from './DemoContext';
import { 
  Play, 
  Pause, 
  SkipBack, 
  SkipForward, 
  RotateCcw,
  Eye,
  FastForward
} from 'lucide-react';

const DemoControlBar = ({ className = '' }) => {
  const {
    demoMode,
    timeline,
    timelinePosition,
    timelinePaused,
    maxAllowedStep,
    currentEvent,
    fetchTimeline,
    stepForward,
    stepBackward,
    seekTo,
    pauseTimeline,
    resumeTimeline,
    resetTimeline,
    startAutoPlay,
    stopAutoPlay,
    loading,
    role
  } = useDemoContext();
  
  // If not in demo mode, show button to enter demo mode
  if (!demoMode) {
    return (
      <div className={`bg-gray-900/80 backdrop-blur-sm rounded-lg p-4 border border-purple-500/30 ${className}`}>
        <button
          onClick={fetchTimeline}
          disabled={loading}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 rounded-lg text-white font-medium transition-all disabled:opacity-50"
        >
          <Eye className="w-5 h-5" />
          {loading ? 'Loading Timeline...' : 'Enter Step-by-Step Demo Mode'}
        </button>
      </div>
    );
  }
  
  const totalSteps = timeline?.total_steps || 0;
  const maxStep = (typeof maxAllowedStep === 'number' ? maxAllowedStep : totalSteps);
  const progress = totalSteps > 0 ? (timelinePosition / totalSteps) * 100 : 0;
  
  // Get phase badge color
  const getPhaseColor = (phase) => {
    switch (phase) {
      case 'setup': return 'bg-blue-500/20 text-blue-400 border-blue-500/40';
      case 'preparation': return 'bg-purple-500/20 text-purple-400 border-purple-500/40';
      case 'transmission': return 'bg-cyan-500/20 text-cyan-400 border-cyan-500/40';
      case 'interception': return 'bg-red-500/20 text-red-400 border-red-500/40';
      case 'measurement': return 'bg-green-500/20 text-green-400 border-green-500/40';
      case 'sifting': return 'bg-yellow-500/20 text-yellow-400 border-yellow-500/40';
      case 'estimation': return 'bg-orange-500/20 text-orange-400 border-orange-500/40';
      case 'verification': return 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40';
      case 'entropy': return 'bg-indigo-500/20 text-indigo-400 border-indigo-500/40';
      case 'entanglement': return 'bg-pink-500/20 text-pink-400 border-pink-500/40';
      default: return 'bg-gray-500/20 text-gray-400 border-gray-500/40';
    }
  };
  
  // Get event type icon
  const getEventIcon = (eventType) => {
    switch (eventType) {
      case 'session_started': return '>';
      case 'qubit_prepared': return 'Q';
      case 'photon_transmitted': return 'T';
      case 'intercept_attempt': return 'E';
      case 'receiver_measurement': return 'M';
      case 'basis_comparison': return 'B';
      case 'qber_calculated': return '%';
      case 'eve_detection_result': return '?';
      case 'key_accepted': return '+';
      case 'key_rejected': return '-';
      case 'bell_measurement': return 'L';
      case 'chsh_test': return 'S';
      case 'entropy_measured': return 'H';
      default: return '*';
    }
  };
  
  return (
    <div className={`bg-gray-900/90 backdrop-blur-sm rounded-xl border border-purple-500/30 overflow-hidden ${className}`}>
      {/* Current Event Display */}
      {currentEvent && (
        <div className="p-3 bg-gray-800/50 border-b border-gray-700/50">
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xl font-bold text-purple-400">{getEventIcon(currentEvent.event_type)}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full border ${getPhaseColor(currentEvent.phase)}`}>
              {currentEvent.phase}
            </span>
            <span className="text-sm text-gray-400 ml-auto">
              Step {timelinePosition} / {totalSteps}
            </span>
          </div>
          
          <div className="text-sm font-medium text-white">
            {currentEvent.event_type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
          </div>
          
          {/* Show explanation if available */}
          {currentEvent.explanation && currentEvent.isFullVisibility && (
            <div className="mt-2 text-xs text-gray-400">
              {currentEvent.explanation.text}
            </div>
          )}
          
          {/* Role perspective */}
          {currentEvent.your_perspective && (
            <div className="mt-2 p-2 bg-gray-900/50 rounded-lg">
              <div className="text-xs text-gray-500 uppercase mb-1">Your View ({role})</div>
              <div className="text-xs text-gray-300 font-mono">
                {JSON.stringify(currentEvent.your_perspective, null, 2)}
              </div>
            </div>
          )}
        </div>
      )}
      
      {/* Progress Bar */}
      <div className="px-3 py-2">
        <div className="h-2 bg-gray-700 rounded-full overflow-hidden cursor-pointer"
             onClick={(e) => {
               const rect = e.currentTarget.getBoundingClientRect();
               const x = e.clientX - rect.left;
               const pct = x / rect.width;
               const pos = Math.round(pct * totalSteps);
               seekTo(pos);
             }}>
          <div 
            className="h-full bg-gradient-to-r from-purple-500 to-blue-500 transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
      
      {/* Control Buttons */}
      <div className="flex items-center justify-center gap-2 p-3 border-t border-gray-700/50">
        {/* Reset */}
        <button
          onClick={resetTimeline}
          disabled={loading}
          className="p-2 rounded-lg bg-gray-700/50 hover:bg-gray-600/50 text-gray-400 hover:text-white transition-all disabled:opacity-50"
          title="Reset"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        
        {/* Step Back */}
        <button
          onClick={stepBackward}
          disabled={loading || timelinePosition <= 0}
          className="p-2 rounded-lg bg-gray-700/50 hover:bg-gray-600/50 text-gray-400 hover:text-white transition-all disabled:opacity-50"
          title="Previous Step"
        >
          <SkipBack className="w-5 h-5" />
        </button>
        
        {/* Play/Pause */}
        {timelinePaused ? (
          <button
            onClick={() => startAutoPlay(1000)}
            disabled={loading || timelinePosition >= maxStep}
            className="p-3 rounded-full bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white transition-all disabled:opacity-50"
            title="Auto Play"
          >
            <Play className="w-5 h-5 ml-0.5" />
          </button>
        ) : (
          <button
            onClick={stopAutoPlay}
            className="p-3 rounded-full bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white transition-all"
            title="Pause"
          >
            <Pause className="w-5 h-5" />
          </button>
        )}
        
        {/* Step Forward */}
        <button
          onClick={stepForward}
          disabled={loading || timelinePosition >= maxStep}
          className="p-2 rounded-lg bg-gray-700/50 hover:bg-gray-600/50 text-gray-400 hover:text-white transition-all disabled:opacity-50"
          title="Next Step"
        >
          <SkipForward className="w-5 h-5" />
        </button>
        
        {/* Fast Forward */}
        <button
          onClick={() => startAutoPlay(300)}
          disabled={loading || !timelinePaused || timelinePosition >= maxStep}
          className="p-2 rounded-lg bg-gray-700/50 hover:bg-gray-600/50 text-gray-400 hover:text-white transition-all disabled:opacity-50"
          title="Fast Forward (3x)"
        >
          <FastForward className="w-4 h-4" />
        </button>
      </div>
      
      {/* Phase Legend */}
      <div className="px-3 py-2 bg-gray-800/30 border-t border-gray-700/30">
        <div className="flex flex-wrap gap-1 justify-center">
          {['setup', 'preparation', 'transmission', 'measurement', 'sifting', 'verification'].map(phase => (
            <span 
              key={phase}
              className={`text-[10px] px-1.5 py-0.5 rounded border ${getPhaseColor(phase)}`}
            >
              {phase}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};

export default DemoControlBar;
