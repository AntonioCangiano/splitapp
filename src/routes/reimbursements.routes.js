const express = require('express');
const groupsRepo = require('../repositories/groups.repo');
const reimbursementsRepo = require('../repositories/reimbursements.repo');
const activityRepo = require('../repositories/activity.repo');
const { requireAuth, requireGroupMember } = require('../middleware/auth');

const router = express.Router();

router.use(requireAuth);

// Form per registrare un rimborso. Chi rimborsa e' sempre l'utente loggato,
// quindi nella tendina dei destinatari metto tutti gli altri membri tranne lui.
router.get('/groups/:id/reimbursements/new', requireGroupMember, (req, res) => {
  const others = groupsRepo.members(req.group.id).filter((m) => m.id !== req.session.userId);
  res.render('reimbursements/new', {
    title: 'Registra rimborso',
    group: req.group,
    others,
    today: new Date().toISOString().slice(0, 10),
  });
});

// Salva un rimborso: chi paga e' l'utente loggato, il destinatario lo sceglie lui.
router.post('/groups/:id/reimbursements', requireGroupMember, (req, res) => {
  const group = req.group;
  const back = `/groups/${group.id}/reimbursements/new`;
  const { to_user, amount, note, date } = req.body;

  const fail = (msg) => {
    req.session.flash = { type: 'error', message: msg };
    return res.redirect(303, back);
  };

  if (!to_user || !amount || !date) return fail('Tutti i campi obbligatori vanno compilati.');

  const parsedAmount = parseFloat(amount);
  if (Number.isNaN(parsedAmount) || parsedAmount <= 0) return fail('Importo non valido.');

  const toUserId = parseInt(to_user, 10);
  // Rimborsare se stessi non avrebbe senso, e il destinatario dev'essere del gruppo.
  if (toUserId === req.session.userId) return fail('Non puoi rimborsare te stesso.');
  if (!groupsRepo.isMember(group.id, toUserId)) return fail('Destinatario non valido.');

  reimbursementsRepo.create({
    group_id: group.id,
    from_user: req.session.userId,
    to_user: toUserId,
    amount: parsedAmount,
    note: note ? note.trim() : '',
    date,
  });

  // Per lo storico mi serve il nome di chi ha ricevuto il rimborso.
  const members = groupsRepo.members(group.id);
  const toName = (members.find((m) => m.id === toUserId) || {}).username || `utente #${toUserId}`;
  activityRepo.log({
    group_id: group.id, user_id: req.session.userId,
    action: 'reimbursement_created', description: `Rimborso a ${toName}`, amount: parsedAmount,
  });

  req.session.flash = { type: 'success', message: 'Rimborso registrato.' };
  return res.redirect(303, `/groups/${group.id}`);
});

// Cancella un rimborso. Lo possono togliere chi l'ha fatto o l'admin.
router.post('/groups/:id/reimbursements/:reimbId/delete', requireGroupMember, (req, res) => {
  const group = req.group;
  const reimbId = parseInt(req.params.reimbId, 10);
  const reimb = reimbursementsRepo.findById(reimbId, group.id);

  if (!reimb) {
    req.session.flash = { type: 'error', message: 'Rimborso non trovato.' };
    return res.redirect(303, `/groups/${group.id}`);
  }
  if (reimb.from_user !== req.session.userId && group.created_by !== req.session.userId) {
    req.session.flash = { type: 'error', message: 'Non sei autorizzato a eliminare questo rimborso.' };
    return res.redirect(303, `/groups/${group.id}`);
  }

  // Recupero il nome del destinatario prima di cancellare, mi serve per lo storico.
  const members = groupsRepo.members(group.id);
  const toName = (members.find((m) => m.id === reimb.to_user) || {}).username || `utente #${reimb.to_user}`;
  reimbursementsRepo.remove(reimbId);
  activityRepo.log({
    group_id: group.id, user_id: req.session.userId,
    action: 'reimbursement_deleted', description: `Eliminato rimborso a ${toName}`, amount: reimb.amount,
  });

  req.session.flash = { type: 'success', message: 'Rimborso eliminato.' };
  return res.redirect(303, `/groups/${group.id}`);
});

module.exports = router;
