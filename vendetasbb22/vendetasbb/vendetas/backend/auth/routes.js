const express = require('express');
const bcrypt = require('bcryptjs');
const { nanoid } = require('nanoid');
const { db, FieldValue } = require('../db/firestore');
const { USERS, USERNAME_INDEX, EMAIL_INDEX, PASSWORD_RESETS, SETTINGS } = require('../db/collections');
const { docToObj } = require('../db/helpers');
const { signToken } = require('./jwt');
const { requireAuth } = require('./middleware');

const router = express.Router();

function normalize(s) {
  return String(s || '').trim().toLowerCase();
}

async function getRegistrationEnabled() {
  const snap = await db.collection(SETTINGS).doc('platform').get();
  if (!snap.exists) return true; // valor padrão até a inicialização segura rodar
  const data = snap.data();
  return data.registration_enabled !== false;
}

// Busca um usuário por username OU e-mail usando os índices de unicidade
// (evita precisar de uma query composta e garante leitura O(1)).
async function findUserByIdentifier(identifier) {
  const key = normalize(identifier);
  const [byUsername, byEmail] = await Promise.all([
    db.collection(USERNAME_INDEX).doc(key).get(),
    db.collection(EMAIL_INDEX).doc(key).get(),
  ]);
  const userId = byUsername.exists ? byUsername.data().user_id : byEmail.exists ? byEmail.data().user_id : null;
  if (!userId) return null;
  const userSnap = await db.collection(USERS).doc(userId).get();
  return docToObj(userSnap);
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  if (!(await getRegistrationEnabled())) {
    return res.status(403).json({ error: 'O cadastro está desabilitado pelo administrador.' });
  }
  const { username, email, password, display_name } = req.body || {};
  if (!username || !email || !password) {
    return res.status(400).json({ error: 'Usuário, e-mail e senha são obrigatórios.' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'A senha deve ter pelo menos 8 caracteres.' });
  }

  const usernameKey = normalize(username);
  const emailKey = normalize(email);
  const usernameRef = db.collection(USERNAME_INDEX).doc(usernameKey);
  const emailRef = db.collection(EMAIL_INDEX).doc(emailKey);
  const id = nanoid();

  // `create()` no Firestore falha atomicamente se o documento já existir —
  // é assim que garantimos unicidade real de username/e-mail sem duas
  // pessoas conseguirem se cadastrar com o mesmo valor ao mesmo tempo
  // (evita o problema de "registros duplicados" pedido na revisão).
  try {
    await usernameRef.create({ user_id: id });
  } catch (err) {
    return res.status(409).json({ error: 'Nome de usuário já está em uso.' });
  }
  try {
    await emailRef.create({ user_id: id });
  } catch (err) {
    await usernameRef.delete().catch(() => {});
    return res.status(409).json({ error: 'E-mail já cadastrado.' });
  }

  const hash = bcrypt.hashSync(password, 12);
  const now = new Date().toISOString();
  const userDoc = {
    username,
    email,
    password_hash: hash,
    display_name: display_name || username,
    is_site_admin: false,
    created_at: now,
    updated_at: now,
  };

  try {
    await db.collection(USERS).doc(id).create(userDoc);
  } catch (err) {
    // Se por algum motivo a criação do usuário falhar, desfaz os índices
    // para não deixar "lixo" que bloquearia esse username/e-mail para sempre.
    await Promise.all([usernameRef.delete().catch(() => {}), emailRef.delete().catch(() => {})]);
    console.error('Erro ao criar usuário:', err);
    return res.status(503).json({ error: 'Erro de conexão com o banco de dados. Tente novamente.' });
  }

  const safeUser = { id, username, email, display_name: userDoc.display_name, is_site_admin: false };
  const token = signToken(safeUser);
  res.status(201).json({ token, user: safeUser });
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { identifier, password } = req.body || {};
  if (!identifier || !password) {
    return res.status(400).json({ error: 'Informe usuário/e-mail e senha.' });
  }

  let user;
  try {
    user = await findUserByIdentifier(identifier);
  } catch (err) {
    console.error('Erro ao consultar Firestore no login:', err);
    return res.status(503).json({ error: 'Erro de conexão com o banco de dados. Tente novamente.' });
  }

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    // Mensagem genérica de propósito: não revela se o usuário existe ou não.
    return res.status(401).json({ error: 'Usuário/e-mail ou senha incorretos.' });
  }

  const safeUser = {
    id: user.id,
    username: user.username,
    email: user.email,
    display_name: user.display_name,
    is_site_admin: user.is_site_admin,
  };
  const token = signToken(safeUser);
  res.json({ token, user: safeUser });
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

// POST /api/auth/forgot-password
// Gera um token de reset persistido no Firestore. Em produção isso seria
// enviado por e-mail; aqui devolvemos o token diretamente para fins de
// desenvolvimento — troque por um envio de e-mail real antes de produção.
router.post('/forgot-password', async (req, res) => {
  const { identifier } = req.body || {};
  let user;
  try {
    user = await findUserByIdentifier(identifier);
  } catch (err) {
    console.error('Erro ao consultar Firestore em forgot-password:', err);
    return res.status(503).json({ error: 'Erro de conexão com o banco de dados. Tente novamente.' });
  }
  // Sempre responde OK, exista ou não o usuário, pra não vazar quem tem conta.
  if (!user) return res.json({ ok: true });

  const token = nanoid(32);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 30).toISOString(); // 30 min
  await db.collection(PASSWORD_RESETS).doc(token).create({
    user_id: user.id,
    expires_at: expiresAt,
    used: false,
    created_at: new Date().toISOString(),
  });

  res.json({ ok: true, dev_reset_token: token });
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  const { token, new_password } = req.body || {};
  if (!token || !new_password || new_password.length < 8) {
    return res.status(400).json({ error: 'Token e nova senha (mín. 8 caracteres) são obrigatórios.' });
  }
  const ref = db.collection(PASSWORD_RESETS).doc(token);
  const snap = await ref.get();
  const reset = docToObj(snap);
  if (!reset || reset.used || new Date(reset.expires_at) < new Date()) {
    return res.status(400).json({ error: 'Token inválido ou expirado.' });
  }
  const hash = bcrypt.hashSync(new_password, 12);
  await db.collection(USERS).doc(reset.user_id).update({ password_hash: hash, updated_at: new Date().toISOString() });
  await ref.update({ used: true });
  res.json({ ok: true });
});

module.exports = router;
