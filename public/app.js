// Il poco JavaScript che gira nel browser. Quasi tutto e' renderizzato dal
// server: qui mi limito a due cose, e solo se gli elementi giusti sono nella
// pagina, cosi' lo stesso file va bene per tutte le pagine.

(() => {
  'use strict';

  // Aggiorna i saldi ogni 10 secondi senza ricaricare la pagina.
  // La <ul> dei saldi ha un attributo data-balances con l'id del gruppo:
  // se lo trovo, chiamo l'endpoint JSON e riscrivo la lista al volo.
  function initBalancesPolling() {
    const list = document.querySelector('[data-balances]');
    if (!list) return;
    const groupId = list.getAttribute('data-balances');
    const INTERVAL_MS = 10000;

    function money(n) {
      return `€${Number(n).toFixed(2)}`;
    }
    function signed(n) {
      return n >= 0 ? `+€${Number(n).toFixed(2)}` : `-€${Math.abs(n).toFixed(2)}`;
    }
    function esc(s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    async function refresh() {
      try {
        const res = await fetch(`/api/groups/${groupId}/balances`, {
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) return;
        const data = await res.json();

        // Ridisegna la lista saldi.
        list.innerHTML = data.balances
          .map((b) => {
            const cls = b.amount > 0 ? 'credit' : b.amount < 0 ? 'debt' : 'even';
            const label = b.amount > 0 ? ' <small>da ricevere</small>' : b.amount < 0 ? ' <small>da dare</small>' : '';
            return `<li class="balance-item ${cls}"><span>${esc(b.user.username)}</span><span class="balance-amount">${signed(b.amount)}${label}</span></li>`;
          })
          .join('');

        // Aggiorna la card dei rimborsi consigliati, se presente.
        const card = document.querySelector('[data-suggested]');
        if (card) {
          const ul = card.querySelector('.transaction-list');
          if (ul) {
            ul.innerHTML = data.suggested
              .map(
                (t) =>
                  `<li><strong>${esc(t.from.username)}</strong> → <strong>${esc(t.to.username)}</strong><span class="tran-amount">${money(t.amount)}</span></li>`
              )
              .join('');
          }
        }
      } catch (_) {
        // Errori transitori di rete: silenti, il prossimo ciclo riprovera'.
      }
    }

    setInterval(refresh, INTERVAL_MS);
  }

  // Gestione delle quote personalizzate nel form "nuova spesa": mostra/nasconde
  // i campi importo e tiene aggiornata la somma mentre l'utente digita.
  function initExpenseForm() {
    const form = document.getElementById('expenseForm');
    if (!form) return;

    const radios = form.querySelectorAll('input[name="split_type"]');
    const checkboxes = form.querySelectorAll('.participant-cb');
    const amountInput = document.getElementById('amount');
    const totalBox = document.getElementById('shareTotalBox');

    function isCustom() {
      return form.querySelector('input[name="split_type"]:checked').value === 'custom';
    }

    // Mostra/nasconde i campi quota in base a modalita' e selezione.
    function syncShareFields() {
      const custom = isCustom();
      totalBox.style.display = custom ? 'block' : 'none';
      form.querySelectorAll('[data-share]').forEach((wrap) => {
        const uid = wrap.getAttribute('data-share');
        const cb = form.querySelector(`.participant-cb[value="${uid}"]`);
        wrap.style.display = custom && cb && cb.checked ? 'flex' : 'none';
      });
      if (custom) updateTotal();
    }

    // Aggiorna la somma delle quote e l'avviso di mancata corrispondenza.
    function updateTotal() {
      let total = 0;
      form.querySelectorAll('.share-input').forEach((input) => {
        const cb = form.querySelector(`.participant-cb[value="${input.dataset.uid}"]`);
        if (cb && cb.checked) total += parseFloat(input.value || 0);
      });
      const expAmt = parseFloat(amountInput.value || 0);
      document.getElementById('shareTotalVal').textContent = total.toFixed(2);
      document.getElementById('expenseTotalVal').textContent = expAmt.toFixed(2);
      document.getElementById('shareWarning').style.display =
        expAmt > 0 && Math.abs(total - expAmt) > 0.02 ? 'inline' : 'none';
    }

    radios.forEach((r) => r.addEventListener('change', syncShareFields));
    checkboxes.forEach((c) => c.addEventListener('change', syncShareFields));
    form.querySelectorAll('.share-input').forEach((i) => i.addEventListener('input', updateTotal));
    amountInput.addEventListener('input', () => { if (isCustom()) updateTotal(); });

    syncShareFields();
  }

  document.addEventListener('DOMContentLoaded', () => {
    initBalancesPolling();
    initExpenseForm();
  });
})();
