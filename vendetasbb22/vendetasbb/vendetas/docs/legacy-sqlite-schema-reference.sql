-- =========================================================================
-- AS VENDETAS DE UM ANTIGO MUNDO — Esquema do banco de dados
-- Persistente (SQLite via better-sqlite3). Nada fica salvo só no navegador.
-- Cada tabela nova que a plataforma ganhar no futuro deve seguir o mesmo
-- padrão: id textual, timestamps, created_by, e uma FK clara para o
-- recurso "pai" (campanha, ficha, árvore, etc).
-- =========================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- USUÁRIOS
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  username      TEXT UNIQUE NOT NULL,
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  is_site_admin INTEGER NOT NULL DEFAULT 0, -- admin da plataforma (não confundir com "Mestre" de uma campanha)
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Configuração global simples (ex: cadastro público habilitado ou não)
CREATE TABLE IF NOT EXISTS platform_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Tokens de reset de senha
CREATE TABLE IF NOT EXISTS password_resets (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0
);

-- ---------------------------------------------------------------------
-- CAMPANHAS
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS campaigns (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT DEFAULT '',
  cover_image TEXT DEFAULT NULL,
  owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- Mestre principal
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Um usuário pode estar em várias campanhas, e uma campanha tem vários membros.
-- role: 'mestre' | 'jogador' | 'convidado'
CREATE TABLE IF NOT EXISTS campaign_members (
  id          TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL DEFAULT 'jogador' CHECK (role IN ('mestre','jogador','convidado')),
  joined_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(campaign_id, user_id)
);

-- Convites pendentes (por e-mail ou username) antes do usuário aceitar
CREATE TABLE IF NOT EXISTS campaign_invites (
  id          TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  invited_by  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  identifier  TEXT NOT NULL, -- username ou email
  role        TEXT NOT NULL DEFAULT 'jogador' CHECK (role IN ('jogador','convidado')),
  status      TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aceito','recusado')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------
-- FICHAS DE PERSONAGEM (estrutura genérica e flexível — o campo `data`
-- guarda um JSON livre, para que o schema real da ficha possa ser
-- definido depois sem migrar o banco de novo)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS character_templates (
  id          TEXT PRIMARY KEY,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE CASCADE, -- NULL = modelo global
  name        TEXT NOT NULL,
  description TEXT DEFAULT '',
  schema_json TEXT NOT NULL DEFAULT '{"fields":[]}', -- definição dos campos do modelo
  created_by  TEXT NOT NULL REFERENCES users(id),
  version     INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS characters (
  id          TEXT PRIMARY KEY,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE CASCADE,
  template_id TEXT REFERENCES character_templates(id) ON DELETE SET NULL,
  owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL DEFAULT 'Sem nome',
  data_json   TEXT NOT NULL DEFAULT '{}', -- valores reais dos campos da ficha
  locked_fields_json TEXT NOT NULL DEFAULT '[]', -- campos que o Mestre bloqueou
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------
-- SKILL TREES / MAPAS MENTAIS
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS skill_trees (
  id          TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_by  TEXT NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- type: livre ('categoria','habilidade','ritual','nota',...) — usado só para estilo visual
CREATE TABLE IF NOT EXISTS skill_nodes (
  id           TEXT PRIMARY KEY,
  tree_id      TEXT NOT NULL REFERENCES skill_trees(id) ON DELETE CASCADE,
  parent_id    TEXT REFERENCES skill_nodes(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  description  TEXT DEFAULT '',
  type         TEXT DEFAULT 'topico',
  position_x   REAL NOT NULL DEFAULT 0,
  position_y   REAL NOT NULL DEFAULT 0,
  created_by   TEXT NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  is_protected INTEGER NOT NULL DEFAULT 0, -- 1 = base fixa do Mestre, jogador não edita/move/exclui
  layer        TEXT NOT NULL DEFAULT 'base' CHECK (layer IN ('base','adicionado'))
);

-- Conexões são registros próprios (não apenas parent_id), para permitir
-- no futuro grafos não-hierárquicos (mais de um "pai" por nó).
CREATE TABLE IF NOT EXISTS skill_edges (
  id             TEXT PRIMARY KEY,
  tree_id        TEXT NOT NULL REFERENCES skill_trees(id) ON DELETE CASCADE,
  source_node_id TEXT NOT NULL REFERENCES skill_nodes(id) ON DELETE CASCADE,
  target_node_id TEXT NOT NULL REFERENCES skill_nodes(id) ON DELETE CASCADE,
  created_by     TEXT NOT NULL REFERENCES users(id),
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(tree_id, source_node_id, target_node_id)
);

-- ---------------------------------------------------------------------
-- PERMISSÕES E COMPARTILHAMENTO (genérico — vale pra skill tree, ficha,
-- documento, etc. `resource_type` diz a que tipo de coisa se aplica)
-- ---------------------------------------------------------------------
-- target_type: 'campaign' (todos da campanha) | 'user' (usuário específico) | 'group' (futuro)
CREATE TABLE IF NOT EXISTS shares (
  id            TEXT PRIMARY KEY,
  resource_type TEXT NOT NULL,          -- 'skill_tree' | 'character' | 'document' | ...
  resource_id   TEXT NOT NULL,
  target_type   TEXT NOT NULL CHECK (target_type IN ('campaign','user','group')),
  target_id     TEXT NOT NULL,          -- campaign_id ou user_id (ou group_id no futuro)
  can_view      INTEGER NOT NULL DEFAULT 1,
  can_add       INTEGER NOT NULL DEFAULT 0,
  can_edit      INTEGER NOT NULL DEFAULT 0,
  can_delete    INTEGER NOT NULL DEFAULT 0,
  can_admin     INTEGER NOT NULL DEFAULT 0,
  created_by    TEXT NOT NULL REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------
-- MÓDULO DE IA (fundação/stub — ver README. Guarda "o que foi pedido"
-- e "o que foi criado" como módulos versionados, sem alterar código
-- vivo automaticamente).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_modules (
  id           TEXT PRIMARY KEY,
  campaign_id  TEXT REFERENCES campaigns(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  description  TEXT DEFAULT '',
  module_type  TEXT NOT NULL DEFAULT 'personalizado', -- ficha | skill_tree | mecanica | documento | personalizado
  status       TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','em_revisao','publicado','arquivado')),
  spec_json    TEXT NOT NULL DEFAULT '{}', -- o "plano" estruturado que a IA propôs
  created_by   TEXT NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_module_versions (
  id           TEXT PRIMARY KEY,
  module_id    TEXT NOT NULL REFERENCES ai_modules(id) ON DELETE CASCADE,
  version      INTEGER NOT NULL,
  spec_json    TEXT NOT NULL,
  note         TEXT DEFAULT '',
  created_by   TEXT NOT NULL REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_conversations (
  id          TEXT PRIMARY KEY,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT DEFAULT 'Nova conversa',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content         TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_members_campaign ON campaign_members(campaign_id);
CREATE INDEX IF NOT EXISTS idx_members_user ON campaign_members(user_id);
CREATE INDEX IF NOT EXISTS idx_nodes_tree ON skill_nodes(tree_id);
CREATE INDEX IF NOT EXISTS idx_edges_tree ON skill_edges(tree_id);
CREATE INDEX IF NOT EXISTS idx_shares_resource ON shares(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_characters_campaign ON characters(campaign_id);
