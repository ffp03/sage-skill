import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

interface ProjectEntry {
  path: string;
  addedAt: string;
}

export default function HomePage() {
  const [projects, setProjects] = useState<Record<string, ProjectEntry>>({});
  const [newName, setNewName] = useState('');
  const [newPath, setNewPath] = useState('');
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    fetch('/api/projects')
      .then(res => res.json())
      .then(data => {
        setProjects(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const handleAdd = async () => {
    if (!newName.trim() || !newPath.trim()) return;
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName.trim(), path: newPath.trim() }),
    });
    if (res.ok) {
      setProjects({ ...projects, [newName.trim()]: { path: newPath.trim(), addedAt: new Date().toISOString() } });
      setNewName('');
      setNewPath('');
    }
  };

  const handleRemove = async (name: string) => {
    await fetch(`/api/projects/${encodeURIComponent(name)}`, { method: 'DELETE' });
    const next = { ...projects };
    delete next[name];
    setProjects(next);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen text-gray-400">
        Loading...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <h1 className="text-3xl font-bold text-white mb-2 text-center">SAGE UI</h1>
        <p className="text-gray-400 text-center mb-8">Success-driven Autonomous Generation Engine</p>

        {/* Project list */}
        <div className="space-y-2 mb-8">
          {Object.entries(projects).map(([name, info]) => (
            <div
              key={name}
              className="flex items-center justify-between bg-gray-800 rounded-lg px-4 py-3
                         hover:bg-gray-750 transition-colors cursor-pointer group"
              onClick={() => navigate(`/project/${encodeURIComponent(name)}`)}
            >
              <div>
                <div className="text-white font-medium">{name}</div>
                <div className="text-xs text-gray-400 font-mono">{info.path}</div>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleRemove(name);
                }}
                className="text-gray-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-all"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          ))}
          {Object.keys(projects).length === 0 && (
            <div className="text-center text-gray-500 py-4">
              No projects yet. Add one below.
            </div>
          )}
        </div>

        {/* Add project form */}
        <div className="bg-gray-800 rounded-lg p-4 space-y-3">
          <h2 className="text-sm font-semibold text-gray-200">Add Project</h2>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Project name (e.g., my-agent)"
            className="w-full bg-gray-700 text-gray-100 rounded px-3 py-2 text-sm
                       placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <input
            type="text"
            value={newPath}
            onChange={(e) => setNewPath(e.target.value)}
            placeholder="Project path (e.g., C:/Dev/my-agent)"
            className="w-full bg-gray-700 text-gray-100 rounded px-3 py-2 text-sm
                       placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            onClick={handleAdd}
            disabled={!newName.trim() || !newPath.trim()}
            className="w-full py-2 bg-blue-600 text-white rounded font-medium text-sm
                       hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            Add Project
          </button>
        </div>
      </div>
    </div>
  );
}
