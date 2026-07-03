const db = require('../db/connection');

// Tutto quello che riguarda i gruppi e chi ne fa parte (tabella group_members).
// Qui dentro stanno le query, preparate una volta sola all'avvio: le route non
// scrivono mai SQL, chiamano queste funzioni.

const insertGroupStmt = db.prepare(`
  INSERT INTO groups (name, description, created_by)
  VALUES (@name, @description, @created_by)
`);

const addMemberStmt = db.prepare(`
  INSERT INTO group_members (group_id, user_id) VALUES (?, ?)
`);

// Prendo il gruppo insieme al nome di chi l'ha creato (mi serve quasi sempre).
const findByIdStmt = db.prepare(`
  SELECT g.*, u.username AS creator_name
  FROM groups g JOIN users u ON u.id = g.created_by
  WHERE g.id = ?
`);

// Gruppi di un utente. La sotto-query conta quanti membri ha ciascun gruppo,
// cosi' nella lista posso scrivere "3 partecipanti" senza altre query.
const listForUserStmt = db.prepare(`
  SELECT g.id, g.name, g.description, g.created_by, g.created_at,
         u.username AS creator_name,
         (SELECT COUNT(*) FROM group_members gm2 WHERE gm2.group_id = g.id) AS member_count
  FROM groups g
  JOIN group_members gm ON gm.group_id = g.id AND gm.user_id = ?
  JOIN users u ON u.id = g.created_by
  ORDER BY g.created_at DESC
`);

// Membri di un gruppo, in ordine alfabetico.
const membersStmt = db.prepare(`
  SELECT u.id, u.username
  FROM users u JOIN group_members gm ON gm.user_id = u.id
  WHERE gm.group_id = ? ORDER BY u.username
`);

const isMemberStmt = db.prepare(
  `SELECT id FROM group_members WHERE group_id = ? AND user_id = ?`
);

function create({ name, description, createdBy }) {
  // Creo il gruppo e iscrivo subito chi l'ha fatto come primo membro. Le due cose
  // devono andare insieme, quindi le metto in una transazione: o tutte e due o niente.
  const tx = db.transaction(() => {
    const groupId = insertGroupStmt.run({ name, description, created_by: createdBy }).lastInsertRowid;
    addMemberStmt.run(groupId, createdBy);
    return groupId;
  });
  return tx();
}

function findById(id) {
  return findByIdStmt.get(id);
}

function listForUser(userId) {
  return listForUserStmt.all(userId);
}

function members(groupId) {
  return membersStmt.all(groupId);
}

// Ritorno true/false invece della riga: alle route serve solo sapere se c'e'.
function isMember(groupId, userId) {
  return !!isMemberStmt.get(groupId, userId);
}

function addMember(groupId, userId) {
  return addMemberStmt.run(groupId, userId);
}

const deleteStmt = db.prepare(`DELETE FROM \`groups\` WHERE id = ?`);

// Cancella il gruppo. Non mi preoccupo di spese, quote, rimborsi e storico:
// se ne vanno da soli grazie al ON DELETE CASCADE definito nello schema.
function remove(groupId) {
  return deleteStmt.run(groupId).changes;
}

module.exports = { create, findById, listForUser, members, isMember, addMember, remove };
