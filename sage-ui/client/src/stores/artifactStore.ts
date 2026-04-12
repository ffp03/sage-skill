import { create } from 'zustand';

interface ArtifactViewState {
  // Currently displayed evidence in the panel
  activeEvidence: {
    file: string;
    lines: string;
    content?: string;
  } | null;
  setActiveEvidence: (evidence: { file: string; lines: string; content?: string } | null) => void;

  // Panel visibility
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  togglePanel: () => void;

  // Pinned artifact IDs
  pinnedIds: Set<string>;
  pinArtifact: (id: string) => void;
  unpinArtifact: (id: string) => void;
}

export const useArtifactStore = create<ArtifactViewState>((set) => ({
  activeEvidence: null,
  setActiveEvidence: (evidence) => set({ activeEvidence: evidence, panelOpen: true }),

  panelOpen: false,
  setPanelOpen: (open) => set({ panelOpen: open }),
  togglePanel: () => set((state) => ({ panelOpen: !state.panelOpen })),

  pinnedIds: new Set(),
  pinArtifact: (id) =>
    set((state) => {
      const next = new Set(state.pinnedIds);
      next.add(id);
      return { pinnedIds: next };
    }),
  unpinArtifact: (id) =>
    set((state) => {
      const next = new Set(state.pinnedIds);
      next.delete(id);
      return { pinnedIds: next };
    }),
}));
