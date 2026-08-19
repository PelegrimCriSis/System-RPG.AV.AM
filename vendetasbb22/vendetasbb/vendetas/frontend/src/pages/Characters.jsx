import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Modal from '../components/Modal.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client';

export default function Characters() {
  const { campaignId } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();
  const [characters, setCharacters] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  async function refresh() {
    try {
      const qs = campaignId ? `?campaign_id=${campaignId}` : '';
      const [charData, tplData] = await Promise.all([
        api.get(`/characters${qs}`, token),
        api.get(`/characters/templates${qs}`, token),
      ]);
      setCharacters(charData.characters);
      setTemplates(tplData.templates);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { refresh(); /* eslint-disable-next-line */ }, [campaignId]);

  const templateById = new Map(templates.map((t) => [t.id, t]));
  const editorLink = `/fichas/modelos/novo${campaignId ? `?campaign_id=${campaignId}` : ''}`;

  return (
    <Layout breadcrumb={campaignId ? <><Link to="/">Central</Link><span>/</span><Link to={`/campanhas/${campaignId}`}>Campanha</Link><span>/</span><span>Fichas</span></> : <><Link to="/">Central</Link><span>/</span><span>Fichas</span></>}>
      <div className="ops-section-head" style={{ marginBottom: 18 }}>
        <div>
          <p className="stamp">Fichas</p>
          <h1 className="section-title" style={{ fontSize: 24 }}>Personagens</h1>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link className="btn" to={editorLink}>Editor de modelos</Link>
          <button className="btn btn-solid" onClick={() => setShowCreate(true)}>+ Nova ficha</button>
        </div>
      </div>

      {error && <div className="error-banner" style={{ marginBottom: 16 }}>{error}</div>}
      {characters === null && (
        <div className="grid">{[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 96, borderRadius: 'var(--radius-md)' }} />)}</div>
      )}
      {characters && characters.length === 0 && (
        <div className="empty-state empty-state--rich">
          <div className="empty-state__mark stamp">Nenhuma ficha</div>
          <h3>Nenhum personagem registrado ainda.</h3>
          <p>Crie a ficha em branco ou, se já existir um modelo, comece com a estrutura pronta.</p>
          <button className="btn btn-solid" onClick={() => setShowCreate(true)}>+ Criar ficha</button>
        </div>
      )}
      {characters && characters.length > 0 && (
        <div className="grid">
          {characters.map((c) => {
            const tpl = c.template_id ? templateById.get(c.template_id) : null;
            return (
              <Link key={c.id} to={`/fichas/${c.id}`} className="char-card card card-interactive">
                <h3>{c.name}</h3>
                <p className="stamp">{tpl ? tpl.name : c.campaign_id ? 'Ficha livre — sem modelo' : 'Ficha avulsa'}</p>
              </Link>
            );
          })}
        </div>
      )}

      {showCreate && (
        <CreateCharacterModal
          token={token}
          campaignId={campaignId}
          templates={templates}
          onClose={() => setShowCreate(false)}
          onCreated={(c) => navigate(`/fichas/${c.id}`)}
        />
      )}

      <style>{`
        .char-card { display: block; text-decoration: none; color: inherit; padding: 18px; }
        .char-card h3 { margin: 0 0 8px; font-family: var(--font-display); font-size: 15px; }
      `}</style>
    </Layout>
  );
}

function CreateCharacterModal({ token, campaignId, templates, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await api.post('/characters', {
        name, campaign_id: campaignId || null, template_id: templateId || null, data: {},
      }, token);
      onCreated(data.character);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Nova ficha" onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label htmlFor="ch-name">Nome do personagem</label>
          <input id="ch-name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </div>
        <div>
          <label htmlFor="ch-template">Modelo</label>
          <select id="ch-template" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            <option value="">Ficha em branco (campos livres)</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        {error && <div className="error-banner">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-solid" disabled={busy}>{busy ? 'Criando...' : 'Criar ficha'}</button>
        </div>
      </form>
    </Modal>
  );
}
