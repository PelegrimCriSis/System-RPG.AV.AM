const { verifyToken } = require('./jwt');
const { db } = require('../db/firestore');
const { USERS } = require('../db/collections');
const { docToObj } = require('../db/helpers');

// requireAuth: bloqueia a rota se não houver um token válido.
// Isso roda no BACKEND — o frontend nunca é a única barreira de acesso.
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Não autenticado. Faça login novamente.' });
  }
  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    return res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }

  let userSnap;
  try {
    userSnap = await db.collection(USERS).doc(payload.sub).get();
  } catch (err) {
    // Erro de CONEXÃO com o banco não pode virar "não autenticado" —
    // isso esconderia uma falha real de infraestrutura atrás de uma
    // mensagem enganosa, e o frontend poderia até deslogar o usuário.
    console.error('Erro ao consultar Firestore em requireAuth:', err);
    return res.status(503).json({ error: 'Erro de conexão com o banco de dados. Tente novamente em instantes.' });
  }

  const user = docToObj(userSnap);
  if (!user) return res.status(401).json({ error: 'Usuário não encontrado.' });
  req.user = {
    id: user.id,
    username: user.username,
    email: user.email,
    display_name: user.display_name,
    is_site_admin: user.is_site_admin,
  };
  next();
}

module.exports = { requireAuth };
