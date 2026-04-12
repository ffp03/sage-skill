import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { useState, useEffect } from 'react';
import HomePage from './pages/HomePage';
import ProjectPage from './pages/ProjectPage';
import ProjectTabs from './components/layout/ProjectTabs';

export default function App() {
  const [projects, setProjects] = useState<Record<string, { path: string; addedAt: string }>>({});

  useEffect(() => {
    fetch('/api/projects')
      .then(res => res.json())
      .then(setProjects)
      .catch(() => {});
  }, []);

  return (
    <BrowserRouter>
      <div className="h-screen flex flex-col bg-gray-900 text-gray-100">
        {/* Project tabs - shown on all pages */}
        <ProjectTabs projects={projects} />

        {/* Routes */}
        <div className="flex-1 overflow-hidden">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/project/:name" element={<ProjectPage />} />
          </Routes>
        </div>
      </div>
    </BrowserRouter>
  );
}
