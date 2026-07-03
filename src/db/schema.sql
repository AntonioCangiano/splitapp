-- Gestione Spese di Gruppo — schema del database (SQLite)
--
-- Tutte le tabelle usano CREATE TABLE IF NOT EXISTS: lo schema viene
-- applicato a ogni avvio in modo idempotente (niente di distruttivo).
-- Le foreign key vanno abilitate a runtime con PRAGMA foreign_keys = ON
-- (vedi connection.js): SQLite non le applica di default.

-- Utenti: credenziali di accesso. La password è sempre hashata (bcrypt).
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  email         TEXT    NOT NULL UNIQUE,
  password_hash TEXT    NOT NULL,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Gruppi: ogni gruppo ha un creatore, che ne è l'amministratore.
CREATE TABLE IF NOT EXISTS groups (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  description TEXT    NOT NULL DEFAULT '',
  created_by  INTEGER NOT NULL REFERENCES users(id),
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Associazione N:M utenti-gruppi. UNIQUE impedisce iscrizioni doppie.
CREATE TABLE IF NOT EXISTS group_members (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id  INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id),
  joined_at TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (group_id, user_id)
);

-- Spese: ogni spesa appartiene a un gruppo e ha un pagante.
CREATE TABLE IF NOT EXISTS expenses (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id    INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  description TEXT    NOT NULL,
  amount      REAL    NOT NULL CHECK (amount > 0),
  paid_by     INTEGER NOT NULL REFERENCES users(id),
  category    TEXT    NOT NULL DEFAULT 'altro',
  date        TEXT    NOT NULL,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Quote per spesa: quanto è a carico di ciascun partecipante.
CREATE TABLE IF NOT EXISTS expense_participants (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  expense_id   INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id),
  share_amount REAL    NOT NULL,
  UNIQUE (expense_id, user_id)
);

-- Rimborsi: pagamenti avvenuti fuori app (from_user paga to_user).
CREATE TABLE IF NOT EXISTS reimbursements (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id   INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  from_user  INTEGER NOT NULL REFERENCES users(id),
  to_user    INTEGER NOT NULL REFERENCES users(id),
  amount     REAL    NOT NULL CHECK (amount > 0),
  note       TEXT    NOT NULL DEFAULT '',
  date       TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Registro append-only delle operazioni: conserva uno snapshot testuale,
-- cosi' lo storico resta completo anche se la spesa/rimborso viene eliminato.
CREATE TABLE IF NOT EXISTS activity_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id    INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  action      TEXT    NOT NULL,
  description TEXT    NOT NULL,
  amount      REAL,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_members_group ON group_members(group_id);
CREATE INDEX IF NOT EXISTS idx_expenses_group ON expenses(group_id);
CREATE INDEX IF NOT EXISTS idx_activity_group ON activity_log(group_id);
