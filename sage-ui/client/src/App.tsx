import { BrowserRouter, Routes, Route } from 'react-router-dom';

function HomePage() {
  return (
    <div className="flex items-center justify-center min-h-screen">
      <div className="text-center">
        <h1 className="text-4xl font-bold text-white mb-4">SAGE UI</h1>
        <p className="text-gray-400">Success-driven Autonomous Generation Engine</p>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/project/:name" element={<div>Project View (Step 5)</div>} />
      </Routes>
    </BrowserRouter>
  );
}
