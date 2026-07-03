const path = require('path');
const express = require('express');
const session = require('express-session');
const { engine } = require('express-handlebars');

const usersRepo = require('./repositories/users.repo');
const flashMiddleware = require('./middleware/flash');

const authRoutes = require('./routes/auth.routes');
const profileRoutes = require('./routes/profile.routes');
const { router: groupsRoutes } = require('./routes/groups.routes');
const expensesRoutes = require('./routes/expenses.routes');
const reimbursementsRoutes = require('./routes/reimbursements.routes');
const exportRoutes = require('./routes/export.routes');
const apiRoutes = require('./routes/api.routes');

// Questo e' il file che fa partire tutto: configura express, dice come trovare
// le pagine handlebars, imposta le sessioni, attacca tutte le rotte e in fondo
// gestisce gli errori (404 e 500). E' il punto da cui parte il server.

const app = express();
const PORT = process.env.PORT || 3000;

// Nello storico salvo dei codici tipo "expense_created". Qui li traduco in una
// scritta leggibile e in una classe CSS per il colore del pallino. Sono helper
// che poi uso dentro i template.
const ACTION_LABELS = {
  expense_created: 'Spesa aggiunta',
  expense_deleted: 'Spesa eliminata',
  reimbursement_created: 'Rimborso',
  reimbursement_deleted: 'Rimborso eliminato',
  member_added: 'Membro aggiunto',
  group_created: 'Gruppo creato',
};
const ACTION_CLASSES = {
  expense_created: 'created',
  expense_deleted: 'deleted',
  reimbursement_created: 'created',
  reimbursement_deleted: 'deleted',
  member_added: 'neutral',
  group_created: 'neutral',
};

// Configuro handlebars: un layout comune (main) e i partial nelle loro cartelle.
// Gli helper sono piccole funzioni che posso richiamare dentro i template, tipo
// formattare una data o un importo, cosi' nelle pagine non ci finisce logica.
app.engine(
  'hbs',
  engine({
    extname: '.hbs',
    defaultLayout: 'main',
    layoutsDir: path.join(__dirname, '..', 'views', 'layouts'),
    partialsDir: path.join(__dirname, '..', 'views', 'partials'),
    helpers: {
      eq: (a, b) => a === b,
      gt: (a, b) => a > b,
      lt: (a, b) => a < b,
      abs: (n) => Math.abs(n),
      // Importo in euro con due decimali.
      money: (n) => `€${Number(n).toFixed(2)}`,
      // La data nel DB e' tipo 2026-06-05, qui la giro in 05/06/2026.
      formatDate: (s) => {
        if (!s) return '';
        const [y, m, d] = String(s).split('-');
        return `${d}/${m}/${y}`;
      },
      // Come sopra ma con anche l'ora, per lo storico.
      formatDateTime: (s) => {
        if (!s) return '';
        const [dp, tp = ''] = String(s).split(/[ T]/);
        const [y, m, d] = dp.split('-');
        return `${d}/${m}/${y} ${tp.slice(0, 5)}`.trim();
      },
      actionLabel: (a) => ACTION_LABELS[a] || a,
      actionClass: (a) => ACTION_CLASSES[a] || 'neutral',
      // Mostro il saldo col segno davanti: +12.00 se deve avere, -12.00 se deve dare.
      signed: (n) => (n >= 0 ? `+€${Number(n).toFixed(2)}` : `-€${Math.abs(n).toFixed(2)}`),
    },
  })
);
app.set('view engine', 'hbs');
app.set('views', path.join(__dirname, '..', 'views'));

// I file statici (CSS e il po' di JS del client) stanno in public/.
app.use(express.static(path.join(__dirname, '..', 'public')));
// Questo serve a leggere i dati dei form inviati con POST.
app.use(express.urlencoded({ extended: false }));

app.use(
  session({
    name: 'connect.sid',
    secret: process.env.SESSION_SECRET || 'splitapp-tiw-2026',
    resave: false,
    saveUninitialized: false,
    cookie: {
      // httpOnly: il cookie di sessione non e' leggibile dal JavaScript del
      // browser, cosi' e' piu' difficile rubarlo. Dura una settimana.
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  })
);

// Carico l'utente loggato e lo rendo disponibile a tutte le pagine (mi serve ad
// esempio per scrivere il nome nella navbar). Se nessuno e' loggato resta null.
app.use((req, res, next) => {
  res.locals.currentUser = req.session.userId ? usersRepo.findById(req.session.userId) : null;
  next();
});

app.use(flashMiddleware);

// Il browser chiede da solo /favicon.ico (l'iconcina della scheda). Non ce l'ho,
// quindi rispondo "niente da vedere" invece di mandarlo sulla pagina 404.
app.get('/favicon.ico', (req, res) => res.status(204).end());

// La home: se sei loggato vai ai gruppi, se no al login.
app.get('/', (req, res) => {
  res.redirect(req.session.userId ? '/groups' : '/login');
});

// Attacco tutti i gruppi di rotte.

app.use(authRoutes);
app.use(profileRoutes);
app.use(groupsRoutes);
app.use(expensesRoutes);
app.use(reimbursementsRoutes);
app.use(exportRoutes);
app.use(apiRoutes);

// Se siamo arrivati fin qui nessuna rotta ha risposto: e' un 404. Guardo cosa
// si aspetta il client: se vuole HTML mostro la pagina 404, se e' una chiamata
// AJAX (che vuole JSON) rispondo con un piccolo oggetto JSON.
app.use((req, res) => {
  if (req.accepts('html')) {
    return res.status(404).render('errors/404', { title: 'Pagina non trovata', path: req.originalUrl });
  }
  res.status(404).json({ error: 'not_found', path: req.originalUrl });
});

// Rete di sicurezza per gli errori imprevisti. Express riconosce questa funzione
// come gestore errori perche' ha quattro parametri (err in testa). Stessa storia
// del 404: pagina HTML o JSON a seconda di chi chiede.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  console.error('[500]', err);
  const showDetails = process.env.NODE_ENV !== 'production';
  if (req.accepts('html')) {
    return res.status(500).render('errors/500', {
      title: 'Errore interno',
      details: showDetails ? String(err && err.stack ? err.stack : err) : null,
    });
  }
  res.status(500).json({ error: 'internal' });
});

app.listen(PORT, () => {
  console.log(`Gestione Spese di Gruppo in ascolto su http://localhost:${PORT}`);
});
