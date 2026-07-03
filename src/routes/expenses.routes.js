const express = require('express');
const groupsRepo = require('../repositories/groups.repo');
const expensesRepo = require('../repositories/expenses.repo');
const activityRepo = require('../repositories/activity.repo');
const { requireAuth, requireGroupMember, requireGroupAdmin } = require('../middleware/auth');

const router = express.Router();

// Stesse categorie usate nei gruppi: le ripeto qui perche' servono al form.
const CATEGORIES = ['cibo', 'trasporti', 'alloggio', 'materiali', 'intrattenimento', 'altro'];

router.use(requireAuth);

// Form per inserire una nuova spesa. Passo alla pagina i membri del gruppo (per
// scegliere chi paga e chi partecipa) e la data di oggi gia' pronta.
router.get('/groups/:id/expenses/new', requireGroupMember, (req, res) => {
  const members = groupsRepo.members(req.group.id);
  res.render('expenses/new', {
    title: 'Nuova spesa',
    group: req.group,
    members,
    categories: CATEGORIES,
    today: new Date().toISOString().slice(0, 10),
    currentUserId: req.session.userId,
  });
});

// Salva una nuova spesa. Tutta la validazione e' qui lato server.
router.post('/groups/:id/expenses', requireGroupMember, (req, res) => {
  const group = req.group;
  const back = `/groups/${group.id}/expenses/new`;
  const { description, amount, paid_by, category, date, split_type } = req.body;

  // Scorciatoia: in caso di errore mostro un messaggio e rimando al form.
  const fail = (msg) => {
    req.session.flash = { type: 'error', message: msg };
    return res.redirect(303, back);
  };

  if (!description || !amount || !paid_by || !date) return fail('Tutti i campi obbligatori vanno compilati.');

  const parsedAmount = parseFloat(amount);
  if (Number.isNaN(parsedAmount) || parsedAmount <= 0) return fail('Importo non valido.');

  // Controllo che il pagante sia davvero uno del gruppo (e non un id inventato).
  const memberIds = groupsRepo.members(group.id).map((m) => m.id);
  const paidById = parseInt(paid_by, 10);
  if (!memberIds.includes(paidById)) return fail('Pagante non valido.');

  // I partecipanti sono delle checkbox: se ne spunti una sola arriva come stringa,
  // se ne spunti piu' di una arriva come array. Normalizzo sempre ad array e
  // tengo solo gli id che appartengono davvero al gruppo.
  let raw = req.body.participants;
  let participantIds = Array.isArray(raw) ? raw.map(Number) : raw ? [Number(raw)] : [];
  participantIds = participantIds.filter((id) => memberIds.includes(id));
  if (participantIds.length === 0) return fail('Seleziona almeno un partecipante.');

  // Qui calcolo quanto deve mettere ognuno. Due modi: diviso uguale o quote scelte a mano.
  const shares = {};
  if (split_type === 'custom') {
    // Le quote arrivano come campi separati share_<idUtente> (es. share_3=12.50).
    let total = 0;
    for (const id of participantIds) {
      const s = parseFloat(req.body[`share_${id}`] || 0);
      if (Number.isNaN(s) || s < 0) return fail('Quote personalizzate non valide.');
      shares[id] = Math.round(s * 100) / 100;
      total += shares[id];
    }
    // La somma delle quote deve fare il totale. Lascio 2 centesimi di tolleranza
    // per non impazzire con gli arrotondamenti.
    if (Math.abs(total - parsedAmount) > 0.02) {
      return fail(`Le quote (€${total.toFixed(2)}) non corrispondono al totale (€${parsedAmount.toFixed(2)}).`);
    }
  } else {
    // Diviso uguale: l'eventuale centesimo che avanza lo do al primo partecipante,
    // cosi' la somma torna esatta al totale.
    const base = Math.floor((parsedAmount / participantIds.length) * 100) / 100;
    const remainder = Math.round((parsedAmount - base * participantIds.length) * 100) / 100;
    participantIds.forEach((id, idx) => {
      shares[id] = idx === 0 ? Math.round((base + remainder) * 100) / 100 : base;
    });
  }

  expensesRepo.create(
    {
      group_id: group.id,
      description: description.trim(),
      amount: parsedAmount,
      paid_by: paidById,
      category: category || 'altro',
      date,
    },
    shares
  );
  // Spesa salvata: la segno nello storico.
  activityRepo.log({
    group_id: group.id, user_id: req.session.userId,
    action: 'expense_created', description: `Aggiunta spesa "${description.trim()}"`, amount: parsedAmount,
  });

  req.session.flash = { type: 'success', message: 'Spesa aggiunta.' };
  return res.redirect(303, `/groups/${group.id}`);
});

// Cancella una spesa. La possono togliere solo chi l'ha pagata o l'admin.
router.post('/groups/:id/expenses/:expenseId/delete', requireGroupMember, (req, res) => {
  const group = req.group;
  const expenseId = parseInt(req.params.expenseId, 10);
  const expense = expensesRepo.findById(expenseId, group.id);

  if (!expense) {
    req.session.flash = { type: 'error', message: 'Spesa non trovata.' };
    return res.redirect(303, `/groups/${group.id}`);
  }
  // Controllo permessi: o sei il pagante, o sei l'admin del gruppo.
  if (expense.paid_by !== req.session.userId && group.created_by !== req.session.userId) {
    req.session.flash = { type: 'error', message: 'Non sei autorizzato a eliminare questa spesa.' };
    return res.redirect(303, `/groups/${group.id}`);
  }

  // Le quote collegate spariscono da sole (ON DELETE CASCADE).
  expensesRepo.remove(expenseId);
  // Anche se la spesa sparisce, nello storico resta scritto che e' stata eliminata.
  activityRepo.log({
    group_id: group.id, user_id: req.session.userId,
    action: 'expense_deleted', description: `Eliminata spesa "${expense.description}"`, amount: expense.amount,
  });
  req.session.flash = { type: 'success', message: 'Spesa eliminata.' };
  return res.redirect(303, `/groups/${group.id}`);
});

module.exports = router;
