# Modelo de dados do Firestore

Todas as coleções são "top-level" (não usamos subcoleções), para manter
consultas simples e previsíveis. Nomes das coleções centralizados em
`backend/db/collections.js`.

IDs de documento são gerados com `nanoid()` no backend (não são os IDs
automáticos do Firestore), exceto onde indicado — isso é o que permite
referências cruzadas simples entre coleções (ex: `character.owner_id`
aponta pro ID de um doc em `users`).

## users
Um documento por conta. `id` do doc = id do usuário usado como FK em todo o resto.
```
{ username, email, password_hash, display_name, is_site_admin, created_at, updated_at }
```

## usernameIndex / emailIndex
Garantem unicidade **atômica** de username e e-mail (Firestore não tem
constraint UNIQUE nativa). Doc ID = valor normalizado (lowercase). Criados
com `.create()`, que falha atomicamente se o documento já existir — é
assim que duas pessoas não conseguem registrar o mesmo username ao mesmo
tempo.
```
{ user_id }
```

## passwordResets
Doc ID = token do link de recuperação.
```
{ user_id, expires_at, used, created_at }
```

## settings
Documento único e fixo: `settings/platform`.
```
{ registration_enabled, created_at }
```
Criado uma única vez pela inicialização segura (`db/init.js`) — nunca é
recriado ou sobrescrito se já existir.

## campaigns
```
{ name, description, cover_image, owner_id, created_at, updated_at }
```

## campaignMembers
Doc ID = `${campaignId}_${userId}` (evita duplicar o mesmo membro).
```
{ campaign_id, user_id, role: 'mestre'|'jogador'|'convidado', joined_at }
```

## campaignInvites
Convite pendente para alguém que ainda não tem conta.
```
{ campaign_id, invited_by, identifier, role, status: 'pendente'|'aceito'|'recusado', created_at }
```

## characterTemplates
`campaign_id: null` = modelo global (disponível pra qualquer campanha).
```
{ campaign_id, name, description, schema_json: { fields: [...] }, created_by, created_at, updated_at }
```

## characters
```
{ campaign_id, template_id, owner_id, name, data_json: {...}, locked_fields_json: [...], created_at, updated_at }
```

## skillTrees
```
{ campaign_id, name, description, created_by, created_at, updated_at }
```

## skillNodes
```
{ tree_id, parent_id, title, description, type, position_x, position_y,
  created_by, is_protected, layer: 'base'|'adicionado', created_at, updated_at }
```

## skillEdges
Doc ID = `${treeId}_${sourceNodeId}_${targetNodeId}` — mesma conexão pedida
duas vezes não duplica, e serve como checagem de unicidade nativa.
```
{ tree_id, source_node_id, target_node_id, created_by, created_at }
```

## shares
Doc ID = `${resource_type}__${resource_id}__${target_type}__${target_id}` —
compartilhar o mesmo recurso com o mesmo alvo de novo **atualiza** em vez
de duplicar.
```
{ resource_type, resource_id, target_type: 'campaign'|'user', target_id,
  can_view, can_add, can_edit, can_delete, can_admin, created_by, created_at }
```

## aiModules / aiModuleVersions / aiConversations / aiMessages
```
aiModules:        { campaign_id, name, description, module_type, status, spec_json, created_by, created_at, updated_at }
aiModuleVersions: { module_id, version, spec_json, note, created_by, created_at }
aiConversations:  { campaign_id, user_id, title, created_at }
aiMessages:        { conversation_id, role: 'user'|'assistant', content, created_at }
```

## Decisão de design: sem índices compostos manuais

Toda consulta no código usa **apenas filtros de igualdade** (`where('x','==',y)`),
nunca combina igualdade com `orderBy` de outro campo — a ordenação (por
`updated_at`, `created_at`, `version`, etc.) é sempre feita em memória, em
JavaScript, depois de buscar os documentos. Isso significa que **nenhum
índice composto precisa ser criado manualmente no Firebase Console** para
esta versão do sistema funcionar. Se no futuro uma consulta precisar
combinar filtro + ordenação em campos diferentes, o Firestore vai recusar
a query e apontar exatamente qual índice criar (com um link direto no
próprio erro).
