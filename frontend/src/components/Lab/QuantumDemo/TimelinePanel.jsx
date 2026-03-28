// TimelinePanel.jsx
// Full timeline visualization panel for quantum demo

import { useMemo, useRef, useEffect } from 'react';
import { useDemoContext } from './DemoContext';
import TimelineEventCard from './TimelineEventCard';
import DemoControlBar from './DemoControlBar';
import { Clock, List, Filter } from 'lucide-react';

const TimelinePanel = ({ className = '', showControls = true }) => {
  const {
    demoMode,
    timeline,
    timelinePosition,
    currentEvent,
    role,
    seekTo,
    getVisibleEvents
  } = useDemoContext();
  
  const scrollContainerRef = useRef(null);
  const activeEventRef = useRef(null);
  
  // Get filtered events for current role
  const visibleEvents = useMemo(() => {
    if (!timeline || !timeline.events) return [];
    return timeline.events.filter(e => e.visibility && e.visibility !== 'none');
  }, [timeline]);
  
  // Group events by phase
  const eventsByPhase = useMemo(() => {
    const groups = {};
    visibleEvents.forEach(event => {
      const phase = event.phase || 'unknown';
      if (!groups[phase]) groups[phase] = [];
      groups[phase].push(event);
    });
    return groups;
  }, [visibleEvents]);
  
  // Auto-scroll to active event
  useEffect(() => {
    if (activeEventRef.current && scrollContainerRef.current) {
      activeEventRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      });
    }
  }, [timelinePosition]);
  
  if (!demoMode) {
    return (
      <div className={`flex flex-col gap-4 ${className}`}>
        {showControls && <DemoControlBar />}
        <div className="text-center text-gray-500 py-8">
          <List className="w-8 h-8 mx-auto mb-2 opacity-50" />
          <p className="text-sm">Enter Demo Mode to view the timeline</p>
        </div>
      </div>
    );
  }
  
  const totalEvents = timeline?.total_steps || 0;
  const processedEvents = timelinePosition;
  
  // Phase order for display
  const phaseOrder = [
    'setup', 
    'preparation', 
    'transmission', 
    'interception', 
    'measurement', 
    'sifting', 
    'estimation', 
    'verification',
    'entropy',
    'entanglement'
  ];
  
  return (
    <div className={`flex flex-col bg-gray-900/80 backdrop-blur-sm rounded-xl border border-purple-500/20 overflow-hidden ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between p-3 bg-gray-800/50 border-b border-gray-700/50">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-purple-400" />
          <span className="text-sm font-medium text-white">Timeline</span>
          <span className="text-xs text-gray-500">
            {processedEvents} / {totalEvents} events
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Filter className="w-3.5 h-3.5 text-gray-500" />
          <span className="text-xs text-gray-500">{role}</span>
        </div>
      </div>
      
      {/* Controls (if enabled) */}
      {showControls && (
        <div className="p-2 border-b border-gray-700/30">
          <DemoControlBar className="!rounded-lg" />
        </div>
      )}
      
      {/* Timeline scroll area */}
      <div 
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto p-3 space-y-4 max-h-[500px]"
      >
        {phaseOrder.map(phase => {
          const phaseEvents = eventsByPhase[phase];
          if (!phaseEvents || phaseEvents.length === 0) return null;
          
          // Determine if phase is current
          const isCurrentPhase = phaseEvents.some(e => e.sequence === currentEvent?.sequence);
          
          // Check if phase is completed (all events past current position)
          const isCompletedPhase = phaseEvents.every(e => e.sequence < timelinePosition);
          
          return (
            <div key={phase} className="space-y-2">
              {/* Phase header */}
              <div className={`flex items-center gap-2 px-2 ${isCurrentPhase ? 'text-purple-400' : isCompletedPhase ? 'text-gray-500' : 'text-gray-400'}`}>
                <div className={`w-2 h-2 rounded-full ${isCurrentPhase ? 'bg-purple-400 animate-pulse' : isCompletedPhase ? 'bg-gray-600' : 'bg-gray-600'}`} />
                <span className="text-xs uppercase font-medium tracking-wider">
                  {phase}
                </span>
                <span className="text-[10px] text-gray-600">
                  ({phaseEvents.length})
                </span>
              </div>
              
              {/* Phase events */}
              <div className="space-y-2 pl-4 border-l border-gray-700/50">
                {phaseEvents.map(event => {
                  const isActive = event.sequence === currentEvent?.sequence;
                  const isPast = event.sequence < timelinePosition;
                  
                  return (
                    <div 
                      key={event.sequence}
                      ref={isActive ? activeEventRef : null}
                      className={isPast ? 'opacity-60' : ''}
                    >
                      <TimelineEventCard
                        event={event}
                        role={role}
                        isActive={isActive}
                        compact={!isActive}
                        onClick={() => seekTo(event.sequence)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
        
        {/* Empty state */}
        {visibleEvents.length === 0 && (
          <div className="text-center text-gray-500 py-8">
            <p className="text-sm">No events visible for your role</p>
          </div>
        )}
      </div>
      
      {/* Footer stats */}
      <div className="flex items-center justify-between p-2 bg-gray-800/30 border-t border-gray-700/30 text-xs text-gray-500">
        <span>
          {visibleEvents.length} events visible to {role}
        </span>
        <span>
          {timeline?.events?.length - visibleEvents.length || 0} hidden
        </span>
      </div>
    </div>
  );
};

export default TimelinePanel;
