import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client';
import './campaign-builder.css';

const THEME_SWATCHES = ['#c2a464', '#973d3d', '#6c8973', '#567891', '#8a6bb0', '#b8763a'];

const SYSTEM_TYPES = [
  { value: 'proprio', label: 'Sistema próprio da campanha', hint: 'Regras e mecânicas criadas por você para este caso.' },
  { value: 'd20', label: 'Baseado em d20', hint: 'Estrutura de atributos e testes familiar, adaptada por você.' },
  { value: 'personalizado', label: 'Sistema personalizado', hint: 'Descreva livremente como ele funciona.' },
  { value: 'outro', label: 'Outro sistema publicado', hint: 'Um sistema existente que o grupo já conhece.' },
];

const STEPS = ['Identidade', 'Sistema', 'Mundo', 'Mestre', 'Jogadores', 'Revisão'];

const emptyForm = () => ({
  name: '', subtitle: '', description: '', cover_image: '', icon: '', theme_color: THEME_SWATCHES[0],
  system: { type: 'proprio', name: '', description: '' },
  world: { setting: '', era: '', location: '', universe: '', special_rules: '', factions: '' },
  master_notes: '',
  invites: [],
});

export default function CampaignBuilder() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(emptyForm);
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

  const canAdvance = step !== 0 || form.name.trim().length > 0;

  function next() {
    if (!canAdvance) { setError('Dê um nome à campanha antes de continuar.'); return; }
    setError('');
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }
  function back() {
    setError('');
    setStep((s) => Math.max(s - 1, 0));
  }

  async function createCampaign() {
    setBusy(true);
    setError('');
    try {
      const payload = {
        name: form.name.trim(),
        subtitle: form.subtitle,
        description: form.description,
        cover_image: form.cover_image || null,
        icon: form.icon,
        theme_color: form.theme_color,
        system: form.system,
        world: form.world,
        master_notes: form.master_notes,
      };
      const data = await api.post('/campaigns', payload, token);
      const campaignId = data.campaign.id;

      // Convites são melhor-esforço: se um falhar (ex: já é membro), a
      // campanha já foi criada de verdade e o mestre pode convidar depois
      // pela própria página da campanha — nada aqui é fingido ou perdido.
      for (const inv of form.invites) {
        if (!inv.identifier.trim()) continue;
        try {
          await api.post(`/campaigns/${campaignId}/invite`, { identifier: inv.identifier.trim(), role: inv.role }, token);
        } catch (_) { /* segue para o próximo convite */ }
      }

      navigate(`/campanhas/${campaignId}`);
    } catch (err) {
      setError(err.message || 'Não foi possível criar a campanha.');
      setBusy(false);
    }
  }

  return (
    <Layout breadcrumb={<><Link to="/">Central</Link><span>/</span><span>Nova campanha</span></>}>
      <div className="builder">
        <header className="builder__head fade-in">
          <p className="stamp" style={{ marginBottom: 8 }}>Campaign Builder</p>
          <h1 className="section-title" style={{ fontSize: 26 }}>Abra um novo caso</h1>
          <p className="section-sub" style={{ textTransform: 'none', letterSpacing: 0 }}>
            Só o nome é obrigatório — tudo o mais pode ser ajustado depois, a qualquer momento, na página da campanha.
          </p>
        </header>

        <ol className="builder__stepper" aria-label="Etapas da criação de campanha">
          {STEPS.map((label, i) => (
            <li key={label} className={i === step ? 'is-active' : i < step ? 'is-done' : ''}>
              <button type="button" onClick={() => i <= step && setStep(i)} disabled={i > step}>
                <span className="builder__step-dot">{i < step ? '✓' : i + 1}</span>
                <span className="builder__step-label">{label}</span>
              </button>
            </li>
          ))}
        </ol>

        <div className="card builder__panel fade-in" key={step}>
          {step === 0 && <StepIdentity form={form} set={set} />}
          {step === 1 && <StepSystem form={form} set={set} />}
          {step === 2 && <StepWorld form={form} set={set} />}
          {step === 3 && <StepMaster form={form} set={set} />}
          {step === 4 && <StepPlayers form={form} setForm={setForm} />}
          {step === 5 && <StepReview form={form} />}

          {error && <div className="error-banner" style={{ marginTop: 18 }}>{error}</div>}

          <div className="builder__nav">
            <button type="button" className="btn btn-ghost" onClick={() => (step === 0 ? navigate('/') : back())}>
              {step === 0 ? 'Cancelar' : '← Voltar'}
            </button>
            {step < STEPS.length - 1 ? (
              <button type="button" className="btn btn-solid" onClick={next}>Continuar →</button>
            ) : (
              <button type="button" className="btn btn-solid" onClick={createCampaign} disabled={busy}>
                {busy ? 'Criando campanha...' : '✓ Criar campanha'}
              </button>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}

function Field({ label, hint, children }) {
  return (
    <div className="builder__field">
      <label>{label}</label>
      {children}
      {hint && <p className="builder__hint">{hint}</p>}
    </div>
  );
}

function StepIdentity({ form, set }) {
  return (
    <div className="builder__grid">
      <Field label="Nome da campanha">
        <input value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Ex.: A Vigília do Farol Cinza" autoFocus required />
      </Field>
      <Field label="Subtítulo" hint="Uma linha curta que aparece junto ao nome.">
        <input value={form.subtitle} onChange={(e) => set('subtitle', e.target.value)} placeholder="Ex.: Investigação em uma cidade portuária isolada" maxLength={160} />
      </Field>
      <Field label="Descrição">
        <textarea rows={4} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Do que se trata esta campanha?" />
      </Field>
      <Field label="Capa (URL da imagem)" hint="Opcional — cole o link de uma imagem já hospedada.">
        <input value={form.cover_image} onChange={(e) => set('cover_image', e.target.value)} placeholder="https://..." />
      </Field>
      <div className="builder__row">
        <Field label="Ícone / selo" hint="Um caractere ou emoji curto.">
          <input value={form.icon} onChange={(e) => set('icon', e.target.value)} placeholder="🕯" maxLength={4} />
        </Field>
        <Field label="Cor principal">
          <div className="builder__swatches">
            {THEME_SWATCHES.map((hex) => (
              <button
                type="button"
                key={hex}
                className={`builder__swatch${form.theme_color === hex ? ' is-selected' : ''}`}
                style={{ '--sw': hex }}
                onClick={() => set('theme_color', hex)}
                aria-label={`Cor ${hex}`}
              />
            ))}
            <input type="color" value={form.theme_color} onChange={(e) => set('theme_color', e.target.value)} className="builder__color-input" aria-label="Cor personalizada" />
          </div>
        </Field>
      </div>
    </div>
  );
}

function StepSystem({ form, set }) {
  return (
    <div className="builder__grid">
      <Field label="Tipo de sistema">
        <div className="builder__options">
          {SYSTEM_TYPES.map((opt) => (
            <button
              type="button"
              key={opt.value}
              className={`builder__option${form.system.type === opt.value ? ' is-selected' : ''}`}
              onClick={() => set('system.type', opt.value)}
            >
              <strong>{opt.label}</strong>
              <span>{opt.hint}</span>
            </button>
          ))}
        </div>
      </Field>
      <Field label="Nome do sistema" hint="Como o grupo vai chamar essas regras.">
        <input value={form.system.name} onChange={(e) => set('system.name', e.target.value)} placeholder="Ex.: Protocolo Cinza" />
      </Field>
      <Field label="Como funciona" hint="Testes, dados, recursos principais — pode detalhar depois.">
        <textarea rows={4} value={form.system.description} onChange={(e) => set('system.description', e.target.value)} placeholder="Descreva a mecânica central do sistema..." />
      </Field>
    </div>
  );
}

function StepWorld({ form, set }) {
  return (
    <div className="builder__grid">
      <Field label="Ambientação" hint="O tom e o cenário geral do mundo.">
        <textarea rows={3} value={form.world.setting} onChange={(e) => set('world.setting', e.target.value)} />
      </Field>
      <div className="builder__row">
        <Field label="Época"><input value={form.world.era} onChange={(e) => set('world.era', e.target.value)} placeholder="Ex.: 1920s" /></Field>
        <Field label="Localização"><input value={form.world.location} onChange={(e) => set('world.location', e.target.value)} placeholder="Ex.: costa do Atlântico Norte" /></Field>
      </div>
      <Field label="Universo" hint="Original, adaptado, alternativo...">
        <input value={form.world.universe} onChange={(e) => set('world.universe', e.target.value)} />
      </Field>
      <Field label="Regras especiais / elementos sobrenaturais">
        <textarea rows={3} value={form.world.special_rules} onChange={(e) => set('world.special_rules', e.target.value)} />
      </Field>
      <Field label="Facções" hint="Uma por linha.">
        <textarea rows={3} value={form.world.factions} onChange={(e) => set('world.factions', e.target.value)} placeholder={'A Ordem do Farol\nSindicato do Cais'} />
      </Field>
    </div>
  );
}

function StepMaster({ form, set }) {
  return (
    <div className="builder__grid">
      <div className="info-banner" style={{ marginBottom: 4 }}>
        Este campo é privado: só você, como Mestre, verá essas anotações — nunca os jogadores.
      </div>
      <Field label="Anotações do Mestre" hint="Reviravoltas, segredos, notas de bastidor.">
        <textarea rows={6} value={form.master_notes} onChange={(e) => set('master_notes', e.target.value)} />
      </Field>
    </div>
  );
}

function StepPlayers({ form, setForm }) {
  function updateInvite(i, key, value) {
    setForm((f) => {
      const invites = f.invites.map((inv, idx) => (idx === i ? { ...inv, [key]: value } : inv));
      return { ...f, invites };
    });
  }
  function addInvite() {
    setForm((f) => ({ ...f, invites: [...f.invites, { identifier: '', role: 'jogador' }] }));
  }
  function removeInvite(i) {
    setForm((f) => ({ ...f, invites: f.invites.filter((_, idx) => idx !== i) }));
  }

  return (
    <div className="builder__grid">
      <p className="builder__hint" style={{ marginTop: -4 }}>
        Opcional — você pode convidar jogadores agora ou depois, pela página da campanha. Convites são enviados assim que a campanha for criada.
      </p>
      {form.invites.length === 0 && (
        <div className="empty-state">Nenhum convite adicionado ainda.</div>
      )}
      {form.invites.map((inv, i) => (
        <div className="builder__invite-row" key={i}>
          <input
            value={inv.identifier}
            onChange={(e) => updateInvite(i, 'identifier', e.target.value)}
            placeholder="Usuário ou e-mail"
          />
          <select value={inv.role} onChange={(e) => updateInvite(i, 'role', e.target.value)}>
            <option value="jogador">Jogador</option>
            <option value="convidado">Convidado</option>
          </select>
          <button type="button" className="btn btn-ghost" onClick={() => removeInvite(i)} aria-label="Remover">✕</button>
        </div>
      ))}
      <button type="button" className="btn" onClick={addInvite}>+ Adicionar jogador</button>
    </div>
  );
}

function StepReview({ form }) {
  const factionList = form.world.factions.split('\n').map((f) => f.trim()).filter(Boolean);
  return (
    <div className="builder__review">
      <div className="builder__review-block">
        <h4 className="stamp">Identidade</h4>
        <p><strong style={{ color: form.theme_color }}>{form.icon || '●'} {form.name || '(sem nome)'}</strong></p>
        {form.subtitle && <p className="builder__muted">{form.subtitle}</p>}
        {form.description && <p>{form.description}</p>}
      </div>
      <div className="builder__review-block">
        <h4 className="stamp">Sistema</h4>
        <p>{SYSTEM_TYPES.find((s) => s.value === form.system.type)?.label}{form.system.name ? ` — ${form.system.name}` : ''}</p>
        {form.system.description && <p className="builder__muted">{form.system.description}</p>}
      </div>
      <div className="builder__review-block">
        <h4 className="stamp">Mundo</h4>
        {form.world.setting ? <p>{form.world.setting}</p> : <p className="builder__muted">Sem ambientação registrada ainda.</p>}
        {(form.world.era || form.world.location) && (
          <p className="builder__muted">{[form.world.era, form.world.location].filter(Boolean).join(' · ')}</p>
        )}
        {factionList.length > 0 && (
          <div className="builder__chips">
            {factionList.map((f) => <span key={f} className="badge">{f}</span>)}
          </div>
        )}
      </div>
      <div className="builder__review-block">
        <h4 className="stamp">Jogadores convidados</h4>
        {form.invites.filter((i) => i.identifier.trim()).length === 0
          ? <p className="builder__muted">Nenhum, por enquanto.</p>
          : <ul className="builder__invite-list">{form.invites.filter((i) => i.identifier.trim()).map((i, idx) => <li key={idx}>{i.identifier} <span className="builder__muted">— {i.role}</span></li>)}</ul>}
      </div>
      <div className="builder__review-block builder__review-block--note">
        <h4 className="stamp">Próximos passos</h4>
        <p className="builder__muted">
          Capítulos, sessões, NPCs, locais, pistas e itens ganham um módulo dedicado na próxima fase da plataforma —
          a estrutura da campanha (Skill Trees, fichas e membros) já fica disponível assim que você criar.
        </p>
      </div>
    </div>
  );
}
