const db = require('../db/connection');

// Query per le spese e per le quote dei partecipanti (expense_participants).
// Ogni spesa ha una riga in expenses e tante righe in expense_participants,
// una per ogni persona che la divide.

const insertExpenseStmt = db.prepare(`
  INSERT INTO expenses (group_id, description, amount, paid_by, category, date)
  VALUES (@group_id, @description, @amount, @paid_by, @category, @date)
`);

const insertShareStmt = db.prepare(`
  INSERT INTO expense_participants (expense_id, user_id, share_amount)
  VALUES (?, ?, ?)
`);

// Spese di un gruppo, dalla piu' recente. Porto dietro anche il nome di chi ha pagato.
const listByGroupStmt = db.prepare(`
  SELECT e.*, u.username AS payer_name
  FROM expenses e JOIN users u ON u.id = e.paid_by
  WHERE e.group_id = ? ORDER BY e.date DESC, e.created_at DESC
`);

// I partecipanti (con quota) di una singola spesa.
const participantsStmt = db.prepare(`
  SELECT ep.user_id, ep.share_amount, u.username
  FROM expense_participants ep JOIN users u ON u.id = ep.user_id
  WHERE ep.expense_id = ?
`);

// Metto sempre anche il group_id nella WHERE: cosi' non rischio di pescare una
// spesa di un altro gruppo passando un id a caso nell'URL.
const findByIdStmt = db.prepare(
  `SELECT * FROM expenses WHERE id = ? AND group_id = ?`
);

const deleteStmt = db.prepare(`DELETE FROM expenses WHERE id = ?`);

// Totale speso per ogni categoria, per il riepilogo nella pagina del gruppo.
const categoryTotalsStmt = db.prepare(`
  SELECT category, SUM(amount) AS total FROM expenses
  WHERE group_id = ? GROUP BY category ORDER BY total DESC
`);

// Salva la spesa e tutte le sue quote insieme. Anche qui transazione: una spesa
// senza le sue quote sarebbe un dato rotto, quindi o entra tutto o niente.
// `shares` e' tipo { idUtente: importo }. Ritorno l'id della spesa appena creata.
function create(expense, shares) {
  const tx = db.transaction(() => {
    const expenseId = insertExpenseStmt.run(expense).lastInsertRowid;
    for (const [userId, share] of Object.entries(shares)) {
      insertShareStmt.run(expenseId, Number(userId), share);
    }
    return expenseId;
  });
  return tx();
}

// Per ogni spesa attacco l'elenco dei partecipanti con la loro quota, cosi' la
// pagina ha gia' tutto pronto da mostrare.
function listByGroup(groupId) {
  const expenses = listByGroupStmt.all(groupId);
  for (const e of expenses) {
    e.participants = participantsStmt.all(e.id);
  }
  return expenses;
}

function findById(id, groupId) {
  return findByIdStmt.get(id, groupId);
}

// Cancello solo la spesa: le sue quote vanno via da sole (ON DELETE CASCADE).
function remove(id) {
  return deleteStmt.run(id).changes;
}

function categoryTotals(groupId) {
  return categoryTotalsStmt.all(groupId);
}

module.exports = { create, listByGroup, findById, remove, categoryTotals };
