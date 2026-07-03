const express = require('express');
const usersRepo = require('../repositories/users.repo');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// La pagina del profilo. Per ora mostra solo username ed email dell'utente loggato.
router.get('/profile', requireAuth, (req, res) => {
  const user = usersRepo.findById(req.session.userId);
  res.render('profile', { title: 'Il mio profilo', profile: user });
});

module.exports = router;
