import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client';
import SheetField from '../sheet/SheetField.jsx';
import { FIELD_TYPES, fieldMeta, defaultValueFor, makeFieldId, slugKey } from '../sheet/fieldTypes.js';
import '../sheet/sheet-field.css';
import './template-editor.css';

export default function TemplateEditor() {
  const { templateId } = useParams();
  const [params] = useSearchParams();
  const campaignId = params.get('campaign_id') || null;
  const { token } = useAuth();
  const navigate = useNavigate();
  const isNew = !templateId;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(!isNew);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);

  useEffect(() => {
    if (isNew) return;
    (async () => {
      try {
        const data = await api.get(`/characters/templates/${templateId}`, token);
        setName(data.template.name);
        setDescription(data.template.description || '');
        setFields(data.template.schema_json?.fields || []);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line
  }, [templateId]);

  function addField(type) {
    const id = makeFieldId();
    const label = fieldMeta(type).label;
    const field = { id, type, label, key: slugKey(label, id) };
    if (type === 'select') field.options = ['Opção A', 'Opção B'];
    if (type === 'bar') { field.max = 10; }
    setFields((f) => [...f, field]);
  }
  function updateField(id, patch) {
    setFields((f) => f.map((fl) => (fl.id === id ? { ...fl, ...patch } : fl)));
  }
  function removeField(id) {
    setFields((f) => f.filter((fl) => fl.id !== id));
  }
  function reorder(from, to) {
    setFields((f) => {
      const next = [...f];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }
  function move(index, dir) {
    const to = index + dir;
    if (to < 0 || to >= fields.length) return;
    reorder(index, to);
  }

  const previewValues = useMemo(() => {
    const vals = {};
    fields.forEach((f) => { vals[f.key] = defaultValueFor(f); });
    return vals;
  }, [fields]);

  async function save() {
    if (!name.trim()) { setError('Dê um nome ao modelo.'); return; }
    setBusy(true);
    setError('');
    try {
      const payload = { name: name.trim(), description, schema_json: { fields }, campaign_id: campaignId };
      if (isNew) {
        const data = await api.post('/characters/templates', payload, token);
        navigate(campaignId ? `/campanhas/${campaignId}/fichas` : '/fichas');
        return data;
      }
      await api.patch(`/characters/templates/${templateId}`, payload, token);
      navigate(campaignId ? `/campanhas/${campaignId}/fichas` : '/fichas');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const backTo = campaignId ? `/campanhas/${campaignId}/fichas` : '/fichas';

  if (loading) {
    return (
      <Layout>
        <div className="skeleton" style={{ height: 240, borderRadius: 'var(--radius-lg)' }} />
      </Layout>
    );
  }

  return (
    <Layout breadcrumb={<><Link to="/">Central</Link><span>/</span><Link to={backTo}>Fichas</Link><span>/</span><span>Editor de modelo</span></>}>
      <header className="te-head fade-in">
        <p className="stamp" style={{ marginBottom: 8 }}>Character Sheet Builder</p>
        <h1 className="section-title" style={{ fontSize: 24 }}>{isNew ? 'Novo modelo de ficha' : 'Editar modelo'}</h1>
        <p className="section-sub" style={{ textTransform: 'none', letterSpacing: 0 }}>
          Monte a estrutura da ficha uma vez — toda ficha criada a partir dela nasce pronta com esses campos.
        </p>
      </header>

      <div className="te-meta card">
        <div className="builder__field">
          <label>Nome do modelo</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Investigador — Ficha Padrão" autoFocus />
        </div>
        <div className="builder__field">
          <label>Descrição</label>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Quando usar este modelo" />
        </div>
      </div>

      <div className="te-layout">
        <aside className="te-palette card">
          <h3 className="stamp" style={{ marginBottom: 10 }}>Adicionar campo</h3>
          <div className="te-palette__grid">
            {FIELD_TYPES.map((ft) => (
              <button key={ft.type} type="button" className="te-palette__btn" onClick={() => addField(ft.type)} title={ft.desc}>
                <span aria-hidden="true">{ft.icon}</span>{ft.label}
              </button>
            ))}
          </div>
        </aside>

        <section className="te-fields card">
          <h3 className="stamp" style={{ marginBottom: 10 }}>Campos ({fields.length})</h3>
          {fields.length === 0 && <div className="empty-state">Nenhum campo ainda — adicione pela paleta ao lado.</div>}
          <div className="te-field-list">
            {fields.map((f, i) => (
              <FieldRow
                key={f.id}
                field={f}
                index={i}
                total={fields.length}
                onChange={(patch) => updateField(f.id, patch)}
                onRemove={() => removeField(f.id)}
                onMove={(dir) => move(i, dir)}
                dragIndex={dragIndex}
                onDragStart={() => setDragIndex(i)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => { if (dragIndex !== null && dragIndex !== i) reorder(dragIndex, i); setDragIndex(null); }}
              />
            ))}
          </div>
        </section>

        <section className="te-preview card">
          <h3 className="stamp" style={{ marginBottom: 10 }}>Prévia em tempo real</h3>
          {fields.length === 0 ? (
            <p className="builder__muted">A prévia aparece aqui assim que você adicionar campos.</p>
          ) : (
            <div className="sheet-grid">
              {fields.map((f) => (
                <SheetField key={f.id} field={f} value={previewValues[f.key]} onChange={() => {}} readOnly />
              ))}
            </div>
          )}
        </section>
      </div>

      {error && <div className="error-banner" style={{ marginTop: 16 }}>{error}</div>}

      <div className="te-actions">
        <button className="btn btn-ghost" onClick={() => navigate(backTo)}>Cancelar</button>
        <button className="btn btn-solid" onClick={save} disabled={busy}>{busy ? 'Salvando...' : '✓ Salvar modelo'}</button>
      </div>
    </Layout>
  );
}

function FieldRow({ field, index, total, onChange, onRemove, onMove, dragIndex, onDragStart, onDragOver, onDrop }) {
  const meta = fieldMeta(field.type);
  return (
    <div
      className={`te-field-row${dragIndex === index ? ' is-dragging' : ''}`}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <span className="te-field-row__handle" title="Arraste para reordenar" aria-hidden="true">⠿</span>
      <span className="te-field-row__type-icon" aria-hidden="true">{meta.icon}</span>
      <input
        className="te-field-row__label"
        value={field.label}
        onChange={(e) => onChange({ label: e.target.value })}
      />
      {field.type === 'select' && (
        <input
          className="te-field-row__options"
          value={(field.options || []).join(', ')}
          onChange={(e) => onChange({ options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
          placeholder="Opções separadas por vírgula"
        />
      )}
      {(field.type === 'bar' || field.type === 'number' || field.type === 'attribute') && field.type === 'bar' && (
        <input
          type="number"
          className="te-field-row__max"
          value={field.max ?? 10}
          onChange={(e) => onChange({ max: Number(e.target.value) })}
          title="Valor máximo padrão"
        />
      )}
      <div className="te-field-row__actions">
        <button type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Mover para cima">↑</button>
        <button type="button" onClick={() => onMove(1)} disabled={index === total - 1} aria-label="Mover para baixo">↓</button>
        <button type="button" onClick={onRemove} aria-label="Remover campo" className="te-field-row__remove">✕</button>
      </div>
    </div>
  );
}
