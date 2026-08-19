import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Modal from '../components/Modal.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client';
import './campaign-detail.css';

const SYSTEM_LABEL = { proprio: 'Sistema próprio', d20: 'Baseado em d20', personalizado: 'Sistema personalizado', outro: 'Outro sistema' };
const TABS = ['Visão geral', 'Sistema & Mundo', 'Fichas & Árvores', 'Membros'];

export default function CampaignDetail() {
  const { campaignId } = useParams();
  const { token } = useAuth();
  const navigate = useNavigate();

  const [campaign, setCampaign] = useState(null);
  const [myRole, setMyRole] = useState(null);
  const [trees, setTrees] = useState([]);
  const [error, setError] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [showNewTree, setShowNewTree] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [tab, setTab] = useState(0);

  async function refresh() {
    try {
      const [campData, treeData] = await Promise.all([
        api.get(`/campaigns/${campaignId}`, token),
        api.get(`/skill-trees?campaign_id=${campaignId}`, token),
      ]);
      setCampaign(campData.campaign);
      setMyRole(campData.my_role);
      setTrees(treeData.skill_trees);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { refresh(); /* eslint-disable-next-line */ }, [campaignId]);

  const isMaster = myRole === 'mestre';

  if (error) {
    return (
      <Layout>
        <div className="error-banner">{error}</div>
      </Layout>
    );
  }
  if (!campaign) {
    return (
      <Layout>
        <div className="skeleton" style={{ height: 140, borderRadius: 'var(--radius-lg)', marginBottom: 24 }} />
        <div className="grid">
          {[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 90, borderRadius: 'var(--radius-md)' }} />)}
        </div>
      </Layout>
    );
  }

  const accent = campaign.theme_color || 'var(--brass-400)';
  const factionList = (campaign.world?.factions || '').split('\n').map((f) => f.trim()).filter(Boolean);

  return (
    <Layout breadcrumb={<><Link to="/">Central</Link><span>/</span><span>{campaign.name}</span></>}>
      <section className="dossier-hero card fade-in" style={{ '--accent': accent }}>
        {campaign.cover_image && <div className="dossier-hero__cover" style={{ backgroundImage: `url(${campaign.cover_image})` }} />}
        <div className="dossier-hero__body">
          <div className="dossier-hero__seal" aria-hidden="true">{campaign.icon || campaign.name?.[0]?.toUpperCase() || '?'}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className={`badge ${isMaster ? 'badge-accent' : ''}`}><span className="badge-dot" />{myRole}</div>
            <h1 className="section-title dossier-hero__title">{campaign.name}</h1>
            {campaign.subtitle && <p className="dossier-hero__subtitle">{campaign.subtitle}</p>}
            <p className="dossier-hero__desc">{campaign.description || 'Sem descrição.'}</p>
          </div>
          {isMaster && <button className="btn btn-ghost" onClick={() => setShowEdit(true)}>Editar campanha</button>}
        </div>
      </section>

      <nav className="dossier-tabs" aria-label="Seções da campanha">
        {TABS.map((label, i) => (
          <button key={label} className={i === tab ? 'is-active' : ''} onClick={() => setTab(i)}>{label}</button>
        ))}
      </nav>

      <div className="fade-in" key={tab}>
        {tab === 0 && (
          <OverviewTab
            isMaster={isMaster}
            trees={trees}
            campaignId={campaignId}
            memberCount={campaign.members.length}
          />
        )}

        {tab === 1 && (
          <SystemWorldTab campaign={campaign} factionList={factionList} isMaster={isMaster} />
        )}

        {tab === 2 && (
          <section>
            <div className="ops-section-head" style={{ marginBottom: 14 }}>
              <h2 className="section-title">Skill Trees / Mapas mentais</h2>
              {isMaster && <button className="btn btn-solid" onClick={() => setShowNewTree(true)}>+ Nova árvore</button>}
            </div>
            {trees.length === 0 ? (
              <div className="empty-state">
                Nenhuma Skill Tree criada ainda{isMaster ? ' — crie a primeira base da campanha.' : '.'}
              </div>
            ) : (
              <div className="grid" style={{ marginBottom: 32 }}>
                {trees.map((t) => (
                  <Link key={t.id} to={`/campanhas/${campaignId}/skill-trees/${t.id}`} className="tree-card card card-interactive">
                    <h3>{t.name}</h3>
                    <p>{t.description || 'Sem descrição.'}</p>
                  </Link>
                ))}
              </div>
            )}
            <div className="ops-section-head" style={{ marginBottom: 14 }}>
              <h2 className="section-title">Fichas</h2>
            </div>
            <Link className="btn" to={`/campanhas/${campaignId}/fichas`}>Abrir fichas da campanha →</Link>
          </section>
        )}

        {tab === 3 && (
          <section>
            <div className="ops-section-head" style={{ marginBottom: 14 }}>
              <h2 className="section-title">Membros</h2>
              {isMaster && <button className="btn btn-solid" onClick={() => setShowInvite(true)}>+ Convidar jogador</button>}
            </div>
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              {campaign.members.map((m) => (
                <div key={m.user_id} className="member-row">
                  <span className="member-row__name">
                    <span className="avatar" aria-hidden="true">{(m.display_name || m.username || '?').slice(0, 2).toUpperCase()}</span>
                    <span>{m.display_name} <span style={{ color: 'var(--parchment-300)' }}>@{m.username}</span></span>
                  </span>
                  <span className={`badge ${m.role === 'mestre' ? 'badge-accent' : ''}`}>{m.role}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {showInvite && (
        <InviteModal token={token} campaignId={campaignId} onClose={() => setShowInvite(false)} onDone={() => { setShowInvite(false); refresh(); }} />
      )}
      {showNewTree && (
        <NewTreeModal
          token={token}
          campaignId={campaignId}
          onClose={() => setShowNewTree(false)}
          onCreated={(tree) => navigate(`/campanhas/${campaignId}/skill-trees/${tree.id}`)}
        />
      )}
      {showEdit && (
        <EditCampaignModal token={token} campaign={campaign} onClose={() => setShowEdit(false)} onSaved={() => { setShowEdit(false); refresh(); }} />
      )}
    </Layout>
  );
}

function OverviewTab({ isMaster, trees, campaignId, memberCount }) {
  return (
    <section>
      <div className="grid" style={{ marginBottom: 32 }}>
        <StatTile label="Skill Trees" value={trees.length} />
        <StatTile label="Membros" value={memberCount} />
        <StatTile label="Capítulos" value="—" locked />
        <StatTile label="Sessões" value="—" locked />
      </div>

      <div className="ops-section-head" style={{ marginBottom: 14 }}>
        <h2 className="section-title">Estrutura da campanha</h2>
      </div>
      <p className="section-sub" style={{ textTransform: 'none', letterSpacing: 0, marginBottom: 16 }}>
        Capítulos, NPCs, locais, pistas, itens e a linha do tempo ganham seu próprio módulo na próxima fase.
        O que já está pronto para usar agora: fichas, Skill Trees e o Construtor de Sistemas com IA.
      </p>
      <div className="grid">
        <PlaceholderTile title="NPCs" icon="🎭" />
        <PlaceholderTile title="Locais" icon="🗺" />
        <PlaceholderTile title="Pistas" icon="🔎" />
        <PlaceholderTile title="Documentos" icon="🗂" />
        <PlaceholderTile title="Itens" icon="🗝" />
        <PlaceholderTile title="Linha do tempo" icon="⏳" />
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 32 }}>
        <Link className="btn" to={`/campanhas/${campaignId}/fichas`}>Fichas da campanha</Link>
        <Link className="btn" to={`/campanhas/${campaignId}/construtor`}>Construtor de Sistemas (IA)</Link>
      </div>
    </section>
  );
}

function StatTile({ label, value, locked }) {
  return (
    <div className={`card stat-tile${locked ? ' tile-locked' : ''}`}>
      <div className="stat-tile__value">{value}</div>
      <div className="stat-tile__label stamp">{label}</div>
    </div>
  );
}

function PlaceholderTile({ title, icon }) {
  return (
    <div className="card tile-locked module-tile" style={{ opacity: 0.6 }}>
      <span className="module-tile__icon" aria-hidden="true">{icon}</span>
      <span>
        <h3>{title}</h3>
        <p>Módulo dedicado chega na próxima fase.</p>
      </span>
    </div>
  );
}

function SystemWorldTab({ campaign, factionList, isMaster }) {
  const hasSystem = campaign.system?.name || campaign.system?.description;
  const hasWorld = campaign.world?.setting || campaign.world?.era || campaign.world?.location || campaign.world?.special_rules || factionList.length > 0;
  return (
    <section className="sw-tab">
      <div className="card sw-block">
        <h2 className="section-title" style={{ fontSize: 18 }}>Sistema</h2>
        <span className="badge badge-accent" style={{ marginBottom: 12 }}>{SYSTEM_LABEL[campaign.system?.type] || 'Sistema próprio'}</span>
        {hasSystem ? (
          <>
            {campaign.system?.name && <p className="sw-lead">{campaign.system.name}</p>}
            {campaign.system?.description && <p className="sw-body">{campaign.system.description}</p>}
          </>
        ) : (
          <p className="builder__muted">Nenhum detalhe registrado ainda.</p>
        )}
      </div>

      <div className="card sw-block">
        <h2 className="section-title" style={{ fontSize: 18 }}>Mundo</h2>
        {hasWorld ? (
          <>
            {campaign.world?.setting && <p className="sw-body">{campaign.world.setting}</p>}
            {(campaign.world?.era || campaign.world?.location || campaign.world?.universe) && (
              <p className="builder__muted">{[campaign.world?.era, campaign.world?.location, campaign.world?.universe].filter(Boolean).join(' · ')}</p>
            )}
            {campaign.world?.special_rules && (
              <>
                <h4 className="stamp" style={{ marginTop: 16 }}>Regras especiais</h4>
                <p className="sw-body">{campaign.world.special_rules}</p>
              </>
            )}
            {factionList.length > 0 && (
              <>
                <h4 className="stamp" style={{ marginTop: 16 }}>Facções</h4>
                <div className="builder__chips">{factionList.map((f) => <span key={f} className="badge">{f}</span>)}</div>
              </>
            )}
          </>
        ) : (
          <p className="builder__muted">Nenhum detalhe registrado ainda.</p>
        )}
      </div>

      {isMaster && (
        <div className="card sw-block sw-block--master">
          <h2 className="section-title" style={{ fontSize: 18 }}>Anotações do Mestre <span className="badge badge-danger" style={{ marginLeft: 8 }}>Privado</span></h2>
          <p className="sw-body">{campaign.master_notes || 'Nenhuma anotação ainda — edite a campanha para adicionar.'}</p>
        </div>
      )}
    </section>
  );
}

function InviteModal({ token, campaignId, onClose, onDone }) {
  const [identifier, setIdentifier] = useState('');
  const [role, setRole] = useState('jogador');
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await api.post(`/campaigns/${campaignId}/invite`, { identifier, role }, token);
      setStatus(res.status === 'adicionado_direto' ? 'Jogador adicionado à campanha.' : 'Convite pendente registrado — a pessoa ainda não tem conta.');
      setTimeout(onDone, 900);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Convidar jogador" onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label htmlFor="inv-id">Usuário ou e-mail</label>
          <input id="inv-id" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required autoFocus />
        </div>
        <div>
          <label htmlFor="inv-role">Papel</label>
          <select id="inv-role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="jogador">Jogador</option>
            <option value="convidado">Convidado (somente visualização)</option>
          </select>
        </div>
        {error && <div className="error-banner">{error}</div>}
        {status && <div className="info-banner">{status}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-solid" disabled={busy}>{busy ? 'Enviando...' : 'Convidar'}</button>
        </div>
      </form>
    </Modal>
  );
}

function NewTreeModal({ token, campaignId, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await api.post(`/skill-trees?campaign_id=${campaignId}`, { campaign_id: campaignId, name, description }, token);
      onCreated(data.skill_tree);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Nova Skill Tree" onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div>
          <label htmlFor="t-name">Nome</label>
          <input id="t-name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </div>
        <div>
          <label htmlFor="t-desc">Descrição</label>
          <textarea id="t-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        {error && <div className="error-banner">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-solid" disabled={busy}>{busy ? 'Criando...' : 'Criar árvore'}</button>
        </div>
      </form>
    </Modal>
  );
}

function EditCampaignModal({ token, campaign, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: campaign.name || '',
    subtitle: campaign.subtitle || '',
    description: campaign.description || '',
    cover_image: campaign.cover_image || '',
    icon: campaign.icon || '',
    theme_color: campaign.theme_color || '#c2a464',
    system: { type: campaign.system?.type || 'proprio', name: campaign.system?.name || '', description: campaign.system?.description || '' },
    world: {
      setting: campaign.world?.setting || '', era: campaign.world?.era || '', location: campaign.world?.location || '',
      universe: campaign.world?.universe || '', special_rules: campaign.world?.special_rules || '', factions: campaign.world?.factions || '',
    },
    master_notes: campaign.master_notes || '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function set(path, value) {
    setForm((f) => {
      const next = { ...f };
      if (path.includes('.')) {
        const [group, key] = path.split('.');
        next[group] = { ...next[group], [key]: value };
      } else {
        next[path] = value;
      }
      return next;
    });
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.patch(`/campaigns/${campaign.id}`, form, token);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Editar campanha" onClose={onClose}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '62vh', overflowY: 'auto', paddingRight: 4 }}>
        <div>
          <label htmlFor="e-name">Nome</label>
          <input id="e-name" value={form.name} onChange={(e) => set('name', e.target.value)} required autoFocus />
        </div>
        <div>
          <label htmlFor="e-subtitle">Subtítulo</label>
          <input id="e-subtitle" value={form.subtitle} onChange={(e) => set('subtitle', e.target.value)} maxLength={160} />
        </div>
        <div>
          <label htmlFor="e-desc">Descrição</label>
          <textarea id="e-desc" rows={3} value={form.description} onChange={(e) => set('description', e.target.value)} />
        </div>
        <div>
          <label htmlFor="e-cover">Capa (URL)</label>
          <input id="e-cover" value={form.cover_image} onChange={(e) => set('cover_image', e.target.value)} />
        </div>
        <div style={{ display: 'flex', gap: 14 }}>
          <div style={{ flex: 1 }}>
            <label htmlFor="e-icon">Ícone</label>
            <input id="e-icon" value={form.icon} onChange={(e) => set('icon', e.target.value)} maxLength={4} />
          </div>
          <div style={{ flex: 1 }}>
            <label htmlFor="e-color">Cor</label>
            <input id="e-color" type="color" value={form.theme_color} onChange={(e) => set('theme_color', e.target.value)} style={{ height: 42, padding: 4 }} />
          </div>
        </div>
        <hr className="divider-dashed" />
        <div>
          <label htmlFor="e-sys-type">Tipo de sistema</label>
          <select id="e-sys-type" value={form.system.type} onChange={(e) => set('system.type', e.target.value)}>
            <option value="proprio">Sistema próprio</option>
            <option value="d20">Baseado em d20</option>
            <option value="personalizado">Personalizado</option>
            <option value="outro">Outro sistema</option>
          </select>
        </div>
        <div>
          <label htmlFor="e-sys-name">Nome do sistema</label>
          <input id="e-sys-name" value={form.system.name} onChange={(e) => set('system.name', e.target.value)} />
        </div>
        <div>
          <label htmlFor="e-sys-desc">Como funciona</label>
          <textarea id="e-sys-desc" rows={3} value={form.system.description} onChange={(e) => set('system.description', e.target.value)} />
        </div>
        <hr className="divider-dashed" />
        <div>
          <label htmlFor="e-world-setting">Ambientação</label>
          <textarea id="e-world-setting" rows={3} value={form.world.setting} onChange={(e) => set('world.setting', e.target.value)} />
        </div>
        <div style={{ display: 'flex', gap: 14 }}>
          <div style={{ flex: 1 }}>
            <label htmlFor="e-world-era">Época</label>
            <input id="e-world-era" value={form.world.era} onChange={(e) => set('world.era', e.target.value)} />
          </div>
          <div style={{ flex: 1 }}>
            <label htmlFor="e-world-loc">Localização</label>
            <input id="e-world-loc" value={form.world.location} onChange={(e) => set('world.location', e.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor="e-world-rules">Regras especiais</label>
          <textarea id="e-world-rules" rows={2} value={form.world.special_rules} onChange={(e) => set('world.special_rules', e.target.value)} />
        </div>
        <div>
          <label htmlFor="e-world-factions">Facções (uma por linha)</label>
          <textarea id="e-world-factions" rows={2} value={form.world.factions} onChange={(e) => set('world.factions', e.target.value)} />
        </div>
        <hr className="divider-dashed" />
        <div>
          <label htmlFor="e-notes">Anotações do Mestre (privado)</label>
          <textarea id="e-notes" rows={3} value={form.master_notes} onChange={(e) => set('master_notes', e.target.value)} />
        </div>

        {error && <div className="error-banner">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" className="btn btn-solid" disabled={busy}>{busy ? 'Salvando...' : 'Salvar alterações'}</button>
        </div>
      </form>
    </Modal>
  );
}
