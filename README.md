# Gestione Spese di Gruppo

Applicazione web per gestire le spese condivise tra gruppi di persone (tipo Splitwise).
Progetto TIW 2026 — **Livello 1 + Livello 2 + Livello 3** (export PDF/CSV).

Stack: Node.js, Express, express-handlebars, SQLite (better-sqlite3), bcrypt.

## Installazione e avvio

Serve solo Node.js (≥ 20). Il database SQLite è un file, creato in automatico.

```bash
npm install
npm run seed     # crea il database e inserisce dati di esempio
npm start
```

App su **http://localhost:3000**

## Dati di esempio

Il login si fa con email e password. `npm run seed` crea alcuni utenti di esempio e due gruppi già popolati con spese e rimborsi. In alternativa puoi registrare un nuovo account dalla pagina di registrazione.

## Uso

1. Accedi (o registra un nuovo account).
2. Crea un gruppo e aggiungi i membri tramite la loro email (solo l'admin del gruppo).
3. Inserisci le spese: importo, pagante, partecipanti e divisione (uguale o a quote personalizzate).
4. Consulta i saldi, i debiti minimi e lo storico; registra i rimborsi.
5. Esporta il riepilogo in PDF o CSV.

## Funzionalità

**Livello 1** — registrazione/login, creazione gruppi, aggiunta membri, inserimento spese con divisione uguale, elenco spese, calcolo saldi.

**Livello 2** — quote personalizzate, esclusione di membri da una spesa, categorie, filtri, registrazione rimborsi, calcolo dei debiti minimi tra utenti, storico delle operazioni.

**Livello 3** — esportazione del riepilogo in PDF e CSV.
