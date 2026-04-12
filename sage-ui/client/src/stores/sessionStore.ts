import { create } from 'zustand';
import type { ChatMessage, Artifact } from '../types';

interface SessionStore {
  // Messages per session
  messages: Record<string, ChatMessage[]>;
  addMessage: (sessionId: string, message: ChatMessage) => void;
  appendToLastMessage: (sessionId: string, text: string) => void;
  clearMessages: (sessionId: string) => void;

  // Artifacts per session
  artifacts: Record<string, Artifact[]>;
  addArtifact: (sessionId: string, artifact: Artifact) => void;
  setArtifacts: (sessionId: string, artifacts: Artifact[]) => void;

  // Active session
  activeSessionId: string | null;
  setActiveSessionId: (id: string | null) => void;

  // Session status
  sessionStatus: Record<string, 'active' | 'closed' | 'connecting'>;
  setSessionStatus: (sessionId: string, status: 'active' | 'closed' | 'connecting') => void;
}

export const useSessionStore = create<SessionStore>((set) => ({
  messages: {},
  addMessage: (sessionId, message) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [sessionId]: [...(state.messages[sessionId] || []), message],
      },
    })),
  appendToLastMessage: (sessionId, text) =>
    set((state) => {
      const msgs = state.messages[sessionId] || [];
      if (msgs.length === 0) return state;
      const last = msgs[msgs.length - 1];
      return {
        messages: {
          ...state.messages,
          [sessionId]: [
            ...msgs.slice(0, -1),
            { ...last, content: last.content + text },
          ],
        },
      };
    }),
  clearMessages: (sessionId) =>
    set((state) => ({
      messages: { ...state.messages, [sessionId]: [] },
    })),

  artifacts: {},
  addArtifact: (sessionId, artifact) =>
    set((state) => ({
      artifacts: {
        ...state.artifacts,
        [sessionId]: [...(state.artifacts[sessionId] || []), artifact],
      },
    })),
  setArtifacts: (sessionId, artifacts) =>
    set((state) => ({
      artifacts: { ...state.artifacts, [sessionId]: artifacts },
    })),

  activeSessionId: null,
  setActiveSessionId: (id) => set({ activeSessionId: id }),

  sessionStatus: {},
  setSessionStatus: (sessionId, status) =>
    set((state) => ({
      sessionStatus: { ...state.sessionStatus, [sessionId]: status },
    })),
}));
