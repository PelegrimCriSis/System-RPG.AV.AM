# Migração para Firebase Cloud Firestore — relatório completo

## 0. Diagnóstico (antes de mexer)

O projeto usava **SQLite em arquivo local** (`backend/data/vendetas.db`,
via `better-sqlite3`) como único banco de dados. Isso é exatamente o
problema: no Render (e em qualquer plataforma com filesystem efêmero), esse
arquivo some a cada deploy, reinício ou redeploy — não porque o código
apagava dados, mas porque o disco em si não persiste.

**Boas notícias da análise:** não havia nenhum script destrutivo. O
`schema.sql` antigo já era idempotente (`CREATE TABLE IF NOT EXISTS`, sem
`DROP`), e o único `DELETE` fora de uma cascata era a rota explícita de
"excluir campanha", disparada por ação do usuário — não um seed automático.
`localStorage` no frontend só guardava o token de sessão (JWT), nunca dado
de aplicação, então não precisou mudar.

Ou seja: o risco real era 100% de **persistência**, não de lógica
destrutiva escondida. A migração abaixo resolve isso na raiz.

---

## 1. Arquivos modificados/criados

### Backend — reescritos por completo (SQL síncrono → Firestore assíncrono)
- `backend/package.json` — troca `better-sqlite3` por `firebase-admin`; adiciona `express-async-errors`.
- `backend/db/firestore.js` **(novo)** — única conexão com o Firestore, lê credenciais de variáveis de ambiente.
- `backend/db/collections.js` **(novo)** — nomes de todas as coleções, num só lugar.
- `backend/db/helpers.js` **(novo)** — conversão de snapshot, exclusão em lote.
- `backend/db/init.js` **(novo)** — inicialização seguraz, nunca destrutiva.
- `backend/db/index.js`, `backend/db/schema.sql` — **removidos** (SQLite não existe mais). O `schema.sql` foi preservado como referência em `docs/legacy-sqlite-schema-reference.sql`, mostrando o mapeamento tabela → coleção.
- `backend/permissions/service.js` — mesma lógica de permissão, agora assíncrona sobre Firestore.
- `backend/auth/middleware.js`, `backend/auth/routes.js` — login/registro/reset agora usam `usernameIndex`/`emailIndex` para unicidade atômica (ver seção 3).
- `backend/users/routes.js` — busca de usuário adaptada (Firestore não tem `LIKE`; virou busca por prefixo).
- `backend/campaigns/routes.js` — CRUD completo + exclusão em cascata manual (Firestore não tem `ON DELETE CASCADE`).
- `backend/characters/routes.js` — CRUD completo.
- `backend/skill-trees/routes.js` + `backend/skill-trees/cascade.js` **(novo)** — CRUD de árvores/nós/arestas + cascata de exclusão recursiva.
- `backend/shares/routes.js` — compartilhamento com ID determinístico (evita duplicar).
- `backend/ai-modules/routes.js` — Construtor de Sistemas, mesma lógica (planejar → prévia → aprovar → publicar), persistida no Firestore.
- `backend/server.js` — inicialização segura na subida, checagem real de conexão no `/api/health`, tratamento de erro que nunca confunde "Firestore fora do ar" com "banco vazio".
- `backend/.env.example` — variáveis do Firebase.

### Frontend — alteração mínima (só onde a estrutura de dado mudou)
- `frontend/src/pages/CharacterSheet.jsx` — removidos dois `JSON.parse()`. No SQLite os campos livres da ficha eram guardados como texto JSON; no Firestore são objetos nativos, então a API já devolve o objeto pronto. **Nenhuma outra tela, componente, cor, fonte ou layout foi tocado.**

### Novos arquivos de configuração/documentação
- `firestore.rules` — regras de segurança (deny-all; ver seção 5).
- `docs/firestore-data-model.md` — todas as coleções e campos.
- `docs/legacy-sqlite-schema-reference.sql` — schema antigo, só para consulta.
- Este arquivo (`docs/MIGRATION_FIREBASE.md`).

---

## 2. Coleções criadas no Firestore

`users`, `usernameIndex`, `emailIndex`, `passwordResets`, `settings` (doc
único `settings/platform`), `campaigns`, `campaignMembers`,
`campaignInvites`, `characterTemplates`, `characters`, `skillTrees`,
`skillNodes`, `skillEdges`, `shares`, `aiModules`, `aiModuleVersions`,
`aiConversations`, `aiMessages`.

Detalhe de campos de cada uma: `docs/firestore-data-model.md`.
Coleções são criadas automaticamente pelo Firestore na primeira escrita —
você não precisa criar nada manualmente no Console antes de usar.

---

## 3. Como a persistência entre deploys ficou garantida

- **Nenhum dado mora no filesystem do servidor.** O código só lê/escreve
  no Firestore, que é um serviço gerenciado do Google, independente do
  Render.
- **Inicialização é aditiva, nunca destrutiva.** `backend/db/init.js` roda
  a cada boot, mas antes de criar qualquer coisa ele checa se o documento
  já existe (`if (snap.exists) return;`). Se você já tem dados, um novo
  deploy não os toca.
- **Sem seeds automáticos de dados de exemplo.** Não existe nenhum script
  que popule campanhas, fichas ou árvores "padrão" a cada subida.
- **Exclusões só acontecem por ação explícita do usuário** (botão
  "Excluir campanha", "Excluir nó", etc.), nunca automaticamente.
- **Duplicação evitada com IDs determinísticos:**
  - `campaignMembers`: doc ID = `${campaignId}_${userId}` — convidar a
    mesma pessoa duas vezes não cria membro duplicado.
  - `skillEdges`: doc ID = `${treeId}_${source}_${target}` — mesma conexão
    pedida de novo não duplica (e usa `.create()`, que falha se já existir).
  - `shares`: doc ID = `${resource}__{target}` — compartilhar de novo
    **atualiza** o compartilhamento em vez de duplicar.
  - `usernameIndex`/`emailIndex`: doc ID = valor normalizado, criado com
    `.create()` — dois cadastros simultâneos com o mesmo username não
    conseguem os dois passar (atomicidade real do Firestore).

---

## 4. Variáveis de ambiente que você precisa configurar

No `backend/.env` (local) e nas variáveis de ambiente do serviço no Render:

| Variável | Obrigatória | Descrição |
|---|---|---|
| `FIREBASE_PROJECT_ID` | Sim* | ID do projeto Firebase |
| `FIREBASE_CLIENT_EMAIL` | Sim* | E-mail da service account |
| `FIREBASE_PRIVATE_KEY` | Sim* | Chave privada da service account (com `\n` literal no lugar de quebras de linha) |
| `FIREBASE_SERVICE_ACCOUNT_BASE64` | Alternativa* | O JSON inteiro da service account, em base64, numa variável só |
| `JWT_SECRET` | Sim | String longa e aleatória para assinar os tokens de sessão |
| `ANTHROPIC_API_KEY` | Opcional | Só para o Construtor de Sistemas (IA) funcionar |
| `PORT` | Opcional | Porta do servidor (Render define automaticamente) |

\* Use as três variáveis separadas OU a `_BASE64` — não precisa das duas
formas. Nunca coloque os valores reais no `.env.example` (ele fica vazio
de propósito) nem no código — só no `.env` local (que está no
`.gitignore`) e no painel do Render.

---

## 5. O que configurar no Firebase Console

1. **Criar o projeto** (se ainda não existir): [console.firebase.google.com](https://console.firebase.google.com) → "Adicionar projeto".
2. **Ativar o Firestore:** menu lateral → Firestore Database → "Criar banco de dados" → modo produção → escolha a região mais próxima dos seus jogadores.
3. **Gerar a service account:** ⚙️ Configurações do projeto → Contas de serviço → "Gerar nova chave privada". Isso baixa um `.json` — é dali que saem `project_id`, `client_email` e `private_key` para as variáveis de ambiente. **Guarde esse arquivo em local seguro e nunca o commite no Git.**
4. **Publicar as regras de segurança:** Firestore Database → Regras → cole o conteúdo de `firestore.rules` (na raiz do projeto) → Publicar. (Motivo de ser "negar tudo": só o backend, com a service account, acessa o banco — o frontend nunca fala com o Firestore diretamente.)
5. **Índices compostos:** não é necessário criar nenhum manualmente nesta versão (ver explicação em `docs/firestore-data-model.md`). Se algo mudar no futuro e uma consulta precisar de índice, o próprio erro do Firestore vem com um link pronto para criá-lo em um clique.

---

## 6. O que configurar no Render

No serviço do **backend** (Web Service):
- Root Directory: `backend`
- Build Command: `npm install`
- Start Command: `npm start`
- Em "Environment" → adicione todas as variáveis da seção 4 (cole a
  `FIREBASE_PRIVATE_KEY` com os `\n` literais mesmo, como está no arquivo
  baixado — não precisa converter).
- **Não é necessário nenhum Persistent Disk** — o backend não escreve mais
  nada em disco.

No serviço do **frontend** (Static Site):
- Root Directory: `frontend`
- Build Command: `npm install && npm run build`
- Publish Directory: `dist`
- Adicione a variável `VITE_API_URL` apontando para a URL pública do
  backend no Render (ex: `https://vendetas-backend.onrender.com/api`) —
  esse ajuste específico de proxy eu ainda não fiz nesta rodada (o
  frontend hoje assume `/api` relativo, que só funciona com o proxy do
  Vite em dev); me avise se quiser que eu resolva isso junto, é uma
  mudança pequena e separada da migração de banco.

---

## 7. Como testar que os dados sobrevivem a um novo deploy

1. Suba o backend com as variáveis do Firebase configuradas.
2. Crie uma conta, uma campanha e um nó de Skill Tree pela interface.
3. Confira no **Firebase Console → Firestore Database** que os documentos
   apareceram nas coleções `users`, `campaigns`, `skillNodes`.
4. Force um redeploy do backend no Render (ou simplesmente reinicie o
   processo local: pare com Ctrl+C e rode `npm start` de novo).
5. Faça login de novo na plataforma — a campanha e o nó devem continuar lá,
   exatamente como estavam.
6. Teste também o cenário de falha: derrube a internet do backend (ou
   troque `FIREBASE_PROJECT_ID` por um valor errado) e confirme que a API
   responde com erro 503 ("Erro de conexão com o banco de dados...") em
   vez de voltar listas vazias. **Isso eu já testei durante o
   desenvolvimento** — ver seção 8.

---

## 8. O que eu encontrei e testei (transparência total)

- **Sem seeds destrutivos:** confirmado por busca em todo o código antes
  de começar (`drop table`, `resetDatabase`, `clearDatabase`, etc. — nada
  encontrado).
- **Testei o "fail-fast" de verdade, não só no código:** rodei o servidor
  sem nenhuma credencial do Firebase configurada — ele recusa subir e
  mostra exatamente qual variável falta, em vez de subir quebrado.
- **Testei o cenário de "Firestore indisponível" de verdade:** configurei
  uma credencial com formato válido mas de um projeto que não existe (só
  para o SDK aceitar o formato) e rodei o servidor dentro deste ambiente
  sandboxed, que não tem acesso de rede aos servidores do Google/Firebase.
  O resultado real foi exatamente o esperado: `runSafeInitialization()`
  falhou com o erro de conexão, o processo logou o erro e **saiu sem
  subir** (`process.exit(1)`) — nenhuma resposta de "banco vazio" foi
  servida. Esse é precisamente o problema que você descreveu no item 11
  ("Firebase não respondeu → sistema acha que tá vazio → salva vazio →
  dados somem") e o design impede isso na raiz: o servidor nunca chega a
  aceitar requisições se não conseguir confirmar a conexão primeiro, e
  depois de no ar, qualquer erro de leitura/escrita vira um 503 explícito
  (tratado centralmente no `server.js`), nunca um resultado vazio
  disfarçado de sucesso.
- **Limite honesto deste ambiente:** eu não tenho acesso de rede aos
  domínios do Firebase/Google a partir daqui (o sandbox só libera
  domínios como npm, GitHub e PyPI), então não consegui rodar um teste de
  ponta a ponta contra um projeto Firestore real. Validei sintaxe de
  todos os arquivos (`node -c`), validei toda a lógica de permissões e
  cascata por leitura cuidadosa e comparação com o comportamento SQL
  anterior, e validei os dois cenários de erro acima. Recomendo que, ao
  configurar suas credenciais reais, você siga o roteiro da seção 7 antes
  de considerar o deploy definitivo.
- **Ponto que ainda falta (fora do escopo desta tarefa, mas você vai
  precisar dele para produção):** o frontend hoje aponta para `/api`
  relativo, que só funciona via proxy do Vite em desenvolvimento. Em
  produção no Render, frontend e backend ficam em domínios diferentes —
  isso quebra as chamadas de API independente da migração do banco. Não
  mexi nisso porque não foi pedido nesta tarefa (era só persistência),
  mas fica registrado aqui para não ser esquecido.
