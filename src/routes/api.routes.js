const express = require('express');
const groupsRepo = require('../repositories/groups.repo');
const { calculateBalances, minimizeDebts } = require('../services/balances');

const router = express.Router();

// Questa e' l'unica rotta che risponde in JSON invece che con una pagina HTML.
// La chiama il JavaScript della pagina dettaglio (fetch) per aggiornare i saldi
// ogni tanto senza dover ricaricare tutto: e' la parte "AJAX" del progetto.
//
// Siccome qui dall'altra parte c'e' del codice e non un browser che naviga,
// non faccio redirect ma rispondo con codici di stato e un piccolo oggetto JSON.
router.get('/api/groups/:id/balances', (req, res) => {
  // Stessi controlli delle altre rotte, ma in versione JSON.
  if (!req.session.userId) {
    return res.status(401).json({ error: 'unauthorized' });
  }
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'invalid_id' });
  }
  const group = groupsRepo.findById(id);
  if (!group) return res.status(404).json({ error: 'not_found' });
  if (!groupsRepo.isMember(id, req.session.userId)) {
    return res.status(403).json({ error: 'forbidden' });
  }

  // Ricalcolo saldi e debiti minimi al volo e li rimando.
  const balances = calculateBalances(id);
  const suggested = minimizeDebts(balances);
  res.json({ groupId: id, balances, suggested });
});

module.exports = router;
