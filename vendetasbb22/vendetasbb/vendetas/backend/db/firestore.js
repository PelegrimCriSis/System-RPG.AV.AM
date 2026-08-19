// =========================================================================
// Conexão com o Firebase Cloud Firestore — fonte oficial e única de dados
// persistentes da plataforma. Nenhum outro módulo deve criar sua própria
// conexão: todos importam `db` a partir deste arquivo.
//
// Credenciais NUNCA ficam no código. Vêm de variáveis de ambiente
// (ver .env.example). Isso funciona tanto local (via dotenv) quanto no
// Render (configurado no painel do serviço).
//
// Falha rápido e com mensagem clara se a configuração estiver incompleta,
// em vez de deixar o app subir "quebrado silenciosamente" e mais tarde
// se comportar como se o banco estivesse vazio.
// =========================================================================
const admin = require('firebase-admin');

let firestoreDb = null;

function readServiceAccountFromEnv() {
  // Opção A (recomendada no Render): três variáveis separadas.
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  let privateKey = process.env.FIREBASE_PRIVATE_KEY;

  // Opção B (alternativa): um único JSON da service account, em base64,
  // em FIREBASE_SERVICE_ACCOUNT_BASE64 — útil se preferir colar o JSON
  // inteiro do Firebase Console de uma vez só.
  const b64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  if (b64) {
    try {
      const json = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
      return { projectId: json.project_id, clientEmail: json.client_email, privateKey: json.private_key };
    } catch (err) {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_BASE64 inválido: não foi possível decodificar/parsear o JSON.');
    }
  }

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      'Firebase não configurado. Defina FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL e ' +
      'FIREBASE_PRIVATE_KEY (ou FIREBASE_SERVICE_ACCOUNT_BASE64) nas variáveis de ambiente. ' +
      'Veja backend/.env.example.'
    );
  }
  // No .env / painel do Render a chave privada normalmente vem com "\n"
  // escapado como texto literal — aqui convertemos de volta para quebras
  // de linha reais, que é o formato que a lib de credenciais espera.
  privateKey = privateKey.replace(/\\n/g, '\n');
  return { projectId, clientEmail, privateKey };
}

function getDb() {
  if (firestoreDb) return firestoreDb;

  if (!admin.apps.length) {
    const { projectId, clientEmail, privateKey } = readServiceAccountFromEnv();
    admin.initializeApp({
      credential: admin.credential.cert({ projectId, clientEmail, privateKey }),
    });
  }
  firestoreDb = admin.firestore();
  firestoreDb.settings({ ignoreUndefinedProperties: true });
  return firestoreDb;
}

module.exports = {
  admin,
  get db() {
    return getDb();
  },
  FieldValue: admin.firestore.FieldValue,
};
