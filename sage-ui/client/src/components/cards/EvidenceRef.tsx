interface EvidenceRefProps {
  file: string;
  lines: string;
  onClick: () => void;
}

export default function EvidenceRef({ file, lines, onClick }: EvidenceRefProps) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300
                 text-sm underline decoration-dotted underline-offset-2
                 transition-colors"
    >
      <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
      </svg>
      {file}:{lines}
    </button>
  );
}
