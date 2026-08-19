// =========================================================================
// Inicialização segura. Roda uma vez a cada boot do servidor.
//
// REGRA DE OURO: isto NUNCA apaga, reseta ou sobrescreve um documento que
// já existe. Cada função aqui segue o padrão:
//   1. verifica se o documento já existe
//   2. só cria se realmente não existir
//   3. nunca substitui dados existentes
// =========================================================================
const { db } = require('./firestore');
const { SETTINGS } = require('./collections');

async function ensurePlatformSettings() {
  const ref = db.collection(SETTINGS).doc('platform');
  const snap = await ref.get();
  if (snap.exists) {
    // Já existe — não mexe em nada, mesmo que os valores sejam diferentes
    // do "padrão de fábrica". A configuração feita pelo administrador
    // sempre vence.
    return;
  }
  await ref.create({ registration_enabled: true, created_at: new Date().toISOString() });
  console.log('[init] settings/platform criado com valores padrão (não existia antes).');
}

async function runSafeInitialization() {
  await ensurePlatformSettings();
}

module.exports = { runSafeInitialization };
