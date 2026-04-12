import type { ChatMessage as ChatMessageType } from '../../types';
import DecisionCard from '../cards/DecisionCard';
import TestResultCard from '../cards/TestResultCard';
import EvidenceRef from '../cards/EvidenceRef';
import PermissionCard from '../cards/PermissionCard';

interface ChatMessageProps {
  message: ChatMessageType;
  onSendMessage?: (content: string) => void;
  onShowEvidence?: (file: string, lines: string) => void;
  onResolvePermission?: (requestId: string, allow: boolean, reason?: string) => void;
}

export default function ChatMessage({ message, onSendMessage, onShowEvidence, onResolvePermission }: ChatMessageProps) {
  const isUser = message.role === 'user';
  const isSystem = message.role === 'system';

  if (isSystem) {
    return (
      <div className="flex justify-center my-2">
        <span className="text-xs text-gray-500 bg-gray-800 px-3 py-1 rounded-full">
          {message.content}
        </span>
      </div>
    );
  }

  // Process content to replace evidence ref markers with components
  const renderContent = () => {
    if (!message.content) return null;

    // Split on evidence markers: [evidence: file:lines]
    const parts = message.content.split(/(\[evidence: [^\]]+\])/g);
    return parts.map((part, i) => {
      const refMatch = part.match(/\[evidence: ([^:]+):([^\]]+)\]/);
      if (refMatch) {
        return (
          <EvidenceRef
            key={i}
            file={refMatch[1]}
            lines={refMatch[2]}
            onClick={() => onShowEvidence?.(refMatch[1], refMatch[2])}
          />
        );
      }
      // Render text with basic markdown (bold, code, newlines)
      return <span key={i} className="whitespace-pre-wrap">{part}</span>;
    });
  };

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-4`}>
      <div
        className={`max-w-[85%] rounded-lg px-4 py-3 ${
          isUser
            ? 'bg-blue-600 text-white'
            : 'bg-gray-700 text-gray-100'
        }`}
      >
        {/* Text content */}
        <div className="text-sm leading-relaxed">
          {renderContent()}
        </div>

        {/* Rich cards */}
        {message.cards?.map((card, i) => {
          if (card.type === 'decision') {
            return (
              <DecisionCard
                key={i}
                decision={card.data as import('../../types').SageDecision}
                onSelectOption={(key, label) => {
                  onSendMessage?.(`I choose option ${key}: ${label}`);
                }}
                onShowEvidence={onShowEvidence}
              />
            );
          }
          if (card.type === 'test-summary') {
            return (
              <TestResultCard
                key={i}
                summary={card.data as import('../../types').SageTestSummary}
              />
            );
          }
          if (card.type === 'permission') {
            const permData = card.data as import('../../types').PermissionRequest;
            return (
              <PermissionCard
                key={i}
                requestId={permData.requestId}
                toolName={permData.toolName}
                toolInput={permData.toolInput}
                onResolve={(reqId, allow, reason) => onResolvePermission?.(reqId, allow, reason)}
              />
            );
          }
          return null;
        })}

        {/* Timestamp */}
        <div className={`text-xs mt-1 ${isUser ? 'text-blue-200' : 'text-gray-400'}`}>
          {new Date(message.timestamp).toLocaleTimeString()}
        </div>
      </div>
    </div>
  );
}
