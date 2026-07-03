const db = require('../db/connection');

// Questo file e' il "cervello" dell'app: calcola chi deve dare e chi deve avere,
// e suggerisce il modo piu' rapido per chiudere i conti. L'ho tenuto separato
// dalle route e dai repository perche' e' pura logica, non c'entra con l'HTTP.

// Per calcolare i saldi mi servono quattro pezzi di informazione, uno per query:
// i membri, quanto ha pagato ciascuno, quanto era a carico di ciascuno e i rimborsi.
const membersStmt = db.prepare(`
  SELECT u.id, u.username FROM users u
  JOIN group_members gm ON gm.user_id = u.id WHERE gm.group_id = ?
`);
const paidStmt = db.prepare(
  `SELECT paid_by, SUM(amount) AS total FROM expenses WHERE group_id = ? GROUP BY paid_by`
);
const sharesStmt = db.prepare(`
  SELECT ep.user_id, SUM(ep.share_amount) AS total
  FROM expense_participants ep JOIN expenses e ON e.id = ep.expense_id
  WHERE e.group_id = ? GROUP BY ep.user_id
`);
const reimbStmt = db.prepare(
  `SELECT from_user, to_user, amount FROM reimbursements WHERE group_id = ?`
);

// Calcola il saldo netto di ogni membro.
// Ragionamento: parto da quanto uno ha anticipato (le spese che ha pagato), tolgo
// la sua parte (le quote a suo carico), poi sistemo i rimborsi. Se ha gia' dato
// dei soldi a qualcuno il suo saldo sale, se li ha ricevuti scende. Alla fine un
// saldo positivo vuol dire che deve avere, negativo che deve dare.
function calculateBalances(groupId) {
  // Parto con tutti a zero.
  const balances = {};
  for (const m of membersStmt.all(groupId)) {
    balances[m.id] = { user: m, amount: 0 };
  }

  // +quanto ha pagato.
  for (const p of paidStmt.all(groupId)) {
    if (balances[p.paid_by]) balances[p.paid_by].amount += p.total;
  }
  // -la sua parte.
  for (const s of sharesStmt.all(groupId)) {
    if (balances[s.user_id]) balances[s.user_id].amount -= s.total;
  }
  // Rimborsi: chi paga (from) migliora, chi riceve (to) peggiora.
  for (const r of reimbStmt.all(groupId)) {
    if (balances[r.from_user]) balances[r.from_user].amount += r.amount;
    if (balances[r.to_user]) balances[r.to_user].amount -= r.amount;
  }

  // Arrotondo ai centesimi, se no escono numeri tipo 19.999999 per via dei float.
  return Object.values(balances).map((b) => ({
    user: b.user,
    amount: Math.round(b.amount * 100) / 100,
  }));
}

// Questo e' il "calcolo dei debiti minimi" chiesto dalla traccia. Partendo dai
// saldi, trova il numero piu' piccolo possibile di pagamenti per saldare tutto.
// Idea (greedy): metto da una parte chi deve avere, dall'altra chi deve dare,
// ordinati dal piu' grosso. Faccio pagare il debitore piu' grosso al creditore
// piu' grosso, per il minore tra i due importi, e ripeto finche' non e' a posto.
function minimizeDebts(balances) {
  // Creditori (saldo positivo) e debitori (negativo). Ai debitori giro il segno
  // cosi' lavoro con numeri positivi da tutte e due le parti. Uso 0.005 come
  // soglia per ignorare gli zeri "sporchi" dovuti agli arrotondamenti.
  const creditors = balances
    .filter((b) => b.amount > 0.005)
    .map((b) => ({ user: b.user, amount: b.amount }))
    .sort((a, b) => b.amount - a.amount);
  const debtors = balances
    .filter((b) => b.amount < -0.005)
    .map((b) => ({ user: b.user, amount: -b.amount }))
    .sort((a, b) => b.amount - a.amount);

  const transactions = [];
  let i = 0; // indice sul debitore di turno
  let j = 0; // indice sul creditore di turno
  while (i < debtors.length && j < creditors.length) {
    // Il debitore paga al creditore il minore tra quello che deve e quello che
    // l'altro deve ancora ricevere.
    const transfer = Math.min(debtors[i].amount, creditors[j].amount);
    if (transfer > 0.005) {
      transactions.push({
        from: debtors[i].user,
        to: creditors[j].user,
        amount: Math.round(transfer * 100) / 100,
      });
    }
    // Scalo quello che ho appena spostato; chi arriva a zero esce dal giro.
    debtors[i].amount -= transfer;
    creditors[j].amount -= transfer;
    if (debtors[i].amount < 0.005) i += 1;
    if (creditors[j].amount < 0.005) j += 1;
  }
  return transactions;
}

module.exports = { calculateBalances, minimizeDebts };
