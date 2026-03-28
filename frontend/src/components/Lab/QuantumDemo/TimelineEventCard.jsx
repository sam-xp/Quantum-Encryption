// TimelineEventCard.jsx
// Renders individual demo timeline events with role-specific perspectives

import { useMemo } from 'react';
import { 
  Atom, 
  Send, 
  Eye, 
  Target, 
  ArrowLeftRight, 
  BarChart3, 
  CheckCircle, 
  XCircle,
  Shield,
  AlertTriangle,
  Lock,
  Zap
} from 'lucide-react';

const TimelineEventCard = ({ 
  event, 
  role, 
  isActive = false,
  compact = false,
  onClick 
}) => {
  if (!event) return null;
  
  // Get visibility class
  const visibilityClass = useMemo(() => {
    const vis = event.visibility;
    if (vis === 'full') return 'border-green-500/40 bg-green-500/5';
    if (vis === 'partial') return 'border-yellow-500/40 bg-yellow-500/5 opacity-80';
    if (vis === 'delayed') return 'border-orange-500/40 bg-orange-500/5 opacity-70';
    return 'border-gray-600/40 bg-gray-600/5 opacity-50';
  }, [event.visibility]);
  
  // Get event icon
  const EventIcon = useMemo(() => {
    switch (event.event_type) {
      case 'session_started': return Zap;
      case 'qubit_prepared': return Atom;
      case 'photon_transmitted': return Send;
      case 'intercept_attempt': return Eye;
      case 'receiver_measurement': return Target;
      case 'basis_comparison': return ArrowLeftRight;
      case 'qber_calculated': return BarChart3;
      case 'eve_detection_result': return AlertTriangle;
      case 'key_accepted': return CheckCircle;
      case 'key_rejected': return XCircle;
      case 'bell_measurement': return Lock;
      case 'chsh_test': return Shield;
      default: return Atom;
    }
  }, [event.event_type]);
  
  // Get phase colors
  const phaseColors = {
    setup: 'text-blue-400',
    preparation: 'text-purple-400',
    transmission: 'text-cyan-400',
    interception: 'text-red-400',
    measurement: 'text-green-400',
    sifting: 'text-yellow-400',
    estimation: 'text-orange-400',
    verification: 'text-emerald-400',
    entropy: 'text-indigo-400',
    entanglement: 'text-pink-400'
  };
  
  const phaseColor = phaseColors[event.phase] || 'text-gray-400';
  
  // Get role-specific display data
  const perspective = event.your_perspective;
  
  // Format event title
  const eventTitle = event.event_type
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
  
  if (compact) {
    return (
      <div 
        className={`flex items-center gap-2 px-2 py-1.5 rounded border cursor-pointer transition-all hover:bg-white/5 ${visibilityClass} ${isActive ? 'ring-2 ring-purple-500' : ''}`}
        onClick={onClick}
      >
        <EventIcon className={`w-3.5 h-3.5 ${phaseColor}`} />
        <span className="text-xs text-gray-300 truncate flex-1">{eventTitle}</span>
        <span className="text-[10px] text-gray-500">#{event.sequence}</span>
      </div>
    );
  }
  
  return (
    <div 
      className={`rounded-lg border p-3 cursor-pointer transition-all hover:bg-white/5 ${visibilityClass} ${isActive ? 'ring-2 ring-purple-500 scale-[1.02]' : ''}`}
      onClick={onClick}
    >
      {/* Header */}
      <div className="flex items-start gap-3 mb-2">
        <div className={`p-2 rounded-lg bg-gray-800/50 ${phaseColor}`}>
          <EventIcon className="w-4 h-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-white">{eventTitle}</span>
            <span className="text-[10px] text-gray-500">#{event.sequence}</span>
          </div>
          <div className="text-xs text-gray-500">{event.phase}</div>
        </div>
        {/* Visibility indicator */}
        <div className="flex items-center gap-1">
          {event.visibility === 'full' && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-500/20 text-green-400 border border-green-500/40">
              FULL
            </span>
          )}
          {event.visibility === 'partial' && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-400 border border-yellow-500/40">
              PARTIAL
            </span>
          )}
          {event.visibility === 'delayed' && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-400 border border-orange-500/40">
              DELAYED
            </span>
          )}
        </div>
      </div>
      
      {/* Event Data (if full visibility) */}
      {event.visibility === 'full' && event.data && (
        <div className="mb-2 p-2 bg-gray-800/30 rounded text-xs">
          <div className="grid grid-cols-2 gap-1">
            {Object.entries(event.data).slice(0, 6).map(([key, value]) => (
              <div key={key} className="flex justify-between">
                <span className="text-gray-500">{key}:</span>
                <span className="text-gray-300 font-mono">
                  {typeof value === 'boolean' ? (value ? '✓' : '✗') : 
                   typeof value === 'number' ? value.toFixed?.(3) || value :
                   String(value).slice(0, 20)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      
      {/* Your Perspective */}
      {perspective && (
        <div className="p-2 bg-purple-500/10 rounded border border-purple-500/30">
          <div className="text-[10px] text-purple-400 uppercase mb-1 font-medium">
            Your Perspective ({role})
          </div>
          <div className="grid grid-cols-2 gap-1 text-xs">
            {Object.entries(perspective).slice(0, 4).map(([key, value]) => (
              <div key={key} className="flex justify-between">
                <span className="text-gray-500">{key}:</span>
                <span className="text-white font-mono">
                  {typeof value === 'boolean' ? (value ? '✓' : '✗') : 
                   value === null ? '?' : String(value)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      
      {/* Explanation (if full visibility) */}
      {event.visibility === 'full' && event.explanation && (
        <div className="mt-2 text-xs text-gray-400 italic">
          {event.explanation.text}
          {event.explanation.security_note && (
            <div className="mt-1 text-amber-400/80 flex items-start gap-1">
              <AlertTriangle className="w-3 h-3 mt-0.5 flex-shrink-0" />
              <span>{event.explanation.security_note}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TimelineEventCard;
