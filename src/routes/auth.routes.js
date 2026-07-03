const express = require('express');
const bcrypt = require('bcrypt');
const usersRepo = require('../repositories/users.repo');

const router = express.Router();

// Qui dentro c'e' tutto quello che riguarda l'accesso: login, registrazione e
// logout. Sono le uniche pagine che si possono vedere senza essere loggati.

// Mostra il form di login. Se uno e' gia' dentro non ha senso rivederlo,
// quindi lo mando direttamente ai suoi gruppi.
router.get('/login', (req, res) => {
  if (req.session.userId) return res.redirect('/groups');
  res.render('auth/login', { title: 'Accedi' });
});

// Controllo email e password. Se vanno bene salvo l'id utente in sessione.
// Rispondo sempre con un redirect (pattern Post-Redirect-Get) cosi' se l'utente
// ricarica la pagina non rimanda il form.
router.post('/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    req.session.flash = { type: 'error', message: 'Inserisci email e password.' };
    return res.redirect(303, '/login');
  }

  // Cerco l'utente per email (sempre in minuscolo, come la salvo).
  const user = usersRepo.findByEmail(String(email).trim().toLowerCase());

  // bcrypt.compareSync confronta la password con l'hash salvato. Tengo lo stesso
  // messaggio sia se l'email non esiste sia se la password e' sbagliata, cosi'
  // non faccio capire a un malintenzionato quali email sono registrate.
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    req.session.flash = { type: 'error', message: 'Credenziali non valide.' };
    return res.redirect(303, '/login');
  }

  req.session.userId = user.id;
  // Se l'utente era stato rimbalzato qui da una pagina protetta, lo riporto li'.
  const dest = req.session.returnTo || '/groups';
  delete req.session.returnTo;
  return res.redirect(303, dest);
});

// Form di registrazione.
router.get('/register', (req, res) => {
  if (req.session.userId) return res.redirect('/groups');
  res.render('auth/register', { title: 'Registrati' });
});

// Crea un nuovo utente e lo fa entrare subito.
router.post('/register', (req, res) => {
  const { username, email, password, confirmPassword } = req.body;

  // Controllo tutto lato server: non mi fido mai di quello che arriva dal form.
  const errors = [];
  if (!username || !email || !password || !confirmPassword) errors.push('Tutti i campi sono obbligatori.');
  if (password !== confirmPassword) errors.push('Le password non coincidono.');
  if (password && password.length < 6) errors.push('La password deve avere almeno 6 caratteri.');

  if (errors.length > 0) {
    req.session.flash = { type: 'error', message: errors.join(' ') };
    return res.redirect(303, '/register');
  }

  // Normalizzo: email in minuscolo, via gli spazi attorno allo username.
  const normEmail = String(email).trim().toLowerCase();
  const normUsername = String(username).trim();

  // Se email o username sono gia' presi, blocco (sono entrambi UNIQUE nel DB,
  // ma cosi' do un messaggio chiaro invece di far esplodere la query).
  if (usersRepo.exists(normEmail, normUsername)) {
    req.session.flash = { type: 'error', message: 'Email o username già in uso.' };
    return res.redirect(303, '/register');
  }

  // La password non la salvo mai in chiaro: nel DB finisce solo l'hash bcrypt.
  const passwordHash = bcrypt.hashSync(password, 10);
  const userId = usersRepo.create({ username: normUsername, email: normEmail, password_hash: passwordHash });

  req.session.userId = userId;
  return res.redirect(303, '/groups');
});

// Esce e cancella la sessione.
router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect(303, '/login'));
});

module.exports = router;
