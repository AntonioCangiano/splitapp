// Script di popolamento del database (npm run seed).
//
// Crea utenti di test, un gruppo con qualche spesa e un rimborso, cosi'
// l'applicazione e' subito navigabile. Idempotente: svuota le tabelle
// prima di reinserire, quindi puo' essere rilanciato piu' volte.

const bcrypt = require('bcrypt');
const db = require('./connection');
const usersRepo = require('../repositories/users.repo');
const groupsRepo = require('../repositories/groups.repo');
const expensesRepo = require('../repositories/expenses.repo');
const reimbursementsRepo = require('../repositories/reimbursements.repo');
const activityRepo = require('../repositories/activity.repo');

// Svuota tutte le tabelle (ordine inverso rispetto alle foreign key).
function reset() {
  const tables = [
    'activity_log',
    'expense_participants',
    'expenses',
    'reimbursements',
    'group_members',
    'groups',
    'users',
  ];
  const tx = db.transaction(() => {
    for (const t of tables) db.prepare(`DELETE FROM ${t}`).run();
    // Azzera i contatori AUTOINCREMENT (se la tabella sqlite_sequence esiste).
    try { db.prepare(`DELETE FROM sqlite_sequence`).run(); } catch (_) { /* ignore */ }
  });
  tx();
}

function seed() {
  reset();

  const hash = (pw) => bcrypt.hashSync(pw, 10);

  // Utenti di esempio (password uguale per tutti: Password1!).
  const antonio = usersRepo.create({ username: 'antonio', email: 'antonio@example.com', password_hash: hash('Password1!') });
  const nicolo = usersRepo.create({ username: 'nicolò', email: 'nicolo@example.com', password_hash: hash('Password1!') });
  const raffaele = usersRepo.create({ username: 'raffaele', email: 'raffaele@example.com', password_hash: hash('Password1!') });
  const giulia = usersRepo.create({ username: 'giulia', email: 'giulia@example.com', password_hash: hash('Password1!') });
  const marco = usersRepo.create({ username: 'marco', email: 'marco@example.com', password_hash: hash('Password1!') });

  // Primo gruppo: Convivenza a roma, con antonio (admin), nicolò e raffaele.
  const convivenza = groupsRepo.create({ name: 'Convivenza a roma', description: 'Split delle spese di convivenza', createdBy: antonio });
  groupsRepo.addMember(convivenza, nicolo);
  groupsRepo.addMember(convivenza, raffaele);
  activityRepo.log({ group_id: convivenza, user_id: antonio, action: 'group_created', description: 'Gruppo "Convivenza a roma" creato' });
  activityRepo.log({ group_id: convivenza, user_id: antonio, action: 'member_added', description: 'Aggiunto membro nicolò' });
  activityRepo.log({ group_id: convivenza, user_id: antonio, action: 'member_added', description: 'Aggiunto membro raffaele' });

  // Spesa supermercato da 90, divisa in tre: 30 a testa.
  expensesRepo.create(
    { group_id: convivenza, description: 'Spesa supermercato', amount: 90, paid_by: antonio, category: 'cibo', date: '2026-06-03' },
    { [antonio]: 30, [nicolo]: 30, [raffaele]: 30 }
  );
  activityRepo.log({ group_id: convivenza, user_id: antonio, action: 'expense_created', description: 'Aggiunta spesa "Spesa supermercato"', amount: 90 });

  // Bolletta luce da 60, pagata da raffaele, sempre 20 a testa.
  expensesRepo.create(
    { group_id: convivenza, description: 'Bolletta luce', amount: 60, paid_by: raffaele, category: 'alloggio', date: '2026-06-04' },
    { [antonio]: 20, [nicolo]: 20, [raffaele]: 20 }
  );
  activityRepo.log({ group_id: convivenza, user_id: raffaele, action: 'expense_created', description: 'Aggiunta spesa "Bolletta luce"', amount: 60 });

  // Secondo gruppo: Vacanza Estate 2026, con antonio (admin), giulia e marco.
  const vacanza = groupsRepo.create({ name: 'Vacanza Estate 2026', description: 'Spese viaggio al mare', createdBy: antonio });
  groupsRepo.addMember(vacanza, giulia);
  groupsRepo.addMember(vacanza, marco);
  activityRepo.log({ group_id: vacanza, user_id: antonio, action: 'group_created', description: 'Gruppo "Vacanza Estate 2026" creato' });
  activityRepo.log({ group_id: vacanza, user_id: antonio, action: 'member_added', description: 'Aggiunto membro giulia' });
  activityRepo.log({ group_id: vacanza, user_id: antonio, action: 'member_added', description: 'Aggiunto membro marco' });

  // Cena al ristorante da 60, 20 a testa.
  expensesRepo.create(
    { group_id: vacanza, description: 'Cena ristorante', amount: 60, paid_by: antonio, category: 'cibo', date: '2026-06-05' },
    { [antonio]: 20, [giulia]: 20, [marco]: 20 }
  );
  activityRepo.log({ group_id: vacanza, user_id: antonio, action: 'expense_created', description: 'Aggiunta spesa "Cena ristorante"', amount: 60 });

  // Benzina da 45, pagata da giulia, 15 a testa.
  expensesRepo.create(
    { group_id: vacanza, description: 'Benzina', amount: 45, paid_by: giulia, category: 'trasporti', date: '2026-06-06' },
    { [antonio]: 15, [giulia]: 15, [marco]: 15 }
  );
  activityRepo.log({ group_id: vacanza, user_id: giulia, action: 'expense_created', description: 'Aggiunta spesa "Benzina"', amount: 45 });

  // E un rimborso: antonio restituisce 15 a giulia.
  reimbursementsRepo.create({ group_id: vacanza, from_user: antonio, to_user: giulia, amount: 15, note: 'Bonifico', date: '2026-06-06' });
  activityRepo.log({ group_id: vacanza, user_id: antonio, action: 'reimbursement_created', description: 'Rimborso a giulia', amount: 15 });

  console.log('[seed] Database popolato.');
  console.log('  Utenti (login con email, password: Password1!):');
  console.log('   - antonio@example.com');
  console.log('   - nicolo@example.com');
  console.log('   - raffaele@example.com');
  console.log('   - giulia@example.com');
  console.log('   - marco@example.com');
  console.log('  Gruppi: "Convivenza a roma", "Vacanza Estate 2026"');
}

seed();
