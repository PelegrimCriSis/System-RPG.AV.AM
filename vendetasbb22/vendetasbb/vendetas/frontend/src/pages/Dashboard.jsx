import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client';

// Paleta de acento derivada deterministicamente do id da campanha — cada
// dossiê ganha uma "cor de lacre" própria sem precisar de campo novo no
// banco nem de dado inventado.
const ACCENTS = [
  { name: 'brass', hex: '#c2a464' },
  { name: 'blood', hex: '#973d3d' },
  { name: 'verdigris', hex: '#6c8973' },
  { name: 'azure', hex: '#567891' },
];
function accentFor(id) {
  let h = 0;
  for (let i = 0; i < (id || '').length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return ACCENTS[h % ACCENTS.length];
}

const ROLE_LABEL = { mestre: 'Mestre', jogador: 'Jogador', convidado: 'Convidado' };

export default function Dashboard() {
  const { token, user } = useAuth();
  const navigate = useNavigate();
  const [campaigns, setCampaigns] = useState(null);
  const [error, setError] = useState('');

  async function refresh() {
    try {
      const data = await api.get('/campaigns', token);
      setCampaigns(data.campaigns);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { refresh(); /* eslint-disable-next-line */ }, []);

  const masterOf = (campaigns || []).filter((c) => c.my_role === 'mestre').length;

  return (
    <Layout>
      <section className="ops-hero fade-in">
        <p className="stamp" style={{ marginBottom: 8 }}>vendetasbb &middot; central de operações</p>
        <h1 className="section-title" style={{ fontSize: 28, marginBottom: 8 }}>
          Bem-vindo de volta, {user?.display_name || 'agente'}.
        </h1>
        <p className="section-sub" style={{ textTransform: 'none', letterSpacing: 0, marginBottom: 0 }}>
          {campaigns === null
            ? 'Abrindo seus arquivos...'
            : campaigns.length === 0
              ? 'Nenhum caso aberto ainda. Comece criando sua primeira campanha.'
              : `${campaigns.length} campanha${campaigns.length === 1 ? '' : 's'} sob sua vigilância${masterOf ? ` — mestre em ${masterOf}` : ''}.`}
        </p>
      </section>

      <section style={{ marginBottom: 40 }}>
        <div className="ops-section-head">
          <h2 className="section-title">Campanhas</h2>
          <button className="btn btn-solid" onClick={() => navigate('/campanhas/nova')}>+ Nova campanha</button>
        </div>

        {error && <div className="error-banner" style={{ marginBottom: 16 }}>{error}</div>}

        {campaigns === null && (
          <div className="grid">
            {[0, 1, 2].map((i) => <div key={i} className="skeleton" style={{ height: 132, borderRadius: 'var(--radius-md)' }} />)}
          </div>
        )}

        {campaigns && campaigns.length === 0 && (
          <div className="empty-state empty-state--rich">
            <div className="empty-state__mark stamp">Dossiê vazio</div>
            <h3>Seu próximo mundo ainda não foi criado.</h3>
            <p>Toda investigação começa com um caso. Monte a identidade da campanha, convide seu grupo e comece a registrar pistas.</p>
            <button className="btn btn-solid" onClick={() => navigate('/campanhas/nova')}>+ Criar campanha</button>
          </div>
        )}

        {campaigns && campaigns.length > 0 && (
          <div className="grid">
            {campaigns.map((c) => {
              const accent = c.theme_color || accentFor(c.id).hex;
              return (
                <Link to={`/campanhas/${c.id}`} key={c.id} className="campaign-card card card-interactive" style={{ '--accent': accent }}>
                  <div className="campaign-card__seal" aria-hidden="true">{c.icon || c.name?.[0]?.toUpperCase() || '?'}</div>
                  <div className={`badge ${c.my_role === 'mestre' ? 'badge-accent' : ''}`}>
                    <span className="badge-dot" />{ROLE_LABEL[c.my_role] || c.my_role}
                  </div>
                  <h3>{c.name}</h3>
                  {c.subtitle && <p className="campaign-card__subtitle">{c.subtitle}</p>}
                  <p>{c.description || 'Sem descrição registrada.'}</p>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section style={{ marginBottom: 8 }}>
        <div className="ops-section-head">
          <h2 className="section-title">Ações rápidas</h2>
        </div>
        <div className="grid">
          <ModuleTile title="Nova campanha" desc="Comece um novo caso do zero." onClick={() => navigate('/campanhas/nova')} icon="+" />
          <ModuleTile title="Fichas" desc="Suas fichas de personagem, entre campanhas." onClick={() => navigate('/fichas')} icon="📇" />
          <ModuleTile title="Skill Trees" desc="Abra uma campanha para editar seus mapas de progressão." disabled icon="🌳" />
          <ModuleTile title="Documentos" desc="Arquivos confidenciais da campanha." disabled icon="🗂" />
          <ModuleTile title="Mecânicas" desc="Sistemas personalizados por campanha." disabled icon="⚙" />
          <ModuleTile title="Construtor de sistemas (IA)" desc="Descreva uma ficha ou árvore e receba uma prévia editável." disabled icon="✦" />
        </div>
      </section>

      <style>{`
        .ops-hero { margin-bottom: 40px; padding-bottom: 28px; border-bottom: 1px solid var(--line-800); }
        .ops-section-head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 14px; gap: 12px; flex-wrap: wrap; }

        .campaign-card {
          display: block; text-decoration: none; color: inherit;
          padding: 18px 18px 20px; position: relative; overflow: hidden;
          border-top: 2px solid var(--accent, var(--brass-500));
        }
        .campaign-card__seal {
          position: absolute; top: 14px; right: 14px;
          width: 30px; height: 30px; border-radius: 50%;
          display: grid; place-items: center;
          font-family: var(--font-display); font-size: 13px;
          color: var(--accent, var(--brass-400));
          border: 1px solid var(--accent, var(--brass-500));
          opacity: 0.6;
        }
        .campaign-card .badge { margin-bottom: 12px; }
        .campaign-card h3 { margin: 0 0 4px; font-family: var(--font-display); font-size: 16px; padding-right: 34px; }
        .campaign-card__subtitle { margin: 0 0 8px; font-size: 11px; font-family: var(--font-mono); text-transform: uppercase; letter-spacing: 0.08em; color: var(--accent, var(--brass-400)); }
        .campaign-card p {
          margin: 0; font-size: 13px; color: var(--parchment-300); line-height: 1.5;
          display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
        }

        .empty-state__mark { opacity: 0.7; }
        .module-tile {
          text-align: left; padding: 18px; display: flex; gap: 12px; align-items: flex-start;
          border: 1px solid var(--line-800); background: var(--panel-900); color: inherit;
          border-radius: var(--radius-md);
        }
        .module-tile__icon {
          font-size: 16px; width: 30px; height: 30px; flex: none; display: grid; place-items: center;
          border-radius: var(--radius-sm); background: var(--panel-800); color: var(--brass-400);
        }
        .module-tile h3 { margin: 0 0 4px; font-family: var(--font-display); font-size: 14.5px; font-weight: 400; }
        .module-tile p { margin: 0; font-size: 12px; color: var(--parchment-300); line-height: 1.5; }
      `}</style>
    </Layout>
  );
}

function ModuleTile({ title, desc, onClick, disabled, icon }) {
  return (
    <button
      className={`module-tile card card-interactive${disabled ? ' tile-locked' : ''}`}
      onClick={onClick}
      disabled={disabled}
      style={{ cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.55 : 1 }}
    >
      <span className="module-tile__icon" aria-hidden="true">{icon}</span>
      <span>
        <h3>{title}</h3>
        <p>{desc}</p>
      </span>
    </button>
  );
}
