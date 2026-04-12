import { useState } from 'react';

interface PermissionCardProps {
  requestId: string;
  toolName: string;
  toolInput: Record<string, unknown>;
  onResolve: (requestId: string, allow: boolean, reason?: string) => void;
}

export default function PermissionCard({ requestId, toolName, toolInput, onResolve }: PermissionCardProps) {
  const [resolved, setResolved] = useState(false);
  const [decision, setDecision] = useState<'allow' | 'deny' | null>(null);

  const handleAllow = () => {
    setResolved(true);
    setDecision('allow');
    onResolve(requestId, true);
  };

  const handleDeny = () => {
    setResolved(true);
    setDecision('deny');
    onResolve(requestId, false, 'User denied');
  };

  // Format tool input for display
  const inputSummary = formatToolInput(toolName, toolInput);

  return (
    <div className={`mt-3 border rounded-lg overflow-hidden ${
      resolved
        ? decision === 'allow'
          ? 'border-green-600/40 bg-green-900/20'
          : 'border-red-600/40 bg-red-900/20'
        : 'border-purple-600/40 bg-gray-800/80'
    }`}>
      {/* Header */}
      <div className={`px-4 py-2 border-b flex items-center gap-2 ${
        resolved
          ? decision === 'allow'
            ? 'bg-green-600/20 border-green-600/30'
            : 'bg-red-600/20 border-red-600/30'
          : 'bg-purple-600/20 border-purple-600/30'
      }`}>
        <span className={`text-sm font-semibold ${
          resolved
            ? decision === 'allow' ? 'text-green-400' : 'text-red-400'
            : 'text-purple-400'
        }`}>
          {resolved
            ? decision === 'allow' ? 'ALLOWED' : 'DENIED'
            : 'PERMISSION REQUEST'}
        </span>
        <span className="text-sm text-gray-300">{toolName}</span>
      </div>

      {/* Tool input */}
      <div className="px-4 py-2">
        <pre className="text-xs text-gray-300 font-mono bg-gray-900/50 rounded p-2 overflow-x-auto max-h-32 overflow-y-auto">
          {inputSummary}
        </pre>
      </div>

      {/* Buttons */}
      {!resolved && (
        <div className="px-4 py-2 flex gap-2 border-t border-gray-700">
          <button
            onClick={handleAllow}
            className="flex-1 py-1.5 text-xs font-medium rounded-md
                       bg-green-600 text-white hover:bg-green-500 transition-colors"
          >
            Allow
          </button>
          <button
            onClick={handleDeny}
            className="flex-1 py-1.5 text-xs font-medium rounded-md
                       bg-red-600 text-white hover:bg-red-500 transition-colors"
          >
            Deny
          </button>
        </div>
      )}
    </div>
  );
}

function formatToolInput(toolName: string, input: Record<string, unknown>): string {
  if (toolName === 'Bash' && input.command) {
    return `$ ${input.command}`;
  }
  if (toolName === 'Read' && input.file_path) {
    return `Read: ${input.file_path}`;
  }
  if (toolName === 'Edit' && input.file_path) {
    return `Edit: ${input.file_path}\n${input.old_string ? `- ${String(input.old_string).slice(0, 100)}` : ''}`;
  }
  if (toolName === 'Write' && input.file_path) {
    return `Write: ${input.file_path}`;
  }
  return JSON.stringify(input, null, 2).slice(0, 500);
}
