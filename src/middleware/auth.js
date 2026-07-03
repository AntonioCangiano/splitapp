const groupsRepo = require('../repositories/groups.repo');

// Questi sono i "buttafuori" delle pagine. Si mettono davanti agli handler: se
// l'utente non ha i permessi giusti, fanno un redirect e basta, e non chiamano
// next(), quindi la pagina vera e propria non viene mai eseguita.

// Blocca chi non ha fatto login. Prima di rimandarlo al login mi segno dove
// voleva andare (returnTo), cosi' dopo l'accesso lo riporto li'.
function requireAuth(req, res, next) {
  if (!req.session.userId) {
    req.session.flash = { type: 'error', message: 'Devi accedere per continuare.' };
    req.session.returnTo = req.originalUrl;
    return res.redirect(303, '/login');
  }
  return next();
}

// Verifica che l'utente sia membro del gruppo indicato nell'URL.
// Se passa il controllo metto il gruppo in req.group, cosi' gli handler dopo
// non devono ricaricarlo dal database.
function requireGroupMember(req, res, next) {
  const groupId = Number.parseInt(req.params.id, 10);
  // Se l'id e' sballato o il gruppo non esiste, con next('route') salto questa
  // rotta e lascio che la richiesta finisca nella pagina 404.
  if (!Number.isInteger(groupId) || groupId <= 0) return next('route');
  const group = groupsRepo.findById(groupId);
  if (!group) return next('route');
  if (!groupsRepo.isMember(groupId, req.session.userId)) {
    req.session.flash = { type: 'error', message: 'Non hai accesso a questo gruppo.' };
    return res.redirect(303, '/groups');
  }
  req.group = group;
  return next();
}

// Per le azioni riservate (es. aggiungere membri): solo chi ha creato il gruppo.
// Va usato sempre dopo requireGroupMember, che ha gia' caricato req.group.
function requireGroupAdmin(req, res, next) {
  if (!req.group || req.group.created_by !== req.session.userId) {
    req.session.flash = { type: 'error', message: 'Azione riservata all\'amministratore del gruppo.' };
    return res.redirect(303, `/groups/${req.params.id}`);
  }
  return next();
}

module.exports = { requireAuth, requireGroupMember, requireGroupAdmin };
