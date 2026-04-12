import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { useWebSocket } from '../hooks/useWebSocket';
import { useSessionStore } from '../stores/sessionStore';
import { useArtifactStore } from '../stores/artifactStore';
import ChatStream from '../components/chat/ChatStream';
import ChatInput from '../components/chat/ChatInput';
import SessionTabs from '../components/layout/SessionTabs';
import ArtifactPanel from '../components/artifacts/ArtifactPanel';
import ArtifactDrawer from '../components/artifacts/ArtifactDrawer';

export default function ProjectPage() {
  const { name } = useParams<{ name: string }>();
  const projectName = name || '';

  const { createSession, sendMessage, send } = useWebSocket();
  const {
    messages,
    activeSessionId,
    setActiveSessionId,
    sessionStatus,
  } = useSessionStore();
  const { setActiveEvidence } = useArtifactStore();

  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [isWide, setIsWide] = useState(window.innerWidth >= 768);

  // Responsive detection
  useEffect(() => {
    const handler = () => setIsWide(window.innerWidth >= 768);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, []);

  // Load session state on mount
  useEffect(() => {
    if (!projectName) return;
    fetch(`/api/projects/${encodeURIComponent(projectName)}/sessions`)
      .then(res => res.json())
      .then(data => {
        if (data.openTabs?.length > 0) {
          setOpenTabs(data.openTabs);
          setActiveSessionId(data.activeTab || data.openTabs[0]);
        }
      })
      .catch(() => {});
  }, [projectName, setActiveSessionId]);

  // Persist tab state on change
  useEffect(() => {
    if (!projectName || openTabs.length === 0) return;
    fetch(`/api/projects/${encodeURIComponent(projectName)}/tabs`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ openTabs, activeTab: activeSessionId }),
    }).catch(() => {});
  }, [projectName, openTabs, activeSessionId]);

  const handleNewSession = useCallback(() => {
    createSession(projectName);
    // The session ID comes back via WebSocket 'session_created' event
    // We need to listen for it - for now, we'll use a simple approach
    const checkInterval = setInterval(() => {
      const store = useSessionStore.getState();
      const newSessions = Object.keys(store.sessionStatus).filter(
        id => !openTabs.includes(id)
      );
      if (newSessions.length > 0) {
        const newId = newSessions[newSessions.length - 1];
        setOpenTabs(prev => [...prev, newId]);
        setActiveSessionId(newId);
        clearInterval(checkInterval);
      }
    }, 100);
    // Cleanup after 10s
    setTimeout(() => clearInterval(checkInterval), 10000);
  }, [projectName, openTabs, createSession, setActiveSessionId]);

  const handleSelectTab = useCallback((id: string) => {
    setActiveSessionId(id);
  }, [setActiveSessionId]);

  const handleCloseTab = useCallback((id: string) => {
    setOpenTabs(prev => {
      const next = prev.filter(t => t !== id);
      if (activeSessionId === id) {
        setActiveSessionId(next.length > 0 ? next[next.length - 1] : null);
      }
      return next;
    });
  }, [activeSessionId, setActiveSessionId]);

  const handleSendMessage = useCallback((content: string) => {
    if (!activeSessionId) return;
    sendMessage(activeSessionId, content);
  }, [activeSessionId, sendMessage]);

  const handleShowEvidence = useCallback((file: string, lines: string) => {
    setActiveEvidence({ file, lines });
  }, [setActiveEvidence]);

  const handleResolvePermission = useCallback((requestId: string, allow: boolean, reason?: string) => {
    send({ type: 'resolve_tool_approval', requestId, allow, reason });
  }, [send]);

  const currentMessages = activeSessionId ? messages[activeSessionId] || [] : [];
  const currentStatus = activeSessionId ? sessionStatus[activeSessionId] : undefined;

  // Auto-create first session if none exist
  useEffect(() => {
    if (projectName && openTabs.length === 0) {
      // Check if project exists first
      fetch(`/api/projects/${encodeURIComponent(projectName)}/sessions`)
        .then(res => res.json())
        .then(data => {
          if (!data.openTabs || data.openTabs.length === 0) {
            // No existing tabs — prompt to create
          }
        })
        .catch(() => {});
    }
  }, [projectName, openTabs.length]);

  return (
    <div className="flex flex-col h-screen bg-gray-900">
      {/* Session tabs */}
      <SessionTabs
        tabs={openTabs}
        activeTab={activeSessionId}
        onSelectTab={handleSelectTab}
        onCloseTab={handleCloseTab}
        onNewTab={handleNewSession}
      />

      {/* Main content */}
      <div className="flex-1 flex overflow-hidden">
        {/* Chat area */}
        <div className="flex-1 flex flex-col min-w-0">
          {activeSessionId ? (
            <>
              <ChatStream
                messages={currentMessages}
                onSendMessage={handleSendMessage}
                onShowEvidence={handleShowEvidence}
                onResolvePermission={handleResolvePermission}
              />
              <ChatInput
                onSend={handleSendMessage}
                disabled={currentStatus === 'closed' || currentStatus === 'active'}
                placeholder={
                  currentStatus === 'closed'
                    ? 'Session ended. Open a new session.'
                    : currentStatus === 'active'
                    ? 'Waiting for response...'
                    : openTabs.length === 0
                    ? 'Click + to start a new session'
                    : undefined
                }
              />
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-gray-500">
              <div className="text-center">
                <p className="mb-4">No active session.</p>
                <button
                  onClick={handleNewSession}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-500 transition-colors"
                >
                  Start New Session
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Artifact panel (desktop) */}
        {isWide && <ArtifactPanel projectName={projectName} />}
      </div>

      {/* Artifact drawer (mobile) */}
      {!isWide && <ArtifactDrawer projectName={projectName} />}
    </div>
  );
}
