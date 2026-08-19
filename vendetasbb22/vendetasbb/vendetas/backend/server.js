// =========================================================================
// AS VENDETAS DE UM ANTIGO MUNDO — servidor principal
//
// Este arquivo só faz uma coisa: montar (mount) cada módulo em sua rota
// base. Toda a lógica de verdade vive dentro de cada pasta de módulo.
// Para adicionar um novo módulo no futuro, crie uma pasta com seu
// próprio routes.js e adicione UMA linha aqui.
//
// Persistência: 100% Firebase Cloud Firestore (ver backend/db/firestore.js).
// Não existe mais nenhum arquivo local de banco de dados — o filesystem
// do servidor (que some a cada deploy no Render) não guarda nenhum dado
// de usuário.
// =========================================================================
require('dotenv').config();
require('express-async-errors'); // permite `async (req,res)=>{...}` sem try/catch em cada rota
const express = require('express');
const cors = require('cors');

const { db } = require('./db/firestore');
const { runSafeInitialization } = require('./db/init');

const authRoutes = require('./auth/routes');
const usersRoutes = require('./users/routes');
const { router: campaignsRoutes } = require('./campaigns/routes');
const charactersRoutes = require('./characters/routes');
const skillTreesRoutes = require('./skill-trees/routes');
const sharesRoutes = require('./shares/routes');
const aiModulesRoutes = require('./ai-modules/routes');

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', async (req, res) => {
  // Confere conexão real com o Firestore (não só "o processo está de pé").
  try {
    await db.collection('settings').doc('platform').get();
    res.json({ ok: true, name: 'vendetasbb API', database: 'firestore', status: 'conectado' });
  } catch (err) {
    res.status(503).json({ ok: false, database: 'firestore', status: 'erro_de_conexao', error: err.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/campaigns', campaignsRoutes);
app.use('/api/characters', charactersRoutes);
app.use('/api/skill-trees', skillTreesRoutes);
app.use('/api/shares', sharesRoutes);
app.use('/api/ai', aiModulesRoutes);

app.use((req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

// Handler de erro genérico. Importante: erros de CONEXÃO com o Firestore
// caem aqui como qualquer outro erro — nunca são engolidos e transformados
// silenciosamente em "lista vazia" ou "sucesso". O cliente sempre recebe
// um erro explícito e pode tentar de novo.
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  const isFirestoreConnError = /UNAVAILABLE|DEADLINE_EXCEEDED|ECONNREFUSED|permission-denied|Firebase não configurado/i.test(err.message || '');
  const status = isFirestoreConnError ? 503 : 500;
  res.status(status).json({
    error: isFirestoreConnError
      ? 'Erro de conexão com o banco de dados. Nenhum dado foi apagado — tente novamente em instantes.'
      : 'Erro interno no servidor.',
  });
});

const PORT = process.env.PORT || 4000;

async function start() {
  try {
    await runSafeInitialization();
  } catch (err) {
    // Se a inicialização segura falhar (ex: Firebase mal configurado), o
    // servidor NÃO deve subir fingindo que está tudo bem — melhor falhar
    // rápido e alto do que rodar servindo respostas quebradas.
    console.error('Falha na inicialização segura do banco de dados:', err.message);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`vendetasbb — API rodando em http://localhost:${PORT}`);
    console.log('Banco de dados: Firebase Cloud Firestore');
  });
}

start();
