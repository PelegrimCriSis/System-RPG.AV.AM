// =========================================================================
// MÓDULO DE IA — CONSTRUTORA DE SISTEMAS (fundação)
//
// O que este arquivo faz: conversa com a API da Anthropic para transformar
// uma descrição em linguagem natural em um PLANO ESTRUTURADO (JSON),
// guardado como rascunho versionado no Firestore (`aiModules` /
// `aiModuleVersions`). Nunca edita código-fonte, nunca aplica nada ao
// banco "ao vivo" sozinho — publicar é uma ação separada e explícita do
// Mestre (rota /publish), com confirmação obrigatória.
// =========================================================================
const express = require('express');
const { nanoid } = require('nanoid');
const { db } = require('../db/firestore');
const {
  AI_MODULES, AI_MODULE_VERSIONS, AI_CONVERSATIONS, AI_MESSAGES,
  CHARACTER_TEMPLATES, SKILL_TREES, SKILL_NODES, SKILL_EDGES,
} = require('../db/collections');
const { docToObj, docsToArray } = require('../db/helpers');
const { requireAuth } = require('../auth/middleware');
const { isCampaignMaster, getMembership } = require('../permissions/service');

const router = express.Router();
router.use(requireAuth);

const SYSTEM_PROMPT = `Você é o "Construtor de Sistemas" da plataforma de RPG vendetasbb.
Sua função é transformar um pedido em linguagem natural, feito por um Mestre de RPG, em um PLANO
estruturado em JSON — nunca em código, nunca em prosa fora do JSON.

Responda SOMENTE com um JSON válido no formato abaixo, sem nenhum texto antes ou depois:

{
  "module_type": "ficha" | "skill_tree" | "mecanica" | "documento" | "personalizado",
  "name": "nome curto do sistema",
  "summary": "1-2 frases explicando o que foi entendido do pedido",
  "checklist": ["item que será criado", "outro item", "..."],
  "fields": [
    { "id": "chave_unica", "label": "Rótulo", "kind": "texto|numero|barra|checkbox|selecao|lista|texto_longo|atributo|pericia|inventario|habilidade|ritual|calculado", "formula": "opcional, ex: VIGOR * 5", "options": ["opcional, se kind=selecao"] }
  ],
  "skill_tree_seed": {
    "name": "nome da árvore (só se module_type = skill_tree)",
    "nodes": [ { "temp_id": "n1", "parent_temp_id": null, "title": "...", "description": "...", "is_protected": true } ]
  },
  "needs_confirmation_note": "frase de aviso caso a ação seja sensível/irreversível, ou null"
}

Use "fields" quando module_type for "ficha". Use "skill_tree_seed" quando module_type for "skill_tree".
Para "mecanica", "documento" ou "personalizado", preencha checklist e summary e deixe fields/skill_tree_seed vazios.
Nunca invente permissões que apaguem dados existentes sem colocar um needs_confirmation_note.`;

async function callClaude(userPrompt, contextNote) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    const err = new Error('IA não configurada: defina ANTHROPIC_API_KEY no .env do backend para habilitar o Construtor de Sistemas.');
    err.code = 'NO_API_KEY';
    throw err;
  }
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 2000,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: `${contextNote ? contextNote + '\n\n' : ''}Pedido do Mestre: ${userPrompt}` }],
    }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Erro na API da Anthropic (${response.status}): ${text}`);
  }
  const data = await response.json();
  const textBlock = (data.content || []).find((b) => b.type === 'text');
  if (!textBlock) throw new Error('A IA não retornou texto.');
  const cleaned = textBlock.text.trim().replace(/^```json/, '').replace(/```$/, '').trim();
  return JSON.parse(cleaned);
}

// POST /api/ai/generate  { campaign_id, prompt }
router.post('/generate', async (req, res) => {
  const { campaign_id, prompt } = req.body || {};
  if (!prompt) return res.status(400).json({ error: 'Descreva o que deseja criar.' });
  if (campaign_id && !(await getMembership(req.user.id, campaign_id))) {
    return res.status(403).json({ error: 'Você não participa desta campanha.' });
  }

  let contextNote = '';
  if (campaign_id) {
    const [treesSnap, templatesSnap] = await Promise.all([
      db.collection(SKILL_TREES).where('campaign_id', '==', campaign_id).get(),
      db.collection(CHARACTER_TEMPLATES).where('campaign_id', '==', campaign_id).get(),
    ]);
    contextNote = `Contexto da campanha: já existem ${treesSnap.size} skill tree(s) e ${templatesSnap.size} modelo(s) de ficha disponíveis.`;
  }

  try {
    const spec = await callClaude(prompt, contextNote);
    const moduleId = nanoid();
    const now = new Date().toISOString();
    const moduleDoc = {
      campaign_id: campaign_id || null, name: spec.name || 'Novo sistema', description: spec.summary || '',
      module_type: spec.module_type || 'personalizado', status: 'rascunho', spec_json: spec,
      created_by: req.user.id, created_at: now, updated_at: now,
    };
    await db.collection(AI_MODULES).doc(moduleId).create(moduleDoc);
    await db.collection(AI_MODULE_VERSIONS).doc(nanoid()).create({
      module_id: moduleId, version: 1, spec_json: spec, note: 'Geração inicial pela IA',
      created_by: req.user.id, created_at: now,
    });

    res.status(201).json({ module: { id: moduleId, ...moduleDoc }, spec });
  } catch (err) {
    const status = err.code === 'NO_API_KEY' ? 501 : 502;
    res.status(status).json({ error: err.message });
  }
});

router.get('/modules', async (req, res) => {
  const campaignId = req.query.campaign_id;
  const snap = campaignId
    ? await db.collection(AI_MODULES).where('campaign_id', '==', campaignId).get()
    : await db.collection(AI_MODULES).where('created_by', '==', req.user.id).get();
  const modules = docsToArray(snap).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
  res.json({ modules });
});

router.get('/modules/:id', async (req, res) => {
  const snap = await db.collection(AI_MODULES).doc(req.params.id).get();
  const mod = docToObj(snap);
  if (!mod) return res.status(404).json({ error: 'Módulo não encontrado.' });
  const versionsSnap = await db.collection(AI_MODULE_VERSIONS).where('module_id', '==', mod.id).get();
  const versions = docsToArray(versionsSnap).sort((a, b) => b.version - a.version);
  res.json({ module: mod, versions });
});

// Refina um módulo existente com uma nova instrução, criando uma nova versão.
router.post('/modules/:id/refine', async (req, res) => {
  const ref = db.collection(AI_MODULES).doc(req.params.id);
  const snap = await ref.get();
  const mod = docToObj(snap);
  if (!mod) return res.status(404).json({ error: 'Módulo não encontrado.' });
  const { prompt } = req.body || {};
  if (!prompt) return res.status(400).json({ error: 'Descreva o ajuste desejado.' });

  try {
    const contextNote = `Plano atual deste módulo: ${JSON.stringify(mod.spec_json)}\nO Mestre pediu o seguinte ajuste sobre este plano (mantenha o que já está bom, altere só o necessário):`;
    const spec = await callClaude(prompt, contextNote);

    const versionsSnap = await db.collection(AI_MODULE_VERSIONS).where('module_id', '==', mod.id).get();
    const versions = docsToArray(versionsSnap);
    const nextVersion = (versions.reduce((max, v) => Math.max(max, v.version), 0)) + 1;

    await ref.update({ name: spec.name || mod.name, description: spec.summary || mod.description, spec_json: spec, status: 'rascunho', updated_at: new Date().toISOString() });
    await db.collection(AI_MODULE_VERSIONS).doc(nanoid()).create({
      module_id: mod.id, version: nextVersion, spec_json: spec, note: prompt,
      created_by: req.user.id, created_at: new Date().toISOString(),
    });

    const updated = await ref.get();
    res.json({ module: docToObj(updated), spec });
  } catch (err) {
    const status = err.code === 'NO_API_KEY' ? 501 : 502;
    res.status(status).json({ error: err.message });
  }
});

router.post('/modules/:id/versions/:version/restore', async (req, res) => {
  const ref = db.collection(AI_MODULES).doc(req.params.id);
  const snap = await ref.get();
  const mod = docToObj(snap);
  if (!mod) return res.status(404).json({ error: 'Módulo não encontrado.' });

  const versionsSnap = await db.collection(AI_MODULE_VERSIONS).where('module_id', '==', mod.id).get();
  const version = docsToArray(versionsSnap).find((v) => String(v.version) === String(req.params.version));
  if (!version) return res.status(404).json({ error: 'Versão não encontrada.' });

  await ref.update({ spec_json: version.spec_json, status: 'rascunho', updated_at: new Date().toISOString() });
  const updated = await ref.get();
  res.json({ module: docToObj(updated) });
});

// Aplica de fato o plano à plataforma. Ação sensível: exige `confirm: true`
// e, se o módulo pertence a uma campanha, exige que quem publica seja Mestre.
router.post('/modules/:id/publish', async (req, res) => {
  const ref = db.collection(AI_MODULES).doc(req.params.id);
  const snap = await ref.get();
  const mod = docToObj(snap);
  if (!mod) return res.status(404).json({ error: 'Módulo não encontrado.' });
  if (mod.campaign_id && !(await isCampaignMaster(req.user.id, mod.campaign_id))) {
    return res.status(403).json({ error: 'Apenas o Mestre pode publicar sistemas nesta campanha.' });
  }
  if (!req.body || req.body.confirm !== true) {
    return res.status(400).json({
      error: 'Confirmação necessária.', confirmation_required: true,
      message: `Isso vai criar "${mod.name}" como um sistema real na campanha. Deseja continuar?`,
    });
  }

  const spec = mod.spec_json;
  let created = null;
  const now = new Date().toISOString();

  if (spec.module_type === 'ficha' && Array.isArray(spec.fields)) {
    const templateId = nanoid();
    await db.collection(CHARACTER_TEMPLATES).doc(templateId).create({
      campaign_id: mod.campaign_id, name: spec.name, description: spec.summary || '',
      schema_json: { fields: spec.fields }, created_by: req.user.id, created_at: now, updated_at: now,
    });
    created = { type: 'character_template', id: templateId };
  } else if (spec.module_type === 'skill_tree' && spec.skill_tree_seed) {
    const treeId = nanoid();
    await db.collection(SKILL_TREES).doc(treeId).create({
      campaign_id: mod.campaign_id, name: spec.skill_tree_seed.name || spec.name,
      description: spec.summary || '', created_by: req.user.id, created_at: now, updated_at: now,
    });

    const idMap = {};
    (spec.skill_tree_seed.nodes || []).forEach((n) => { idMap[n.temp_id] = nanoid(); });

    const batch = db.batch();
    (spec.skill_tree_seed.nodes || []).forEach((n) => {
      const nodeRef = db.collection(SKILL_NODES).doc(idMap[n.temp_id]);
      batch.set(nodeRef, {
        tree_id: treeId, parent_id: n.parent_temp_id ? idMap[n.parent_temp_id] : null,
        title: n.title, description: n.description || '', type: 'topico',
        position_x: 0, position_y: 0, created_by: req.user.id,
        is_protected: !!n.is_protected, layer: 'base', created_at: now, updated_at: now,
      });
      if (n.parent_temp_id) {
        const edgeId = `${treeId}_${idMap[n.parent_temp_id]}_${idMap[n.temp_id]}`;
        batch.set(db.collection(SKILL_EDGES).doc(edgeId), {
          tree_id: treeId, source_node_id: idMap[n.parent_temp_id], target_node_id: idMap[n.temp_id],
          created_by: req.user.id, created_at: now,
        });
      }
    });
    await batch.commit();
    created = { type: 'skill_tree', id: treeId };
  } else {
    // Tipos ainda sem publicação automática (mecânica/documento/personalizado):
    // é mais honesto dizer isso claramente do que marcar como "publicado"
    // sem criar nada de verdade na campanha.
    return res.status(422).json({
      error: `Sistemas do tipo "${spec.module_type}" ainda não têm publicação automática nesta fase da plataforma. O plano continua salvo como rascunho — use-o como roteiro manual por enquanto.`,
    });
  }

  await ref.update({ status: 'publicado', updated_at: now });
  const updated = await ref.get();
  res.json({ ok: true, module: docToObj(updated), created });
});

// ---------------------------------------------------------------------
// Conversa livre com a IA (aba "Conversar com a IA")
// ---------------------------------------------------------------------
router.post('/chat', async (req, res) => {
  const { conversation_id, campaign_id, message } = req.body || {};
  if (!message) return res.status(400).json({ error: 'Mensagem vazia.' });

  let convId = conversation_id;
  if (!convId) {
    convId = nanoid();
    await db.collection(AI_CONVERSATIONS).doc(convId).create({
      campaign_id: campaign_id || null, user_id: req.user.id, title: message.slice(0, 60),
      created_at: new Date().toISOString(),
    });
  }
  await db.collection(AI_MESSAGES).doc(nanoid()).create({
    conversation_id: convId, role: 'user', content: message, created_at: new Date().toISOString(),
  });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(501).json({ error: 'IA não configurada: defina ANTHROPIC_API_KEY no .env do backend.', conversation_id: convId });
  }

  try {
    const historySnap = await db.collection(AI_MESSAGES).where('conversation_id', '==', convId).get();
    const history = docsToArray(historySnap).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 1000,
        system: 'Você é o assistente de Mestre da plataforma vendetasbb. Ajude com ideias de campanha, lore, NPCs e regras. Se o pedido for para CRIAR um sistema/ficha/árvore de verdade, oriente o usuário a usar o botão "Criar" do Construtor de Sistemas em vez de responder aqui.',
        messages: history.map((m) => ({ role: m.role, content: m.content })),
      }),
    });
    const data = await response.json();
    const textBlock = (data.content || []).find((b) => b.type === 'text');
    const replyText = textBlock ? textBlock.text : 'Não consegui gerar uma resposta.';
    await db.collection(AI_MESSAGES).doc(nanoid()).create({
      conversation_id: convId, role: 'assistant', content: replyText, created_at: new Date().toISOString(),
    });
    res.json({ conversation_id: convId, reply: replyText });
  } catch (err) {
    res.status(502).json({ error: err.message, conversation_id: convId });
  }
});

router.get('/conversations/:id/messages', async (req, res) => {
  const snap = await db.collection(AI_MESSAGES).where('conversation_id', '==', req.params.id).get();
  const messages = docsToArray(snap).sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
  res.json({ messages });
});

module.exports = router;
