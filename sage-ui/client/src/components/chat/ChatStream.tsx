import { useRef, useEffect } from 'react';
import ChatMessageComponent from './ChatMessage';
import type { ChatMessage } from '../../types';

interface ChatStreamProps {
  messages: ChatMessage[];
  onSendMessage?: (content: string) => void;
  onShowEvidence?: (file: string, lines: string) => void;
  onResolvePermission?: (requestId: string, allow: boolean, reason?: string) => void;
}

export default function ChatStream({ messages, onSendMessage, onShowEvidence, onResolvePermission }: ChatStreamProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-500">
        <p>Start a conversation to begin your SAGE session.</p>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto px-4 py-4">
      {messages.map((msg) => (
        <ChatMessageComponent
          key={msg.id}
          message={msg}
          onSendMessage={onSendMessage}
          onShowEvidence={onShowEvidence}
          onResolvePermission={onResolvePermission}
        />
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
