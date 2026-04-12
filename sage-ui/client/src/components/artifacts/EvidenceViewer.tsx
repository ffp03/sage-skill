import { useState, useEffect, useRef } from 'react';
import { useArtifactStore } from '../../stores/artifactStore';

interface EvidenceViewerProps {
  projectName: string;
  file: string;
  lines: string;
}

export default function EvidenceViewer({ projectName, file, lines }: EvidenceViewerProps) {
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { setActiveEvidence } = useArtifactStore();

  // Parse line range
  const lineRange = parseLineRange(lines);

  useEffect(() => {
    setLoading(true);
    setError(null);

    fetch(`/api/projects/${encodeURIComponent(projectName)}/file?path=${encodeURIComponent(file)}`)
      .then(res => {
        if (!res.ok) throw new Error(`Failed to load file: ${res.statusText}`);
        return res.json();
      })
      .then(data => {
        setContent(data.content);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [projectName, file]);

  const fileLines = content?.split('\n') || [];
  const highlightRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to highlighted lines when content loads
  useEffect(() => {
    if (content && highlightRef.current) {
      highlightRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [content]);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-gray-700 bg-gray-750">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={() => setActiveEvidence(null)}
            className="text-gray-400 hover:text-gray-200 transition-colors flex-shrink-0"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </button>
          <span className="text-xs text-gray-200 truncate font-mono">{file}</span>
        </div>
        <span className="text-xs text-gray-400 flex-shrink-0">Lines {lines}</span>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto">
        {loading && (
          <div className="flex items-center justify-center py-8 text-gray-400 text-sm">
            Loading...
          </div>
        )}
        {error && (
          <div className="px-3 py-4 text-red-400 text-sm">{error}</div>
        )}
        {content && (
          <pre className="text-xs font-mono leading-relaxed">
            {fileLines.map((line, i) => {
              const lineNum = i + 1;
              const isHighlighted = lineRange && lineNum >= lineRange.start && lineNum <= lineRange.end;
              const isFirstHighlight = isHighlighted && lineRange && lineNum === lineRange.start;
              return (
                <div
                  key={i}
                  ref={isFirstHighlight ? highlightRef : undefined}
                  className={`px-3 ${
                    isHighlighted
                      ? 'bg-amber-900/40 border-l-2 border-amber-500'
                      : 'border-l-2 border-transparent'
                  }`}
                >
                  <span className="inline-block w-8 text-right mr-3 text-gray-500 select-none">
                    {lineNum}
                  </span>
                  <span className={isHighlighted ? 'text-gray-100' : 'text-gray-400'}>
                    {line}
                  </span>
                </div>
              );
            })}
          </pre>
        )}
      </div>
    </div>
  );
}

function parseLineRange(lines: string): { start: number; end: number } | null {
  const match = lines.match(/^(\d+)-(\d+)$/);
  if (match) {
    return { start: parseInt(match[1]), end: parseInt(match[2]) };
  }
  const single = lines.match(/^(\d+)$/);
  if (single) {
    const n = parseInt(single[1]);
    return { start: n, end: n };
  }
  return null;
}
