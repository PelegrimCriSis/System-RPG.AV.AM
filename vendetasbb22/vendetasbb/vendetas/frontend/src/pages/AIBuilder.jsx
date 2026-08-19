import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client';

export default function AIBuilder() {
  const { campaignId } = useParams();
  const { token } = useAuth();
  const [tab, setTab] = useState('criar'); // criar | modulos | conversar
  const [modules, setModules] = useState([]);

  async function refreshModules() {
    try {
      const data = await api.get(`/ai/modules?campaign_id=${campaignId}`, token);
      setModules(data.modules);
    } catch (_) { /* silencioso */ }
  }
  useEffect(() => { refreshModules(); /* eslint-disable-next-line */ }, [campaignId]);

  return (
    <Layout breadcrumb={<><Link to="/">Central</Link><span>/</span><Link to={`/campanhas/${campaignId}`}>Campanha</Link><span>/</span><span>Construtor</span></>}>
      <div style={{ marginBottom: 22 }}>
        <p className="stamp">Construtor de Sistemas</p>
        <h1 className="section-title" style={{ fontSize: 24 }}>O que você deseja criar?</h1>
        <p style={{ color: 'var(--parchment-300)', maxWidth: 620, fontSize: 14, lineHeight: 1.6 }}>
          Descreva em linguagem natural. A IA propõe um plano — nada é aplicado à campanha até você revisar e aprovar.
        </p>
      </div>

      <div className="tabs" style={{ marginBottom: 24 }}>
        <TabBtn active={tab === 'criar'} onClick={() => setTab('criar')}>Criar</TabBtn>
        <TabBtn active={tab === 'modulos'} onClick={() => setTab('modulos')}>Meus sistemas</TabBtn>
        <TabBtn active={tab === 'conversar'} onClick={() => setTab('conversar')}>Conversar com a IA</TabBtn>
      </div>

      {tab === 'criar' && <CreateTab campaignId={campaignId} token={token} onPublished={refreshModules} />}
      {tab === 'modulos' && <ModulesTab modules={modules} campaignId={campaignId} token={token} onChanged={refreshModules} />}
      {tab === 'conversar' && <ChatTab campaignId={campaignId} token={token} />}

      <style>{`
        .tabs { display: flex; gap: 6px; border-bottom: 1px solid var(--line-800); }
        .tab-btn {
          background: none; border: none; padding: 10px 4px; margin-right: 18px;
          font-family: var(--font-mono); font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em;
          color: var(--parchment-300); cursor: pointer; border-bottom: 2px solid transparent;
        }
        .tab-btn.active { color: var(--brass-400); border-color: var(--brass-400); }
      `}</style>
    </Layout>
  );
}

function TabBtn({ active, onClick, children }) {
  return <button className={`tab-btn ${active ? 'active' : ''}`} onClick={onClick}>{children}</button>;
}

const PRESETS = [
  { label: 'Nova ficha', hint: 'Crie uma ficha de personagem inspirada em Ordem Paranormal, com NEX, PV, PE, SAN, atributos e perícias.' },
  { label: 'Nova Skill Tree', hint: 'Crie a base de uma árvore de Rituais com os ramos Elemento e Círculos, protegida.' },
  { label: 'Ficha simples', hint: 'Crie uma ficha simples com Nome, Vida, Mana, Força, Defesa e Inventário.' },
  { label: 'Personalizado', hint: '' },
];

function CreateTab({ campaignId, token, onPublished }) {
  const [prompt, setPrompt] = useState('');
  const [spec, setSpec] = useState(null);
  const [moduleId, setModuleId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmMsg, setConfirmMsg] = useState(null);

  async function generate(text) {
    setBusy(true);
    setError('');
    setSpec(null);
    try {
      const data = await api.post('/ai/generate', { campaign_id: campaignId, prompt: text }, token);
      setSpec(data.spec);
      setModuleId(data.module.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function refine(text) {
    setBusy(true);
    setError('');
    try {
      const data = await api.post(`/ai/modules/${moduleId}/refine`, { prompt: text }, token);
      setSpec(data.spec);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function publish() {
    setError('');
    try {
      await api.post(`/ai/modules/${moduleId}/publish`, { confirm: false }, token);
    } catch (err) {
      if (err.payload?.confirmation_required) {
        setConfirmMsg(err.payload.message);
      } else {
        setError(err.message);
      }
    }
  }

  async function confirmPublish() {
    setBusy(true);
    try {
      await api.post(`/ai/modules/${moduleId}/publish`, { confirm: true }, token);
      setConfirmMsg(null);
      setSpec(null);
      setModuleId(null);
      setPrompt('');
      onPublished();
    } catch (err) {
      setConfirmMsg(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {!spec && (
        <>
          <div className="preset-row">
            {PRESETS.map((p) => (
              <button key={p.label} className="btn" onClick={() => { setPrompt(p.hint); }}>{p.label}</button>
            ))}
          </div>
          <div className="card" style={{ padding: 20, marginTop: 16 }}>
            <label htmlFor="ai-prompt">Digite sua ideia</label>
            <textarea id="ai-prompt" rows={5} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Ex: Crie um sistema de fichas personalizadas onde o jogador escolhe atributos e o Mestre pode bloquear campos..." />
            {error && <div className="error-banner" style={{ marginTop: 12 }}>{error}</div>}
            <button className="btn btn-solid" style={{ marginTop: 14 }} onClick={() => generate(prompt)} disabled={busy || !prompt.trim()}>
              {busy ? 'Planejando...' : 'Criar'}
            </button>
          </div>
        </>
      )}

      {spec && (
        <div className="card" style={{ padding: 22 }}>
          <p className="stamp" style={{ marginBottom: 6 }}>Rascunho &middot; {spec.module_type}</p>
          <h3 style={{ margin: '0 0 8px', fontFamily: 'var(--font-display)', fontSize: 18 }}>{spec.name}</h3>
          <p style={{ color: 'var(--parchment-300)', fontSize: 14, marginBottom: 16 }}>{spec.summary}</p>

          {spec.checklist?.length > 0 && (
            <ul className="checklist">
              {spec.checklist.map((item, i) => <li key={i}>✓ {item}</li>)}
            </ul>
          )}

          {spec.fields?.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <p className="stamp" style={{ marginBottom: 8 }}>Campos propostos</p>
              <div className="field-preview">
                {spec.fields.map((f) => (
                  <div key={f.id} className="field-chip">{f.label} <span>({f.kind})</span></div>
                ))}
              </div>
            </div>
          )}

          {spec.skill_tree_seed?.nodes?.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <p className="stamp" style={{ marginBottom: 8 }}>Estrutura da árvore</p>
              <div className="field-preview">
                {spec.skill_tree_seed.nodes.map((n) => (
                  <div key={n.temp_id} className="field-chip">{n.title}{n.is_protected ? ' 🔒' : ''}</div>
                ))}
              </div>
            </div>
          )}

          {spec.needs_confirmation_note && <div className="error-banner" style={{ marginTop: 14 }}>{spec.needs_confirmation_note}</div>}
          {error && <div className="error-banner" style={{ marginTop: 14 }}>{error}</div>}

          <div style={{ display: 'flex', gap: 10, marginTop: 20, flexWrap: 'wrap' }}>
            <button className="btn btn-solid" onClick={publish} disabled={busy}>Aprovar e criar sistema</button>
            <button className="btn btn-ghost" onClick={() => { setSpec(null); setModuleId(null); }}>Descartar</button>
          </div>

          <RefineBox onRefine={refine} busy={busy} />
        </div>
      )}

      {confirmMsg && (
        <div className="modal-backdrop">
          <div className="modal-box card">
            <h3>Confirmação necessária</h3>
            <p style={{ fontSize: 14, color: 'var(--parchment-300)' }}>{confirmMsg}</p>
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setConfirmMsg(null)}>Cancelar</button>
              <button className="btn btn-solid" onClick={confirmPublish} disabled={busy}>Confirmar</button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        .preset-row { display: flex; gap: 8px; flex-wrap: wrap; }
        .checklist { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 6px; font-size: 13.5px; color: var(--parchment-100); }
        .field-preview { display: flex; flex-wrap: wrap; gap: 8px; }
        .field-chip { background: var(--ink-950); border: 1px solid var(--line-800); border-radius: 4px; padding: 6px 10px; font-size: 12.5px; font-family: var(--font-mono); }
        .field-chip span { color: var(--parchment-300); }
      `}</style>
    </div>
  );
}

function RefineBox({ onRefine, busy }) {
  const [text, setText] = useState('');
  return (
    <div style={{ marginTop: 22, paddingTop: 18, borderTop: '1px dashed var(--line-800)' }}>
      <label htmlFor="refine">Pedir um ajuste antes de aprovar</label>
      <div style={{ display: 'flex', gap: 8 }}>
        <input id="refine" value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex: adicione um campo de Inventário" />
        <button className="btn" disabled={busy || !text.trim()} onClick={() => { onRefine(text); setText(''); }}>Ajustar</button>
      </div>
    </div>
  );
}

function ModulesTab({ modules, campaignId, token, onChanged }) {
  if (modules.length === 0) {
    return <div className="empty-state">Nenhum sistema criado ainda nesta campanha.</div>;
  }
  return (
    <div className="grid">
      {modules.map((m) => (
        <div key={m.id} className="card" style={{ padding: 16 }}>
          <p className="stamp" style={{ marginBottom: 6 }}>{m.module_type} &middot; {m.status}</p>
          <h3 style={{ margin: '0 0 8px', fontFamily: 'var(--font-display)', fontSize: 15 }}>{m.name}</h3>
          <p style={{ fontSize: 13, color: 'var(--parchment-300)' }}>{m.description}</p>
        </div>
      ))}
    </div>
  );
}

function ChatTab({ campaignId, token }) {
  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function send() {
    if (!text.trim()) return;
    const userMsg = { role: 'user', content: text };
    setMessages((prev) => [...prev, userMsg]);
    setText('');
    setBusy(true);
    setError('');
    try {
      const data = await api.post('/ai/chat', { campaign_id: campaignId, conversation_id: conversationId, message: userMsg.content }, token);
      setConversationId(data.conversation_id);
      setMessages((prev) => [...prev, { role: 'assistant', content: data.reply }]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 680 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 420, overflowY: 'auto' }}>
        {messages.length === 0 && <p style={{ color: 'var(--parchment-300)', fontSize: 13.5 }}>Converse com a IA sobre lore, NPCs, ideias de sessão. Para criar sistemas de verdade, use a aba "Criar".</p>}
        {messages.map((m, i) => (
          <div key={i} className={`chat-msg ${m.role}`}>
            <span className="stamp">{m.role === 'user' ? 'Você' : 'IA'}</span>
            <p>{m.content}</p>
          </div>
        ))}
      </div>
      {error && <div className="error-banner">{error}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Escreva sua mensagem..." onKeyDown={(e) => e.key === 'Enter' && send()} />
        <button className="btn btn-solid" onClick={send} disabled={busy}>Enviar</button>
      </div>
      <style>{`
        .chat-msg { padding: 10px 12px; border-radius: 6px; background: var(--ink-950); border: 1px solid var(--line-800); }
        .chat-msg.user { border-color: var(--brass-500); }
        .chat-msg p { margin: 6px 0 0; font-size: 13.5px; line-height: 1.5; white-space: pre-wrap; }
      `}</style>
    </div>
  );
}
