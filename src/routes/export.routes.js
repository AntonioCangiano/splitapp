const express = require('express');
const PDFDocument = require('pdfkit');
const groupsRepo = require('../repositories/groups.repo');
const expensesRepo = require('../repositories/expenses.repo');
const reimbursementsRepo = require('../repositories/reimbursements.repo');
const activityRepo = require('../repositories/activity.repo');
const { calculateBalances, minimizeDebts } = require('../services/balances');
const { requireAuth, requireGroupMember } = require('../middleware/auth');

const router = express.Router();

// Qui genero i due file scaricabili: il PDF e il CSV. Sono l'estensione di
// Livello 3. In tutti e due metto le stesse informazioni: saldi, spese, rimborsi
// e lo storico, cioe' un riepilogo completo del gruppo.

// Anche qui traduco i codici dello storico in scritte leggibili.
const ACTION_LABELS = {
  expense_created: 'Spesa aggiunta',
  expense_deleted: 'Spesa eliminata',
  reimbursement_created: 'Rimborso',
  reimbursement_deleted: 'Rimborso eliminato',
  member_added: 'Membro aggiunto',
  group_created: 'Gruppo creato',
};

// Piccola funzione per scrivere la data e l'ora in formato italiano nei file.
function formatLogDateTime(dt) {
  if (!dt) return '';
  const [datePart, timePart = ''] = String(dt).split(/[ T]/);
  const [y, m, d] = datePart.split('-');
  return `${d}/${m}/${y} ${timePart.slice(0, 5)}`.trim();
}

router.use(requireAuth);

// Scarica il riepilogo del gruppo in PDF. Lo costruisco al volo con pdfkit e lo
// mando direttamente nella risposta come allegato da scaricare.
router.get('/groups/:id/export/pdf', requireGroupMember, (req, res) => {
  const group = req.group;
  // Tiro su tutti i dati che mi servono per riempire il PDF.
  const members = groupsRepo.members(group.id);
  const expenses = expensesRepo.listByGroup(group.id);
  const reimbursements = reimbursementsRepo.listByGroup(group.id);
  const history = activityRepo.listByGroup(group.id);
  const balances = calculateBalances(group.id);
  const suggested = minimizeDebts(balances);
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);

  const doc = new PDFDocument({ margin: 50, size: 'A4' });
  const filename = `spese-${group.name.replace(/[^a-zA-Z0-9]/g, '-')}.pdf`;
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  doc.pipe(res);

  doc.fontSize(22).font('Helvetica-Bold').text('Riepilogo Spese di Gruppo', { align: 'center' });
  doc.moveDown(0.4);
  doc.fontSize(16).font('Helvetica').text(group.name, { align: 'center' });
  if (group.description) {
    doc.moveDown(0.2);
    doc.fontSize(10).fillColor('#555').text(group.description, { align: 'center' }).fillColor('#000');
  }
  doc.moveDown(0.3);
  doc.fontSize(9).fillColor('#777')
    .text(`Generato il ${new Date().toLocaleDateString('it-IT')} - Creato da ${group.creator_name}`, { align: 'center' })
    .fillColor('#000');
  doc.moveDown(0.8);
  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#ccc').stroke().strokeColor('#000');
  doc.moveDown(0.8);

  doc.fontSize(13).font('Helvetica-Bold').text('Partecipanti');
  doc.moveDown(0.3).fontSize(10).font('Helvetica');
  members.forEach((m) => doc.text(`- ${m.username}`));
  doc.moveDown(0.8);

  doc.fontSize(13).font('Helvetica-Bold').text('Riepilogo');
  doc.moveDown(0.3).fontSize(10).font('Helvetica');
  doc.text(`Totale spese: €${totalExpenses.toFixed(2)}`);
  doc.text(`Numero spese: ${expenses.length}`);
  doc.text(`Rimborsi registrati: ${reimbursements.length}`);
  doc.moveDown(0.8);

  doc.fontSize(13).font('Helvetica-Bold').text('Saldi');
  doc.moveDown(0.3).fontSize(10).font('Helvetica');
  balances.forEach((b) => {
    const sign = b.amount >= 0 ? '+' : '';
    doc.fillColor(b.amount > 0 ? '#15803d' : b.amount < 0 ? '#b91c1c' : '#555');
    doc.text(`${b.user.username}: ${sign}€${b.amount.toFixed(2)}`);
  });
  doc.fillColor('#000').moveDown(0.8);

  if (suggested.length > 0) {
    doc.fontSize(13).font('Helvetica-Bold').text('Debiti minimi (numero minimo di pagamenti)');
    doc.moveDown(0.3).fontSize(10).font('Helvetica');
    suggested.forEach((t) => doc.text(`${t.from.username}  ->  ${t.to.username}:  €${t.amount.toFixed(2)}`));
    doc.moveDown(0.8);
  }

  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#ccc').stroke().strokeColor('#000');
  doc.moveDown(0.8);

  if (expenses.length > 0) {
    doc.fontSize(13).font('Helvetica-Bold').text('Elenco Spese');
    doc.moveDown(0.4);
    expenses.forEach((e) => {
      if (doc.y > 700) doc.addPage();
      doc.fontSize(11).font('Helvetica-Bold').text(`${e.description}  -  €${e.amount.toFixed(2)}`);
      doc.fontSize(9).font('Helvetica').fillColor('#555');
      doc.text(`  Data: ${e.date}  |  Pagato da: ${e.payer_name}  |  Categoria: ${e.category}`);
      const parts = e.participants.map((p) => `${p.username} (€${p.share_amount.toFixed(2)})`).join(', ');
      doc.text(`  Partecipanti: ${parts}`).fillColor('#000').moveDown(0.4);
    });
  }

  if (reimbursements.length > 0) {
    if (doc.y > 650) doc.addPage();
    doc.moveDown(0.4);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#ccc').stroke().strokeColor('#000');
    doc.moveDown(0.6);
    doc.fontSize(13).font('Helvetica-Bold').text('Rimborsi Registrati');
    doc.moveDown(0.4).fontSize(10).font('Helvetica');
    reimbursements.forEach((r) => {
      doc.text(`${r.from_name}  ->  ${r.to_name}:  €${r.amount.toFixed(2)}  (${r.date})${r.note ? '  - ' + r.note : ''}`);
    });
  }

  if (history.length > 0) {
    if (doc.y > 640) doc.addPage();
    doc.moveDown(0.4);
    doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#ccc').stroke().strokeColor('#000');
    doc.moveDown(0.6);
    doc.fontSize(13).font('Helvetica-Bold').text('Storico Operazioni');
    doc.moveDown(0.4).fontSize(9).font('Helvetica');
    history.forEach((h) => {
      if (doc.y > 760) doc.addPage();
      const label = ACTION_LABELS[h.action] || h.action;
      const amt = h.amount != null ? `  -  €${h.amount.toFixed(2)}` : '';
      doc.text(`${formatLogDateTime(h.created_at)}  [${label}]  ${h.description}  (${h.actor})${amt}`);
    });
  }

  doc.end();
});

// Nel CSV i campi sono separati dal punto e virgola. Se un testo contiene il
// separatore, le virgolette o un a-capo, lo devo racchiudere tra virgolette
// (e raddoppiare quelle interne), se no il file si rompe. Questa funzione fa quello.
function csvCell(value) {
  const s = String(value == null ? '' : value);
  if (/[";\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

// Stesso riepilogo del PDF ma in CSV, cosi' si puo' aprire con Excel.
router.get('/groups/:id/export/csv', requireGroupMember, (req, res) => {
  const group = req.group;
  const expenses = expensesRepo.listByGroup(group.id);
  const reimbursements = reimbursementsRepo.listByGroup(group.id);
  const history = activityRepo.listByGroup(group.id);
  const balances = calculateBalances(group.id);

  const SEP = ';';
  const lines = [];
  lines.push(['Gruppo', group.name].map(csvCell).join(SEP));
  lines.push('');
  lines.push('SALDI');
  lines.push(['Membro', 'Saldo (EUR)'].map(csvCell).join(SEP));
  balances.forEach((b) => lines.push([b.user.username, b.amount.toFixed(2)].map(csvCell).join(SEP)));
  lines.push('');
  lines.push('SPESE');
  lines.push(['Data', 'Descrizione', 'Categoria', 'Importo (EUR)', 'Pagato da', 'Partecipanti (quote)'].map(csvCell).join(SEP));
  expenses.forEach((e) => {
    const parts = e.participants.map((p) => `${p.username} (${p.share_amount.toFixed(2)})`).join(' | ');
    lines.push([e.date, e.description, e.category, e.amount.toFixed(2), e.payer_name, parts].map(csvCell).join(SEP));
  });
  lines.push('');
  lines.push('RIMBORSI');
  lines.push(['Data', 'Da', 'A', 'Importo (EUR)', 'Nota'].map(csvCell).join(SEP));
  reimbursements.forEach((r) => {
    lines.push([r.date, r.from_name, r.to_name, r.amount.toFixed(2), r.note || ''].map(csvCell).join(SEP));
  });
  lines.push('');
  lines.push('STORICO OPERAZIONI');
  lines.push(['Data e ora', 'Operazione', 'Descrizione', 'Autore', 'Importo (EUR)'].map(csvCell).join(SEP));
  history.forEach((h) => {
    const label = ACTION_LABELS[h.action] || h.action;
    const amt = h.amount != null ? h.amount.toFixed(2) : '';
    lines.push([formatLogDateTime(h.created_at), label, h.description, h.actor, amt].map(csvCell).join(SEP));
  });

  const filename = `spese-${group.name.replace(/[^a-zA-Z0-9]/g, '-')}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  // \uFEFF è il BOM UTF-8: lo metto in testa al file così Excel italiano
  // riconosce la codifica e mostra bene gli accenti.
  res.send('\uFEFF' + lines.join('\r\n'));
});

module.exports = router;
