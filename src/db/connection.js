const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

// Apro il database una volta sola e lo condivido con tutto il resto dell'app.
// better-sqlite3 e' sincrono: quando faccio una query ho subito il risultato,
// senza promise o callback. Va benissimo per un'app con un solo processo come questa.

const DB_DIR = path.join(__dirname, '..', '..', 'data');
const DB_FILE = path.join(DB_DIR, 'app.db');
const SCHEMA_FILE = path.join(__dirname, 'schema.sql');

// Il database e' un file dentro data/. Se la cartella non c'e' la creo.
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new Database(DB_FILE);
db.pragma('journal_mode = WAL'); // scritture/letture vanno piu' lisce
// SQLite di suo NON fa rispettare le foreign key: vanno accese a mano qui,
// se no il ON DELETE CASCADE non funzionerebbe.
db.pragma('foreign_keys = ON');

// Eseguo lo schema a ogni avvio. Le tabelle hanno IF NOT EXISTS, quindi se ci
// sono gia' non succede niente: e' sicuro rilanciarlo sempre.
db.exec(fs.readFileSync(SCHEMA_FILE, 'utf8'));

module.exports = db;
