const express = require('express');
const { db } = require('../db/firestore');
const { USERS } = require('../db/collections');
const { docsToArray } = require('../db/helpers');
const { requireAuth } = require('../auth/middleware');

const router = express.Router();
router.use(requireAuth);

// Busca leve por usuários (para autocompletar convites). O Firestore não
// tem "LIKE %texto%", então fazemos uma busca por PREFIXO em username e
// em display_name (suficiente para autocompletar; não é full-text search).
// Nunca devolve senha ou e-mail completo de terceiros.
router.get('/search', async (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json({ users: [] });
  const end = q + '\uf8ff';

  const [byUsername, byName] = await Promise.all([
    db.collection(USERS).where('username', '>=', q).where('username', '<=', end).limit(10).get(),
    db.collection(USERS).where('display_name', '>=', q).where('display_name', '<=', end).limit(10).get(),
  ]);

  const merged = new Map();
  [...docsToArray(byUsername), ...docsToArray(byName)].forEach((u) => {
    merged.set(u.id, { id: u.id, username: u.username, display_name: u.display_name });
  });

  res.json({ users: Array.from(merged.values()).slice(0, 10) });
});

router.get('/me', (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
