const express = require('express');
const { nanoid } = require('nanoid');
const { db } = require('../db/firestore');
const {
  CAMPAIGNS, CAMPAIGN_MEMBERS, CAMPAIGN_INVITES, CHARACTERS, SKILL_TREES,
  AI_MODULES, AI_MODULE_VERSIONS, SHARES, USERS, USERNAME_INDEX, EMAIL_INDEX,
} = require('../db/collections');
const { docToObj, docsToArray, batchDeleteRefs } = require('../db/helpers');
const { requireAuth } = require('../auth/middleware');
const { isCampaignMaster, getMembership, memberDocId } = require('../permissions/service');
const { deleteTreeCascade } = require('../skill-trees/cascade');

const router = express.Router();
router.use(requireAuth);

async function getUsersByIds(ids) {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return new Map();
  const snaps = await Promise.all(uniqueIds.map((id) => db.collection(USERS).doc(id).get()));
  const map = new Map();
  snaps.forEach((s) => { if (s.exists) map.set(s.id, s.data()); });
  return map;
}

// Campos "ricos" da campanha (Etapas 1–4 do Campaign Builder). São todos
// opcionais e aditivos — campanhas criadas antes desta mudança simplesmente
// não têm essas chaves no documento, e o frontend trata isso com defaults.
// `master_notes` é o único campo privado: só volta na resposta da API para
// quem é Mestre da campanha (checado abaixo, nunca só no frontend).
function pickRichFields(body) {
  const out = {};
  if (body.subtitle !== undefined) out.subtitle = String(body.subtitle || '').slice(0, 160);
  if (body.theme_color !== undefined) out.theme_color = body.theme_color || null;
  if (body.icon !== undefined) out.icon = String(body.icon || '').slice(0, 4);
  if (body.system !== undefined && body.system && typeof body.system === 'object') {
    const { type, name: sysName, description: sysDesc } = body.system;
    out.system = {
      type: ['proprio', 'd20', 'personalizado', 'outro'].includes(type) ? type : 'proprio',
      name: String(sysName || '').slice(0, 120),
      description: String(sysDesc || '').slice(0, 2000),
    };
  }
  if (body.world !== undefined && body.world && typeof body.world === 'object') {
    const w = body.world;
    out.world = {
      setting: String(w.setting || '').slice(0, 2000),
      era: String(w.era || '').slice(0, 200),
      location: String(w.location || '').slice(0, 200),
      universe: String(w.universe || '').slice(0, 200),
      special_rules: String(w.special_rules || '').slice(0, 2000),
      factions: String(w.factions || '').slice(0, 2000),
    };
  }
  if (body.master_notes !== undefined) out.master_notes = String(body.master_notes || '').slice(0, 4000);
  return out;
}

async function campaignWithMembers(campaignId, viewerRole) {
  const campaignSnap = await db.collection(CAMPAIGNS).doc(campaignId).get();
  const campaign = docToObj(campaignSnap);
  if (!campaign) return null;

  const membersSnap = await db.collection(CAMPAIGN_MEMBERS).where('campaign_id', '==', campaignId).get();
  const memberRows = docsToArray(membersSnap);
  const usersById = await getUsersByIds(memberRows.map((m) => m.user_id));

  const members = memberRows.map((m) => {
    const u = usersById.get(m.user_id) || {};
    return { role: m.role, user_id: m.user_id, username: u.username, display_name: u.display_name };
  });

  const result = { ...campaign, members };
  if (viewerRole !== 'mestre') delete result.master_notes;
  return result;
}

// Só retorna campanhas em que o usuário logado participa (dono ou membro).
// Isso é checado no backend — trocar o ID na URL não expõe campanha alheia.
router.get('/', async (req, res) => {
  const membershipsSnap = await db.collection(CAMPAIGN_MEMBERS).where('user_id', '==', req.user.id).get();
  const memberships = docsToArray(membershipsSnap);
  if (memberships.length === 0) return res.json({ campaigns: [] });

  const campaignSnaps = await Promise.all(memberships.map((m) => db.collection(CAMPAIGNS).doc(m.campaign_id).get()));
  const roleByCampaign = new Map(memberships.map((m) => [m.campaign_id, m.role]));

  const campaigns = campaignSnaps
    .filter((s) => s.exists)
    .map((s) => {
      const role = roleByCampaign.get(s.id);
      const obj = { ...docToObj(s), my_role: role };
      if (role !== 'mestre') delete obj.master_notes;
      return obj;
    })
    .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));

  res.json({ campaigns });
});

router.post('/', async (req, res) => {
  const { name, description, cover_image } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Nome da campanha é obrigatório.' });

  const id = nanoid();
  const now = new Date().toISOString();
  await db.collection(CAMPAIGNS).doc(id).create({
    name, description: description || '', cover_image: cover_image || null,
    owner_id: req.user.id, created_at: now, updated_at: now,
    ...pickRichFields(req.body || {}),
  });
  await db.collection(CAMPAIGN_MEMBERS).doc(memberDocId(id, req.user.id)).create({
    campaign_id: id, user_id: req.user.id, role: 'mestre', joined_at: now,
  });

  res.status(201).json({ campaign: await campaignWithMembers(id, 'mestre') });
});

// Middleware local: garante que o usuário é membro da campanha antes de
// deixar seguir para as rotas com :campaignId.
async function requireMembership(req, res, next) {
  const membership = await getMembership(req.user.id, req.params.campaignId);
  if (!membership) {
    return res.status(403).json({ error: 'Você não participa desta campanha.' });
  }
  req.membership = membership;
  next();
}

router.get('/:campaignId', requireMembership, async (req, res) => {
  const campaign = await campaignWithMembers(req.params.campaignId, req.membership.role);
  if (!campaign) return res.status(404).json({ error: 'Campanha não encontrada.' });
  res.json({ campaign, my_role: req.membership.role });
});

router.patch('/:campaignId', requireMembership, async (req, res) => {
  if (!(await isCampaignMaster(req.user.id, req.params.campaignId))) {
    return res.status(403).json({ error: 'Apenas o Mestre pode editar a campanha.' });
  }
  const { name, description, cover_image } = req.body || {};
  const patch = { updated_at: new Date().toISOString(), ...pickRichFields(req.body || {}) };
  if (name !== undefined) patch.name = name;
  if (description !== undefined) patch.description = description;
  if (cover_image !== undefined) patch.cover_image = cover_image;
  await db.collection(CAMPAIGNS).doc(req.params.campaignId).update(patch);
  res.json({ campaign: await campaignWithMembers(req.params.campaignId, 'mestre') });
});

// Exclusão de campanha é uma ação explícita e irreversível do usuário —
// nunca acontece automaticamente. Apaga em cascata tudo que pertence só
// a essa campanha: membros, convites, fichas, árvores (+ nós/arestas) e
// os módulos de IA associados, além de compartilhamentos sobre eles.
router.delete('/:campaignId', requireMembership, async (req, res) => {
  const campaignId = req.params.campaignId;
  if (!(await isCampaignMaster(req.user.id, campaignId))) {
    return res.status(403).json({ error: 'Apenas o Mestre pode excluir a campanha.' });
  }

  const [membersSnap, invitesSnap, charactersSnap, treesSnap, modulesSnap] = await Promise.all([
    db.collection(CAMPAIGN_MEMBERS).where('campaign_id', '==', campaignId).get(),
    db.collection(CAMPAIGN_INVITES).where('campaign_id', '==', campaignId).get(),
    db.collection(CHARACTERS).where('campaign_id', '==', campaignId).get(),
    db.collection(SKILL_TREES).where('campaign_id', '==', campaignId).get(),
    db.collection(AI_MODULES).where('campaign_id', '==', campaignId).get(),
  ]);

  for (const tree of treesSnap.docs) {
    await deleteTreeCascade(tree.id); // cascata própria (nós, arestas, etc.)
  }

  const characterIds = charactersSnap.docs.map((d) => d.id);
  const characterShares = characterIds.length
    ? await Promise.all(characterIds.map((id) => db.collection(SHARES).where('resource_type', '==', 'character').where('resource_id', '==', id).get()))
    : [];

  const moduleIds = modulesSnap.docs.map((d) => d.id);
  const versionSnaps = moduleIds.length
    ? await Promise.all(moduleIds.map((id) => db.collection(AI_MODULE_VERSIONS).where('module_id', '==', id).get()))
    : [];

  const refs = [
    ...membersSnap.docs.map((d) => d.ref),
    ...invitesSnap.docs.map((d) => d.ref),
    ...charactersSnap.docs.map((d) => d.ref),
    ...modulesSnap.docs.map((d) => d.ref),
    ...characterShares.flatMap((s) => s.docs.map((d) => d.ref)),
    ...versionSnaps.flatMap((s) => s.docs.map((d) => d.ref)),
    db.collection(CAMPAIGNS).doc(campaignId),
  ];
  await batchDeleteRefs(db, refs);

  res.json({ ok: true });
});

// Convidar um usuário existente (por username ou email) diretamente para
// a campanha. Só o Mestre convida.
router.post('/:campaignId/invite', requireMembership, async (req, res) => {
  const campaignId = req.params.campaignId;
  if (!(await isCampaignMaster(req.user.id, campaignId))) {
    return res.status(403).json({ error: 'Apenas o Mestre pode convidar jogadores.' });
  }
  const { identifier, role } = req.body || {};
  if (!identifier) return res.status(400).json({ error: 'Informe usuário ou e-mail do convidado.' });
  const finalRole = role === 'convidado' ? 'convidado' : 'jogador';

  const key = String(identifier).trim().toLowerCase();
  const [byUsername, byEmail] = await Promise.all([
    db.collection(USERNAME_INDEX).doc(key).get(),
    db.collection(EMAIL_INDEX).doc(key).get(),
  ]);
  const invitedUserId = byUsername.exists ? byUsername.data().user_id : byEmail.exists ? byEmail.data().user_id : null;

  if (invitedUserId) {
    const already = await getMembership(invitedUserId, campaignId);
    if (already) return res.status(409).json({ error: 'Este usuário já participa da campanha.' });
    await db.collection(CAMPAIGN_MEMBERS).doc(memberDocId(campaignId, invitedUserId)).set({
      campaign_id: campaignId, user_id: invitedUserId, role: finalRole, joined_at: new Date().toISOString(),
    });
    return res.json({ ok: true, status: 'adicionado_direto' });
  }

  // Usuário ainda não existe na plataforma: guarda como convite pendente.
  await db.collection(CAMPAIGN_INVITES).doc(nanoid()).create({
    campaign_id: campaignId, invited_by: req.user.id, identifier, role: finalRole,
    status: 'pendente', created_at: new Date().toISOString(),
  });
  res.json({ ok: true, status: 'convite_pendente' });
});

router.get('/:campaignId/invites', requireMembership, async (req, res) => {
  if (!(await isCampaignMaster(req.user.id, req.params.campaignId))) {
    return res.status(403).json({ error: 'Apenas o Mestre pode ver convites pendentes.' });
  }
  const snap = await db.collection(CAMPAIGN_INVITES)
    .where('campaign_id', '==', req.params.campaignId)
    .where('status', '==', 'pendente')
    .get();
  res.json({ invites: docsToArray(snap) });
});

router.patch('/:campaignId/members/:userId', requireMembership, async (req, res) => {
  if (!(await isCampaignMaster(req.user.id, req.params.campaignId))) {
    return res.status(403).json({ error: 'Apenas o Mestre pode alterar papéis de membros.' });
  }
  const { role } = req.body || {};
  if (!['mestre', 'jogador', 'convidado'].includes(role)) {
    return res.status(400).json({ error: 'Papel inválido.' });
  }
  await db.collection(CAMPAIGN_MEMBERS).doc(memberDocId(req.params.campaignId, req.params.userId)).update({ role });
  res.json({ ok: true });
});

router.delete('/:campaignId/members/:userId', requireMembership, async (req, res) => {
  const isMaster = await isCampaignMaster(req.user.id, req.params.campaignId);
  if (!isMaster && req.user.id !== req.params.userId) {
    return res.status(403).json({ error: 'Sem permissão para remover este membro.' });
  }
  await db.collection(CAMPAIGN_MEMBERS).doc(memberDocId(req.params.campaignId, req.params.userId)).delete();
  res.json({ ok: true });
});

module.exports = { router, requireMembership };
