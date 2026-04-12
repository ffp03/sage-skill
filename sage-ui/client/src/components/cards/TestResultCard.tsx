import { useState } from 'react';
import type { SageTestSummary } from '../../types';

interface TestResultCardProps {
  summary: SageTestSummary;
}

export default function TestResultCard({ summary }: TestResultCardProps) {
  const [expanded, setExpanded] = useState(false);

  // Parse test results from content
  const lines = summary.content.split('\n');
  const resultLine = lines.find(l => l.match(/Results?:/i));
  const failures = lines.filter(l => l.trim().startsWith('-'));

  // Extract pass/fail counts
  const countMatch = resultLine?.match(/(\d+)\/(\d+)/);
  const passed = countMatch ? parseInt(countMatch[1]) : 0;
  const total = countMatch ? parseInt(countMatch[2]) : 0;
  const failed = total - passed;

  return (
    <div className="mt-3 border border-gray-600 rounded-lg bg-gray-800/80 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-2 bg-gray-700/50 border-b border-gray-600 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-gray-200">Test Results</span>
          <span className="text-xs text-gray-400">tag: {summary.tag}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-green-400">{passed} passed</span>
          {failed > 0 && <span className="text-xs text-red-400">{failed} failed</span>}
        </div>
      </div>

      {/* Progress bar */}
      <div className="h-1 bg-gray-700">
        <div
          className="h-full bg-green-500 transition-all"
          style={{ width: `${total > 0 ? (passed / total) * 100 : 0}%` }}
        />
      </div>

      {/* Failures */}
      {failures.length > 0 && (
        <div className="px-4 py-2">
          {failures.slice(0, expanded ? undefined : 3).map((line, i) => (
            <div key={i} className="text-xs text-red-300 py-0.5 font-mono">
              {line.trim()}
            </div>
          ))}
          {failures.length > 3 && !expanded && (
            <button
              onClick={() => setExpanded(true)}
              className="text-xs text-blue-400 hover:text-blue-300 mt-1"
            >
              + {failures.length - 3} more failures
            </button>
          )}
        </div>
      )}

      {/* Expand full log */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full px-4 py-1.5 text-xs text-gray-400 hover:text-gray-300
                   border-t border-gray-700 hover:bg-gray-700/50 transition-colors"
      >
        {expanded ? 'Collapse' : 'Expand full log'}
      </button>
      {expanded && (
        <pre className="px-4 py-2 text-xs text-gray-300 font-mono bg-gray-900/50 overflow-x-auto">
          {summary.content}
        </pre>
      )}
    </div>
  );
}
