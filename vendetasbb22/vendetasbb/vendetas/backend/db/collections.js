// =========================================================================
// Nomes das coleções do Firestore. Um só lugar para ver toda a estrutura
// de dados da plataforma. Ver docs/firestore-data-model.md para os campos
// de cada uma.
// =========================================================================
module.exports = {
  USERS: 'users',
  USERNAME_INDEX: 'usernameIndex', // garante unicidade atômica de username
  EMAIL_INDEX: 'emailIndex',       // garante unicidade atômica de e-mail
  PASSWORD_RESETS: 'passwordResets',
  SETTINGS: 'settings',            // doc único: settings/platform

  CAMPAIGNS: 'campaigns',
  CAMPAIGN_MEMBERS: 'campaignMembers',   // doc id = `${campaignId}_${userId}`
  CAMPAIGN_INVITES: 'campaignInvites',

  CHARACTER_TEMPLATES: 'characterTemplates',
  CHARACTERS: 'characters',

  SKILL_TREES: 'skillTrees',
  SKILL_NODES: 'skillNodes',
  SKILL_EDGES: 'skillEdges',

  SHARES: 'shares',

  AI_MODULES: 'aiModules',
  AI_MODULE_VERSIONS: 'aiModuleVersions',
  AI_CONVERSATIONS: 'aiConversations',
  AI_MESSAGES: 'aiMessages',
};
