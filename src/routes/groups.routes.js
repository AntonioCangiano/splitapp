const express = require('express');
const groupsRepo = require('../repositories/groups.repo');
const usersRepo = require('../repositories/users.repo');
const expensesRepo = require('../repositories/expenses.repo');
const reimbursementsRepo = require('../repositories/reimbursements.repo');
const activityRepo = require('../repositories/activity.repo');
const { calculateBalances, minimizeDebts } = require('../services/balances');
const { requireAuth, requireGroupMember, requireGroupAdmin } = require('../middleware/auth');

const router = express.Router();

// Le categorie possibili per una spesa. Le tengo qui come lista fissa: servono
// sia per il menu a tendina dei filtri sia per il form della nuova spesa.
const CATEGORIES = ['cibo', 'trasporti', 'alloggio', 'materiali', 'intrattenimento', 'altro'];

// Da qui in poi serve essere loggati per qualsiasi cosa.
router.use(requireAuth);

// Pagina con la lista dei gruppi dell'utente.
router.get('/groups', (req, res) => {
  res.render('groups/list', {
    title: 'I miei gruppi',
    groups: groupsRepo.listForUser(req.session.userId),
  });
});

// Form per creare un nuovo gruppo.
router.get('/groups/new', (req, res) => {
  res.render('groups/new', { title: 'Nuovo gruppo' });
});

// Crea il gruppo. Chi lo crea ne diventa in automatico l'amministratore (lo
// gestisce il repository, che lo aggiunge anche come primo membro).
router.post('/groups', (req, res) => {
  const { name, description } = req.body;
  if (!name || name.trim().length === 0) {
    req.session.flash = { type: 'error', message: 'Il nome del gruppo è obbligatorio.' };
    return res.redirect(303, '/groups/new');
  }
  const groupId = groupsRepo.create({
    name: name.trim(),
    description: description ? description.trim() : '',
    createdBy: req.session.userId,
  });
  // Segno la creazione nello storico del gruppo.
  activityRepo.log({
    group_id: groupId, user_id: req.session.userId,
    action: 'group_created', description: `Gruppo "${name.trim()}" creato`,
  });
  req.session.flash = { type: 'success', message: 'Gruppo creato.' };
  return res.redirect(303, `/groups/${groupId}`);
});

// Pagina di dettaglio del gruppo: spese, saldi, rimborsi, membri e storico.
// requireGroupMember controlla che l'utente sia dentro al gruppo e mi mette il
// gruppo gia' pronto in req.group.
router.get('/groups/:id', requireGroupMember, (req, res) => {
  const group = req.group;
  const userId = req.session.userId;

  // Tiro su tutto quello che serve alla pagina.
  const members = groupsRepo.members(group.id);
  let expenses = expensesRepo.listByGroup(group.id);
  const reimbursements = reimbursementsRepo.listByGroup(group.id);
  const categoryTotals = expensesRepo.categoryTotals(group.id);
  const balances = calculateBalances(group.id);
  const suggested = minimizeDebts(balances);
  const history = activityRepo.listByGroup(group.id);

  // Filtri: arrivano dalla query string (es. ?category=cibo&member=2). Li applico
  // qui sull'elenco delle spese prima di passarlo alla pagina.
  const filterCategory = req.query.category || '';
  const filterMember = parseInt(req.query.member, 10) || 0;
  if (filterCategory) expenses = expenses.filter((e) => e.category === filterCategory);
  if (filterMember) {
    // Tengo la spesa se il membro filtrato l'ha pagata o vi partecipa.
    expenses = expenses.filter(
      (e) => e.paid_by === filterMember || e.participants.some((p) => p.user_id === filterMember)
    );
  }

  // Decido qui chi puo' cancellare cosa, cosi' nel template non devo metterci
  // logica: si puo' cancellare una spesa o un rimborso solo se sei tu che l'hai
  // fatto, oppure se sei l'admin del gruppo.
  const isAdmin = group.created_by === userId;
  expenses.forEach((e) => { e.canDelete = e.paid_by === userId || isAdmin; });
  reimbursements.forEach((r) => { r.canDelete = r.from_user === userId || isAdmin; });

  // Preparo gia' le opzioni dei due menu a tendina con quella giusta selezionata.
  const categoryOptions = CATEGORIES.map((c) => ({ value: c, selected: c === filterCategory }));
  const memberOptions = members.map((m) => ({ id: m.id, username: m.username, selected: m.id === filterMember }));

  res.render('groups/detail', {
    title: group.name,
    group,
    isAdmin,
    members,
    expenses,
    reimbursements,
    categoryTotals,
    balances,
    suggested,
    // allEven serve a mostrare "siete tutti in pari" quando non ci sono debiti.
    allEven: balances.length > 0 && suggested.length === 0,
    history,
    currentUserId: userId,
    categoryOptions,
    memberOptions,
    filterActive: Boolean(filterCategory || filterMember),
  });
});

// Aggiunge un membro al gruppo. Lo puo' fare solo l'admin.
// Cerco la persona per email: e' il dato che l'admin conosce con certezza e che
// e' sicuramente diverso per ognuno, a differenza dell'username.
router.post('/groups/:id/members', requireGroupMember, requireGroupAdmin, (req, res) => {
  const group = req.group;
  const { email } = req.body;

  if (!email || email.trim() === '') {
    req.session.flash = { type: 'error', message: 'Inserisci l\'email dell\'utente.' };
    return res.redirect(303, `/groups/${group.id}`);
  }
  const user = usersRepo.findByEmail(email.trim().toLowerCase());
  if (!user) {
    req.session.flash = { type: 'error', message: 'Nessun utente registrato con questa email.' };
    return res.redirect(303, `/groups/${group.id}`);
  }
  // Se c'e' gia' evito il doppione (ci sarebbe comunque il vincolo UNIQUE).
  if (groupsRepo.isMember(group.id, user.id)) {
    req.session.flash = { type: 'error', message: 'Utente già presente nel gruppo.' };
    return res.redirect(303, `/groups/${group.id}`);
  }
  groupsRepo.addMember(group.id, user.id);
  activityRepo.log({
    group_id: group.id, user_id: req.session.userId,
    action: 'member_added', description: `Aggiunto membro ${user.username}`,
  });
  req.session.flash = { type: 'success', message: `${user.username} aggiunto al gruppo.` };
  return res.redirect(303, `/groups/${group.id}`);
});

// Elimina tutto il gruppo. Solo l'admin. Le spese, le quote, i rimborsi e lo
// storico se ne vanno da soli grazie al ON DELETE CASCADE sullo schema.
router.post('/groups/:id/delete', requireGroupMember, requireGroupAdmin, (req, res) => {
  const name = req.group.name;
  groupsRepo.remove(req.group.id);
  // Non loggo niente: tanto il gruppo e il suo storico non esistono piu'.
  req.session.flash = { type: 'success', message: `Gruppo "${name}" eliminato.` };
  return res.redirect(303, '/groups');
});

module.exports = { router };
