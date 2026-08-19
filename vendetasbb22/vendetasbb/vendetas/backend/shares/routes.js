const express = require('express');
const { nanoid } = require('nanoid');
const { db } = require('../db/firestore');
const { SHARES } = require('../db/collections');
const { docToObj, docsToArray } = require('../db/helpers');
const { requireAuth } = require('../auth/middleware');
const { isCampaignMaster, getEffectivePermissions } = require('../permissions/service');

const router = express.Router();
router.use(requireAuth);

// ID determinístico: compartilhar o mesmo recurso com o mesmo alvo duas
// vezes ATUALIZA o registro existente em vez de duplicar (item "não
// duplicar dados" da revisão).
function shareDocId(resourceType, resourceId, targetType, targetId) {
  return `${resourceType}__${resourceId}__${targetType}__${targetId}`;
}

// Só quem já tem "admin" (ou é Mestre) sobre um recurso pode compartilhá-lo
// e definir as permissões de outros — evita jogador dar poder a si mesmo.
async function requireAdminOnResource(req, res, next) {
  const { campaign_id, resource_type, resource_id } = req.body || {};
  if (!campaign_id || !resource_type || !resource_id) {
    return res.status(400).json({ error: 'campaign_id, resource_type e resource_id são obrigatórios.' });
  }
  if (await isCampaignMaster(req.user.id, campaign_id)) return next();
  const perms = await getEffectivePermissions({ userId: req.user.id, campaignId: campaign_id, resourceType: resource_type, resourceId: resource_id });
  if (!perms.admin) return res.status(403).json({ error: 'Você não pode compartilhar este recurso.' });
  next();
}

// Cria/atualiza um compartilhamento. target_type: campaign | user
router.post('/', requireAdminOnResource, async (req, res) => {
  const {
    resource_type, resource_id, target_type, target_id,
    can_view = true, can_add = false, can_edit = false, can_delete = false, can_admin = false,
  } = req.body;

  const id = shareDocId(resource_type, resource_id, target_type, target_id);
  const shareDoc = {
    resource_type, resource_id, target_type, target_id,
    can_view: !!can_view, can_add: !!can_add, can_edit: !!can_edit, can_delete: !!can_delete, can_admin: !!can_admin,
    created_by: req.user.id, created_at: new Date().toISOString(),
  };
  await db.collection(SHARES).doc(id).set(shareDoc); // set = cria ou substitui o mesmo compartilhamento, nunca duplica
  res.status(201).json({ share: { id, ...shareDoc } });
});

router.get('/', async (req, res) => {
  const { resource_type, resource_id } = req.query;
  if (!resource_type || !resource_id) {
    return res.status(400).json({ error: 'resource_type e resource_id são obrigatórios.' });
  }
  const snap = await db.collection(SHARES).where('resource_type', '==', resource_type).where('resource_id', '==', resource_id).get();
  res.json({ shares: docsToArray(snap) });
});

router.delete('/:shareId', async (req, res) => {
  const ref = db.collection(SHARES).doc(req.params.shareId);
  const snap = await ref.get();
  const share = docToObj(snap);
  if (!share) return res.status(404).json({ error: 'Compartilhamento não encontrado.' });

  // Reaproveita a mesma checagem: só quem tem admin no recurso pode revogar.
  req.body = { campaign_id: req.query.campaign_id, resource_type: share.resource_type, resource_id: share.resource_id };
  await requireAdminOnResource(req, res, async () => {
    await ref.delete();
    res.json({ ok: true });
  });
});

module.exports = router;
