// --- Protocol types ---

export interface SageRef {
  file: string;
  lines: string;
  originalText?: string;
}

export interface DecisionOption {
  key: string;
  label: string;
  description: string;
  refs: SageRef[];
}

export interface SageDecision {
  context: string;
  options: DecisionOption[];
}

export interface SageTestSummary {
  tag: string;
  content: string;
}

export interface PermissionRequest {
  requestId: string;
  toolName: string;
  toolInput: Record<string, unknown>;
}

export interface SageCard {
  type: 'decision' | 'test-summary' | 'permission';
  data: SageDecision | SageTestSummary | PermissionRequest;
}

// --- Artifact types ---

export interface Artifact {
  id: string;
  toolUseId: string;
  timestamp: string;
  tool: string;
  input: Record<string, unknown>;
  result: string | null;
  classification: string | null;
  visible: boolean;
  card: string | null;
}

// --- Event types (from server WebSocket) ---

export interface SageEnrichment {
  artifacts?: Artifact[];
  cards?: SageCard[];
  refs?: SageRef[];
  cleanText?: string;
}

export interface StreamEvent {
  type: string;
  subtype?: string;
  sessionId?: string;
  message?: {
    content: ContentBlock[];
    [key: string]: unknown;
  };
  _sage?: SageEnrichment;
  content?: string;
  exitCode?: number;
  [key: string]: unknown;
}

export interface ContentBlock {
  type: string;
  text?: string;
  name?: string;
  input?: Record<string, unknown>;
  id?: string;
  content?: string;
  tool_use_id?: string;
  output?: string;
}

// --- Message types (UI display) ---

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  cards?: SageCard[];
  refs?: SageRef[];
  artifacts?: Artifact[];
}

// --- Project/Session types ---

export interface Project {
  name: string;
  path: string;
  addedAt: string;
}

export interface SessionMeta {
  id: string;
  claudeSessionId: string | null;
  createdAt: string;
  lastActivity: string;
  status?: string;
}

export interface SessionState {
  openTabs: string[];
  activeTab: string | null;
  sessions: SessionMeta[];
}
