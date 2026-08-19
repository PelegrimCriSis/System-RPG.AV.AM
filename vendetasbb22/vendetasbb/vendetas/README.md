# AS VENDETAS DE UM ANTIGO MUNDO — Plataforma de RPG

Fundação da plataforma: login, contas, campanhas, permissões, fichas básicas
e o editor visual de Skill Tree com proteção de base. Arquitetura modular
para você me passar novas funcionalidades depois, sem reconstruir o que já
existe.

**Persistência:** 100% [Firebase Cloud Firestore](https://firebase.google.com/docs/firestore).
Não existe nenhum banco local — o servidor pode ser destruído e recriado a
qualquer momento (deploy, reinício, redeploy) sem perder nenhum dado. Ver
o relatório completo da migração em `docs/MIGRATION_FIREBASE.md`.

## Stack

- **Backend**: Node.js + Express + Firebase Admin SDK (Firestore) + JWT + bcrypt.
- **Frontend**: React + Vite, sem framework CSS — identidade visual própria
  (arquivo de investigação paranormal) definida em `frontend/src/styles/tokens.css`.

## Como rodar

Backend:
```bash
cd backend
cp .env.example .env      # preencha as credenciais do Firebase (ver docs/MIGRATION_FIREBASE.md)
npm install
npm run dev                # http://localhost:4000
```

Frontend (em outro terminal):
```bash
cd frontend
npm install
npm run dev                # http://localhost:5173 (proxy automático para a API)
```

Abra `http://localhost:5173`, crie uma conta (cadastro está habilitado por
padrão — pode ser desligado depois via `settings/platform` no Firestore),
crie uma campanha e uma Skill Tree.

**Configuração do Firebase, variáveis de ambiente, deploy no Render e como
testar que os dados sobrevivem a um novo deploy:** tudo detalhado em
`docs/MIGRATION_FIREBASE.md`. Estrutura das coleções: `docs/firestore-data-model.md`.

## Arquitetura (backend)

Cada pasta é um módulo independente com seu próprio `routes.js`. `server.js`
só importa e monta cada um — adicionar um módulo novo é criar a pasta e
adicionar uma linha lá.

```
backend/
  auth/           login, cadastro, JWT, middleware de autenticação
  users/          busca de usuários (para convites)
  campaigns/      campanhas, membros, convites
  characters/      fichas + modelos de ficha (schema flexível em JSON)
  skill-trees/    árvores, nós, conexões, proteção de base, cascata de exclusão
  shares/         compartilhamento genérico (serve para qualquer tipo de recurso)
  permissions/    serviço único de cálculo de permissão (reaproveitado por todos os módulos)
  ai-modules/     "Construtor de Sistemas" (ver seção IA abaixo)
  db/             firestore.js (conexão), collections.js (nomes), init.js (inicialização segura)
```

**Autorização é sempre no backend.** Toda rota protegida passa por
`requireAuth` (verifica o JWT) e depois por checagens específicas do
módulo, usando `permissions/service.js` como fonte única de verdade. O
frontend usa essas mesmas permissões só para decidir o que mostrar —
nunca é a barreira real.

### Modelo de permissões

- Papel por campanha: `mestre` (dono ou promovido) / `jogador` / `convidado`.
- Compartilhamento granular por recurso (`shares`): visualizar / adicionar
  / editar / excluir / administrar, por campanha inteira ou por usuário
  específico.
- **Proteção de base** (`skill_nodes.is_protected`): um nó marcado como
  protegido pelo Mestre nunca pode ser editado, movido ou excluído por
  quem não é Mestre — mesmo que a pessoa tenha permissão de "editar" no
  recurso. Jogadores sempre podem pendurar novos nós embaixo de um nó
  protegido, se tiverem permissão de "adicionar".

## Arquitetura (frontend)

```
frontend/src/
  pages/        uma página por rota (Login, Dashboard, CampaignDetail, SkillTreeEditor, Characters, CharacterSheet, AIBuilder)
  components/   Layout (navbar), Modal — reaproveitados em tudo
  context/      AuthContext (sessão)
  api/          client.js — único ponto que fala com a API
  styles/       tokens.css — cores, tipografia, componentes base
```

## Sobre o módulo de IA (item importante)

O prompt original pede uma IA que reescreve a própria plataforma sozinha.
Isso eu **não** fiz da forma literal (IA editando código-fonte ao vivo em
produção) — é um risco real de segurança e de integridade de dados, e não
é algo que se entrega com segurança numa primeira versão. O que construí é
o fluxo real e seguro descrito no seu próprio prompt (item 3): *planejar →
prévia → aprovar → publicar*.

Como funciona hoje (`backend/ai-modules/routes.js`):
1. Você descreve o que quer em linguagem natural (`Construtor de Sistemas`
   → aba "Criar").
2. O backend chama a API da Anthropic (Claude) com um prompt que força a
   resposta a ser um JSON estruturado — nunca código, nunca alterações
   diretas.
3. O plano vira um registro versionado em `ai_modules` (rascunho).
4. Você revisa a prévia na tela, pode pedir ajustes ("Ajustar") — isso gera
   uma nova versão.
5. Só quando você clica em "Aprovar e criar sistema" (com confirmação
   explícita) é que o backend aplica o plano: cria um `character_template`
   real (se for uma ficha) ou uma `skill_tree` com nós (se for uma árvore).
6. Toda alteração fica versionada (`ai_module_versions`) e é possível
   restaurar uma versão anterior.

Para habilitar de fato, defina `ANTHROPIC_API_KEY` no `.env` do backend
(gere em console.anthropic.com). Sem a chave, os endpoints continuam
funcionando normalmente — só `/generate`, `/refine` e `/chat` retornam um
aviso claro dizendo que a chave falta, em vez de quebrar.

O parser hoje entende dois tipos de plano de forma "real" (aplicável):
`ficha` (vira um modelo de ficha com campos) e `skill_tree` (vira uma
árvore com nós). `mecânica`, `documento` e `personalizado` já ficam
registrados e versionados, mas a aplicação automática deles é o próximo
passo natural — me diga como você quer que cada um se comporte quando for
usar, e eu adiciono o "publicador" certo para cada tipo, sem tocar no que
já existe.

## O que fica pronto para você pedir a seguir

Sem quebrar nada do que já existe, dá para encaixar depois:
- Editor visual de modelos de ficha (arrastar campos, definir fórmulas
  como `PV = VIGOR * 5`) sobre a tabela `character_templates` que já existe.
- Documentos e Arquivos como novos módulos (`/documents`, `/files`),
  reaproveitando `shares` e `permissions` do jeito que já estão.
- Grupos de compartilhamento (a tabela `shares` já tem `target_type = 'group'`
  reservado, só falta a tabela de grupos).
- Publicadores de IA para `mecanica` e `documento`.
- Convites por e-mail de verdade (hoje o reset de senha e convites pendentes
  ficam registrados no banco, prontos para plugar um serviço de e-mail).

## Segurança — o que já está implementado

- Senhas com bcrypt (12 rounds), nunca armazenadas em texto puro.
- Sessão via JWT (7 dias), verificada no backend em toda rota protegida.
- Toda checagem de "quem pode ver/editar/excluir o quê" roda no servidor,
  nunca só no frontend — trocar um ID na URL não expõe dado de outro
  jogador (testado manualmente durante o desenvolvimento).
- Mensagens de erro de login/reset de senha não revelam se um usuário
  existe ou não.
- Credenciais do Firebase só existem como variáveis de ambiente, nunca no
  código-fonte. Regras do Firestore (`firestore.rules`) bloqueiam qualquer
  acesso direto de cliente — só o backend, com a service account, fala
  com o banco.
- CORS habilitado só para a API; validações de entrada nas rotas principais.

Antes de colocar em produção de verdade: troque `JWT_SECRET`, sirva atrás
de HTTPS, e troque o "dev_reset_token" exposto no `forgot-password` por um
envio de e-mail real.
