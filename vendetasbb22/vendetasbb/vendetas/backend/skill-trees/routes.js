const express = require('express');
const { nanoid } = require('nanoid');
const { db } = require('../db/firestore');
const { SKILL_TREES, SKILL_NODES, SKILL_EDGES } = require('../db/collections');
const { docToObj, docsToArray } = require('../db/helpers');
const { requireAuth } = require('../auth/middleware');
const { isCampaignMaster, getEffectivePermissions, getMembership } = require('../permissions/service');
const { deleteNodeCascade, deleteTreeCascade } = require('./cascade');

const router = express.Router();
router.use(requireAuth);

async function requireCampaignMember(req, res, next) {
  const campaignId = req.body.campaign_id || req.query.campaign_id;
  if (!campaignId) return res.status(400).json({ error: 'campaign_id é obrigatório.' });
  if (!(await getMembership(req.user.id, campaignId))) {
    return res.status(403).json({ error: 'Você não participa desta campanha.' });
  }
  req.campaignId = campaignId;
  next();
}

async function loadTree(treeId) {
  const snap = await db.collection(SKILL_TREES).doc(treeId).get();
  return docToObj(snap);
}

// Carrega a árvore e valida que o usuário tem ao menos permissão de
// visualização (papel na campanha OU compartilhamento direto).
function requireTreeAccess(minPerm) {
  return async (req, res, next) => {
    const tree = await loadTree(req.params.treeId);
    if (!tree) return res.status(404).json({ error: 'Skill Tree não encontrada.' });
    const perms = await getEffectivePermissions({
      userId: req.user.id, campaignId: tree.campaign_id, resourceType: 'skill_tree', resourceId: tree.id,
    });
    if (!perms[minPerm]) {
      return res.status(403).json({ error: 'Você não tem permissão para isso nesta Skill Tree.' });
    }
    req.tree = tree;
    req.perms = perms;
    req.isMaster = await isCampaignMaster(req.user.id, tree.campaign_id);
    next();
  };
}

// ---------------------------------------------------------------------
// Skill Trees (a própria árvore, como "container")
// ---------------------------------------------------------------------
router.get('/', requireCampaignMember, async (req, res) => {
  const snap = await db.collection(SKILL_TREES).where('campaign_id', '==', req.campaignId).get();
  const trees = docsToArray(snap).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));

  const visible = [];
  for (const tree of trees) {
    const perms = await getEffectivePermissions({ userId: req.user.id, campaignId: tree.campaign_id, resourceType: 'skill_tree', resourceId: tree.id });
    if (perms.view) visible.push(tree);
  }
  res.json({ skill_trees: visible });
});

router.post('/', requireCampaignMember, async (req, res) => {
  // Criar uma nova árvore é uma ação estrutural: só o Mestre da campanha.
  if (!(await isCampaignMaster(req.user.id, req.campaignId))) {
    return res.status(403).json({ error: 'Apenas o Mestre pode criar uma nova Skill Tree.' });
  }
  const { name, description } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Nome da árvore é obrigatório.' });
  const id = nanoid();
  const now = new Date().toISOString();
  await db.collection(SKILL_TREES).doc(id).create({
    campaign_id: req.campaignId, name, description: description || '',
    created_by: req.user.id, created_at: now, updated_at: now,
  });
  res.status(201).json({ skill_tree: await loadTree(id) });
});

router.get('/:treeId', requireTreeAccess('view'), async (req, res) => {
  const [nodesSnap, edgesSnap] = await Promise.all([
    db.collection(SKILL_NODES).where('tree_id', '==', req.tree.id).get(),
    db.collection(SKILL_EDGES).where('tree_id', '==', req.tree.id).get(),
  ]);
  // `created_by_me` é um campo derivado (não fica salvo no banco) que só
  // ajuda o frontend a decidir a UI — a autorização real é sempre
  // recalculada no backend a cada ação (POST/PATCH/DELETE dos nós).
  const nodes = docsToArray(nodesSnap).map((n) => ({ ...n, created_by_me: n.created_by === req.user.id }));
  const edges = docsToArray(edgesSnap);
  res.json({ skill_tree: req.tree, nodes, edges, my_permissions: req.perms, is_master: req.isMaster });
});

router.delete('/:treeId', requireTreeAccess('view'), async (req, res) => {
  if (!req.isMaster) return res.status(403).json({ error: 'Apenas o Mestre pode excluir a árvore inteira.' });
  await deleteTreeCascade(req.tree.id);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------
// Nós
// ---------------------------------------------------------------------
function nodeIsEditable(req, node) {
  if (req.isMaster) return true;
  if (node.is_protected) return false; // regra fundamental: base protegida
  if (req.perms.edit) return true;
  // Um jogador sempre pode editar o que ele mesmo criou, mesmo sem "edit" geral,
  // desde que tenha ao menos permissão de "add" no recurso.
  return req.perms.add && node.created_by === req.user.id;
}
function nodeIsDeletable(req, node) {
  if (req.isMaster) return true;
  if (node.is_protected) return false;
  if (req.perms.delete) return true;
  return node.layer === 'adicionado' && node.created_by === req.user.id;
}

router.post('/:treeId/nodes', requireTreeAccess('add'), async (req, res) => {
  const { title, description, type, parent_id, position_x, position_y, is_protected, cost, level_req, effects, requirements } = req.body || {};
  if (!title) return res.status(400).json({ error: 'Título do nó é obrigatório.' });

  if (parent_id) {
    const parentSnap = await db.collection(SKILL_NODES).doc(parent_id).get();
    const parent = docToObj(parentSnap);
    if (!parent || parent.tree_id !== req.tree.id) return res.status(400).json({ error: 'Nó pai inválido.' });
    // Adicionar um filho a um nó protegido é permitido — não precisa checar
    // mais nada além da permissão "add" já verificada pelo middleware.
  }

  // Somente o Mestre pode marcar um nó novo como parte da base protegida.
  const protectedFlag = req.isMaster && !!is_protected;
  const layer = req.isMaster ? 'base' : 'adicionado';

  const id = nanoid();
  const now = new Date().toISOString();
  const nodeDoc = {
    tree_id: req.tree.id, parent_id: parent_id || null, title,
    description: description || '', type: type || 'topico',
    position_x: position_x || 0, position_y: position_y || 0,
    created_by: req.user.id, is_protected: protectedFlag, layer,
    // Metadados opcionais de progressão — puramente descritivos, exibidos
    // no hover/painel do nó. Nada aqui afeta permissões ou desbloqueio.
    cost: cost !== undefined ? String(cost).slice(0, 40) : '',
    level_req: level_req !== undefined ? String(level_req).slice(0, 40) : '',
    effects: effects !== undefined ? String(effects).slice(0, 400) : '',
    requirements: requirements !== undefined ? String(requirements).slice(0, 400) : '',
    created_at: now, updated_at: now,
  };
  await db.collection(SKILL_NODES).doc(id).create(nodeDoc);

  if (parent_id) {
    const edgeId = `${req.tree.id}_${parent_id}_${id}`;
    await db.collection(SKILL_EDGES).doc(edgeId).set({
      tree_id: req.tree.id, source_node_id: parent_id, target_node_id: id,
      created_by: req.user.id, created_at: now,
    });
  }

  res.status(201).json({ node: { id, ...nodeDoc } });
});

router.patch('/:treeId/nodes/:nodeId', requireTreeAccess('view'), async (req, res) => {
  const ref = db.collection(SKILL_NODES).doc(req.params.nodeId);
  const snap = await ref.get();
  const node = docToObj(snap);
  if (!node || node.tree_id !== req.tree.id) return res.status(404).json({ error: 'Nó não encontrado.' });
  if (!nodeIsEditable(req, node)) {
    return res.status(403).json({ error: 'Este elemento é protegido ou você não tem permissão para editá-lo.' });
  }

  const { title, description, position_x, position_y, type, is_protected, cost, level_req, effects, requirements } = req.body || {};
  const patch = { updated_at: new Date().toISOString() };
  if (title !== undefined) patch.title = title;
  if (description !== undefined) patch.description = description;
  if (type !== undefined) patch.type = type;
  if (position_x !== undefined) patch.position_x = position_x;
  if (position_y !== undefined) patch.position_y = position_y;
  if (cost !== undefined) patch.cost = String(cost).slice(0, 40);
  if (level_req !== undefined) patch.level_req = String(level_req).slice(0, 40);
  if (effects !== undefined) patch.effects = String(effects).slice(0, 400);
  if (requirements !== undefined) patch.requirements = String(requirements).slice(0, 400);
  // Só o Mestre pode (des)proteger um nó.
  if (typeof is_protected === 'boolean' && req.isMaster) patch.is_protected = is_protected;

  await ref.update(patch);
  const updated = await ref.get();
  res.json({ node: docToObj(updated) });
});

router.delete('/:treeId/nodes/:nodeId', requireTreeAccess('view'), async (req, res) => {
  const snap = await db.collection(SKILL_NODES).doc(req.params.nodeId).get();
  const node = docToObj(snap);
  if (!node || node.tree_id !== req.tree.id) return res.status(404).json({ error: 'Nó não encontrado.' });
  if (!nodeIsDeletable(req, node)) {
    return res.status(403).json({ error: 'Este elemento é protegido ou você não tem permissão para excluí-lo.' });
  }
  await deleteNodeCascade(req.tree.id, node.id); // cascata remove filhos e arestas
  res.json({ ok: true });
});

// ---------------------------------------------------------------------
// Arestas (conexões) — permitem grafos além de simples hierarquia
// ---------------------------------------------------------------------
router.post('/:treeId/edges', requireTreeAccess('add'), async (req, res) => {
  const { source_node_id, target_node_id } = req.body || {};
  if (!source_node_id || !target_node_id) {
    return res.status(400).json({ error: 'source_node_id e target_node_id são obrigatórios.' });
  }
  const edgeId = `${req.tree.id}_${source_node_id}_${target_node_id}`;
  const ref = db.collection(SKILL_EDGES).doc(edgeId);
  try {
    await ref.create({
      tree_id: req.tree.id, source_node_id, target_node_id,
      created_by: req.user.id, created_at: new Date().toISOString(),
    });
  } catch (e) {
    return res.status(409).json({ error: 'Essa conexão já existe.' });
  }
  const snap = await ref.get();
  res.status(201).json({ edge: docToObj(snap) });
});

router.delete('/:treeId/edges/:edgeId', requireTreeAccess('view'), async (req, res) => {
  const ref = db.collection(SKILL_EDGES).doc(req.params.edgeId);
  const snap = await ref.get();
  const edge = docToObj(snap);
  if (!edge || edge.tree_id !== req.tree.id) return res.status(404).json({ error: 'Conexão não encontrada.' });
  if (!req.isMaster && !req.perms.delete && edge.created_by !== req.user.id) {
    return res.status(403).json({ error: 'Sem permissão para remover esta conexão.' });
  }
  await ref.delete();
  res.json({ ok: true });
});

module.exports = router;
