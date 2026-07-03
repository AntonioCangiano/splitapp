const db = require('../db/connection');

// Query sulla tabella users. Tengo le prepared statement qui in alto, preparate
// una sola volta quando il file viene caricato: e' piu' efficiente che riscrivere
// la query a ogni chiamata.

const insertStmt = db.prepare(`
  INSERT INTO users (username, email, password_hash)
  VALUES (@username, @email, @password_hash)
`);

// findById NON tira fuori l'hash della password: lo uso per mostrare il profilo
// o riempire la navbar, e li' l'hash non deve mai arrivare.
const findByIdStmt = db.prepare(
  `SELECT id, username, email, created_at FROM users WHERE id = ?`
);

// Questa invece prende tutto (SELECT *), hash incluso: serve al login per
// poter confrontare la password.
const findByEmailStmt = db.prepare(
  `SELECT * FROM users WHERE email = ?`
);

// Per controllare in registrazione se email o username sono gia' presi.
const existsStmt = db.prepare(
  `SELECT id FROM users WHERE email = ? OR username = ?`
);

function create(values) {
  return insertStmt.run(values).lastInsertRowid;
}

function findById(id) {
  return findByIdStmt.get(id);
}

function findByEmail(email) {
  return findByEmailStmt.get(email);
}

function exists(email, username) {
  return existsStmt.get(email, username);
}

module.exports = { create, findById, findByEmail, exists };
