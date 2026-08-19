const express = require('express');
const { nanoid } = require('nanoid');
const { db } = require('../db/firestore');
const { CHARACTER_TEMPLATES, CHARACTERS } = require('../db/collections');
const { docToObj, docsToArray } = require('../db/helpers');
const { requireAuth } = require('../auth/middleware');
const { isCampaignMaster, getEffectivePermissions, getMembership } = require('../permissions/service');

const router = express.Router();
router.use(requireAuth);

// ---------------------------------------------------------------------
// Modelos de ficha (templates). schema_json define os campos — a
// estrutura real (atributos, perícias, NEX, etc.) fica a seu critério.
// ---------------------------------------------------------------------
router.get('/templates', async (req, res) => {
  const campaignId = req.query.campaign_id;
  if (campaignId && !(await getMembership(req.user.id, campaignId))) {
    return res.status(403).json({ error: 'Você não participa desta campanha.' });
  }
  const col = db.collection(CHARACTER_TEMPLATES);
  const queries = campaignId
    ? [col.where('campaign_id', '==', campaignId).get(), col.where('campaign_id', '==', null).get()]
    : [col.where('campaign_id', '==', null).get()];
  const snaps = await Promise.all(queries);
  const merged = new Map();
  snaps.forEach((s) => docsToArray(s).forEach((t) => merged.set(t.id, t)));
  res.json({ templates: Array.from(merged.values()) });
});

router.post('/templates', async (req, res) => {
  const { campaign_id, name, description, schema_json } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Nome do modelo é obrigatório.' });
  if (campaign_id && !(await isCampaignMaster(req.user.id, campaign_id))) {
    return res.status(403).json({ error: 'Apenas o Mestre pode criar modelos de ficha para a campanha.' });
  }
  const id = nanoid();
  const now = new Date().toISOString();
  await db.collection(CHARACTER_TEMPLATES).doc(id).create({
    campaign_id: campaign_id || null, name, description: description || '',
    schema_json: schema_json || { fields: [] }, created_by: req.user.id,
    created_at: now, updated_at: now,
  });
  const snap = await db.collection(CHARACTER_TEMPLATES).doc(id).get();
  res.status(201).json({ template: docToObj(snap) });
});

async function canManageTemplate(userId, template) {
  if (!template) return false;
  if (template.campaign_id) return isCampaignMaster(userId, template.campaign_id);
  return template.created_by === userId;
}

// Modelo isolado — necessário para a ficha carregar o schema certo e para
// abrir o Editor de Modelos numa página própria.
router.get('/templates/:templateId', async (req, res) => {
  const snap = await db.collection(CHARACTER_TEMPLATES).doc(req.params.templateId).get();
  const template = docToObj(snap);
  if (!template) return res.status(404).json({ error: 'Modelo não encontrado.' });
  if (template.campaign_id && !(await getMembership(req.user.id, template.campaign_id))) {
    return res.status(403).json({ error: 'Você não participa desta campanha.' });
  }
  res.json({ template });
});

router.patch('/templates/:templateId', async (req, res) => {
  const ref = db.collection(CHARACTER_TEMPLATES).doc(req.params.templateId);
  const snap = await ref.get();
  const template = docToObj(snap);
  if (!template) return res.status(404).json({ error: 'Modelo não encontrado.' });
  if (!(await canManageTemplate(req.user.id, template))) {
    return res.status(403).json({ error: 'Sem permissão para editar este modelo.' });
  }
  const { name, description, schema_json } = req.body || {};
  const patch = { updated_at: new Date().toISOString() };
  if (name !== undefined) patch.name = name;
  if (description !== undefined) patch.description = description;
  if (schema_json !== undefined) patch.schema_json = schema_json;
  await ref.update(patch);
  const updated = await ref.get();
  res.json({ template: docToObj(updated) });
});

router.delete('/templates/:templateId', async (req, res) => {
  const ref = db.collection(CHARACTER_TEMPLATES).doc(req.params.templateId);
  const snap = await ref.get();
  const template = docToObj(snap);
  if (!template) return res.status(404).json({ error: 'Modelo não encontrado.' });
  if (!(await canManageTemplate(req.user.id, template))) {
    return res.status(403).json({ error: 'Sem permissão para excluir este modelo.' });
  }
  await ref.delete();
  res.json({ ok: true });
});

// ---------------------------------------------------------------------
// Fichas
// ---------------------------------------------------------------------
async function canViewCharacter(userId, character) {
  if (character.owner_id === userId) return true;
  if (character.campaign_id && (await isCampaignMaster(userId, character.campaign_id))) return true;
  if (character.campaign_id) {
    const perms = await getEffectivePermissions({ userId, campaignId: character.campaign_id, resourceType: 'character', resourceId: character.id });
    return perms.view;
  }
  return false;
}
async function canEditCharacter(userId, character) {
  if (character.owner_id === userId) return true;
  if (character.campaign_id && (await isCampaignMaster(userId, character.campaign_id))) return true;
  if (character.campaign_id) {
    const perms = await getEffectivePermissions({ userId, campaignId: character.campaign_id, resourceType: 'character', resourceId: character.id });
    return perms.edit;
  }
  return false;
}

router.get('/', async (req, res) => {
  const campaignId = req.query.campaign_id;
  let rows;
  if (campaignId) {
    if (!(await getMembership(req.user.id, campaignId))) {
      return res.status(403).json({ error: 'Você não participa desta campanha.' });
    }
    const snap = await db.collection(CHARACTERS).where('campaign_id', '==', campaignId).get();
    rows = docsToArray(snap);
  } else {
    const snap = await db.collection(CHARACTERS).where('owner_id', '==', req.user.id).get();
    rows = docsToArray(snap);
  }
  const visible = [];
  for (const c of rows) {
    if (await canViewCharacter(req.user.id, c)) visible.push(c);
  }
  res.json({ characters: visible });
});

router.post('/', async (req, res) => {
  const { campaign_id, template_id, name, data } = req.body || {};
  if (campaign_id && !(await getMembership(req.user.id, campaign_id))) {
    return res.status(403).json({ error: 'Você não participa desta campanha.' });
  }
  const id = nanoid();
  const now = new Date().toISOString();
  await db.collection(CHARACTERS).doc(id).create({
    campaign_id: campaign_id || null, template_id: template_id || null, owner_id: req.user.id,
    name: name || 'Sem nome', data_json: data || {}, locked_fields_json: [],
    created_at: now, updated_at: now,
  });
  const snap = await db.collection(CHARACTERS).doc(id).get();
  res.status(201).json({ character: docToObj(snap) });
});

router.get('/:characterId', async (req, res) => {
  const snap = await db.collection(CHARACTERS).doc(req.params.characterId).get();
  const character = docToObj(snap);
  if (!character) return res.status(404).json({ error: 'Ficha não encontrada.' });
  if (!(await canViewCharacter(req.user.id, character))) return res.status(403).json({ error: 'Sem permissão para ver esta ficha.' });
  res.json({ character });
});

router.patch('/:characterId', async (req, res) => {
  const ref = db.collection(CHARACTERS).doc(req.params.characterId);
  const snap = await ref.get();
  const character = docToObj(snap);
  if (!character) return res.status(404).json({ error: 'Ficha não encontrada.' });
  if (!(await canEditCharacter(req.user.id, character))) return res.status(403).json({ error: 'Sem permissão para editar esta ficha.' });

  const { name, data, locked_fields } = req.body || {};
  const isMaster = character.campaign_id && (await isCampaignMaster(req.user.id, character.campaign_id));

  const patch = { updated_at: new Date().toISOString() };
  if (name !== undefined) patch.name = name;

  if (data && (isMaster || character.owner_id === req.user.id)) {
    const locked = character.locked_fields_json || [];
    const incoming = { ...data };
    // Dono comum não pode alterar campos que o Mestre travou; o Mestre pode.
    if (!isMaster) locked.forEach((key) => delete incoming[key]);
    patch.data_json = { ...(character.data_json || {}), ...incoming };
  }

  if (isMaster && Array.isArray(locked_fields)) {
    patch.locked_fields_json = locked_fields;
  }

  await ref.update(patch);
  const updated = await ref.get();
  res.json({ character: docToObj(updated) });
});

router.delete('/:characterId', async (req, res) => {
  const ref = db.collection(CHARACTERS).doc(req.params.characterId);
  const snap = await ref.get();
  const character = docToObj(snap);
  if (!character) return res.status(404).json({ error: 'Ficha não encontrada.' });
  const isMaster = character.campaign_id && (await isCampaignMaster(req.user.id, character.campaign_id));
  if (character.owner_id !== req.user.id && !isMaster) {
    return res.status(403).json({ error: 'Sem permissão para excluir esta ficha.' });
  }
  await ref.delete();
  res.json({ ok: true });
});

module.exports = router;
