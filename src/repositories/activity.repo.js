const db = require('../db/connection');

// Lo storico delle operazioni. E' un registro a cui aggiungo soltanto righe, non
// le tolgo mai. Il trucco e' che salvo una descrizione gia' scritta (es. la spesa
// "Cena"): cosi' anche se poi cancello quella spesa, nello storico la riga resta
// e si capisce lo stesso cos'era successo.

const insertStmt = db.prepare(`
  INSERT INTO activity_log (group_id, user_id, action, description, amount)
  VALUES (@group_id, @user_id, @action, @description, @amount)
`);

// Le operazioni di un gruppo, dalla piu' recente, col nome di chi le ha fatte.
const listByGroupStmt = db.prepare(`
  SELECT a.id, a.action, a.description, a.amount, a.created_at, u.username AS actor
  FROM activity_log a JOIN users u ON u.id = a.user_id
  WHERE a.group_id = ? ORDER BY a.created_at DESC, a.id DESC
`);

// Aggiunge una riga allo storico. L'importo e' opzionale: per azioni come
// "aggiunto membro" non ha senso, quindi resta null.
function log({ group_id, user_id, action, description, amount = null }) {
  return insertStmt.run({ group_id, user_id, action, description, amount });
}

function listByGroup(groupId) {
  return listByGroupStmt.all(groupId);
}

module.exports = { log, listByGroup };
