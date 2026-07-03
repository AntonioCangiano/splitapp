// Middleware dei messaggi flash.
// Un flash e' un messaggio salvato in sessione da una richiesta (tipicamente
// un POST) e mostrato nella richiesta successiva (dopo il redirect, pattern PRG).
// Qui lo spostiamo da req.session a res.locals e lo cancelliamo: cosi' la view
// puo' mostrarlo una sola volta.

module.exports = function flash(req, res, next) {
  res.locals.flash = req.session.flash || null;
  delete req.session.flash;
  next();
};
