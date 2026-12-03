'use strict';

window.NestFinance = (() => {
  const accounts = { bca:'BCA', blu:'Blu by BCA', mandiri:'Mandiri', bni:'BNI' };
  const types = { income:'Pemasukan', expense:'Pengeluaran', transfer:'Transfer' };
  const maximum = 1_000_000_000_000;
  const idr = new Intl.NumberFormat('id-ID', {
    style:'currency', currency:'IDR', minimumFractionDigits:0, maximumFractionDigits:0,
  });
  const emptyLedger = () => ({ opening:{ bca:0, blu:0, mandiri:0, bni:0 }, transactions:[] });
  const ledger = () => db.finance || emptyLedger();
  const money = value => idr.format(value);
  let period = null;
  let selectedAccount = '';
  let selectedType = '';

  function validAmount(amount) { return Number.isSafeInteger(amount) && Math.abs(amount) <= maximum; }
  function validDate(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(+fromKey(value)) && dateKey(fromKey(value)) === value;
  }
  function validate(value) {
    const ids = new Set();
    if (!value || !value.opening || !Array.isArray(value.transactions) ||
        !Object.keys(accounts).every(account => validAmount(value.opening[account]))) {
      throw new Error('Data rekening Keuangan tidak valid.');
    }
    for (const item of value.transactions) {
      if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id) ||
          !Object.hasOwn(types,item.type) || !Object.hasOwn(accounts,item.account) ||
          !validAmount(item.amount) || item.amount <= 0 || !validDate(item.date) ||
          typeof item.category !== 'string' || item.category.length > 60 ||
          typeof item.description !== 'string' || item.description.length > 240 ||
          (item.type === 'transfer'
            ? !Object.hasOwn(accounts,item.to) || item.to === item.account
            : item.to !== '')) throw new Error('Ada transaksi Keuangan yang tidak valid.');
      ids.add(item.id);
    }
    return { opening:Object.fromEntries(Object.keys(accounts).map(id => [id,value.opening[id]])),
      transactions:value.transactions };
  }
  function rupiah(value, allowNegative = false) {
    const raw = String(value ?? '').trim();
    if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(raw)) {
      throw new Error('Isi nominal dalam Rupiah bulat, misalnya 150000 atau 150.000.');
    }
    const amount = Number(raw.replaceAll('.',''));
    if (!validAmount(amount) || (!allowNegative && amount <= 0)) {
      throw new Error(allowNegative ? 'Saldo awal di luar batas yang didukung.' : 'Nominal harus lebih dari Rp0 dan maksimal Rp1 triliun.');
    }
    return amount;
  }
  function balances(book) {
    const current = Object.fromEntries(Object.entries(book.opening).map(([id, amount]) => [id, BigInt(amount)]));
    for (const entry of book.transactions) {
      const amount = BigInt(entry.amount);
      current[entry.account] += entry.type === 'income' ? amount : -amount;
      if (entry.type === 'transfer') current[entry.to] += amount;
    }
    return current;
  }
  function visiblePeriod() {
    return period ?? dateKey().slice(0,7);
  }
  function matchingTransactions() {
    const month = visiblePeriod();
    return ledger().transactions.filter(entry =>
      (!month || entry.date.startsWith(month + '-')) &&
      (!selectedAccount || entry.account === selectedAccount || entry.to === selectedAccount) &&
      (!selectedType || entry.type === selectedType)
    ).reverse().sort((a,b) => b.date.localeCompare(a.date));
  }
  function row(entry) {
    const route = accounts[entry.account] + (entry.to ? ' → ' + accounts[entry.to] : '');
    const meta = [dayLabel(entry.date), route, entry.category].filter(Boolean).join(' · ');
    const sign = entry.type === 'income' ? '+' : entry.type === 'expense' ? '−' : '';
    return '<li class="finance-row"><div class="finance-row-content"><span class="small muted">' +
      e(types[entry.type]) + '</span><strong>' + e(entry.description || entry.category || types[entry.type]) +
      '</strong><span class="small muted">' + e(meta) + '</span></div><div class="finance-amount">' +
      '<strong class="money-' + entry.type + '">' + sign + e(money(entry.amount)) + '</strong>' +
      button('Edit','finance-edit',{ id:entry.id, cls:'subtle', tip:'Edit transaksi ' + (entry.description || types[entry.type]) }) + '</div></li>';
  }
  function view() {
    const book = ledger();
    const current = balances(book);
    const entries = matchingTransactions();
    const totalBalance = Object.values(current).reduce((total, amount) => total + amount,0n);
    let incoming = 0n;
    let outgoing = 0n;
    for (const entry of entries) {
      if (entry.type === 'income') incoming += BigInt(entry.amount);
      if (entry.type === 'expense') outgoing += BigInt(entry.amount);
    }
    const month = visiblePeriod();
    const periodLabel = month ? labelDate(fromKey(month + '-01'), { month:'long', year:'numeric' }) : 'Semua tanggal';
    const summaries = '<div class="stats finance-summary">' + stat('wallet','Saldo tercatat',money(totalBalance)) +
      stat('chart','Pemasukan terfilter',money(incoming)) + stat('chart','Pengeluaran terfilter',money(outgoing)) + '</div>';
    const cards = '<div class="account-grid">' + Object.entries(accounts).map(([account, name]) =>
      '<button type="button" class="account-card" data-act="finance-account" data-id="' + account +
      '" aria-pressed="' + (account === selectedAccount) + '"><span>' + e(name) +
      '</span><strong>' + e(money(current[account])) + '</strong><small>Saldo tercatat</small></button>').join('') + '</div>';
    const filters = '<div class="finance-filters">' + input('finance-month','Bulan',month,'month','min="1900-01" max="9999-12"') +
      select('finance-account','Rekening',options([['','Semua rekening'],...Object.entries(accounts)],selectedAccount)) +
      select('finance-type','Jenis',options([['','Semua jenis'],...Object.entries(types)],selectedType)) +
      button('Semua tanggal','finance-all-dates',{ cls:'secondary' }) + '</div>';
    const list = entries.length
      ? '<p class="small muted finance-period">' + e(periodLabel) + ' · ' + entries.length + ' transaksi</p><ul class="finance-list">' +
        entries.map(row).join('') + '</ul>'
      : empty('Belum ada transaksi pada filter ini.', 'wallet');
    return heading('Keuangan','Catat pemasukan dan pengeluaran harian per rekening.',
      button('Tambah Transaksi','finance-new',{ cls:'primary', glyph:'plus' })) + summaries +
      '<div class="stack">' + panel('Rekening', cards,
        button('Atur Saldo Awal','finance-opening',{ cls:'secondary' }), '', 'wallet') +
      panel('Riwayat Transaksi', filters + list, '', '', 'note') + '</div>';
  }
  const transactionById = id => ledger().transactions.find(entry => entry.id === id);
  function updateType(form) {
    const transfer = form.elements.type.value === 'transfer';
    for (const [name, shown] of [['to',transfer],['category',!transfer]]) {
      const control = form.elements[name];
      control.disabled = !shown;
      control.closest('label').hidden = !shown;
    }
    form.elements.to.required = transfer;
    form.elements.account.labels[0].firstChild.nodeValue = transfer ? 'Rekening asal' : 'Rekening';
    for (const option of form.elements.to.options) {
      option.disabled = Boolean(option.value) && option.value === form.elements.account.value;
    }
    if (form.elements.to.value === form.elements.account.value) form.elements.to.value = '';
  }
  function transactionEditor(entry) {
    const value = entry || {
      type:'expense', account:selectedAccount || 'bca', to:'', date:dateKey(),
      category:'', description:'', amount:'',
    };
    modal(entry ? 'Edit Transaksi' : 'Tambah Transaksi','finance-transaction',
      '<div class="split">' + select('type','Jenis transaksi',options(Object.entries(types),value.type)) +
      input('date','Tanggal',value.date,'date','required min="1900-01-01" max="' + dateKey() + '"') + '</div>' +
      '<div class="split">' + select('account','Rekening',options(Object.entries(accounts),value.account)) +
      select('to','Rekening tujuan',options([['','Pilih rekening tujuan'],...Object.entries(accounts)],value.to)) + '</div>' +
      input('amount','Nominal (Rp)',value.amount,'text','required inputmode="numeric" maxlength="21" placeholder="150000"') +
      input('category','Kategori',value.category,'text','maxlength="60" list="finance-categories" placeholder="Contoh: Makanan"') +
      '<datalist id="finance-categories"><option>Gaji</option><option>Usaha</option><option>Makanan</option><option>Transportasi</option>' +
      '<option>Belanja</option><option>Tagihan</option><option>Pendidikan</option><option>Biaya admin bank</option></datalist>' +
      input('description','Keterangan',value.description,'text','maxlength="240"'),
      entry?.id, entry ? button('Hapus','finance-delete',{ id:entry.id,cls:'danger push' }) : '');
    updateType(dialog.querySelector('form'));
  }
  function saveTransaction(form, data, id) {
    const previous = id ? transactionById(id) : null;
    if (id && !previous) throw new Error('Transaksi tidak ditemukan.');
    const type = data.get('type');
    const date = data.get('date');
    if (!validDate(date) || date > dateKey() || date < '1900-01-01') {
      throw new Error('Pilih tanggal transaksi yang sudah terjadi.');
    }
    const entry = {
      id:previous?.id || uid(), type, date, account:data.get('account'),
      to:type === 'transfer' ? data.get('to') : '',
      amount:rupiah(data.get('amount')), category:type === 'transfer' ? '' : trim(data.get('category'),60),
      description:trim(data.get('description'),240),
    };
    if (type === 'transfer' && (!entry.to || entry.to === entry.account)) {
      throw new Error('Pilih rekening tujuan yang berbeda dari rekening asal.');
    }
    const book = ledger();
    const transactions = previous
      ? book.transactions.map(item => item.id === id ? entry : item)
      : [...book.transactions,entry];
    db.finance = validate({ ...book, transactions });
    if (!previous && period !== '') period = entry.date.slice(0,7);
    if (selectedType && selectedType !== entry.type) selectedType = '';
    if (selectedAccount && selectedAccount !== entry.account && selectedAccount !== entry.to) selectedAccount = '';
    return 'Transaksi tersimpan.';
  }

  const forms = {
    'finance-transaction':saveTransaction,
    'finance-opening'(form,data) {
      const opening = Object.fromEntries(Object.keys(accounts).map(account =>
        [account,rupiah(data.get(account),true)]));
      db.finance = { ...ledger(), opening };
      return 'Saldo awal tersimpan.';
    },
    'finance-remove'(form,data,id) {
      const book = ledger();
      db.finance = { ...book, transactions:book.transactions.filter(entry => entry.id !== id) };
      return 'Transaksi dihapus.';
    },
  };
  const actions = {
    'finance-new'() { transactionEditor(); },
    'finance-edit'(id) { const entry = transactionById(id); if (entry) transactionEditor(entry); },
    'finance-delete'(id) {
      if (!transactionById(id)) return;
      modal('Hapus transaksi?','finance-remove',
        '<p>Saldo dan ringkasan akan dihitung ulang setelah transaksi dihapus.</p>',id,'','Hapus');
    },
    'finance-opening'() {
      const book = ledger();
      const fields = Object.entries(accounts).map(([account,name]) => input(account,
        name + ' (Rp)',book.opening[account],'text','required inputmode="text" maxlength="22"')).join('');
      modal('Atur Saldo Awal','finance-opening',
        '<p class="muted">Masukkan saldo tiap rekening sebelum transaksi pertama yang kamu catat.</p><div class="split">' +
        fields + '</div>');
    },
    'finance-all-dates'() { period = ''; render(); },
    'finance-account'(id) { selectedAccount = selectedAccount === id ? '' : id; render(); },
  };
  document.addEventListener('change', event => {
    const control = event.target;
    if (control.form?.dataset.form === 'finance-transaction' && ['type','account'].includes(control.name)) {
      updateType(control.form);
      return;
    }
    if (!main.contains(control) || route()[0] !== 'keuangan') return;
    if (control.name === 'finance-month') period = control.value;
    else if (control.name === 'finance-account') selectedAccount = control.value;
    else if (control.name === 'finance-type') selectedType = control.value;
    else return;
    render();
    main.querySelector('[name="' + control.name + '"]')?.focus({ preventScroll:true });
  });
  return { validate, view, forms, actions };
})();
