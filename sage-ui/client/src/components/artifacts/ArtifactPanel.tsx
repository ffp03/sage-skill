import { useArtifactStore } from '../../stores/artifactStore';
import { useSessionStore } from '../../stores/sessionStore';
import ArtifactList from './ArtifactList';
import EvidenceViewer from './EvidenceViewer';

interface ArtifactPanelProps {
  projectName: string;
}

export default function ArtifactPanel({ projectName }: ArtifactPanelProps) {
  const { panelOpen, setPanelOpen, activeEvidence } = useArtifactStore();
  const { activeSessionId, artifacts } = useSessionStore();

  const sessionArtifacts = activeSessionId ? artifacts[activeSessionId] || [] : [];

  if (!panelOpen) {
    return (
      <button
        onClick={() => setPanelOpen(true)}
        className="fixed right-0 top-1/2 -translate-y-1/2 bg-gray-700 hover:bg-gray-600
                   text-gray-300 px-1 py-4 rounded-l-md transition-colors z-10"
        title="Open artifact panel"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
      </button>
    );
  }

  return (
    <div className="w-80 lg:w-96 border-l border-gray-700 bg-gray-800 flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-700">
        <span className="text-sm font-semibold text-gray-200">Artifacts</span>
        <button
          onClick={() => setPanelOpen(false)}
          className="text-gray-400 hover:text-gray-200 transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Content: evidence viewer or artifact list */}
      <div className="flex-1 overflow-y-auto">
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
