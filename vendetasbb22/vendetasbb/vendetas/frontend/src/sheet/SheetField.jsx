import React from 'react';

// Renderiza um campo da ficha de acordo com o tipo definido no modelo.
// `value` / `onChange` seguem o mesmo formato para todos os tipos:
// texto simples, exceto `bar` ({current,max}) e `checkbox` (boolean).
// `readOnly` desenha o campo mas não permite edição (campo travado pelo
// Mestre, ou visão de um Convidado).
export default function SheetField({ field, value, onChange, readOnly }) {
  const disabled = !!readOnly;

  if (field.type === 'section') {
    return <h3 className="sheet-field__section">{field.label}</h3>;
  }
  if (field.type === 'divider') {
    return <hr className="divider-dashed sheet-field__divider" />;
  }

  return (
    <div className={`sheet-field sheet-field--${field.type}`}>
      <label className="sheet-field__label">
        {field.label}
        {readOnly && <span className="sheet-field__lock" title="Campo travado pelo Mestre">🔒</span>}
      </label>

      {field.type === 'text' && (
        <input value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
      )}

      {field.type === 'textarea' && (
        <textarea rows={4} value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
      )}

      {(field.type === 'number' || field.type === 'skill') && (
        <input type="number" value={value ?? 0} onChange={(e) => onChange(Number(e.target.value))} disabled={disabled} />
      )}

      {field.type === 'attribute' && (
        <div className="sheet-field__attribute">
          <input type="number" value={value ?? 0} onChange={(e) => onChange(Number(e.target.value))} disabled={disabled} />
        </div>
      )}

      {field.type === 'bar' && (
        <BarInput value={value || { current: 0, max: field.max || 10 }} onChange={onChange} disabled={disabled} />
      )}

      {field.type === 'checkbox' && (
        <button
          type="button"
          className={`sheet-field__check${value ? ' is-checked' : ''}`}
          onClick={() => !disabled && onChange(!value)}
          disabled={disabled}
          aria-pressed={!!value}
        >
          {value ? '✓' : ''}
        </button>
      )}

      {field.type === 'select' && (
        <select value={value ?? ''} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
          {(field.options || []).map((opt) => <option key={opt} value={opt}>{opt}</option>)}
        </select>
      )}

      {field.type === 'image' && (
        <div className="sheet-field__image">
          {value ? <img src={value} alt={field.label} /> : <div className="sheet-field__image-empty">Sem imagem</div>}
          {!disabled && <input value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="URL da imagem" />}
        </div>
      )}
    </div>
  );
}

function BarInput({ value, onChange, disabled }) {
  const current = Number(value?.current ?? 0);
  const max = Number(value?.max ?? 10);
  const pct = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0;
  return (
    <div className="sheet-field__bar">
      <div className="sheet-field__bar-track">
        <div className="sheet-field__bar-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="sheet-field__bar-inputs">
        <input
          type="number"
          value={current}
          disabled={disabled}
          onChange={(e) => onChange({ current: Number(e.target.value), max })}
        />
        <span>/</span>
        <input
          type="number"
          value={max}
          disabled={disabled}
          onChange={(e) => onChange({ current, max: Number(e.target.value) })}
        />
      </div>
    </div>
  );
}
