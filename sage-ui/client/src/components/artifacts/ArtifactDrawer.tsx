import { useState } from 'react';
import { useArtifactStore } from '../../stores/artifactStore';
import { useSessionStore } from '../../stores/sessionStore';
import ArtifactList from './ArtifactList';
import EvidenceViewer from './EvidenceViewer';

interface ArtifactDrawerProps {
  projectName: string;
}

export default function ArtifactDrawer({ projectName }: ArtifactDrawerProps) {
  const { panelOpen, setPanelOpen, activeEvidence } = useArtifactStore();
  const { activeSessionId, artifacts } = useSessionStore();
  const [height, setHeight] = useState(300);

  const sessionArtifacts = activeSessionId ? artifacts[activeSessionId] || [] : [];

  if (!panelOpen) {
    return (
      <button
        onClick={() => setPanelOpen(true)}
        className="fixed bottom-16 right-4 bg-gray-700 hover:bg-gray-600
                   text-gray-300 px-3 py-2 rounded-full shadow-lg transition-colors z-20
                   flex items-center gap-1"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
        <span className="text-xs">Artifacts</span>
        {sessionArtifacts.length > 0 && (
          <span className="text-xs bg-blue-600 text-white rounded-full w-5 h-5 flex items-center justify-center">
            {sessionArtifacts.length}
          </span>
        )}
      </button>
    );
  }

  // Bottom sheet
  return (
    <div
      className="fixed bottom-0 left-0 right-0 bg-gray-800 border-t border-gray-700 rounded-t-xl z-30 shadow-2xl"
      style={{ height: `${height}px` }}
    >
      {/* Drag handle */}
      <div
        className="flex justify-center py-2 cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          // drag start
          const startY = e.clientY;
          const startHeight = height;
          const onMove = (ev: PointerEvent) => {
            const newHeight = Math.max(100, Math.min(window.innerHeight - 100, startHeight + (startY - ev.clientY)));
            setHeight(newHeight);
          };
          const onUp = () => {
            // drag end
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
          };
          document.addEventListener('pointermove', onMove);
          document.addEventListener('pointerup', onUp);
        }}
      >
        <div className="w-10 h-1 bg-gray-600 rounded-full" />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between px-4 pb-2 border-b border-gray-700">
        <span className="text-sm font-semibold text-gray-200">
          {activeEvidence ? `${activeEvidence.file}:${activeEvidence.lines}` : 'Artifacts'}
        </span>
        <button
          onClick={() => setPanelOpen(false)}
          className="text-gray-400 hover:text-gray-200"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>

      {/* Content */}
      <div className="overflow-y-auto" style={{ height: `${height - 60}px` }}>
        {activeEvidence ? (
          <EvidenceViewer
            projectName={projectName}
            file={activeEvidence.file}
            lines={activeEvidence.lines}
          />
        ) : (
          <ArtifactList artifacts={sessionArtifacts} />
        )}
      </div>
    </div>
  );
}
