(function () {
  'use strict';

  const STORAGE_KEY = 'kas_ledger_state_v1';
  const WALLETS = ['Cash', 'DANA', 'GoPay', 'OVO', 'Bank Transfer', 'Credit Card'];
  const CATEGORIES = ['Makan', 'Transportasi', 'Belanja', 'Hiburan', 'Tagihan', 'Konten', 'Investasi', 'Lainnya'];

  const CATEGORY_KEYWORDS = {
    Makan: ['makan', 'sarapan', 'maksi', 'malam', 'nasi', 'mie', 'ayam', 'bakso', 'soto', 'kopi', 'coffee', 'teh', 'minum', 'es', 'jajan', 'cemilan', 'snack', 'roti', 'warteg', 'kantin', 'gofood', 'grabfood', 'shopeefood', 'geprek', 'sate', 'boba'],
    Transportasi: ['bensin', 'pertalite', 'pertamax', 'solar', 'parkir', 'tol', 'ojol', 'gojek', 'grab', 'maxim', 'bus', 'kereta', 'angkot', 'service', 'servis', 'oli', 'ban'],
    Belanja: ['beli', 'belanja', 'indomaret', 'alfamart', 'shopee', 'tokopedia', 'lazada', 'baju', 'celana', 'sepatu', 'tas', 'sabun', 'shampoo', 'skincare', 'kabel'],
    Hiburan: ['nonton', 'bioskop', 'game', 'topup', 'top up', 'diamond', 'steam', 'nongkrong', 'karaoke', 'liburan', 'wisata', 'futsal', 'main', 'musik'],
    Tagihan: ['listrik', 'pln', 'token', 'air', 'pdam', 'wifi', 'indihome', 'kuota', 'paket data', 'pulsa', 'bpjs', 'cicilan', 'sewa', 'kos', 'iuran', 'admin'],
    Konten: ['editing', 'capcut', 'canva', 'domain', 'hosting', 'ads', 'iklan', 'alat konten', 'mic', 'tripod', 'lampu', 'kamera', 'subscribe', 'langganan'],
    Investasi: ['invest', 'investasi', 'saham', 'reksadana', 'emas', 'crypto', 'sbn', 'obligasi'],
    Lainnya: []
  };

  const PAYMENT_KEYWORDS = {
    'Cash': ['cash', 'tunai', 'kontan', 'uang fisik'],
    'Credit Card': ['credit card', 'kartu kredit', 'cc'],
    'DANA': ['dana'],
    'GoPay': ['gopay', 'go pay'],
    'OVO': ['ovo'],
    'Bank Transfer': ['bank', 'transfer', 'tf', 'bca', 'bri', 'bni', 'mandiri', 'bsi', 'seabank', 'jago', 'qris']
  };

  const INCOME_KEYWORDS = ['gaji', 'pemasukan', 'masuk', 'dapat', 'terima', 'bonus', 'freelance', 'untung', 'cuan', 'uang saku', 'jualan'];
  const EMERGENCY_KEYWORDS = ['dana darurat', 'darurat', 'brankas'];
  const SAVING_KEYWORDS = ['tabung', 'nabung', 'celengan'];

  const CHART_COLORS = ['#C8A464', '#5B7B9A', '#6EA882', '#C97A72', '#9A84B5', '#5E999B', '#B89061', '#6E7787'];

  // State UI sementara (tidak disimpan)
  let activeView = 'ledger';
  let activeRecapTab = 'weekly';
  let activeDebtTab = 'hutang';
  let walletFilter = 'ALL';
  let selectedDate = toLocalDateKey(new Date());
  let state = loadState();
  let toastTimer = null;

  // Helpers tanggal lokal (menghindari pergeseran UTC pada 00:00–06:59 WIB)
  function toLocalDateKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(key, delta) {
    const d = parseDateKey(key);
    d.setDate(d.getDate() + delta);
    return toLocalDateKey(d);
  }

  function formatDateShort(key) {
    const today = toLocalDateKey(new Date());
    if (key === today) return 'Hari ini';
    if (key === addDays(today, -1)) return 'Kemarin';
    const d = parseDateKey(key);
    return d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
  }

  function formatTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function formatIDR(val, hideAllowed = true) {
    if (hideAllowed && state.settings.privacy) return 'Rp ••••••';
    const n = Math.round(Number(val) || 0);
    return 'Rp ' + n.toLocaleString('id-ID');
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pickRandom(list) {
    return list[Math.floor(Math.random() * list.length)];
  }

  // Persistence
  function defaultState() {
    return {
      settings: { privacy: false, defaultWallet: 'Cash' },
      transactions: [],
      emergencyFund: { balance: 0, logs: [] },
      goals: [],
      debts: [],
      reports: [],
      chat: [
        {
          id: uid(),
          role: 'bot',
          text: 'Siap mencatat offline. Ketik singkat seperti "makan rp 80.000", "kopi 18k gopay", "gaji 1,5jt bank", atau perintah "saldo" & "rekap minggu ini".',
          time: formatTime(new Date().toISOString())
        }
      ]
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return {
        ...defaultState(),
        ...parsed,
        settings: { ...defaultState().settings, ...(parsed.settings || {}) },
        emergencyFund: { balance: 0, logs: [], ...(parsed.emergencyFund || {}) }
      };
    } catch {
      return defaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Gagal menyimpan data lokal:', e);
    }
  }

  // Perhitungan saldo per dompet dari sumber tunggal (transactions)
  function computeWalletBalances() {
    const map = {};
    WALLETS.forEach(w => { map[w] = 0; });
    for (const tx of state.transactions) {
      if (!(tx.wallet in map)) map[tx.wallet] = 0;
      if (tx.type === 'income' || tx.type === 'emergency_out' || tx.type === 'debt_receive' || tx.type === 'debt_borrow') {
        map[tx.wallet] += tx.amount;
      } else {
        map[tx.wallet] -= tx.amount;
      }
    }
    return map;
  }

  function computeTotalBalance() {
    return Object.values(computeWalletBalances()).reduce((a, b) => a + b, 0);
  }

  // Parser AI Agent Lokal
  function parseRupiahAmount(text) {
    let m = text.match(/rp\.?\s*(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?\b/i);
    if (!m) m = text.match(/(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)\b/i);
    if (!m) m = text.match(/\b(\d{1,3}(?:\.\d{3})+)\b/);
    if (!m) m = text.match(/\b(\d{3,})\b/);
    if (!m) return null;

    let raw = m[1];
    const unit = (m[2] || '').toLowerCase();

    if (unit === 'jt' || unit === 'juta' || unit === 'rb' || unit === 'ribu' || unit === 'k') {
      raw = raw.replace(/\./g, '').replace(',', '.');
      if (m[1].includes('.') && !/\.\d{3}$/.test(m[1])) raw = m[1];
      let val = parseFloat(raw);
      val *= (unit === 'jt' || unit === 'juta') ? 1000000 : 1000;
      return Math.round(val);
    }

    raw = raw.replace(/\./g, '').replace(',', '.');
    const val = parseFloat(raw);
    return Number.isFinite(val) && val > 0 ? Math.round(val) : null;
  }

  function detectCategory(lower) {
    let best = 'Lainnya';
    let bestScore = 0;
    for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS)) {
      let score = 0;
      for (const w of words) {
        if (lower.includes(w)) score += w.length >= 5 ? 2 : 1;
      }
      if (score > bestScore) {
        bestScore = score;
        best = cat;
      }
    }
    return best;
  }

  function detectWallet(lower) {
    for (const [w, keys] of Object.entries(PAYMENT_KEYWORDS)) {
      if (keys.some(k => lower.includes(k))) return w;
    }
    return state.settings.defaultWallet || 'Cash';
  }

  function handleChatCommand(rawText) {
    const text = rawText.trim();
    if (!text) return;

    const nowIso = new Date().toISOString();
    const time = formatTime(nowIso);
    state.chat.push({ id: uid(), role: 'user', text, time });

    const lower = text.toLowerCase();

    // Perintah baca cepat
    if (/^(saldo|cek saldo|total uang)\b/.test(lower)) {
      const balances = computeWalletBalances();
      const lines = WALLETS.map(w => `${w}: ${formatIDR(balances[w], false)}`).join('\n');
      state.chat.push({
        id: uid(),
        role: 'bot',
        text: `Total saldo aktif: ${formatIDR(computeTotalBalance(), false)}\nDana Darurat (terkunci): ${formatIDR(state.emergencyFund.balance, false)}\n\n${lines}`,
        time
      });
      saveState();
      renderChat();
      return;
    }

    if (/rekap\s*(minggu|mingguan)/.test(lower)) {
      const range = getCurrentWeekRange();
      const sum = summarizeRange(range.start, range.end);
      state.chat.push({
        id: uid(),
        role: 'bot',
        text: `Rekap minggu berjalan (${range.start} s/d ${range.end}):\nMasuk: ${formatIDR(sum.income, false)}\nKeluar: ${formatIDR(sum.expense, false)}\nDisisihkan: ${formatIDR(sum.saved, false)}\n\nBuka tab Rekap untuk grafik kategori lengkap.`,
        time
      });
      saveState();
      renderChat();
      return;
    }

    if (/rekap\s*(bulan|bulanan)/.test(lower)) {
      const range = getCurrentMonthRange();
      const sum = summarizeRange(range.start, range.end);
      state.chat.push({
        id: uid(),
        role: 'bot',
        text: `Rekap bulan berjalan (${range.start} s/d ${range.end}):\nMasuk: ${formatIDR(sum.income, false)}\nKeluar: ${formatIDR(sum.expense, false)}\nDisisihkan: ${formatIDR(sum.saved, false)}`,
        time
      });
      saveState();
      renderChat();
      return;
    }

    if (/^(hapus terakhir|undo|batal)\b/.test(lower)) {
      const last = state.transactions[state.transactions.length - 1];
      if (!last) {
        state.chat.push({ id: uid(), role: 'bot', text: 'Belum ada transaksi yang bisa dibatalkan.', time });
      } else {
        removeTransactionById(last.id);
        state.chat.push({ id: uid(), role: 'bot', text: `Transaksi terakhir dibatalkan: ${last.category} (${formatIDR(last.amount, false)}).`, time });
      }
      saveState();
      renderAll();
      return;
    }

    const amount = parseRupiahAmount(text);
    if (!amount) {
      state.chat.push({
        id: uid(),
        role: 'bot',
        text: pickRandom([
          'Nominalnya belum terbaca. Contoh format: "makan rp 80.000" atau "jajan 15rb dana".',
          'Tulis angka rupiahnya juga ya, misalnya "bensin 30k cash".',
          'Belum ketemu nominalnya. Coba ketik ulang seperti "kopi 18.000 gopay".'
        ]),
        time
      });
      saveState();
      renderChat();
      return;
    }

    let type = 'expense';
    if (EMERGENCY_KEYWORDS.some(k => lower.includes(k))) type = 'emergency_in';
    else if (SAVING_KEYWORDS.some(k => lower.includes(k))) type = 'saving_in';
    else if (INCOME_KEYWORDS.some(k => lower.includes(k))) type = 'income';

    const wallet = detectWallet(lower);
    const today = toLocalDateKey(new Date());

    if (type === 'emergency_in') {
      const tx = {
        id: uid(),
        type: 'emergency_in',
        amount,
        category: 'Dana Darurat',
        wallet,
        note: text,
        txDate: today,
        createdAt: nowIso
      };
      state.transactions.push(tx);
      state.emergencyFund.balance += amount;
      state.emergencyFund.logs.unshift({ id: uid(), kind: 'in', amount, wallet, reason: 'Setoran via Asisten', date: today, createdAt: nowIso });
      state.chat.push({
        id: uid(),
        role: 'bot',
        text: pickRandom([
          `Terkunci rapi. ${formatIDR(amount, false)} masuk ke brankas Dana Darurat dari ${wallet}.`,
          `Disimpan aman: +${formatIDR(amount, false)} dipisahkan ke Dana Darurat.`
        ]),
        receipt: { label: 'Dana Darurat', wallet, amount, txId: tx.id },
        time
      });
      saveState();
      renderAll();
      return;
    }

    if (type === 'saving_in') {
      const activeGoal = state.goals.find(g => !g.isArchived);
      if (!activeGoal) {
        state.chat.push({
          id: uid(),
          role: 'bot',
          text: 'Belum ada target tabungan aktif. Buat dulu di menu Brankas → Target Barang.',
          time
        });
        saveState();
        renderChat();
        return;
      }
      const tx = applyGoalDeposit(activeGoal.id, amount, wallet, text);
      state.chat.push({
        id: uid(),
        role: 'bot',
        text: activeGoal.isArchived
          ? `Target "${activeGoal.title}" tercapai 100% dan dipindah ke Riwayat Tercapai.`
          : `+${formatIDR(amount, false)} masuk ke target "${activeGoal.title}" (${Math.min(100, Math.round((activeGoal.saved / activeGoal.target) * 100))}%).`,
        receipt: { label: `Target · ${activeGoal.title}`, wallet, amount, txId: tx.id },
        time
      });
      saveState();
      renderAll();
      return;
    }

    const category = type === 'income' ? 'Pemasukan' : detectCategory(lower);
    const tx = {
      id: uid(),
      type,
      amount,
      category,
      wallet,
      note: text,
      txDate: today,
      createdAt: nowIso
    };
    state.transactions.push(tx);

    const replies = type === 'income'
      ? [
          `Pemasukan tercatat ke ${wallet}. Saldo aktif diperbarui.`,
          `Masuk buku: +${formatIDR(amount, false)} di ${wallet}.`
        ]
      : [
          `Masuk direktori ${category} lewat ${wallet}.`,
          `Sudah dicatat di pos ${category}. Sisa saldo harian sudah disesuaikan.`,
          `Tersimpan di ${category} (${wallet}).`
        ];

    state.chat.push({
      id: uid(),
      role: 'bot',
      text: pickRandom(replies),
      receipt: { label: category, wallet, amount, txId: tx.id },
      time
    });

    saveState();
    renderAll();
  }

  function applyGoalDeposit(goalId, amount, wallet, note) {
    const goal = state.goals.find(g => g.id === goalId);
    const today = toLocalDateKey(new Date());
    const nowIso = new Date().toISOString();
    const tx = {
      id: uid(),
      type: 'saving_in',
      amount,
      category: `Target: ${goal.title}`,
      wallet,
      note: note || `Setor ke ${goal.title}`,
      txDate: today,
      goalId: goal.id,
      createdAt: nowIso
    };
    state.transactions.push(tx);
    goal.saved += amount;
    if (goal.saved >= goal.target) {
      goal.isArchived = true;
      goal.completedAt = today;
      showNotifToast('Target Tercapai', `"${goal.title}" mencapai 100% dan diarsipkan.`, 'vault');
    }
    return tx;
  }

  function removeTransactionById(id) {
    const idx = state.transactions.findIndex(t => t.id === id);
    if (idx === -1) return false;
    const tx = state.transactions[idx];
    if (tx.type === 'emergency_in') state.emergencyFund.balance = Math.max(0, state.emergencyFund.balance - tx.amount);
    if (tx.type === 'emergency_out') state.emergencyFund.balance += tx.amount;
    if (tx.type === 'saving_in' && tx.goalId) {
      const g = state.goals.find(x => x.id === tx.goalId);
      if (g) {
        g.saved = Math.max(0, g.saved - tx.amount);
        if (g.saved < g.target) { g.isArchived = false; g.completedAt = null; }
      }
    }
    state.transactions.splice(idx, 1);
    return true;
  }

  // Logika Rentang Rekap & Auto-Catchup
  function getPreviousWeekRange(now = new Date()) {
    const day = now.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    const thisMon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
    const prevMon = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 7);
    const prevSun = new Date(thisMon.getFullYear(), thisMon.getMonth(), thisMon.getDate() - 1);
    return { start: toLocalDateKey(prevMon), end: toLocalDateKey(prevSun), key: `W_${toLocalDateKey(prevMon)}` };
  }

  function getCurrentWeekRange(now = new Date()) {
    const day = now.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
    const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
    return { start: toLocalDateKey(mon), end: toLocalDateKey(sun), key: `W_CUR_${toLocalDateKey(mon)}` };
  }

  function getPreviousMonthRange(now = new Date()) {
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    return {
      start: toLocalDateKey(first),
      end: toLocalDateKey(last),
      key: `M_${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}`
    };
  }

  function getCurrentMonthRange(now = new Date()) {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return {
      start: toLocalDateKey(first),
      end: toLocalDateKey(last),
      key: `M_CUR_${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, '0')}`
    };
  }

  function summarizeRange(start, end) {
    let income = 0, expense = 0, saved = 0;
    const byCategory = {};
    for (const tx of state.transactions) {
      if (tx.txDate < start || tx.txDate > end) continue;
      if (tx.type === 'income') income += tx.amount;
      else if (tx.type === 'expense' || tx.type === 'debt_pay') {
        expense += tx.amount;
        const cat = tx.type === 'debt_pay' ? 'Tagihan' : tx.category;
        byCategory[cat] = (byCategory[cat] || 0) + tx.amount;
      } else if (tx.type === 'emergency_in' || tx.type === 'saving_in') {
        saved += tx.amount;
      }
    }
    return { income, expense, saved, byCategory };
  }

  function checkDueReports() {
    const now = new Date();
    const isWeeklyDue = now.getDay() !== 1 || now.getHours() >= 6;
    const isMonthlyDue = now.getDate() > 1 || (now.getDate() === 1 && now.getHours() >= 6);
    let newlyCreated = null;

    if (isWeeklyDue) {
      const range = getPreviousWeekRange(now);
      if (!state.reports.some(r => r.periodKey === range.key)) {
        const sum = summarizeRange(range.start, range.end);
        if (sum.income > 0 || sum.expense > 0 || sum.saved > 0) {
          const rep = {
            id: uid(),
            periodType: 'weekly',
            periodKey: range.key,
            startDate: range.start,
            endDate: range.end,
            ...sum,
            generatedAt: now.toISOString(),
            isRead: false
          };
          state.reports.unshift(rep);
          newlyCreated = rep;
        }
      }
    }

    if (isMonthlyDue) {
      const range = getPreviousMonthRange(now);
      if (!state.reports.some(r => r.periodKey === range.key)) {
        const sum = summarizeRange(range.start, range.end);
        if (sum.income > 0 || sum.expense > 0 || sum.saved > 0) {
          const rep = {
            id: uid(),
            periodType: 'monthly',
            periodKey: range.key,
            startDate: range.start,
            endDate: range.end,
            ...sum,
            generatedAt: now.toISOString(),
            isRead: false
          };
          state.reports.unshift(rep);
          newlyCreated = rep;
        }
      }
    }

    if (newlyCreated) {
      saveState();
      const label = newlyCreated.periodType === 'weekly' ? 'Rekap Mingguan Terbit' : 'Rekap Bulanan Terbit';
      showNotifToast(label, `Periode ${newlyCreated.startDate} s/d ${newlyCreated.endDate} siap dibuka.`, 'recap', newlyCreated.periodType);
    }
    updateUnreadBadge();
  }

  function updateUnreadBadge() {
    const hasUnread = state.reports.some(r => !r.isRead);
    const dot = document.getElementById('nav-recap-dot');
    if (dot) dot.hidden = !hasUnread;
  }

  function showNotifToast(title, body, targetView = 'recap', recapSub = null) {
    const el = document.getElementById('notif-toast');
    document.getElementById('notif-title').textContent = title;
    document.getElementById('notif-body').textContent = body;
    el.hidden = false;

    const openBtn = document.getElementById('notif-open');
    openBtn.onclick = () => {
      el.hidden = true;
      if (recapSub) activeRecapTab = recapSub;
      switchView(targetView);
    };

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 6500);
  }

  // Renderers
  function renderAll() {
    renderHeader();
    renderLedger();
    renderChat();
    renderVault();
    renderRecap();
    updateUnreadBadge();
  }

  function renderHeader() {
    const pBtn = document.getElementById('btn-privacy');
    pBtn.classList.toggle('is-on', state.settings.privacy);
    document.getElementById('chat-wallet-indicator').textContent = `Default: ${state.settings.defaultWallet}`;
  }

  function renderLedger() {
    const balances = computeWalletBalances();
    const total = computeTotalBalance();
    const today = toLocalDateKey(new Date());
    const todaySum = summarizeRange(today, today);

    document.getElementById('hero-total-balance').textContent = formatIDR(total);
    document.getElementById('hero-emergency-pill').textContent = `Darurat ${formatIDR(state.emergencyFund.balance)}`;
    document.getElementById('hero-today-in').textContent = formatIDR(todaySum.income);
    document.getElementById('hero-today-out').textContent = formatIDR(todaySum.expense);

    const strip = document.getElementById('wallet-strip');
    const tiles = [
      `<button type="button" class="wallet-tile ${walletFilter === 'ALL' ? 'is-selected' : ''}" data-wallet="ALL">
         <span class="wallet-name">Semua</span>
         <span class="wallet-bal num">${formatIDR(total)}</span>
       </button>`,
      ...WALLETS.map(w => `
       <button type="button" class="wallet-tile ${walletFilter === w ? 'is-selected' : ''}" data-wallet="${esc(w)}">
         <span class="wallet-name">${esc(w)}</span>
         <span class="wallet-bal num">${formatIDR(balances[w])}</span>
       </button>`)
    ];
    strip.innerHTML = tiles.join('');
    strip.querySelectorAll('[data-wallet]').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = btn.dataset.wallet;
        walletFilter = w;
        if (w !== 'ALL') {
          state.settings.defaultWallet = w;
          saveState();
        }
        renderHeader();
        renderLedger();
      });
    });

    document.getElementById('current-date-label').textContent = formatDateShort(selectedDate);
    document.getElementById('btn-next-day').disabled = selectedDate >= today;
    document.getElementById('ledger-filter-chip').textContent = walletFilter === 'ALL' ? 'Semua dompet' : walletFilter;

    const listEl = document.getElementById('ledger-list');
    const items = state.transactions
      .filter(tx => tx.txDate === selectedDate && (walletFilter === 'ALL' || tx.wallet === walletFilter))
      .slice()
      .reverse();

    if (!items.length) {
      listEl.innerHTML = `<div class="empty-state"><strong>Belum ada catatan</strong>Gunakan tab Asisten atau tombol + di kanan atas.</div>`;
      return;
    }

    listEl.innerHTML = items.map(tx => {
      const isIn = tx.type === 'income' || tx.type === 'emergency_out' || tx.type === 'debt_receive' || tx.type === 'debt_borrow';
      const isVault = tx.type === 'emergency_in' || tx.type === 'emergency_out' || tx.type === 'saving_in';
      const barCls = isVault ? 'is-vault' : isIn ? 'is-income' : 'is-expense';
      const sign = isIn ? '+' : '−';
      const title = tx.note && tx.note.length <= 36 ? tx.note : tx.category;
      return `
        <button type="button" class="tx-row" data-tx-id="${esc(tx.id)}">
          <div class="tx-left">
            <span class="tx-cat-bar ${barCls}" aria-hidden="true"></span>
            <div class="tx-main">
              <div class="tx-title">${esc(title)}</div>
              <div class="tx-meta">${esc(tx.category)} · ${esc(tx.wallet)} · ${formatTime(tx.createdAt)}</div>
            </div>
          </div>
          <span class="tx-amount num ${barCls}">${sign}${formatIDR(tx.amount)}</span>
        </button>`;
    }).join('');

    listEl.querySelectorAll('[data-tx-id]').forEach(btn => {
      btn.addEventListener('click', () => openTxDetailModal(btn.dataset.txId));
    });
  }

  function renderChat() {
    const feed = document.getElementById('chat-messages');
    feed.innerHTML = state.chat.slice(-60).map(m => {
      const cls = m.role === 'user' ? 'msg-user' : 'msg-bot';
      const receiptHtml = m.receipt && state.transactions.some(t => t.id === m.receipt.txId)
        ? `<div class="msg-receipt">
             <span class="receipt-meta"><strong>${esc(m.receipt.label)}</strong> · ${esc(m.receipt.wallet)} · ${formatIDR(m.receipt.amount, false)}</span>
             <button type="button" class="receipt-undo" data-undo-id="${esc(m.receipt.txId)}">Batal</button>
           </div>`
        : '';
      return `
        <div class="msg ${cls}">
          <div class="msg-bubble">${esc(m.text)}${receiptHtml}</div>
          <span class="msg-time">${esc(m.time)}</span>
        </div>`;
    }).join('');

    feed.querySelectorAll('[data-undo-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (removeTransactionById(btn.dataset.undoId)) {
          saveState();
          renderAll();
        }
      });
    });

    feed.scrollTop = feed.scrollHeight;
  }

  function renderVault() {
    const wrap = document.getElementById('vault-content');
    const activeGoals = state.goals.filter(g => !g.isArchived);
    const archivedGoals = state.goals.filter(g => g.isArchived);
    const activeDebts = state.debts.filter(d => !d.isSettled && d.kind === activeDebtTab);
    const settledDebts = state.debts.filter(d => d.isSettled).slice(0, 5);

    const goalHtml = activeGoals.length
      ? activeGoals.map(g => {
          const pct = Math.min(100, Math.round((g.saved / Math.max(1, g.target)) * 100));
          return `
            <div class="goal-row">
              <div class="row-between">
                <strong>${esc(g.title)}</strong>
                <span class="mono-code">${pct}%</span>
              </div>
              <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
              <div class="row-between">
                <span class="hint num">${formatIDR(g.saved)} / ${formatIDR(g.target)}</span>
                <button type="button" class="btn btn-sm" data-goal-add="${esc(g.id)}">Setor</button>
              </div>
            </div>`;
        }).join('')
      : `<p class="panel-sub" style="margin:4px 0 0;">Belum ada target barang aktif.</p>`;

    const archivedHtml = archivedGoals.length
      ? `<div style="margin-top:12px;border-top:1px solid var(--border);padding-top:10px;">
           <span class="eyebrow">RIWAYAT TERCAPAI</span>
           ${archivedGoals.map(g => `
             <div class="schedule-row">
               <span>${esc(g.title)} <span class="hint">· ${esc(g.completedAt || '')}</span></span>
               <span class="badge-done">100%</span>
             </div>`).join('')}
         </div>`
      : '';

    const debtHtml = activeDebts.length
      ? activeDebts.map(d => `
          <div class="debt-row">
            <div class="row-between">
              <div>
                <strong>${esc(d.person)}</strong>
                <div class="hint">${d.dueDate ? `Jatuh tempo ${esc(d.dueDate)}` : 'Tanpa jatuh tempo'}</div>
              </div>
              <span class="num" style="font-weight:600;color:${d.kind === 'hutang' ? 'var(--expense)' : 'var(--income)'};">${formatIDR(d.amount)}</span>
            </div>
            <div class="row-between" style="margin-top:8px;">
              <span class="hint">${esc(d.note || '')}</span>
              <button type="button" class="btn btn-sm" data-debt-settle="${esc(d.id)}">Tandai Lunas</button>
            </div>
          </div>`).join('')
      : `<p class="panel-sub" style="margin:6px 0 0;">Tidak ada ${activeDebtTab} aktif.</p>`;

    const settledHtml = settledDebts.length
      ? `<div style="margin-top:10px;border-top:1px solid var(--border);padding-top:8px;">
           <span class="eyebrow">LUNAS TERBARU</span>
           ${settledDebts.map(d => `
             <div class="schedule-row">
               <span class="hint">${esc(d.kind === 'hutang' ? 'Hutang' : 'Piutang')} · ${esc(d.person)}</span>
               <span class="num hint">${formatIDR(d.amount)}</span>
             </div>`).join('')}
         </div>`
      : '';

    wrap.innerHTML = `
      <div class="panel panel-vault">
        <div class="panel-head">
          <span class="eyebrow">DANA DARURAT · TERKUNCI</span>
          <span class="mono-code">NON-BELANJA</span>
        </div>
        <div class="panel-big num">${formatIDR(state.emergencyFund.balance)}</div>
        <p class="panel-sub">Dipisahkan dari saldo belanja harian. Penarikan wajib mencatat alasan agar tetap terkontrol.</p>
        <div class="btn-row">
          <button type="button" class="btn btn-primary" style="flex:1;" id="btn-em-in">Setor Darurat</button>
          <button type="button" class="btn" style="flex:1;" id="btn-em-out">Tarik Terkontrol</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Target Barang</h3>
          <button type="button" class="btn btn-sm" id="btn-goal-new">+ Target</button>
        </div>
        <div class="item-list">${goalHtml}</div>
        ${archivedHtml}
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3 class="panel-title">Hutang & Piutang</h3>
          <button type="button" class="btn btn-sm" id="btn-debt-new">+ Catat</button>
        </div>
        <div class="sub-seg">
          <button type="button" class="seg-btn ${activeDebtTab === 'hutang' ? 'is-active' : ''}" data-debt-tab="hutang">Hutang Saya</button>
          <button type="button" class="seg-btn ${activeDebtTab === 'piutang' ? 'is-active' : ''}" data-debt-tab="piutang">Piutang Orang</button>
        </div>
        <div class="item-list">${debtHtml}</div>
        ${settledHtml}
      </div>
    `;

    document.getElementById('btn-em-in').addEventListener('click', () => openEmergencyModal('in'));
    document.getElementById('btn-em-out').addEventListener('click', () => openEmergencyModal('out'));
    document.getElementById('btn-goal-new').addEventListener('click', openNewGoalModal);
    document.getElementById('btn-debt-new').addEventListener('click', openNewDebtModal);
    wrap.querySelectorAll('[data-goal-add]').forEach(b => b.addEventListener('click', () => openGoalDepositModal(b.dataset.goalAdd)));
    wrap.querySelectorAll('[data-debt-tab]').forEach(b => b.addEventListener('click', () => {
      activeDebtTab = b.dataset.debtTab;
      renderVault();
    }));
    wrap.querySelectorAll('[data-debt-settle]').forEach(b => b.addEventListener('click', () => openSettleDebtModal(b.dataset.debtSettle)));
  }

  function renderDonutSVG(byCategory) {
    const entries = Object.entries(byCategory).sort((a, b) => b[1] - a[1]);
    const total = entries.reduce((sum, [, v]) => sum + v, 0);

    if (!total) {
      return `<div class="chart-wrap">
        <svg width="168" height="168" viewBox="0 0 120 120" aria-label="Belum ada data pengeluaran">
          <circle cx="60" cy="60" r="44" fill="none" stroke="#1E2532" stroke-width="14"/>
          <text x="60" y="63" text-anchor="middle" fill="#737D8F" font-size="9">Belum ada keluar</text>
        </svg>
      </div>`;
    }

    const r = 44;
    const c = 2 * Math.PI * r;
    let offsetPct = 0;
    const slices = entries.map(([, val], idx) => {
      const pct = val / total;
      const dash = Math.max(0, pct * c - 1.5);
      const offset = -offsetPct * c;
      offsetPct += pct;
      return `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${CHART_COLORS[idx % CHART_COLORS.length]}"
        stroke-width="14" stroke-dasharray="${dash} ${c}" stroke-dashoffset="${offset}"
        transform="rotate(-90 60 60)" />`;
    }).join('');

    const legend = entries.map(([cat, val], idx) => {
      const pct = ((val / total) * 100).toFixed(1);
      return `<div class="legend-row">
        <span class="legend-left">
          <span class="legend-swatch" style="background:${CHART_COLORS[idx % CHART_COLORS.length]}"></span>
          <span>${esc(cat)}</span>
        </span>
        <span class="legend-right">
          <span class="num">${formatIDR(val)}</span>
          <span class="legend-pct">${pct}%</span>
        </span>
      </div>`;
    }).join('');

    return `<div class="chart-wrap">
      <svg width="168" height="168" viewBox="0 0 120 120" role="img" aria-label="Grafik proporsi pengeluaran">
        <circle cx="60" cy="60" r="${r}" fill="none" stroke="#1E2532" stroke-width="14"/>
        ${slices}
        <text x="60" y="57" text-anchor="middle" fill="#737D8F" font-size="7.5" letter-spacing="0.08em">TOTAL KELUAR</text>
        <text x="60" y="70" text-anchor="middle" fill="#ECE9E2" font-size="10.5" font-weight="600">${formatIDR(total)}</text>
      </svg>
      <div class="chart-legend">${legend}</div>
    </div>`;
  }

  function renderRecap() {
    document.querySelectorAll('#recap-tabs .seg-btn').forEach(b => {
      b.classList.toggle('is-active', b.dataset.recap === activeRecapTab);
    });

    const wrap = document.getElementById('recap-content');

    if (activeRecapTab === 'data') {
      wrap.innerHTML = `
        <div class="panel">
          <div class="panel-head"><h3 class="panel-title">Jadwal Rekap & Notifikasi</h3></div>
          <div class="schedule-row">
            <span>Rekap Mingguan</span>
            <span class="mono-code">Senin · 06:00 WIB</span>
          </div>
          <div class="schedule-row">
            <span>Rekap Bulanan</span>
            <span class="mono-code">Tgl 1 · 06:00 WIB</span>
          </div>
          <p class="panel-sub" style="margin-top:8px;">Di HP Android, notifikasi dijadwalkan lokal lewat plugin Capacitor tanpa koneksi internet. Buka info aplikasi dan matikan pembatasan baterai agar alarm 06:00 tepat waktu.</p>
          <button type="button" class="btn btn-primary btn-full" id="btn-test-notif">Uji Notifikasi Rekap</button>
        </div>

        <div class="panel">
          <div class="panel-head"><h3 class="panel-title">Backup & Portabilitas</h3></div>
          <p class="panel-sub">Simpan salinan lokal sebelum memperbarui APK atau berpindah perangkat.</p>
          <div class="btn-row" style="margin-bottom:8px;">
            <button type="button" class="btn" style="flex:1;" id="btn-export-json">Export JSON</button>
            <button type="button" class="btn" style="flex:1;" id="btn-export-csv">Export CSV</button>
          </div>
          <button type="button" class="btn btn-full" id="btn-import-json">Import / Restore JSON</button>
        </div>

        <div class="panel">
          <div class="panel-head"><h3 class="panel-title">Pengujian Awal</h3></div>
          <p class="panel-sub">Isi beberapa contoh transaksi minggu ini untuk mengecek tampilan grafik dan buku harian.</p>
          <div class="btn-row">
            <button type="button" class="btn" style="flex:1;" id="btn-load-sample">Muat Data Contoh</button>
            <button type="button" class="btn btn-danger" style="flex:1;" id="btn-reset-all">Hapus Semua</button>
          </div>
        </div>
      `;

      document.getElementById('btn-test-notif').addEventListener('click', () => {
        showNotifToast('Rekap Mingguan Sudah Terbit', 'Ringkasan Senin–Minggu siap dievaluasi. Ketuk untuk membuka.', 'recap', 'weekly');
      });
      document.getElementById('btn-export-json').addEventListener('click', exportJSON);
      document.getElementById('btn-export-csv').addEventListener('click', exportCSV);
      document.getElementById('btn-import-json').addEventListener('click', () => document.getElementById('import-file-input').click());
      document.getElementById('btn-load-sample').addEventListener('click', loadSampleData);
      document.getElementById('btn-reset-all').addEventListener('click', () => {
        if (confirm('Hapus seluruh data transaksi, target, dan brankas di perangkat ini?')) {
          state = defaultState();
          saveState();
          renderAll();
        }
      });
      return;
    }

    const isWeekly = activeRecapTab === 'weekly';
    const range = isWeekly ? getCurrentWeekRange() : getCurrentMonthRange();
    const sum = summarizeRange(range.start, range.end);
    const archived = state.reports.filter(r => r.periodType === activeRecapTab);

    // Tandai laporan sebagai terbaca saat tab dibuka
    let marked = false;
    archived.forEach(r => { if (!r.isRead) { r.isRead = true; marked = true; } });
    if (marked) { saveState(); updateUnreadBadge(); }

    const net = sum.income - sum.expense - sum.saved;
    const archivedHtml = archived.length
      ? archived.slice(0, 4).map(r => `
          <div class="schedule-row">
            <div>
              <div>${esc(r.startDate)} – ${esc(r.endDate)}</div>
              <div class="hint num">Masuk ${formatIDR(r.income)} · Keluar ${formatIDR(r.expense)}</div>
            </div>
            <span class="badge-done">Terbit</span>
          </div>`).join('')
      : `<p class="panel-sub" style="margin:2px 0 0;">Laporan otomatis diterbitkan tiap ${isWeekly ? 'Senin 06:00 WIB' : 'tanggal 1 pukul 06:00 WIB'}.</p>`;

    wrap.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <span class="eyebrow">${isWeekly ? 'MINGGU BERJALAN' : 'BULAN BERJALAN'}</span>
          <span class="mono-code">${esc(range.start)} → ${esc(range.end)}</span>
        </div>
        <div class="kpi-grid">
          <div class="kpi-box">
            <div class="kpi-label">Pemasukan</div>
            <div class="kpi-val is-income num" style="color:var(--income);">${formatIDR(sum.income)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Pengeluaran</div>
            <div class="kpi-val num" style="color:var(--expense);">${formatIDR(sum.expense)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Disisihkan</div>
            <div class="kpi-val num" style="color:var(--accent);">${formatIDR(sum.saved)}</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-label">Sisa Arus Kas</div>
            <div class="kpi-val num">${formatIDR(net)}</div>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3 class="panel-title">Proporsi Pengeluaran</h3></div>
        ${renderDonutSVG(sum.byCategory)}
      </div>

      <div class="panel">
        <div class="panel-head"><h3 class="panel-title">Arsip Terbit Otomatis</h3></div>
        ${archivedHtml}
      </div>
    `;
  }

  // Modal & Form Handlers
  function openModal(title, html) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = html;
    document.getElementById('modal-overlay').hidden = false;
  }

  function closeModal() {
    document.getElementById('modal-overlay').hidden = true;
  }

  function openQuickAddModal() {
    const walletOpts = WALLETS.map(w => `<option value="${esc(w)}" ${w === state.settings.defaultWallet ? 'selected' : ''}>${esc(w)}</option>`).join('');
    const catOpts = CATEGORIES.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    openModal('Catat Transaksi', `
      <form id="form-tx">
        <div class="field-grid">
          <div class="field">
            <label for="f-type">Tipe</label>
            <select id="f-type">
              <option value="expense">Pengeluaran</option>
              <option value="income">Pemasukan</option>
            </select>
          </div>
          <div class="field">
            <label for="f-wallet">Dompet</label>
            <select id="f-wallet">${walletOpts}</select>
          </div>
        </div>
        <div class="field">
          <label for="f-amount">Nominal (Rp)</label>
          <input id="f-amount" type="number" min="1" inputmode="numeric" placeholder="80000" required />
        </div>
        <div class="field-grid">
          <div class="field" id="f-cat-wrap">
            <label for="f-cat">Kategori</label>
            <select id="f-cat">${catOpts}</select>
          </div>
          <div class="field">
            <label for="f-date">Tanggal</label>
            <input id="f-date" type="date" value="${esc(selectedDate)}" required />
          </div>
        </div>
        <div class="field">
          <label for="f-note">Catatan</label>
          <input id="f-note" type="text" placeholder="Contoh: makan siang kantin" />
        </div>
        <button type="submit" class="btn btn-primary btn-full">Simpan Transaksi</button>
      </form>
    `);

    const typeSel = document.getElementById('f-type');
    typeSel.addEventListener('change', () => {
      document.getElementById('f-cat-wrap').style.opacity = typeSel.value === 'income' ? '0.45' : '1';
      document.getElementById('f-cat').disabled = typeSel.value === 'income';
    });

    document.getElementById('form-tx').addEventListener('submit', e => {
      e.preventDefault();
      const type = typeSel.value;
      const amount = Math.round(Number(document.getElementById('f-amount').value));
      if (!amount || amount <= 0) return;
      state.transactions.push({
        id: uid(),
        type,
        amount,
        category: type === 'income' ? 'Pemasukan' : document.getElementById('f-cat').value,
        wallet: document.getElementById('f-wallet').value,
        note: document.getElementById('f-note').value.trim(),
        txDate: document.getElementById('f-date').value || selectedDate,
        createdAt: new Date().toISOString()
      });
      saveState();
      closeModal();
      renderAll();
    });
  }

  function openTxDetailModal(id) {
    const tx = state.transactions.find(t => t.id === id);
    if (!tx) return;
    openModal('Detail Catatan', `
      <div class="schedule-row"><span>Kategori</span><strong>${esc(tx.category)}</strong></div>
      <div class="schedule-row"><span>Nominal</span><strong class="num">${formatIDR(tx.amount, false)}</strong></div>
      <div class="schedule-row"><span>Dompet</span><span>${esc(tx.wallet)}</span></div>
      <div class="schedule-row"><span>Tanggal</span><span class="mono-code">${esc(tx.txDate)} · ${formatTime(tx.createdAt)}</span></div>
      <div class="schedule-row"><span>Catatan</span><span>${esc(tx.note || '-')}</span></div>
      <div style="margin-top:16px;">
        <button type="button" class="btn btn-danger btn-full" id="btn-del-tx">Hapus Transaksi Ini</button>
      </div>
    `);
    document.getElementById('btn-del-tx').addEventListener('click', () => {
      removeTransactionById(id);
      saveState();
      closeModal();
      renderAll();
    });
  }

  function openEmergencyModal(kind) {
    const walletOpts = WALLETS.map(w => `<option value="${esc(w)}">${esc(w)}</option>`).join('');
    openModal(kind === 'in' ? 'Setor Dana Darurat' : 'Tarik Dana Darurat', `
      <form id="form-em">
        <div class="field-grid">
          <div class="field">
            <label for="em-amount">Nominal (Rp)</label>
            <input id="em-amount" type="number" min="1" inputmode="numeric" required />
          </div>
          <div class="field">
            <label for="em-wallet">${kind === 'in' ? 'Dari Dompet' : 'Ke Dompet'}</label>
            <select id="em-wallet">${walletOpts}</select>
          </div>
        </div>
        <div class="field">
          <label for="em-reason">${kind === 'in' ? 'Catatan (opsional)' : 'Alasan Darurat (wajib)'}</label>
          <textarea id="em-reason" placeholder="${kind === 'in' ? 'Sisihan minggu ini' : 'Contoh: servis kendaraan mendadak'}" ${kind === 'out' ? 'required' : ''}></textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-full">${kind === 'in' ? 'Kunci ke Brankas' : 'Konfirmasi Penarikan'}</button>
      </form>
    `);

    document.getElementById('form-em').addEventListener('submit', e => {
      e.preventDefault();
      const amount = Math.round(Number(document.getElementById('em-amount').value));
      const wallet = document.getElementById('em-wallet').value;
      const reason = document.getElementById('em-reason').value.trim();
      if (!amount || amount <= 0) return;
      if (kind === 'out' && amount > state.emergencyFund.balance) {
        alert('Nominal melebihi saldo Dana Darurat.');
        return;
      }
      const today = toLocalDateKey(new Date());
      const nowIso = new Date().toISOString();
      state.transactions.push({
        id: uid(),
        type: kind === 'in' ? 'emergency_in' : 'emergency_out',
        amount,
        category: 'Dana Darurat',
        wallet,
        note: reason || (kind === 'in' ? 'Setor Dana Darurat' : 'Tarik Dana Darurat'),
        txDate: today,
        createdAt: nowIso
      });
      state.emergencyFund.balance += kind === 'in' ? amount : -amount;
      state.emergencyFund.logs.unshift({ id: uid(), kind, amount, wallet, reason, date: today, createdAt: nowIso });
      saveState();
      closeModal();
      renderAll();
    });
  }

  function openNewGoalModal() {
    openModal('Target Barang Baru', `
      <form id="form-goal">
        <div class="field">
          <label for="g-title">Nama Barang / Tujuan</label>
          <input id="g-title" type="text" placeholder="Contoh: SSD NVMe 512GB" required />
        </div>
        <div class="field">
          <label for="g-target">Target Nominal (Rp)</label>
          <input id="g-target" type="number" min="1000" inputmode="numeric" placeholder="650000" required />
        </div>
        <button type="submit" class="btn btn-primary btn-full">Buat Target</button>
      </form>
    `);
    document.getElementById('form-goal').addEventListener('submit', e => {
      e.preventDefault();
      const title = document.getElementById('g-title').value.trim();
      const target = Math.round(Number(document.getElementById('g-target').value));
      if (!title || !target) return;
      state.goals.push({ id: uid(), title, target, saved: 0, isArchived: false, completedAt: null, createdAt: new Date().toISOString() });
      saveState();
      closeModal();
      renderVault();
    });
  }

  function openGoalDepositModal(goalId) {
    const goal = state.goals.find(g => g.id === goalId);
    if (!goal) return;
    const walletOpts = WALLETS.map(w => `<option value="${esc(w)}">${esc(w)}</option>`).join('');
    openModal(`Setor · ${goal.title}`, `
      <form id="form-goal-dep">
        <div class="field">
          <label for="gd-amount">Nominal Setoran (Rp)</label>
          <input id="gd-amount" type="number" min="1" inputmode="numeric" placeholder="50000" required />
        </div>
        <div class="field">
          <label for="gd-wallet">Sumber Dompet</label>
          <select id="gd-wallet">${walletOpts}</select>
        </div>
        <button type="submit" class="btn btn-primary btn-full">Tambahkan Progres</button>
      </form>
    `);
    document.getElementById('form-goal-dep').addEventListener('submit', e => {
      e.preventDefault();
      const amount = Math.round(Number(document.getElementById('gd-amount').value));
      if (!amount || amount <= 0) return;
      applyGoalDeposit(goalId, amount, document.getElementById('gd-wallet').value);
      saveState();
      closeModal();
      renderAll();
    });
  }

  function openNewDebtModal() {
    const walletOpts = WALLETS.map(w => `<option value="${esc(w)}">${esc(w)}</option>`).join('');
    openModal('Catat Hutang / Piutang', `
      <form id="form-debt">
        <div class="field-grid">
          <div class="field">
            <label for="d-kind">Jenis</label>
            <select id="d-kind">
              <option value="hutang">Hutang Saya</option>
              <option value="piutang">Piutang Orang</option>
            </select>
          </div>
          <div class="field">
            <label for="d-amount">Nominal (Rp)</label>
            <input id="d-amount" type="number" min="1" inputmode="numeric" required />
          </div>
        </div>
        <div class="field">
          <label for="d-person">Nama Pihak</label>
          <input id="d-person" type="text" placeholder="Contoh: Razan" required />
        </div>
        <div class="field-grid">
          <div class="field">
            <label for="d-due">Jatuh Tempo</label>
            <input id="d-due" type="date" />
          </div>
          <div class="field">
            <label for="d-wallet">Dompet</label>
            <select id="d-wallet">${walletOpts}</select>
          </div>
        </div>
        <label class="check-row">
          <input id="d-sync" type="checkbox" />
          <span>Langsung sesuaikan saldo dompet sekarang</span>
        </label>
        <button type="submit" class="btn btn-primary btn-full">Simpan Catatan</button>
      </form>
    `);
    document.getElementById('form-debt').addEventListener('submit', e => {
      e.preventDefault();
      const kind = document.getElementById('d-kind').value;
      const amount = Math.round(Number(document.getElementById('d-amount').value));
      const person = document.getElementById('d-person').value.trim();
      const dueDate = document.getElementById('d-due').value;
      const wallet = document.getElementById('d-wallet').value;
      const sync = document.getElementById('d-sync').checked;
      if (!person || !amount) return;

      const today = toLocalDateKey(new Date());
      const nowIso = new Date().toISOString();
      state.debts.push({ id: uid(), kind, person, amount, wallet, dueDate, note: '', isSettled: false, settledAt: null, createdAt: nowIso });
      if (sync) {
        state.transactions.push({
          id: uid(),
          type: kind === 'hutang' ? 'debt_borrow' : 'expense',
          amount,
          category: kind === 'hutang' ? 'Pinjaman Masuk' : 'Piutang Keluar',
          wallet,
          note: `${kind === 'hutang' ? 'Pinjam dari' : 'Pinjamkan ke'} ${person}`,
          txDate: today,
          createdAt: nowIso
        });
      }
      activeDebtTab = kind;
      saveState();
      closeModal();
      renderAll();
    });
  }

  function openSettleDebtModal(debtId) {
    const d = state.debts.find(x => x.id === debtId);
    if (!d) return;
    const walletOpts = WALLETS.map(w => `<option value="${esc(w)}" ${w === d.wallet ? 'selected' : ''}>${esc(w)}</option>`).join('');
    openModal('Konfirmasi Pelunasan', `
      <p class="panel-sub">${d.kind === 'hutang' ? 'Bayar hutang ke' : 'Terima pelunasan dari'} <strong>${esc(d.person)}</strong> sebesar <strong class="num">${formatIDR(d.amount, false)}</strong>.</p>
      <form id="form-settle">
        <div class="field">
          <label for="ds-wallet">Dompet Pelunasan</label>
          <select id="ds-wallet">${walletOpts}</select>
        </div>
        <button type="submit" class="btn btn-primary btn-full">Tandai Lunas & Sinkron Saldo</button>
      </form>
    `);
    document.getElementById('form-settle').addEventListener('submit', e => {
      e.preventDefault();
      const today = toLocalDateKey(new Date());
      const nowIso = new Date().toISOString();
      d.isSettled = true;
      d.settledAt = today;
      state.transactions.push({
        id: uid(),
        type: d.kind === 'hutang' ? 'debt_pay' : 'debt_receive',
        amount: d.amount,
        category: d.kind === 'hutang' ? 'Pelunasan Hutang' : 'Pelunasan Piutang',
        wallet: document.getElementById('ds-wallet').value,
        note: `Lunas: ${d.person}`,
        txDate: today,
        createdAt: nowIso
      });
      saveState();
      closeModal();
      renderAll();
    });
  }

  // Backup, CSV & Sample Data
  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportJSON() {
    triggerDownload(`kas-backup-${toLocalDateKey(new Date())}.json`, JSON.stringify(state, null, 2), 'application/json');
  }

  function exportCSV() {
    const header = 'tanggal,tipe,kategori,dompet,nominal,catatan';
    const rows = state.transactions.map(t =>
      [t.txDate, t.type, t.category, t.wallet, t.amount, `"${String(t.note || '').replace(/"/g, '""')}"`].join(',')
    );
    triggerDownload(`kas-transaksi-${toLocalDateKey(new Date())}.csv`, [header, ...rows].join('\n'), 'text/csv;charset=utf-8;');
  }

  function loadSampleData() {
    const today = toLocalDateKey(new Date());
    const yest = addDays(today, -1);
    const twoAgo = addDays(today, -2);
    const now = new Date().toISOString();

    state = defaultState();
    state.transactions = [
      { id: uid(), type: 'income', amount: 850000, category: 'Pemasukan', wallet: 'Bank Transfer', note: 'Uang saku & operasional', txDate: twoAgo, createdAt: now },
      { id: uid(), type: 'income', amount: 150000, category: 'Pemasukan', wallet: 'Cash', note: 'Pendapatan harian', txDate: yest, createdAt: now },
      { id: uid(), type: 'expense', amount: 25000, category: 'Makan', wallet: 'Cash', note: 'Nasi ayam geprek', txDate: yest, createdAt: now },
      { id: uid(), type: 'expense', amount: 30000, category: 'Transportasi', wallet: 'Cash', note: 'Bensin Pertalite', txDate: yest, createdAt: now },
      { id: uid(), type: 'expense', amount: 45000, category: 'Tagihan', wallet: 'DANA', note: 'Paket data bulanan', txDate: twoAgo, createdAt: now },
      { id: uid(), type: 'expense', amount: 18000, category: 'Makan', wallet: 'GoPay', note: 'Es kopi susu', txDate: today, createdAt: now },
      { id: uid(), type: 'expense', amount: 80000, category: 'Makan', wallet: 'Bank Transfer', note: 'Makan malam bersama', txDate: today, createdAt: now },
      { id: uid(), type: 'emergency_in', amount: 100000, category: 'Dana Darurat', wallet: 'Bank Transfer', note: 'Sisihan wajib', txDate: today, createdAt: now }
    ];
    state.emergencyFund = { balance: 100000, logs: [{ id: uid(), kind: 'in', amount: 100000, wallet: 'Bank Transfer', reason: 'Sisihan awal', date: today, createdAt: now }] };
    state.goals = [{ id: uid(), title: 'Sepatu Lari', target: 450000, saved: 150000, isArchived: false, completedAt: null, createdAt: now }];
    state.debts = [{ id: uid(), kind: 'piutang', person: 'Teman Kelas', amount: 50000, wallet: 'Cash', dueDate: addDays(today, 4), note: 'Talangan makan', isSettled: false, settledAt: null, createdAt: now }];

    saveState();
    selectedDate = today;
    switchView('ledger');
    renderAll();
  }

  // Navigasi
  function switchView(viewName) {
    activeView = viewName;
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('is-active', v.id === `view-${viewName}`));
    document.querySelectorAll('#nav-items .nav-btn').forEach(b => b.classList.toggle('is-active', b.dataset.view === viewName));
    if (viewName === 'chat') {
      const feed = document.getElementById('chat-messages');
      feed.scrollTop = feed.scrollHeight;
    }
    if (viewName === 'recap') renderRecap();
  }

  // Bind Listeners
  function bindEvents() {
    document.querySelectorAll('#nav-items .nav-btn').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    document.getElementById('btn-privacy').addEventListener('click', () => {
      state.settings.privacy = !state.settings.privacy;
      saveState();
      renderAll();
    });

    document.getElementById('btn-quick-add').addEventListener('click', openQuickAddModal);
    document.getElementById('modal-close').addEventListener('click', closeModal);
    document.getElementById('modal-overlay').addEventListener('click', e => {
      if (e.target.id === 'modal-overlay') closeModal();
    });

    document.getElementById('notif-close').addEventListener('click', () => {
      document.getElementById('notif-toast').hidden = true;
    });

    document.getElementById('btn-prev-day').addEventListener('click', () => {
      selectedDate = addDays(selectedDate, -1);
      renderLedger();
    });

    document.getElementById('btn-next-day').addEventListener('click', () => {
      const today = toLocalDateKey(new Date());
      if (selectedDate < today) {
        selectedDate = addDays(selectedDate, 1);
        renderLedger();
      }
    });

    document.getElementById('chat-form').addEventListener('submit', e => {
      e.preventDefault();
      const input = document.getElementById('chat-input');
      handleChatCommand(input.value);
      input.value = '';
    });

    document.querySelectorAll('#quick-prompts .prompt-chip').forEach(chip => {
      chip.addEventListener('click', () => handleChatCommand(chip.dataset.text));
    });

    document.querySelectorAll('#recap-tabs .seg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        activeRecapTab = btn.dataset.recap;
        renderRecap();
      });
    });

    document.getElementById('import-file-input').addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result));
          if (!Array.isArray(data.transactions)) throw new Error('Format tidak valid');
          state = { ...defaultState(), ...data };
          saveState();
          renderAll();
          showNotifToast('Restore Berhasil', 'Seluruh data cadangan telah dimuat ulang.', 'ledger');
        } catch {
          alert('File JSON tidak valid.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Reset otomatis tampilan harian jika aplikasi melewati tengah malam 00:00
    let lastKnownToday = toLocalDateKey(new Date());
    setInterval(() => {
      const nowToday = toLocalDateKey(new Date());
      if (nowToday !== lastKnownToday) {
        lastKnownToday = nowToday;
        selectedDate = nowToday;
        checkDueReports();
        renderAll();
      }
    }, 60000);
  }

  // Boot
  bindEvents();
  checkDueReports();
  renderAll();
})();
