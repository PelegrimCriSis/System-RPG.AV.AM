// Registro central dos tipos de campo do construtor de fichas. Usado pelo
// Editor de Modelos (monta o schema) e pela Ficha (renderiza o schema com
// os dados reais do personagem). Um único lugar de verdade evita que os
// dois fiquem dessincronizados.
export const FIELD_TYPES = [
  { type: 'section', label: 'Título de seção', icon: '§', layout: true, desc: 'Divide a ficha em blocos.' },
  { type: 'divider', label: 'Separador', icon: '—', layout: true, desc: 'Linha decorativa entre blocos.' },
  { type: 'text', label: 'Texto curto', icon: 'Aa', desc: 'Nome, título, uma linha.' },
  { type: 'textarea', label: 'Bloco de história', icon: '¶', desc: 'Texto longo — história, anotações.' },
  { type: 'number', label: 'Número', icon: '#', desc: 'Contador simples.' },
  { type: 'attribute', label: 'Atributo', icon: '◆', desc: 'Ex.: Força, Intelecto — número em destaque.' },
  { type: 'skill', label: 'Perícia', icon: '▸', desc: 'Lista de perícias com valor.' },
  { type: 'bar', label: 'Barra de recurso', icon: '▮', desc: 'Vida, Sanidade, Energia — atual / máximo.' },
  { type: 'checkbox', label: 'Marcador (sim/não)', icon: '☑', desc: 'Condição, talento adquirido, etc.' },
  { type: 'select', label: 'Seleção', icon: '▾', desc: 'Escolha entre opções fixas.' },
  { type: 'image', label: 'Imagem', icon: '🖼', desc: 'Retrato do personagem (URL).' },
];

export function fieldMeta(type) {
  return FIELD_TYPES.find((f) => f.type === type) || FIELD_TYPES[2];
}

export function defaultValueFor(field) {
  switch (field.type) {
    case 'bar': return { current: field.max ?? 10, max: field.max ?? 10 };
    case 'number':
    case 'attribute':
    case 'skill': return field.default ?? 0;
    case 'checkbox': return false;
    case 'select': return (field.options && field.options[0]) || '';
    default: return field.default ?? '';
  }
}

let counter = 0;
export function makeFieldId() {
  counter += 1;
  return `f${Date.now().toString(36)}${counter}`;
}

export function slugKey(label, id) {
  const base = String(label || '').trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return base || id;
}
