import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client';
import SheetField from '../sheet/SheetField.jsx';
import { defaultValueFor } from '../sheet/fieldTypes.js';
import '../sheet/sheet-field.css';
import './character-sheet.css';

export default function CharacterSheet() {
  const { characterId } = useParams();
  const { token, user } = useAuth();
  const [character, setCharacter] = useState(null);
  const [template, setTemplate] = useState(null);
  const [data, setData] = useState({});
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [exporting, setExporting] = useState(false);
  const sheetRef = useRef(null);

  // Compatibilidade com fichas antigas sem modelo — o editor livre de
  // pares campo/valor continua existindo, intacto, como fallback.
  const [freeFields, setFreeFields] = useState([]);
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');

  async function load() {
    try {
      const cData = await api.get(`/characters/${characterId}`, token);
      setCharacter(cData.character);
      setName(cData.character.name);
      const raw = cData.character.data_json || {};

      if (cData.character.template_id) {
        const tData = await api.get(`/characters/templates/${cData.character.template_id}`, token);
        setTemplate(tData.template);
        const fields = tData.template.schema_json?.fields || [];
        const filled = {};
        fields.forEach((f) => { filled[f.key] = raw[f.key] !== undefined ? raw[f.key] : defaultValueFor(f); });
        setData(filled);
      } else {
        setFreeFields(Object.entries(raw));
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [characterId]);

  const isOwner = character && character.owner_id === user.id;
  const locked = character ? (character.locked_fields_json || []) : [];
  // Campo travado só é travado para o próprio dono — o Mestre pode
  // seguir editando fichas de outros mesmo com campos travados.
  const isLockedForMe = (key) => locked.includes(key) && isOwner;

  async function save() {
    setSaved(false);
    try {
      const payload = template ? data : Object.fromEntries(freeFields);
      const res = await api.patch(`/characters/${characterId}`, { name, data: payload }, token);
      setCharacter(res.character);
      setSaved(true);
      setTimeout(() => setSaved(false), 1800);
    } catch (err) {
      setError(err.message);
    }
  }

  function setFieldValue(key, value) {
    setData((d) => ({ ...d, [key]: value }));
  }

  function updateFreeField(i, key, val) {
    setFreeFields((prev) => prev.map((f, idx) => (idx === i ? [key, val] : f)));
  }
  function removeFreeField(i) {
    setFreeFields((prev) => prev.filter((_, idx) => idx !== i));
  }
  function addFreeField() {
    if (!newKey.trim()) return;
    setFreeFields((prev) => [...prev, [newKey.trim(), newVal]]);
    setNewKey('');
    setNewVal('');
  }

  const fields = template?.schema_json?.fields || [];

  async function exportAs(kind) {
    if (!sheetRef.current) return;
    setExporting(true);
    try {
      const html2canvas = (await import('html2canvas')).default;
      const canvas = await html2canvas(sheetRef.current, {
        backgroundColor: '#161310',
        scale: 2,
        useCORS: true,
      });
      const fileBase = (name || 'ficha').replace(/[^a-z0-9-_]+/gi, '_').toLowerCase();

      if (kind === 'png') {
        const link = document.createElement('a');
        link.download = `${fileBase}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
      } else {
        const { jsPDF } = await import('jspdf');
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const ratio = Math.min(pageWidth / canvas.width, pageHeight / canvas.height);
        const w = canvas.width * ratio;
        const h = canvas.height * ratio;
        pdf.setFillColor(11, 10, 8);
        pdf.rect(0, 0, pageWidth, pageHeight, 'F');
        pdf.addImage(imgData, 'PNG', (pageWidth - w) / 2, 20, w, h - 20);
        pdf.save(`${fileBase}.pdf`);
      }
    } catch (err) {
      setError('Não foi possível exportar a ficha agora.');
    } finally {
      setExporting(false);
    }
  }

  if (error && !character) return <Layout><div className="error-banner">{error}</div></Layout>;
  if (!character) {
    return (
      <Layout>
        <div className="skeleton" style={{ height: 320, borderRadius: 'var(--radius-lg)' }} />
      </Layout>
    );
  }

  return (
    <Layout breadcrumb={<><Link to="/">Central</Link><span>/</span><Link to="/fichas">Fichas</Link><span>/</span><span>{character.name}</span></>}>
      <div className="cs-toolbar fade-in">
        <div>
          <p className="stamp" style={{ marginBottom: 6 }}>{template ? template.name : 'Ficha livre'}</p>
          <input
            className="cs-name-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Nome do personagem"
          />
        </div>
        <div className="cs-toolbar__actions">
          <button className="btn btn-ghost" onClick={() => exportAs('png')} disabled={exporting}>{exporting ? 'Gerando...' : 'Exportar PNG'}</button>
          <button className="btn btn-ghost" onClick={() => exportAs('pdf')} disabled={exporting}>{exporting ? 'Gerando...' : 'Exportar PDF'}</button>
          <button className="btn btn-solid" onClick={save}>Salvar ficha</button>
        </div>
      </div>

      {error && <div className="error-banner" style={{ marginBottom: 14 }}>{error}</div>}
      {saved && <div className="info-banner" style={{ marginBottom: 14 }}>Ficha salva.</div>}

      <div className="cs-sheet card sheet-print fade-in" ref={sheetRef}>
        <header className="cs-sheet__header">
          <h2>{name || 'Sem nome'}</h2>
          {template && <p className="stamp">{template.name}</p>}
        </header>

        {template ? (
          fields.length === 0 ? (
            <p className="builder__muted">Este modelo ainda não tem campos — edite-o no Editor de Modelos.</p>
          ) : (
            <div className="sheet-grid">
              {fields.map((f) => (
                <SheetField
                  key={f.id}
                  field={f}
                  value={data[f.key]}
                  onChange={(v) => setFieldValue(f.key, v)}
                  readOnly={isLockedForMe(f.key)}
                />
              ))}
            </div>
          )
        ) : (
          <FreeFieldsEditor
            fields={freeFields}
            isLockedForMe={isLockedForMe}
            onUpdate={updateFreeField}
            onRemove={removeFreeField}
            newKey={newKey}
            newVal={newVal}
            setNewKey={setNewKey}
            setNewVal={setNewVal}
            onAdd={addFreeField}
          />
        )}
      </div>
    </Layout>
  );
}

function FreeFieldsEditor({ fields, isLockedForMe, onUpdate, onRemove, newKey, newVal, setNewKey, setNewVal, onAdd }) {
  return (
    <div>
      <p className="stamp" style={{ marginBottom: 12 }}>Campos</p>
      {fields.length === 0 && (
        <p style={{ color: 'var(--parchment-300)', fontSize: 13.5, marginBottom: 16 }}>
          Nenhum campo ainda. Adicione atributos, perícias, PV, NEX — o que fizer sentido para o seu sistema.
          Dica: modelos reutilizáveis com barras, atributos e seleções ficam no Editor de Modelos.
        </p>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 }}>
        {fields.map(([key, val], i) => {
          const disabled = isLockedForMe(key);
          return (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
              <input value={key} onChange={(e) => onUpdate(i, e.target.value, val)} placeholder="Campo" />
              <input value={val} onChange={(e) => onUpdate(i, key, e.target.value)} placeholder="Valor" disabled={disabled} />
              <button className="btn btn-ghost" onClick={() => onRemove(i)}>×</button>
            </div>
          );
        })}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: 8 }}>
        <input value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="Novo campo (ex: Força)" />
        <input value={newVal} onChange={(e) => setNewVal(e.target.value)} placeholder="Valor" />
        <button className="btn" onClick={onAdd}>+</button>
      </div>
    </div>
  );
}
