import { useState } from 'react';
import type { SageDecision } from '../../types';

interface DecisionCardProps {
  decision: SageDecision;
  onSelectOption: (key: string, label: string) => void;
  onShowEvidence?: (file: string, lines: string) => void;
}

export default function DecisionCard({ decision, onSelectOption, onShowEvidence }: DecisionCardProps) {
  const [customMessage, setCustomMessage] = useState('');
  const [selected, setSelected] = useState<string | null>(null);

  const handleSelect = (key: string, label: string) => {
    setSelected(key);
    onSelectOption(key, label);
  };

  const handleCustomSend = () => {
    if (customMessage.trim()) {
      setSelected('custom');
      onSelectOption('custom', customMessage.trim());
      setCustomMessage('');
    }
  };

  return (
    <div className="mt-3 border border-amber-600/40 rounded-lg bg-gray-800/80 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-2 bg-amber-600/20 border-b border-amber-600/30 flex items-center gap-2">
        <span className="text-amber-400 text-sm font-semibold">DECISION POINT</span>
      </div>

      {/* Context */}
      {decision.context && (
        <div className="px-4 py-2 text-sm text-gray-300 border-b border-gray-700">
          {decision.context}
        </div>
      )}

      {/* Options */}
      <div className="p-3 space-y-2">
        {decision.options.map((option) => (
          <div
            key={option.key}
            className={`border rounded-lg p-3 transition-colors ${
              selected === option.key
                ? 'border-blue-500 bg-blue-900/30'
                : 'border-gray-600 hover:border-gray-500'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1">
                <div className="font-medium text-sm text-gray-100">
                  <span className="text-blue-400 mr-2">{option.key})</span>
                  {option.label}
                </div>
                {option.description && (
                  <p className="text-xs text-gray-400 mt-1">{option.description}</p>
                )}
                {/* Evidence refs */}
                {option.refs.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {option.refs.map((ref, i) => (
                      <button
                        key={i}
                        onClick={() => onShowEvidence?.(ref.file, ref.lines)}
                        className="text-xs text-blue-400 hover:text-blue-300 underline
                                   decoration-dotted underline-offset-2"
                      >
                        {ref.file}:{ref.lines}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                onClick={() => handleSelect(option.key, option.label)}
                disabled={selected !== null}
                className="px-3 py-1.5 text-xs font-medium rounded-md
                           bg-blue-600 text-white hover:bg-blue-500
                           disabled:opacity-50 disabled:cursor-not-allowed
                           transition-colors whitespace-nowrap"
              >
                {selected === option.key ? 'Selected' : `Choose ${option.key}`}
              </button>
            </div>
          </div>
        ))}

        {/* Custom input */}
        {selected === null && (
          <div className="flex items-center gap-2 mt-2 pt-2 border-t border-gray-700">
            <input
              type="text"
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCustomSend()}
              placeholder="Or type your own response..."
              className="flex-1 bg-gray-700 text-gray-100 rounded px-3 py-1.5 text-sm
                         placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            <button
              onClick={handleCustomSend}
              disabled={!customMessage.trim()}
              className="px-3 py-1.5 text-xs font-medium rounded-md
                         bg-gray-600 text-white hover:bg-gray-500
                         disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              Send
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
