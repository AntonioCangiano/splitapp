const db = require('../db/connection');

// Query per i rimborsi, cioe' i pagamenti che avvengono fuori dall'app (un
// bonifico, dei contanti) con cui uno salda il suo debito verso un altro.

const insertStmt = db.prepare(`
  INSERT INTO reimbursements (group_id, from_user, to_user, amount, note, date)
  VALUES (@group_id, @from_user, @to_user, @amount, @note, @date)
`);

// Per la lista mi servono i nomi sia di chi paga sia di chi riceve, quindi
// faccio due join sulla tabella users (u1 = chi paga, u2 = chi riceve).
const listByGroupStmt = db.prepare(`
  SELECT r.*, u1.username AS from_name, u2.username AS to_name
  FROM reimbursements r
  JOIN users u1 ON u1.id = r.from_user
  JOIN users u2 ON u2.id = r.to_user
  WHERE r.group_id = ? ORDER BY r.date DESC, r.created_at DESC
`);

const findByIdStmt = db.prepare(
  `SELECT * FROM reimbursements WHERE id = ? AND group_id = ?`
);

const deleteStmt = db.prepare(`DELETE FROM reimbursements WHERE id = ?`);

function create(values) {
  return insertStmt.run(values).lastInsertRowid;
}

function listByGroup(groupId) {
  return listByGroupStmt.all(groupId);
}

function findById(id, groupId) {
  return findByIdStmt.get(id, groupId);
}

function remove(id) {
  return deleteStmt.run(id).changes;
}

module.exports = { create, listByGroup, findById, remove };
