interface SessionTabsProps {
  tabs: string[];
  activeTab: string | null;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onNewTab: () => void;
}

export default function SessionTabs({ tabs, activeTab, onSelectTab, onCloseTab, onNewTab }: SessionTabsProps) {
  return (
    <div className="flex items-center border-b border-gray-700 bg-gray-800 overflow-x-auto">
      {tabs.map((tabId) => (
        <div
          key={tabId}
          className={`flex items-center gap-1 px-3 py-2 text-xs cursor-pointer border-b-2 whitespace-nowrap
            ${activeTab === tabId
              ? 'border-blue-500 text-blue-400 bg-gray-750'
              : 'border-transparent text-gray-400 hover:text-gray-200 hover:bg-gray-700/50'
            }`}
          onClick={() => onSelectTab(tabId)}
        >
          <span>Session {tabId.slice(0, 8)}</span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onCloseTab(tabId);
            }}
            className="ml-1 text-gray-500 hover:text-gray-200 transition-colors"
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      ))}
      <button
        onClick={onNewTab}
        className="px-3 py-2 text-gray-400 hover:text-gray-200 hover:bg-gray-700/50 transition-colors"
        title="New session"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
        </svg>
      </button>
    </div>
  );
}
