// =========================================================================
// Exclusão em cascata de Skill Trees / nós / arestas.
// Firestore não tem ON DELETE CASCADE como o SQL tinha — isso precisa ser
// feito explicitamente. Fica num arquivo próprio porque tanto as rotas de
// skill-trees quanto a exclusão de uma campanha inteira precisam disso.
// =========================================================================
const { db } = require('../db/firestore');
const { SKILL_NODES, SKILL_EDGES, SKILL_TREES, SHARES } = require('../db/collections');
const { batchDeleteRefs } = require('../db/helpers');

// Apaga um nó e tudo que depende dele: filhos (recursivo), arestas que o
// referenciam, e qualquer compartilhamento específico feito sobre ele.
async function deleteNodeCascade(treeId, nodeId) {
  const childrenSnap = await db.collection(SKILL_NODES).where('tree_id', '==', treeId).where('parent_id', '==', nodeId).get();
  for (const child of childrenSnap.docs) {
    await deleteNodeCascade(treeId, child.id); // recursivo — o mapa pode ter vários níveis
  }

  const [asSource, asTarget, nodeShares] = await Promise.all([
    db.collection(SKILL_EDGES).where('tree_id', '==', treeId).where('source_node_id', '==', nodeId).get(),
    db.collection(SKILL_EDGES).where('tree_id', '==', treeId).where('target_node_id', '==', nodeId).get(),
    db.collection(SHARES).where('resource_type', '==', 'skill_node').where('resource_id', '==', nodeId).get(),
  ]);

  const refs = [
    ...asSource.docs.map((d) => d.ref),
    ...asTarget.docs.map((d) => d.ref),
    ...nodeShares.docs.map((d) => d.ref),
    db.collection(SKILL_NODES).doc(nodeId),
  ];
  await batchDeleteRefs(db, refs);
}

// Apaga a árvore inteira: todos os nós, todas as arestas, compartilhamentos
// feitos sobre a árvore, e o documento da árvore em si.
async function deleteTreeCascade(treeId) {
  const [nodesSnap, edgesSnap, treeShares] = await Promise.all([
    db.collection(SKILL_NODES).where('tree_id', '==', treeId).get(),
    db.collection(SKILL_EDGES).where('tree_id', '==', treeId).get(),
    db.collection(SHARES).where('resource_type', '==', 'skill_tree').where('resource_id', '==', treeId).get(),
  ]);
  const refs = [
    ...nodesSnap.docs.map((d) => d.ref),
    ...edgesSnap.docs.map((d) => d.ref),
    ...treeShares.docs.map((d) => d.ref),
    db.collection(SKILL_TREES).doc(treeId),
  ];
  await batchDeleteRefs(db, refs);
}

module.exports = { deleteNodeCascade, deleteTreeCascade };
