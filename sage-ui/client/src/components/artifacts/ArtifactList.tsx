import { useState } from 'react';
import type { Artifact } from '../../types';

interface ArtifactListProps {
  artifacts: Artifact[];
}

const TOOL_ICONS: Record<string, string> = {
  Read: '\u{1F4C4}',
  Edit: '\u{270F}\u{FE0F}',
  Write: '\u{1F4DD}',
  Bash: '\u{2699}\u{FE0F}',
  Glob: '\u{1F50D}',
  Grep: '\u{1F50D}',
};

const CLASS_LABELS: Record<string, string> = {
  'test-result': 'Test Result',
  'diff': 'File Diff',
  'file-content': 'File',
  'file-write': 'File Write',
  'command': 'Command',
  'search': 'Search',
};

export default function ArtifactList({ artifacts }: ArtifactListProps) {
  const [filter, setFilter] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = filter
    ? artifacts.filter(a => a.classification === filter)
    : artifacts;

  const classifications = [...new Set(artifacts.map(a => a.classification).filter(Boolean))];

  return (
    <div>
      {/* Filter bar */}
      <div className="flex gap-1 px-3 py-2 border-b border-gray-700 flex-wrap">
        <button
          onClick={() => setFilter(null)}
          className={`px-2 py-0.5 text-xs rounded ${
            filter === null ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
          }`}
        >
          All ({artifacts.length})
        </button>
        {classifications.map(cls => (
          <button
            key={cls}
            onClick={() => setFilter(cls === filter ? null : cls)}
            className={`px-2 py-0.5 text-xs rounded ${
              filter === cls ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
            }`}
          >
            {CLASS_LABELS[cls!] || cls} ({artifacts.filter(a => a.classification === cls).length})
          </button>
        ))}
      </div>

      {/* Artifact list */}
      <div className="divide-y divide-gray-700/50">
        {filtered.map(artifact => (
          <div key={artifact.id} className="px-3 py-2">
            <button
              onClick={() => setExpandedId(expandedId === artifact.id ? null : artifact.id)}
              className="w-full text-left flex items-center gap-2 hover:bg-gray-700/30 rounded p-1 -m-1"
            >
              <span className="text-sm">{TOOL_ICONS[artifact.tool] || '\u{1F4CB}'}</span>
              <div className="flex-1 min-w-0">
                <div className="text-xs text-gray-200 truncate">
                  {getArtifactLabel(artifact)}
                </div>
                <div className="text-xs text-gray-500">
                  {new Date(artifact.timestamp).toLocaleTimeString()}
                </div>
              </div>
              {artifact.visible && (
                <span className="text-xs text-green-400" title="Shown in chat">
                  {'\u25CF'}
                </span>
              )}
            </button>

            {/* Expanded view */}
            {expandedId === artifact.id && (
              <div className="mt-2 ml-6">
                <pre className="text-xs text-gray-300 font-mono bg-gray-900/50 rounded p-2 overflow-x-auto max-h-60 overflow-y-auto">
                  {artifact.result
                    ? typeof artifact.result === 'string'
                      ? artifact.result.slice(0, 2000)
                      : JSON.stringify(artifact.result, null, 2).slice(0, 2000)
                    : 'No result yet...'}
                </pre>
              </div>
            )}
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="px-3 py-8 text-center text-sm text-gray-500">
          No artifacts captured yet.
        </div>
      )}
    </div>
  );
}

function getArtifactLabel(artifact: Artifact): string {
  if (artifact.tool === 'Read' && artifact.input?.file_path) {
    return String(artifact.input.file_path).split(/[/\\]/).pop() || 'file';
  }
  if (artifact.tool === 'Edit' && artifact.input?.file_path) {
    return `Edit: ${String(artifact.input.file_path).split(/[/\\]/).pop()}`;
  }
  if (artifact.tool === 'Bash' && artifact.input?.command) {
    const cmd = String(artifact.input.command);
    return cmd.length > 60 ? cmd.slice(0, 57) + '...' : cmd;
  }
  return `${artifact.tool} ${artifact.id}`;
}
