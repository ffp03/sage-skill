import { useRef, useCallback, useEffect } from 'react';
import { useSessionStore } from '../stores/sessionStore';
import type { StreamEvent, ChatMessage, SageCard } from '../types';
import { v4 as uuidv4 } from 'uuid';

export function useWebSocket() {
  const wsRef = useRef<WebSocket | null>(null);
  const { addMessage, addArtifact, setSessionStatus } =
    useSessionStore();

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    // In dev mode (Vite on :3000), connect directly to server on :3001
    // In production, server serves the client, so same host works
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.port === '3000'
      ? window.location.hostname + ':3001'
      : window.location.host;
    const ws = new WebSocket(`${protocol}//${host}`);

    ws.onopen = () => {
      console.log('[sage-ui] WebSocket connected');
    };

    ws.onmessage = (event) => {
      try {
        const data: StreamEvent = JSON.parse(event.data);
        handleEvent(data);
      } catch (e) {
        console.error('[sage-ui] Failed to parse WebSocket message:', e);
      }
    };

    ws.onclose = () => {
      console.log('[sage-ui] WebSocket disconnected, reconnecting in 2s...');
      setTimeout(connect, 2000);
    };

    wsRef.current = ws;
  }, []);

  const handleEvent = useCallback((event: StreamEvent) => {
    const sessionId = event.sessionId;
    if (!sessionId) return;

    switch (event.type) {
      case 'session_created':
        setSessionStatus(sessionId, 'active');
        break;

      case 'processing_started':
        setSessionStatus(sessionId, 'active');
        break;

      case 'turn_complete':
        // Turn is done — session is idle, ready for next message
        setSessionStatus(sessionId, 'connecting'); // "idle" state
        break;

      case 'session_closed':
        setSessionStatus(sessionId, 'closed');
        addMessage(sessionId, {
          id: uuidv4(),
          role: 'system',
          content: `Session ended (exit code: ${event.exitCode})`,
          timestamp: new Date().toISOString(),
        });
        break;

      case 'assistant': {
        // Claude Code sends assistant messages with content blocks
        const content = event.message?.content;
        if (!content || !Array.isArray(content)) break;

        const cards: SageCard[] = event._sage?.cards || [];
        const refs = event._sage?.refs || [];

        // Extract text from content blocks (skip thinking blocks)
        let textContent = '';
        for (const block of content) {
          if (block.type === 'text' && block.text) {
            textContent += event._sage?.cleanText ?? block.text;
          }
        }

        // Add artifacts
        if (event._sage?.artifacts) {
          for (const artifact of event._sage.artifacts) {
            addArtifact(sessionId, artifact);
          }
        }

        // Always create a new assistant message for each assistant event
        if (textContent || cards.length > 0) {
          const msg: ChatMessage = {
            id: uuidv4(),
            role: 'assistant',
            content: textContent,
            timestamp: new Date().toISOString(),
            cards: cards.length > 0 ? cards : undefined,
            refs: refs.length > 0 ? refs : undefined,
          };
          addMessage(sessionId, msg);
        }
        break;
      }

      case 'result':
        // Turn complete — session is idle, ready for next message
        setSessionStatus(sessionId, 'connecting'); // "idle" state
        break;

      case 'system':
        // System events (init, hooks) — mostly ignore, but could show init info
        if (event.subtype === 'init') {
          addMessage(sessionId, {
            id: uuidv4(),
            role: 'system',
            content: `Connected to Claude (model: ${(event as Record<string, unknown>).model || 'unknown'})`,
            timestamp: new Date().toISOString(),
          });
        }
        break;

      case 'error':
        addMessage(sessionId, {
          id: uuidv4(),
          role: 'system',
          content: `Error: ${event.content}`,
          timestamp: new Date().toISOString(),
        });
        break;
    }
  }, [addMessage, addArtifact, setSessionStatus]);

  const send = useCallback((message: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
    }
  }, []);

  const createSession = useCallback((projectName: string) => {
    send({ type: 'create_session', projectName });
  }, [send]);

  const sendMessage = useCallback((sessionId: string, content: string) => {
    // Add user message to store immediately
    addMessage(sessionId, {
      id: uuidv4(),
      role: 'user',
      content,
      timestamp: new Date().toISOString(),
    });
    send({ type: 'send_message', sessionId, content });
  }, [send, addMessage]);

  const abortSession = useCallback((sessionId: string) => {
    send({ type: 'abort_session', sessionId });
  }, [send]);

  useEffect(() => {
    connect();
    return () => {
      wsRef.current?.close();
    };
  }, [connect]);

  return { createSession, sendMessage, abortSession, send };
}
