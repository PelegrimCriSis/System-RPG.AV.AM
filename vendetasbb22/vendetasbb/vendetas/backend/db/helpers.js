// Utilitários pequenos e genéricos reaproveitados pelos módulos.
// Mantém a lógica de negócio de cada módulo livre de "boilerplate" do
// Firestore (conversão de snapshot, exclusão em lote, etc).

function docToObj(snap) {
  if (!snap.exists) return null;
  return { id: snap.id, ...snap.data() };
}

function docsToArray(snap) {
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// O Firestore limita batches a 500 operações. Isso divide uma lista de
// refs em pedaços seguros para apagar em lote (usado nos cascades).
function chunk(arr, size = 450) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function batchDeleteRefs(db, refs) {
  for (const part of chunk(refs)) {
    const batch = db.batch();
    part.forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

function nowIso() {
  return new Date().toISOString();
}

module.exports = { docToObj, docsToArray, chunk, batchDeleteRefs, nowIso };
