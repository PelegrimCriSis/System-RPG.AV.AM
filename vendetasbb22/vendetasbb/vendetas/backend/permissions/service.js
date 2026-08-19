// =========================================================================
// SERVIÇO DE PERMISSÕES (Firestore)
// Ponto único de verdade sobre "quem pode fazer o quê". Todo módulo novo
// deve reaproveitar estas funções em vez de reimplementar a própria
// lógica de permissão. Todas as funções são assíncronas — sempre `await`.
// =========================================================================
const { db } = require('../db/firestore');
const { CAMPAIGNS, CAMPAIGN_MEMBERS, SHARES } = require('../db/collections');
const { docToObj, docsToArray } = require('../db/helpers');

const EMPTY = { view: false, add: false, edit: false, delete: false, admin: false };
const FULL = { view: true, add: true, edit: true, delete: true, admin: true };

function memberDocId(campaignId, userId) {
  return `${campaignId}_${userId}`;
}

async function getMembership(userId, campaignId) {
  const snap = await db.collection(CAMPAIGN_MEMBERS).doc(memberDocId(campaignId, userId)).get();
  return docToObj(snap);
}

async function isCampaignMaster(userId, campaignId) {
  const campaignSnap = await db.collection(CAMPAIGNS).doc(campaignId).get();
  const campaign = docToObj(campaignSnap);
  if (campaign && campaign.owner_id === userId) return true;
  const membership = await getMembership(userId, campaignId);
  return !!membership && membership.role === 'mestre';
}

function defaultRolePermissions(role) {
  switch (role) {
    case 'mestre':
      return { ...FULL };
    case 'jogador':
      return { view: true, add: true, edit: false, delete: false, admin: false };
    case 'convidado':
      return { view: true, add: false, edit: false, delete: false, admin: false };
    default:
      return { ...EMPTY };
  }
}

function mergePermissions(a, b) {
  return {
    view: a.view || b.view,
    add: a.add || b.add,
    edit: a.edit || b.edit,
    delete: a.delete || b.delete,
    admin: a.admin || b.admin,
  };
}

function rowToPerm(row) {
  return {
    view: !!row.can_view,
    add: !!row.can_add,
    edit: !!row.can_edit,
    delete: !!row.can_delete,
    admin: !!row.can_admin,
  };
}

// Busca compartilhamentos que se aplicam ao usuário para um recurso
// específico: por campanha inteira ou pelo user_id direto. Duas consultas
// simples (cada uma só com filtros de igualdade) e depois combina em
// memória — assim nenhum índice composto manual é necessário no Firestore.
async function getShareGrants(userId, campaignId, resourceType, resourceId) {
  const col = db.collection(SHARES);
  const queries = [
    col.where('resource_type', '==', resourceType).where('resource_id', '==', resourceId).where('target_type', '==', 'user').where('target_id', '==', userId).get(),
  ];
  if (campaignId) {
    queries.push(
      col.where('resource_type', '==', resourceType).where('resource_id', '==', resourceId).where('target_type', '==', 'campaign').where('target_id', '==', campaignId).get()
    );
  }
  const snaps = await Promise.all(queries);
  let acc = { ...EMPTY };
  snaps.forEach((snap) => docsToArray(snap).forEach((row) => { acc = mergePermissions(acc, rowToPerm(row)); }));
  return acc;
}

// Calcula a permissão efetiva de um usuário sobre um recurso dentro de
// uma campanha, já combinando: papel na campanha + compartilhamentos.
async function getEffectivePermissions({ userId, campaignId, resourceType, resourceId }) {
  if (await isCampaignMaster(userId, campaignId)) return { ...FULL };

  const membership = await getMembership(userId, campaignId);
  const base = membership ? defaultRolePermissions(membership.role) : { ...EMPTY };
  const shareGrants = resourceId
    ? await getShareGrants(userId, campaignId, resourceType, resourceId)
    : { ...EMPTY };

  return mergePermissions(base, shareGrants);
}

function isSiteAdmin(user) {
  return !!(user && user.is_site_admin);
}

module.exports = {
  memberDocId,
  isCampaignMaster,
  getMembership,
  defaultRolePermissions,
  getEffectivePermissions,
  isSiteAdmin,
};
