import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client';
import './skill-tree.css';

const NODE_W = 176;

export default function SkillTreeEditor() {
  const { campaignId, treeId } = useParams();
  const { token, user } = useAuth();

  const [tree, setTree] = useState(null);
  const [nodes, setNodes] = useState([]);
  const [edges, setEdges] = useState([]);
  const [perms, setPerms] = useState({ view: false, add: false, edit: false, delete: false, admin: false });
  const [isMaster, setIsMaster] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [connectFrom, setConnectFrom] = useState(null);

  const [pan, setPan] = useState({ x: 80, y: 60 });
  const [zoom, setZoom] = useState(1);

  // Progressão do jogador — puramente opcional e visual. Guardada dentro
  // do próprio personagem (data_json._skill_progress), reaproveitando o
  // endpoint PATCH /characters/:id que já existe; nenhuma coleção nova.
  const [myCharacters, setMyCharacters] = useState([]);
  const [progressCharId, setProgressCharId] = useState('');
  const [progressChar, setProgressChar] = useState(null);

  const viewportRef = useRef(null);
  const panState = useRef(null);
  const dragState = useRef(null);
  const pinchState = useRef(null);

  async function load() {
    try {
      const data = await api.get(`/skill-trees/${treeId}?campaign_id=${campaignId}`, token);
      setTree(data.skill_tree);
      setNodes(data.nodes);
      setEdges(data.edges);
      setPerms(data.my_permissions);
      setIsMaster(data.is_master);
      if (!data.is_master) {
        const charData = await api.get(`/characters?campaign_id=${campaignId}`, token);
        setMyCharacters(charData.characters.filter((c) => c.owner_id === user.id));
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [treeId]);

  useEffect(() => {
    if (!progressCharId) { setProgressChar(null); return; }
    const c = myCharacters.find((ch) => ch.id === progressCharId);
    setProgressChar(c || null);
  }, [progressCharId, myCharacters]);

  const unlockedIds = progressChar?.data_json?._skill_progress?.[treeId] || [];

  async function toggleUnlocked(nodeId) {
    if (!progressChar) return;
    const current = progressChar.data_json?._skill_progress?.[treeId] || [];
    const next = current.includes(nodeId) ? current.filter((id) => id !== nodeId) : [...current, nodeId];
    const nextProgress = { ...(progressChar.data_json?._skill_progress || {}), [treeId]: next };
    try {
      const res = await api.patch(`/characters/${progressChar.id}`, {
        data: { _skill_progress: nextProgress },
      }, token);
      setProgressChar(res.character);
      setMyCharacters((prev) => prev.map((c) => (c.id === res.character.id ? res.character : c)));
    } catch (err) {
      setError(err.message);
    }
  }

  const selected = nodes.find((n) => n.id === selectedId) || null;

  function nodeEditable(node) {
    if (isMaster) return true;
    if (node.is_protected) return false;
    if (perms.edit) return true;
    return perms.add && node.created_by_me;
  }
  function nodeDeletable(node) {
    if (isMaster) return true;
    if (node.is_protected) return false;
    if (perms.delete) return true;
    return node.layer === 'adicionado' && node.created_by_me;
  }

  // ------------------------------------------------------------------
  // Pan (arrastar o mapa) — fundo, não em cima de um nó
  // ------------------------------------------------------------------
  function onBackgroundPointerDown(e) {
    if (e.target !== e.currentTarget) return;
    panState.current = { startX: e.clientX, startY: e.clientY, panX: pan.x, panY: pan.y };
    setSelectedId(null);
  }
  function onViewportPointerMove(e) {
    if (panState.current) {
      const dx = e.clientX - panState.current.startX;
      const dy = e.clientY - panState.current.startY;
      setPan({ x: panState.current.panX + dx, y: panState.current.panY + dy });
    }
    if (dragState.current) {
      const { id, startX, startY, origX, origY } = dragState.current;
      const dx = (e.clientX - startX) / zoom;
      const dy = (e.clientY - startY) / zoom;
      setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, position_x: origX + dx, position_y: origY + dy } : n)));
    }
  }
  function onViewportPointerUp() {
    panState.current = null;
    if (dragState.current) {
      const { id } = dragState.current;
      const node = nodes.find((n) => n.id === id);
      dragState.current = null;
      if (node) {
        api.patch(`/skill-trees/${treeId}/nodes/${id}`, {
          campaign_id: campaignId, position_x: node.position_x, position_y: node.position_y,
        }, token).catch((err) => setError(err.message));
      }
    }
  }

  function onNodePointerDown(e, node) {
    e.stopPropagation();
    setSelectedId(node.id);
    if (connectFrom) return; // em modo de conexão não arrasta
    if (!nodeEditable(node)) return;
    dragState.current = { id: node.id, startX: e.clientX, startY: e.clientY, origX: node.position_x, origY: node.position_y };
  }

  function onNodeClick(node) {
    if (connectFrom && connectFrom !== node.id) {
      createEdge(connectFrom, node.id);
      setConnectFrom(null);
    }
  }

  // ------------------------------------------------------------------
  // Zoom — botões, roda do mouse, pinça no touch
  // ------------------------------------------------------------------
  function zoomBy(factor) {
    setZoom((z) => Math.min(2.2, Math.max(0.35, z * factor)));
  }
  function onWheel(e) {
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 1.08 : 0.93);
  }
  function touchDist(touches) {
    const [a, b] = touches;
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  }
  function onTouchStart(e) {
    if (e.touches.length === 2) {
      pinchState.current = { dist: touchDist(e.touches), zoom };
    } else if (e.touches.length === 1 && e.target === e.currentTarget) {
      panState.current = { startX: e.touches[0].clientX, startY: e.touches[0].clientY, panX: pan.x, panY: pan.y };
    }
  }
  function onTouchMove(e) {
    if (e.touches.length === 2 && pinchState.current) {
      const d = touchDist(e.touches);
      const factor = d / pinchState.current.dist;
      setZoom(Math.min(2.2, Math.max(0.35, pinchState.current.zoom * factor)));
    } else if (e.touches.length === 1 && panState.current) {
      const dx = e.touches[0].clientX - panState.current.startX;
      const dy = e.touches[0].clientY - panState.current.startY;
      setPan({ x: panState.current.panX + dx, y: panState.current.panY + dy });
    }
  }
  function onTouchEnd(e) {
    if (e.touches.length < 2) pinchState.current = null;
    if (e.touches.length === 0) { panState.current = null; onViewportPointerUp(); }
  }

  // ------------------------------------------------------------------
  // Ações de dados
  // ------------------------------------------------------------------
  async function createNode(parentId, title, opts = {}) {
    try {
      const centerWorld = {
        x: (-pan.x + (viewportRef.current?.clientWidth || 600) / 2) / zoom - NODE_W / 2,
        y: (-pan.y + (viewportRef.current?.clientHeight || 400) / 2) / zoom - 24,
      };
      const parent = parentId ? nodes.find((n) => n.id === parentId) : null;
      const position_x = parent ? parent.position_x + 220 : centerWorld.x;
      const position_y = parent ? parent.position_y + (opts.offsetY || 0) : centerWorld.y;

      const data = await api.post(`/skill-trees/${treeId}/nodes`, {
        campaign_id: campaignId, title, parent_id: parentId || null, position_x, position_y,
        is_protected: !!opts.isProtected,
      }, token);
      const created = { ...data.node, created_by_me: true };
      setNodes((prev) => [...prev, created]);
      if (parentId) setEdges((prev) => [...prev, { id: `tmp-${created.id}`, source_node_id: parentId, target_node_id: created.id }]);
      setSelectedId(created.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateNode(id, patch) {
    try {
      const data = await api.patch(`/skill-trees/${treeId}/nodes/${id}`, { campaign_id: campaignId, ...patch }, token);
      setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...data.node } : n)));
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteNode(id) {
    if (!window.confirm('Excluir este nó e tudo que está abaixo dele?')) return;
    try {
      await api.del(`/skill-trees/${treeId}/nodes/${id}?campaign_id=${campaignId}`, token);
      await load();
      setSelectedId(null);
    } catch (err) {
      setError(err.message);
    }
  }

  async function createEdge(sourceId, targetId) {
    try {
      const data = await api.post(`/skill-trees/${treeId}/edges`, { campaign_id: campaignId, source_node_id: sourceId, target_node_id: targetId }, token);
      setEdges((prev) => [...prev, data.edge]);
    } catch (err) {
      setError(err.message);
    }
  }

  if (error && !tree) {
    return <Layout><div className="error-banner">{error}</div></Layout>;
  }
  if (!tree) return <Layout><p className="stamp">Abrindo o mapa...</p></Layout>;

  return (
    <Layout breadcrumb={
      <><Link to="/">Central</Link><span>/</span><Link to={`/campanhas/${campaignId}`}>Campanha</Link><span>/</span><span>{tree.name}</span></>
    }>
      <div className="tree-toolbar">
        <div>
          <h1 className="section-title" style={{ fontSize: 19, marginBottom: 2 }}>{tree.name}</h1>
          <p className="stamp" style={{ opacity: 0.7 }}>{connectFrom ? 'Selecione o nó de destino da conexão...' : 'Arraste o fundo para mover · role para zoom'}</p>
        </div>
        <div className="tree-toolbar__actions">
          {!isMaster && myCharacters.length > 0 && (
            <select
              className="tree-toolbar__char-select"
              value={progressCharId}
              onChange={(e) => setProgressCharId(e.target.value)}
              aria-label="Ver progressão de um personagem"
            >
              <option value="">Ver progressão de...</option>
              {myCharacters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          {perms.add && <button className="btn btn-solid" onClick={() => createNode(null, 'Novo tópico')}>+ Nó</button>}
          {perms.add && (
            <button className={`btn ${connectFrom ? 'btn-danger' : ''}`} onClick={() => setConnectFrom(connectFrom ? null : selectedId)} disabled={!selectedId && !connectFrom}>
              {connectFrom ? 'Cancelar conexão' : 'Conectar'}
            </button>
          )}
          <button className="btn btn-ghost" onClick={() => zoomBy(1.15)}>+</button>
          <button className="btn btn-ghost" onClick={() => zoomBy(0.87)}>−</button>
          <button className="btn btn-ghost" onClick={() => { setZoom(1); setPan({ x: 80, y: 60 }); }}>Centralizar</button>
        </div>
      </div>

      {progressChar && (
        <div className="info-banner" style={{ marginBottom: 12 }}>
          Mostrando a progressão de <strong>{progressChar.name}</strong> — clique num nó desbloqueável e use "Marcar como desbloqueado" no painel.
        </div>
      )}

      {error && <div className="error-banner" style={{ marginBottom: 12 }}>{error}</div>}

      <div
        className="tree-viewport"
        ref={viewportRef}
        onPointerMove={onViewportPointerMove}
        onPointerUp={onViewportPointerUp}
        onPointerLeave={onViewportPointerUp}
        onWheel={onWheel}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <div className="tree-canvas-bg" onPointerDown={onBackgroundPointerDown} />
        <div className="tree-world" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
          <svg className="tree-edges" width="6000" height="4000" style={{ left: -2000, top: -2000 }}>
            <g transform="translate(2000,2000)">
              {edges.map((edge) => {
                const s = nodes.find((n) => n.id === edge.source_node_id);
                const t = nodes.find((n) => n.id === edge.target_node_id);
                if (!s || !t) return null;
                const x1 = s.position_x + NODE_W / 2, y1 = s.position_y + 30;
                const x2 = t.position_x + NODE_W / 2, y2 = t.position_y + 30;
                const midX = (x1 + x2) / 2;
                return (
                  <path key={edge.id} d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                    className="edge-thread" />
                );
              })}
            </g>
          </svg>

          {nodes.map((node) => {
            const isUnlocked = progressChar ? unlockedIds.includes(node.id) : null;
            const hasTooltipInfo = node.description || node.cost || node.level_req || node.effects || node.requirements;
            return (
              <div
                key={node.id}
                className={[
                  'tree-node',
                  node.is_protected ? 'is-protected' : '',
                  node.id === selectedId ? 'is-selected' : '',
                  connectFrom === node.id ? 'is-connect-source' : '',
                  progressChar ? (isUnlocked ? 'is-unlocked' : 'is-locked-progress') : '',
                ].filter(Boolean).join(' ')}
                style={{ left: node.position_x, top: node.position_y, width: NODE_W }}
                onPointerDown={(e) => onNodePointerDown(e, node)}
                onClick={() => onNodeClick(node)}
              >
                {node.is_protected && <span className="tree-node__lock" title="Base protegida">&#128274;</span>}
                {progressChar && isUnlocked && <span className="tree-node__unlocked" title="Desbloqueado">&#10003;</span>}
                <div className="tree-node__title">{node.title}</div>
                {node.type && node.type !== 'topico' && <div className="tree-node__type stamp">{node.type}</div>}
                {hasTooltipInfo && (
                  <div className="tree-node__tooltip">
                    {node.description && <p>{node.description}</p>}
                    <div className="tree-node__tooltip-meta">
                      {node.level_req && <span>Nível {node.level_req}</span>}
                      {node.cost && <span>Custo: {node.cost}</span>}
                    </div>
                    {node.requirements && <p className="tree-node__tooltip-label">Pré-requisitos: <span>{node.requirements}</span></p>}
                    {node.effects && <p className="tree-node__tooltip-label">Efeitos: <span>{node.effects}</span></p>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {selected && (
        <NodePanel
          node={selected}
          editable={nodeEditable(selected)}
          deletable={nodeDeletable(selected)}
          canAdd={perms.add}
          isMaster={isMaster}
          progressChar={progressChar}
          isUnlocked={unlockedIds.includes(selected.id)}
          onToggleUnlocked={() => toggleUnlocked(selected.id)}
          onClose={() => setSelectedId(null)}
          onSave={(patch) => updateNode(selected.id, patch)}
          onDelete={() => deleteNode(selected.id)}
          onAddChild={(title) => createNode(selected.id, title)}
        />
      )}
    </Layout>
  );
}

function NodePanel({ node, editable, deletable, canAdd, isMaster, progressChar, isUnlocked, onToggleUnlocked, onClose, onSave, onDelete, onAddChild }) {
  const [title, setTitle] = useState(node.title);
  const [description, setDescription] = useState(node.description || '');
  const [cost, setCost] = useState(node.cost || '');
  const [levelReq, setLevelReq] = useState(node.level_req || '');
  const [effects, setEffects] = useState(node.effects || '');
  const [requirements, setRequirements] = useState(node.requirements || '');
  const [childTitle, setChildTitle] = useState('');

  useEffect(() => {
    setTitle(node.title);
    setDescription(node.description || '');
    setCost(node.cost || '');
    setLevelReq(node.level_req || '');
    setEffects(node.effects || '');
    setRequirements(node.requirements || '');
  }, [node.id]);

  return (
    <aside className="node-panel card">
      <div className="node-panel__head">
        <span className="stamp">{node.layer === 'base' ? 'Conteúdo base' : 'Adicionado'}{node.is_protected ? ' · protegido' : ''}</span>
        <button className="btn btn-ghost" onClick={onClose}>Fechar</button>
      </div>

      <label htmlFor="np-title">Título</label>
      <input id="np-title" value={title} onChange={(e) => setTitle(e.target.value)} disabled={!editable} />

      <label htmlFor="np-desc" style={{ marginTop: 12 }}>Descrição / informações</label>
      <textarea id="np-desc" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} disabled={!editable} />

      <div className="node-panel__meta-row">
        <div>
          <label htmlFor="np-level">Nível exigido</label>
          <input id="np-level" value={levelReq} onChange={(e) => setLevelReq(e.target.value)} disabled={!editable} placeholder="Ex.: 3" />
        </div>
        <div>
          <label htmlFor="np-cost">Custo</label>
          <input id="np-cost" value={cost} onChange={(e) => setCost(e.target.value)} disabled={!editable} placeholder="Ex.: 2 pontos" />
        </div>
      </div>

      <label htmlFor="np-req" style={{ marginTop: 10 }}>Pré-requisitos</label>
      <input id="np-req" value={requirements} onChange={(e) => setRequirements(e.target.value)} disabled={!editable} placeholder="Ex.: Nó anterior desbloqueado" />

      <label htmlFor="np-effects" style={{ marginTop: 10 }}>Efeitos ao desbloquear</label>
      <textarea id="np-effects" rows={2} value={effects} onChange={(e) => setEffects(e.target.value)} disabled={!editable} />

      {editable && (
        <button
          className="btn btn-solid"
          style={{ marginTop: 12 }}
          onClick={() => onSave({ title, description, cost, level_req: levelReq, effects, requirements })}
        >
          Salvar alterações
        </button>
      )}

      {progressChar && !node.is_protected && (
        <button
          className={`btn ${isUnlocked ? 'btn-danger' : ''}`}
          style={{ marginTop: 12, width: '100%' }}
          onClick={onToggleUnlocked}
        >
          {isUnlocked ? `✓ Desbloqueado por ${progressChar.name} — desmarcar` : `Marcar como desbloqueado por ${progressChar.name}`}
        </button>
      )}

      {isMaster && (
        <label style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={!!node.is_protected} onChange={(e) => onSave({ is_protected: e.target.checked })} />
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, textTransform: 'none', letterSpacing: 0 }}>Marcar como base protegida</span>
        </label>
      )}

      {canAdd && (
        <div style={{ marginTop: 18, paddingTop: 16, borderTop: '1px dashed var(--line-800)' }}>
          <label htmlFor="np-child">Adicionar elemento derivado</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input id="np-child" value={childTitle} onChange={(e) => setChildTitle(e.target.value)} placeholder="Nome do novo nó" />
            <button className="btn" onClick={() => { if (childTitle.trim()) { onAddChild(childTitle.trim()); setChildTitle(''); } }}>+</button>
          </div>
        </div>
      )}

      {deletable && (
        <button className="btn btn-danger" style={{ marginTop: 20 }} onClick={onDelete}>Excluir nó</button>
      )}
      {!editable && (
        <p style={{ marginTop: 16, fontSize: 12.5, color: 'var(--parchment-300)' }}>
          Este elemento é protegido pelo Mestre ou você não tem permissão de edição.
        </p>
      )}
    </aside>
  );
}
