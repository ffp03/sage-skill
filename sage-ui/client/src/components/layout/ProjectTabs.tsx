import { useNavigate, useParams } from 'react-router-dom';

interface ProjectTabsProps {
  projects: Record<string, { path: string; addedAt: string }>;
}

export default function ProjectTabs({ projects }: ProjectTabsProps) {
  const navigate = useNavigate();
  const { name: activeName } = useParams();

  const projectNames = Object.keys(projects);

  return (
    <div className="flex items-center bg-gray-900 border-b border-gray-700 px-2">
      {/* Logo */}
      <span className="text-sm font-bold text-white px-3 py-2 mr-2">SAGE</span>

      {/* Project tabs */}
      <div className="flex items-center overflow-x-auto">
        {projectNames.map((name) => (
          <button
            key={name}
            onClick={() => navigate(`/project/${encodeURIComponent(name)}`)}
            className={`px-3 py-2 text-xs whitespace-nowrap transition-colors ${
              activeName === name
                ? 'text-white bg-gray-800 border-b-2 border-blue-500'
                : 'text-gray-400 hover:text-gray-200 hover:bg-gray-800/50'
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      {/* Add project */}
      <button
        onClick={() => navigate('/')}
        className="ml-auto px-3 py-2 text-xs text-gray-400 hover:text-gray-200 transition-colors"
      >
        + Project
      </button>
    </div>
  );
}
