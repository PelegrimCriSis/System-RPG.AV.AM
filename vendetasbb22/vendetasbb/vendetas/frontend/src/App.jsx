import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import CampaignBuilder from './pages/CampaignBuilder.jsx';
import CampaignDetail from './pages/CampaignDetail.jsx';
import SkillTreeEditor from './pages/SkillTreeEditor.jsx';
import Characters from './pages/Characters.jsx';
import CharacterSheet from './pages/CharacterSheet.jsx';
import TemplateEditor from './pages/TemplateEditor.jsx';
import AIBuilder from './pages/AIBuilder.jsx';

function Protected({ children }) {
  const { user, loading, token } = useAuth();
  if (loading) return <FullScreenLoading />;
  if (!token || !user) return <Navigate to="/login" replace />;
  return children;
}

function FullScreenLoading() {
  return (
    <div style={{ height: '100vh', display: 'grid', placeItems: 'center', background: 'var(--ink-950)' }}>
      <span className="stamp">Abrindo o arquivo...</span>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Protected><Dashboard /></Protected>} />
        <Route path="/campanhas/nova" element={<Protected><CampaignBuilder /></Protected>} />
        <Route path="/campanhas/:campaignId" element={<Protected><CampaignDetail /></Protected>} />
        <Route path="/campanhas/:campaignId/skill-trees/:treeId" element={<Protected><SkillTreeEditor /></Protected>} />
        <Route path="/campanhas/:campaignId/fichas" element={<Protected><Characters /></Protected>} />
        <Route path="/fichas" element={<Protected><Characters /></Protected>} />
        <Route path="/fichas/modelos/novo" element={<Protected><TemplateEditor /></Protected>} />
        <Route path="/fichas/modelos/:templateId" element={<Protected><TemplateEditor /></Protected>} />
        <Route path="/fichas/:characterId" element={<Protected><CharacterSheet /></Protected>} />
        <Route path="/campanhas/:campaignId/construtor" element={<Protected><AIBuilder /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  );
}
