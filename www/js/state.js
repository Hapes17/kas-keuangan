/* ==========================================================================
   KAS v2 — www/js/state.js
   Database lokal (localStorage), migrasi aman, auto-rekap harian/mingguan/
   bulanan, arsip & reset tahunan, kalkulasi dompet, streak, latte factor,
   heatmap, sparkline 30 hari, undo snapshot, export/import, dan notifikasi.
   ========================================================================== */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'kas_keuangan_v2';
  const LEGACY_KEYS = ['kas_state_v1', 'kas_keuangan_v1', 'kas_v1', 'kas_data'];

  const DEFAULT_WALLETS = ['Cash', 'DANA', 'GoPay', 'OVO', 'Bank'];

  const DEFAULT_CATEGORIES = {
    keluar: [
      'Makan',
      'Transportasi',
      'Belanja',
      'Hiburan',
      'Tagihan',
      'Konten',
      'Investasi',
      'Lainnya'
    ],
    masuk: [
      'Uang Saku',
      'Gaji',
      'Bonus',
      'Jualan',
      'Lainnya'
    ]
  };

  const MONTH_NAMES = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  const MONTH_SHORT = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'
  ];

  const CHART_PALETTE = [
    '#cfa863', '#38d399', '#f26d78', '#60a5fa', '#f2b84b',
    '#a78bfa', '#2dd4bf', '#fb923c', '#f472b6', '#94a3b8'
  ];

  const MAX_UNDO_STEPS = 12;
  const MAX_CHAT_ITEMS = 120;

  let state = null;
  const undoStack = [];
  const listeners = new Set();

  /* -------------------- UTILITAS WAKTU LOKAL (AMAN WIB) -------------------- */
  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toDateKey(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function todayKey() {
    return toDateKey(new Date());
  }

  function nowTimeStr() {
    const d = new Date();
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function parseDateKey(dateKey) {
    const parts = String(dateKey || todayKey()).split('-').map(Number);
    const y = parts[0] || new Date().getFullYear();
    const m = parts[1] || 1;
    const d = parts[2] || 1;
    return new Date(y, m - 1, d);
  }

  function shiftDate(dateKey, deltaDays) {
    const d = parseDateKey(dateKey);
    d.setDate(d.getDate() + deltaDays);
    return toDateKey(d);
  }

  function shiftMonth(monthKey, deltaMonths) {
    const parts = String(monthKey || getMonthKey(todayKey())).split('-').map(Number);
    const d = new Date(parts[0], (parts[1] || 1) - 1 + deltaMonths, 1);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  }

  function getYearFromKey(dateKey) {
    return Number(String(dateKey || todayKey()).slice(0, 4));
  }

  function getMonthKey(dateKey) {
    return String(dateKey || todayKey()).slice(0, 7);
  }

  function getWeekStartKey(dateKey) {
    const d = parseDateKey(dateKey);
    const diff = (d.getDay() + 6) % 7; // Senin = 0, Minggu = 6
    d.setDate(d.getDate() - diff);
    return toDateKey(d);
  }

  function getWeekEndKey(weekStartKey) {
    return shiftDate(weekStartKey, 6);
  }

  function diffDays(startKey, endKey) {
    const [sy, sm, sd] = String(startKey).split('-').map(Number);
    const [ey, em, ed] = String(endKey).split('-').map(Number);
    const startUtc = Date.UTC(sy, (sm || 1) - 1, sd || 1);
    const endUtc = Date.UTC(ey, (em || 1) - 1, ed || 1);
    return Math.max(0, Math.round((endUtc - startUtc) / 86400000));
  }

  function formatDateId(dateKey) {
    if (!dateKey) return '—';
    const d = parseDateKey(dateKey);
    return `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatShortDateId(dateKey) {
    if (!dateKey) return '—';
    const d = parseDateKey(dateKey);
    return `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}`;
  }

  function formatMonthId(monthKey) {
    const [y, m] = String(monthKey).split('-').map(Number);
    return `${MONTH_NAMES[(m || 1) - 1]} ${y}`;
  }

  function formatWeekLabel(weekStartKey) {
    const endKey = getWeekEndKey(weekStartKey);
    const sd = parseDateKey(weekStartKey);
    const ed = parseDateKey(endKey);
    if (sd.getFullYear() === ed.getFullYear() && sd.getMonth() === ed.getMonth()) {
      return `${sd.getDate()}–${ed.getDate()} ${MONTH_SHORT[ed.getMonth()]} ${ed.getFullYear()}`;
    }
    if (sd.getFullYear() === ed.getFullYear()) {
      return `${sd.getDate()} ${MONTH_SHORT[sd.getMonth()]} – ${ed.getDate()} ${MONTH_SHORT[ed.getMonth()]} ${ed.getFullYear()}`;
    }
    return `${formatShortDateId(weekStartKey)} ${sd.getFullYear()} – ${formatShortDateId(endKey)} ${ed.getFullYear()}`;
  }

  function formatDurationDays(days) {
    const n = Math.max(0, Number(days) || 0);
    return n === 0 ? 'Hari yang sama' : `${n} hari`;
  }

  function formatRupiah(amount, withSign) {
    const n = Math.round(Number(amount) || 0);
    const absFormatted = Math.abs(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    if (withSign) {
      if (n > 0) return `+Rp ${absFormatted}`;
      if (n < 0) return `−Rp ${absFormatted}`;
      return 'Rp 0';
    }
    return n < 0 ? `−Rp ${absFormatted}` : `Rp ${absFormatted}`;
  }

  function capitalizeWords(str) {
    return String(str || '')
      .trim()
      .replace(/\s+/g, ' ')
      .split(' ')
      .filter(Boolean)
      .map(function (w) {
        if (/^(BCA|BRI|BNI|BSI|OVO|QRIS|ATM|HP|SSD|RAM|PC|USB|WIB)$/i.test(w)) {
          return w.toUpperCase();
        }
        if (/^gopay$/i.test(w)) return 'GoPay';
        if (/^dana$/i.test(w)) return 'DANA';
        return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
      })
      .join(' ');
  }

  function makeId(prefix) {
    return `${prefix || 'id'}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /* -------------------- STRUKTUR DEFAULT & MIGRASI -------------------- */
  function createEmptyOpeningBalances(wallets) {
    const out = {};
    (wallets || DEFAULT_WALLETS).forEach(function (w) {
      out[w] = 0;
    });
    return out;
  }

  function createDefaultState() {
    const t = todayKey();
    return {
      version: 2,
      lastOpenedDate: t,
      lastYear: getYearFromKey(t),
      wallets: DEFAULT_WALLETS.slice(),
      openingBalances: createEmptyOpeningBalances(DEFAULT_WALLETS),
      defaultWallet: 'Cash',
      customCategories: [], // [{ name, type: 'keluar' | 'masuk' | 'semua' }]
      transactions: [],
      emergencyLogs: [],
      targets: [],
      completedTargets: [],
      debts: [],
      dailyRecaps: {},
      weeklyRecaps: {},
      monthlyRecaps: {},
      yearlyArchives: {},
      chat: [
        {
          id: makeId('msg'),
          role: 'bot',
          text: 'Halo! Asisten KAS v2 siap bantu catat uangmu secara offline.\n\nCoba ketik:\n• pemasukan cash uang saku 15k\n• kopi 18k gopay\n• darurat 20k cash cadangan\n• transfer dana ke cash 50k\n• gimana keuanganku hari ini?',
          time: nowTimeStr(),
          createdAt: Date.now()
        }
      ],
      settings: {
        dailyLimit: 50000,
        latteLimit: 15000,
        privacy: false,
        persona: 'santai' // 'santai' | 'tegas' | 'hemat'
      },
      uiMeta: {
        lastRolloverNotice: null
      }
    };
  }

  function normalizeState(raw) {
    const base = createDefaultState();
    if (!raw || typeof raw !== 'object') return base;

    const merged = Object.assign({}, base, raw);
    merged.version = 2;
    merged.wallets = Array.isArray(raw.wallets) && raw.wallets.length ? raw.wallets.slice() : DEFAULT_WALLETS.slice();
    merged.openingBalances = Object.assign(createEmptyOpeningBalances(merged.wallets), raw.openingBalances || {});
    merged.defaultWallet = merged.wallets.includes(raw.defaultWallet) ? raw.defaultWallet : merged.wallets[0];

    merged.customCategories = Array.isArray(raw.customCategories)
      ? raw.customCategories
          .filter(function (c) { return c && c.name; })
          .map(function (c) {
            return {
              name: capitalizeWords(c.name),
              type: ['keluar', 'masuk', 'semua'].includes(c.type) ? c.type : 'semua'
            };
          })
      : [];

    merged.transactions = Array.isArray(raw.transactions) ? raw.transactions.slice() : [];
    merged.emergencyLogs = Array.isArray(raw.emergencyLogs) ? raw.emergencyLogs.slice() : [];
    merged.targets = Array.isArray(raw.targets) ? raw.targets.slice() : [];
    merged.completedTargets = Array.isArray(raw.completedTargets) ? raw.completedTargets.slice() : [];
    merged.debts = Array.isArray(raw.debts) ? raw.debts.slice() : [];
    merged.dailyRecaps = raw.dailyRecaps && typeof raw.dailyRecaps === 'object' ? raw.dailyRecaps : {};
    merged.weeklyRecaps = raw.weeklyRecaps && typeof raw.weeklyRecaps === 'object' ? raw.weeklyRecaps : {};
    merged.monthlyRecaps = raw.monthlyRecaps && typeof raw.monthlyRecaps === 'object' ? raw.monthlyRecaps : {};
    merged.yearlyArchives = raw.yearlyArchives && typeof raw.yearlyArchives === 'object' ? raw.yearlyArchives : {};
    merged.chat = Array.isArray(raw.chat) && raw.chat.length ? raw.chat.slice(-MAX_CHAT_ITEMS) : base.chat;

    merged.settings = Object.assign({}, base.settings, raw.settings || {});
    merged.settings.dailyLimit = Math.max(0, Number(merged.settings.dailyLimit) || 0);
    merged.settings.latteLimit = Math.max(1000, Number(merged.settings.latteLimit) || 15000);
    merged.settings.privacy = Boolean(merged.settings.privacy);
    if (!['santai', 'tegas', 'hemat'].includes(merged.settings.persona)) {
      merged.settings.persona = 'santai';
    }

    merged.lastOpenedDate = raw.lastOpenedDate || todayKey();
    merged.lastYear = Number(raw.lastYear) || getYearFromKey(merged.lastOpenedDate);
    merged.uiMeta = Object.assign({}, base.uiMeta, raw.uiMeta || {});

    // Pastikan dompet pada transaksi lama ikut terdaftar
    merged.transactions.forEach(function (tx) {
      if (tx.wallet && !merged.wallets.includes(tx.wallet)) merged.wallets.push(tx.wallet);
      if (tx.toWallet && !merged.wallets.includes(tx.toWallet)) merged.wallets.push(tx.toWallet);
      if (merged.openingBalances[tx.wallet] === undefined) merged.openingBalances[tx.wallet] = 0;
    });

    return merged;
  }

  function tryMigrateLegacy() {
    for (let i = 0; i < LEGACY_KEYS.length; i++) {
      const k = LEGACY_KEYS[i];
      try {
        const rawStr = global.localStorage.getItem(k);
        if (!rawStr) continue;
        const parsed = JSON.parse(rawStr);
        if (parsed && typeof parsed === 'object') {
          const migrated = normalizeState(parsed);
          if (Array.isArray(parsed.transactions)) {
            migrated.transactions = parsed.transactions.map(function (tx) {
              const amount = Math.abs(Number(tx.amount) || 0);
              const rawType = String(tx.type || 'keluar').toLowerCase();
              let type = 'keluar';
              if (rawType === 'income' || rawType === 'masuk' || rawType === 'in') type = 'masuk';
              else if (rawType === 'transfer') type = 'transfer';
              else if (rawType === 'darurat' || rawType === 'emergency') type = 'darurat';
              else if (rawType === 'target') type = 'target';
              else if (rawType === 'hutang' || rawType === 'debt') type = 'hutang';
              else if (rawType === 'piutang' || rawType === 'receivable') type = 'piutang';

              return {
                id: tx.id || makeId('tx'),
                type: type,
                direction: tx.direction || (type === 'masuk' ? 'in' : 'out'),
                label: capitalizeWords(tx.label || tx.title || tx.category || tx.note || 'Transaksi'),
                category: capitalizeWords(tx.category || (type === 'masuk' ? 'Lainnya' : 'Lainnya')),
                amount: amount,
                wallet: tx.wallet || 'Cash',
                toWallet: tx.toWallet || null,
                date: tx.date || todayKey(),
                time: tx.time || '00:00',
                note: tx.note || '',
                refKind: tx.refKind || null,
                refId: tx.refId || null,
                createdAt: tx.createdAt || Date.now()
              };
            });
          }
          return migrated;
        }
      } catch (_err) {
        // Lewati jika format lama tidak terbaca
      }
    }
    return null;
  }

  /* -------------------- SAVE / LOAD / LISTENER -------------------- */
  function save() {
    try {
      global.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('Gagal menyimpan ke localStorage:', err);
    }
  }

  function emit(reason) {
    listeners.forEach(function (fn) {
      try {
        fn(reason, state);
      } catch (err) {
        console.error('Listener error:', err);
      }
    });
  }

  function subscribe(fn) {
    listeners.add(fn);
    return function () {
      listeners.delete(fn);
    };
  }

  function pushUndoSnapshot(message) {
    undoStack.push({
      label: message || 'Perubahan',
      snapshot: clone(state),
      at: Date.now()
    });
    if (undoStack.length > MAX_UNDO_STEPS) {
      undoStack.shift();
    }
  }

  function canUndo() {
    return undoStack.length > 0;
  }

  function undoLastAction() {
    if (!undoStack.length) return null;
    const entry = undoStack.pop();
    const keepChat = state.chat;
    state = normalizeState(entry.snapshot);
    // Pertahankan riwayat obrolan terbaru agar konteks chat tidak ikut terhapus
    if (keepChat && keepChat.length > state.chat.length) {
      state.chat = keepChat.slice(-MAX_CHAT_ITEMS);
    }
    syncRecapsFromState();
    save();
    emit('undo');
    return entry.label;
  }

  /* -------------------- DELTA DOMPET & SALDO -------------------- */
  function getTransactionWalletDelta(tx) {
    const delta = {};
    const amt = Math.max(0, Math.round(Number(tx.amount) || 0));
    if (!amt || !tx.wallet) return delta;

    function add(w, v) {
      if (!w) return;
      delta[w] = (delta[w] || 0) + v;
    }

    switch (tx.type) {
      case 'masuk':
        add(tx.wallet, amt);
        break;
      case 'keluar':
        add(tx.wallet, -amt);
        break;
      case 'transfer':
        if (tx.toWallet && tx.toWallet !== tx.wallet) {
          add(tx.wallet, -amt);
          add(tx.toWallet, amt);
        }
        break;
      case 'darurat':
        add(tx.wallet, tx.direction === 'out' ? amt : -amt);
        break;
      case 'target':
        add(tx.wallet, tx.direction === 'refund' ? amt : -amt);
        break;
      case 'hutang':
        // hutang baru = uang masuk ke dompet; bayar hutang = uang keluar
        add(tx.wallet, tx.direction === 'pay' ? -amt : amt);
        break;
      case 'piutang':
        // piutang baru = meminjamkan uang (keluar); dibayar = uang masuk
        add(tx.wallet, tx.direction === 'pay' ? amt : -amt);
        break;
      default:
        break;
    }
    return delta;
  }

  function getWalletBalances() {
    const balances = {};
    state.wallets.forEach(function (w) {
      balances[w] = Math.round(Number(state.openingBalances[w]) || 0);
    });
    state.transactions.forEach(function (tx) {
      const delta = getTransactionWalletDelta(tx);
      Object.keys(delta).forEach(function (w) {
        balances[w] = (balances[w] || 0) + delta[w];
      });
    });
    return balances;
  }

  function getTotalActiveBalance() {
    const balances = getWalletBalances();
    return Object.keys(balances).reduce(function (sum, w) {
      return sum + (Number(balances[w]) || 0);
    }, 0);
  }

  function getEmergencySummary() {
    let totalIn = 0;
    let totalOut = 0;
    state.emergencyLogs.forEach(function (item) {
      const amt = Math.round(Number(item.amount) || 0);
      if (item.type === 'in') totalIn += amt;
      else totalOut += amt;
    });
    return {
      totalIn: totalIn,
      totalOut: totalOut,
      balance: totalIn - totalOut
    };
  }

  /* -------------------- KATEGORI KUSTOM (#3) -------------------- */
  function getAllCategories(type) {
    const list = [];
    const seen = new Set();

    function pushUnique(name) {
      const clean = capitalizeWords(name);
      const key = clean.toLowerCase();
      if (!clean || seen.has(key)) return;
      seen.add(key);
      list.push(clean);
    }

    if (type === 'masuk') {
      DEFAULT_CATEGORIES.masuk.forEach(pushUnique);
      state.customCategories.forEach(function (c) {
        if (c.type === 'masuk' || c.type === 'semua') pushUnique(c.name);
      });
    } else if (type === 'keluar') {
      DEFAULT_CATEGORIES.keluar.forEach(pushUnique);
      state.customCategories.forEach(function (c) {
        if (c.type === 'keluar' || c.type === 'semua') pushUnique(c.name);
      });
    } else {
      DEFAULT_CATEGORIES.keluar.forEach(pushUnique);
      DEFAULT_CATEGORIES.masuk.forEach(pushUnique);
      state.customCategories.forEach(function (c) {
        pushUnique(c.name);
      });
    }
    return list;
  }

  function isDefaultCategory(name) {
    const key = String(name || '').trim().toLowerCase();
    return DEFAULT_CATEGORIES.keluar.some(function (c) { return c.toLowerCase() === key; }) ||
      DEFAULT_CATEGORIES.masuk.some(function (c) { return c.toLowerCase() === key; });
  }

  function ensureCategory(name, type) {
    const clean = capitalizeWords(name);
    if (!clean) return 'Lainnya';
    const key = clean.toLowerCase();
    const targetType = ['keluar', 'masuk', 'semua'].includes(type) ? type : 'semua';

    const existingDefault =
      DEFAULT_CATEGORIES.keluar.find(function (c) { return c.toLowerCase() === key; }) ||
      DEFAULT_CATEGORIES.masuk.find(function (c) { return c.toLowerCase() === key; });
    if (existingDefault) return existingDefault;

    const existingCustom = state.customCategories.find(function (c) {
      return c.name.toLowerCase() === key;
    });
    if (existingCustom) {
      if (existingCustom.type !== targetType && existingCustom.type !== 'semua') {
        existingCustom.type = 'semua';
      }
      return existingCustom.name;
    }

    state.customCategories.push({ name: clean, type: targetType });
    return clean;
  }

  function addCustomCategory(name, type) {
    const clean = capitalizeWords(name);
    if (!clean) return { ok: false, error: 'Nama kategori wajib diisi.' };
    if (isDefaultCategory(clean)) {
      return { ok: false, error: `"${clean}" sudah tersedia di kategori bawaan.` };
    }
    const existing = state.customCategories.find(function (c) {
      return c.name.toLowerCase() === clean.toLowerCase();
    });
    if (existing) {
      return { ok: false, error: `Kategori "${existing.name}" sudah ada.` };
    }
    pushUndoSnapshot(`Tambah kategori ${clean}`);
    state.customCategories.push({
      name: clean,
      type: ['keluar', 'masuk', 'semua'].includes(type) ? type : 'semua'
    });
    save();
    emit('categories');
    return { ok: true, name: clean };
  }

  function deleteCustomCategory(name) {
    const key = String(name || '').toLowerCase();
    const idx = state.customCategories.findIndex(function (c) { return c.name.toLowerCase() === key; });
    if (idx === -1) return false;
    pushUndoSnapshot(`Hapus kategori ${name}`);
    state.customCategories.splice(idx, 1);
    save();
    emit('categories');
    return true;
  }

  /* -------------------- REKAP & ARSIP TAHUNAN (#2) -------------------- */
  function createEmptyRecap(key) {
    return {
      key: key,
      inTotal: 0,
      outTotal: 0,
      net: 0,
      txCount: 0,
      byCatIn: {},
      byCatOut: {},
      updatedAt: Date.now()
    };
  }

  function addTxToRecap(recap, tx) {
    const amt = Math.round(Number(tx.amount) || 0);
    recap.txCount += 1;
    if (tx.type === 'masuk') {
      recap.inTotal += amt;
      const cat = tx.category || 'Lainnya';
      recap.byCatIn[cat] = (recap.byCatIn[cat] || 0) + amt;
    } else if (tx.type === 'keluar') {
      recap.outTotal += amt;
      const cat = tx.category || 'Lainnya';
      recap.byCatOut[cat] = (recap.byCatOut[cat] || 0) + amt;
    }
    recap.net = recap.inTotal - recap.outTotal;
  }

  function syncRecapsFromState() {
    const currentYear = getYearFromKey(todayKey());
    const daily = {};
    const weekly = {};
    const monthly = {};

    state.transactions.forEach(function (tx) {
      const dateKey = tx.date || todayKey();
      const yr = getYearFromKey(dateKey);
      if (yr !== currentYear) return;

      if (!daily[dateKey]) daily[dateKey] = createEmptyRecap(dateKey);
      addTxToRecap(daily[dateKey], tx);

      const wk = getWeekStartKey(dateKey);
      if (!weekly[wk]) weekly[wk] = createEmptyRecap(wk);
      addTxToRecap(weekly[wk], tx);

      const mk = getMonthKey(dateKey);
      if (!monthly[mk]) monthly[mk] = createEmptyRecap(mk);
      addTxToRecap(monthly[mk], tx);
    });

    state.dailyRecaps = daily;
    state.weeklyRecaps = weekly;
    state.monthlyRecaps = monthly;
  }

  function topEntry(mapObj) {
    let bestKey = null;
    let bestVal = 0;
    Object.keys(mapObj || {}).forEach(function (k) {
      const v = Number(mapObj[k]) || 0;
      if (v > bestVal) {
        bestVal = v;
        bestKey = k;
      }
    });
    return bestKey ? { name: bestKey, amount: bestVal } : null;
  }

  function buildYearlySummaryFromTxs(year, txs) {
    const byCatIn = {};
    const byCatOut = {};
    const monthlyTotals = [];
    for (let m = 0; m < 12; m++) {
      monthlyTotals.push({
        month: m + 1,
        label: MONTH_SHORT[m],
        name: MONTH_NAMES[m],
        inTotal: 0,
        outTotal: 0,
        net: 0
      });
    }

    let totalIn = 0;
    let totalOut = 0;
    let txCount = 0;

    txs.forEach(function (tx) {
      const d = parseDateKey(tx.date || `${year}-01-01`);
      const mIdx = d.getMonth();
      const amt = Math.round(Number(tx.amount) || 0);
      txCount += 1;

      if (tx.type === 'masuk') {
        totalIn += amt;
        const c = tx.category || 'Lainnya';
        byCatIn[c] = (byCatIn[c] || 0) + amt;
        monthlyTotals[mIdx].inTotal += amt;
      } else if (tx.type === 'keluar') {
        totalOut += amt;
        const c = tx.category || 'Lainnya';
        byCatOut[c] = (byCatOut[c] || 0) + amt;
        monthlyTotals[mIdx].outTotal += amt;
      }
      monthlyTotals[mIdx].net = monthlyTotals[mIdx].inTotal - monthlyTotals[mIdx].outTotal;
    });

    let worstMonth = null;
    let bestMonth = null;
    monthlyTotals.forEach(function (m) {
      if (m.outTotal > 0 && (!worstMonth || m.outTotal > worstMonth.outTotal)) {
        worstMonth = { month: m.month, name: m.name, amount: m.outTotal, outTotal: m.outTotal };
      }
      if ((m.inTotal > 0 || m.outTotal > 0) && (!bestMonth || m.net > bestMonth.net)) {
        bestMonth = { month: m.month, name: m.name, amount: m.net, net: m.net };
      }
    });

    return {
      year: year,
      totalIn: totalIn,
      totalOut: totalOut,
      net: totalIn - totalOut,
      txCount: txCount,
      byCatIn: byCatIn,
      byCatOut: byCatOut,
      topOutCat: topEntry(byCatOut),
      topInCat: topEntry(byCatIn),
      worstMonth: worstMonth,
      bestMonth: bestMonth,
      monthlyTotals: monthlyTotals,
      archivedAt: Date.now()
    };
  }

  function ensureRollovers() {
    const today = todayKey();
    const currentYear = getYearFromKey(today);
    const notices = [];

    // 1. Cek pergantian tahun — gabungkan seluruh tahun lalu ke 1 arsip lalu bersihkan detailnya
    const oldYearsSet = new Set();
    if (state.lastYear && state.lastYear < currentYear) {
      oldYearsSet.add(state.lastYear);
    }
    state.transactions.forEach(function (tx) {
      const y = getYearFromKey(tx.date);
      if (y < currentYear) oldYearsSet.add(y);
    });

    const oldYears = Array.from(oldYearsSet).sort(function (a, b) { return a - b; });
    if (oldYears.length > 0) {
      oldYears.forEach(function (yr) {
        const yrTxs = state.transactions.filter(function (tx) {
          return getYearFromKey(tx.date) === yr;
        });
        if (yrTxs.length > 0) {
          const summary = buildYearlySummaryFromTxs(yr, yrTxs);
          state.yearlyArchives[String(yr)] = summary;

          // Lipat selisih saldo dompet tahun lalu ke openingBalances agar saldo aktif tetap akurat
          yrTxs.forEach(function (tx) {
            const delta = getTransactionWalletDelta(tx);
            Object.keys(delta).forEach(function (w) {
              state.openingBalances[w] = (state.openingBalances[w] || 0) + delta[w];
            });
          });
          notices.push(`Arsip tahun ${yr} diringkas & detail lamanya dibersihkan otomatis.`);
        }
      });

      // Hapus detail transaksi & rekap tahun lalu
      state.transactions = state.transactions.filter(function (tx) {
        return getYearFromKey(tx.date) >= currentYear;
      });
      Object.keys(state.dailyRecaps).forEach(function (k) {
        if (getYearFromKey(k) < currentYear) delete state.dailyRecaps[k];
      });
      Object.keys(state.weeklyRecaps).forEach(function (k) {
        if (getYearFromKey(k) < currentYear) delete state.weeklyRecaps[k];
      });
      Object.keys(state.monthlyRecaps).forEach(function (k) {
        if (getYearFromKey(k) < currentYear) delete state.monthlyRecaps[k];
      });
    }

    // 2. Cek pergantian hari — simpan ringkasan hari sebelumnya ke database
    if (state.lastOpenedDate && state.lastOpenedDate < today) {
      const prevDate = state.lastOpenedDate;
      const prevRecap = state.dailyRecaps[prevDate];
      if (prevRecap && (prevRecap.inTotal > 0 || prevRecap.outTotal > 0)) {
        notices.push(
          `Rekap ${formatShortDateId(prevDate)} tersimpan (Masuk ${formatRupiah(prevRecap.inTotal)}, Keluar ${formatRupiah(prevRecap.outTotal)}).`
        );
      }
    }

    syncRecapsFromState();
    state.lastOpenedDate = today;
    state.lastYear = currentYear;

    if (notices.length > 0) {
      state.uiMeta.lastRolloverNotice = notices.join(' ');
    }
    save();
    return notices;
  }

  function getPeriodSummary(kind, key) {
    let base = null;
    let txs = [];
    if (kind === 'harian') {
      base = state.dailyRecaps[key] || createEmptyRecap(key);
      txs = state.transactions.filter(function (t) { return t.date === key; });
    } else if (kind === 'mingguan') {
      const startKey = getWeekStartKey(key);
      const endKey = getWeekEndKey(startKey);
      base = state.weeklyRecaps[startKey] || createEmptyRecap(startKey);
      txs = state.transactions.filter(function (t) { return t.date >= startKey && t.date <= endKey; });
    } else if (kind === 'bulanan') {
      base = state.monthlyRecaps[key] || createEmptyRecap(key);
      txs = state.transactions.filter(function (t) { return getMonthKey(t.date) === key; });
    }
    return {
      key: base.key,
      inTotal: base.inTotal || 0,
      outTotal: base.outTotal || 0,
      net: (base.inTotal || 0) - (base.outTotal || 0),
      txCount: txs.length,
      byCatIn: clone(base.byCatIn || {}),
      byCatOut: clone(base.byCatOut || {}),
      transactions: txs
    };
  }

  function getYearlySummary(year) {
    const yr = Number(year) || getYearFromKey(todayKey());
    const currentYear = getYearFromKey(todayKey());
    if (yr === currentYear) {
      const txs = state.transactions.filter(function (tx) {
        return getYearFromKey(tx.date) === currentYear;
      });
      return buildYearlySummaryFromTxs(currentYear, txs);
    }
    return state.yearlyArchives[String(yr)] || buildYearlySummaryFromTxs(yr, []);
  }

  function getAvailableYears() {
    const currentYear = getYearFromKey(todayKey());
    const years = new Set([currentYear]);
    Object.keys(state.yearlyArchives || {}).forEach(function (y) {
      years.add(Number(y));
    });
    return Array.from(years).sort(function (a, b) { return b - a; });
  }

  /* -------------------- TRANSAKSI, TRANSFER & FILTER (#5, #7, #8) -------------------- */
  function addTransaction(payload, options) {
    const opts = options || {};
    if (!opts.skipUndo) pushUndoSnapshot(`Tambah ${payload.label || 'transaksi'}`);

    const wallet = payload.wallet || state.defaultWallet || 'Cash';
    if (!state.wallets.includes(wallet)) {
      state.wallets.push(wallet);
      state.openingBalances[wallet] = state.openingBalances[wallet] || 0;
    }

    const type = payload.type || 'keluar';
    const rawCat = payload.category || (type === 'masuk' ? 'Lainnya' : 'Lainnya');
    const cleanCat = (type === 'masuk' || type === 'keluar')
      ? ensureCategory(rawCat, type)
      : capitalizeWords(rawCat);

    const tx = {
      id: makeId('tx'),
      type: type,
      direction: payload.direction || (type === 'masuk' ? 'in' : 'out'),
      label: capitalizeWords(payload.label || cleanCat || 'Transaksi'),
      category: cleanCat,
      amount: Math.max(1, Math.round(Number(payload.amount) || 0)),
      wallet: wallet,
      toWallet: payload.toWallet || null,
      date: payload.date || todayKey(),
      time: payload.time || nowTimeStr(),
      note: String(payload.note || '').trim(),
      refKind: payload.refKind || null,
      refId: payload.refId || null,
      createdAt: Date.now()
    };

    state.transactions.unshift(tx);
    syncRecapsFromState();
    save();
    emit('tx_add');
    return tx;
  }

  function addTransfer(payload, options) {
    const fromWallet = payload.fromWallet || state.defaultWallet || 'Cash';
    const toWallet = payload.toWallet || 'Cash';
    const amount = Math.round(Number(payload.amount) || 0);
    if (fromWallet === toWallet) {
      return { ok: false, error: 'Dompet asal dan tujuan tidak boleh sama.' };
    }
    if (amount <= 0) {
      return { ok: false, error: 'Nominal transfer harus lebih dari 0.' };
    }
    if (!state.wallets.includes(fromWallet)) {
      state.wallets.push(fromWallet);
      state.openingBalances[fromWallet] = 0;
    }
    if (!state.wallets.includes(toWallet)) {
      state.wallets.push(toWallet);
      state.openingBalances[toWallet] = 0;
    }

    const tx = addTransaction({
      type: 'transfer',
      direction: 'move',
      label: `${fromWallet} → ${toWallet}`,
      category: 'Transfer',
      amount: amount,
      wallet: fromWallet,
      toWallet: toWallet,
      date: payload.date || todayKey(),
      note: payload.note || ''
    }, options);

    return { ok: true, tx: tx };
  }

  function updateTransaction(id, updates) {
    const idx = state.transactions.findIndex(function (t) { return t.id === id; });
    if (idx === -1) return null;

    const existing = state.transactions[idx];
    pushUndoSnapshot(`Edit ${existing.label}`);

    const nextType = updates.type || existing.type;
    const nextCat = (nextType === 'masuk' || nextType === 'keluar')
      ? ensureCategory(updates.category || existing.category, nextType)
      : capitalizeWords(updates.category || existing.category);

    const updated = Object.assign({}, existing, {
      type: nextType,
      direction: updates.direction || (nextType === 'masuk' ? 'in' : nextType === 'keluar' ? 'out' : existing.direction),
      label: capitalizeWords(updates.label !== undefined ? updates.label : existing.label),
      category: nextCat,
      amount: Math.max(1, Math.round(Number(updates.amount !== undefined ? updates.amount : existing.amount) || 0)),
      wallet: updates.wallet || existing.wallet,
      date: updates.date || existing.date,
      note: updates.note !== undefined ? String(updates.note).trim() : existing.note
    });

    state.transactions[idx] = updated;

    // Sinkron jika terhubung ke log darurat
    if (updated.refKind === 'emergency' && updated.refId) {
      const log = state.emergencyLogs.find(function (l) { return l.id === updated.refId; });
      if (log) {
        log.amount = updated.amount;
        log.wallet = updated.wallet;
        log.date = updated.date;
        if (updated.note) log.reason = updated.note;
      }
    }

    syncRecapsFromState();
    save();
    emit('tx_update');
    return updated;
  }

  function deleteTransaction(id, options) {
    const idx = state.transactions.findIndex(function (t) { return t.id === id; });
    if (idx === -1) return null;
    const removed = state.transactions[idx];

    if (!options || !options.skipUndo) {
      pushUndoSnapshot(`Hapus ${removed.label}`);
    }

    state.transactions.splice(idx, 1);

    // Sinkron hapus jika terkait Dana Darurat
    if (removed.refKind === 'emergency' && removed.refId) {
      state.emergencyLogs = state.emergencyLogs.filter(function (l) { return l.id !== removed.refId; });
    }

    // Sinkron jika terkait setoran Target Barang
    if (removed.refKind === 'target_deposit' && removed.refId) {
      const tgt = state.targets.find(function (t) { return t.id === removed.refId; });
      if (tgt) {
        tgt.saved = Math.max(0, (Number(tgt.saved) || 0) - removed.amount);
        tgt.deposits = (tgt.deposits || []).filter(function (d) { return d.txId !== removed.id; });
      } else {
        const cIdx = state.completedTargets.findIndex(function (t) { return t.id === removed.refId; });
        if (cIdx !== -1) {
          const ct = state.completedTargets[cIdx];
          ct.saved = Math.max(0, (Number(ct.saved) || 0) - removed.amount);
          ct.deposits = (ct.deposits || []).filter(function (d) { return d.txId !== removed.id; });
          if (ct.saved < ct.price) {
            state.completedTargets.splice(cIdx, 1);
            delete ct.completedDate;
            delete ct.durationDays;
            state.targets.push(ct);
          }
        }
      }
    }

    syncRecapsFromState();
    save();
    emit('tx_delete');
    return removed;
  }

  function filterTransactions(filters) {
    const f = filters || {};
    const q = String(f.query || '').trim().toLowerCase();
    const typeFilter = f.type || 'semua';
    const catFilter = f.category || 'semua';
    const walletFilter = f.wallet || 'semua';
    const dateKey = f.dateKey || todayKey();
    const allDates = Boolean(f.allDates);

    return state.transactions
      .filter(function (tx) {
        if (!allDates && tx.date !== dateKey) return false;
        if (walletFilter !== 'semua') {
          if (tx.wallet !== walletFilter && tx.toWallet !== walletFilter) return false;
        }
        if (typeFilter !== 'semua') {
          if (typeFilter === 'hutang') {
            if (tx.type !== 'hutang' && tx.type !== 'piutang') return false;
          } else if (tx.type !== typeFilter) {
            return false;
          }
        }
        if (catFilter !== 'semua') {
          if (String(tx.category || '').toLowerCase() !== catFilter.toLowerCase()) return false;
        }
        if (q) {
          const hay = [
            tx.label,
            tx.category,
            tx.wallet,
            tx.toWallet || '',
            tx.note || '',
            tx.type
          ].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
  }

  /* -------------------- DANA DARURAT + ALASAN (#6) -------------------- */
  function addEmergencyEntry(payload, options) {
    const type = payload.type === 'out' ? 'out' : 'in';
    const amount = Math.round(Number(payload.amount) || 0);
    const reason = String(payload.reason || '').trim();
    const wallet = payload.wallet || state.defaultWallet || 'Cash';
    const date = payload.date || todayKey();

    if (amount <= 0) return { ok: false, error: 'Nominal harus lebih dari 0.' };
    if (type === 'out') {
      const current = getEmergencySummary().balance;
      if (!reason) return { ok: false, error: 'Alasan penarikan dana darurat wajib diisi.' };
      if (amount > current) return { ok: false, error: `Saldo dana darurat hanya ${formatRupiah(current)}.` };
    }

    if (!options || !options.skipUndo) {
      pushUndoSnapshot(type === 'in' ? 'Setor Dana Darurat' : 'Tarik Dana Darurat');
    }

    const logId = makeId('em');
    const log = {
      id: logId,
      type: type,
      amount: amount,
      wallet: wallet,
      date: date,
      time: nowTimeStr(),
      reason: reason || 'Setoran rutin dana darurat',
      createdAt: Date.now()
    };
    state.emergencyLogs.unshift(log);

    const tx = addTransaction({
      type: 'darurat',
      direction: type,
      label: type === 'in' ? 'Setor Dana Darurat' : `Tarik Darurat: ${reason}`,
      category: 'Dana Darurat',
      amount: amount,
      wallet: wallet,
      date: date,
      note: log.reason,
      refKind: 'emergency',
      refId: logId
    }, { skipUndo: true });

    return { ok: true, log: log, tx: tx };
  }

  /* -------------------- TARGET BARANG & RIWAYAT (#4) -------------------- */
  function addTarget(payload) {
    const name = capitalizeWords(payload.name);
    const price = Math.round(Number(payload.price) || 0);
    if (!name || price <= 0) return { ok: false, error: 'Nama barang dan harga target wajib diisi.' };

    pushUndoSnapshot(`Tambah target ${name}`);
    const target = {
      id: makeId('tgt'),
      name: name,
      price: price,
      saved: Math.max(0, Math.round(Number(payload.saved) || 0)),
      startDate: payload.startDate || todayKey(),
      note: String(payload.note || '').trim(),
      deposits: [],
      createdAt: Date.now()
    };
    state.targets.unshift(target);
    save();
    emit('targets');
    return { ok: true, target: target };
  }

  function depositTarget(id, amount, wallet, date, options) {
    const amt = Math.round(Number(amount) || 0);
    if (amt <= 0) return { ok: false, error: 'Nominal setoran harus lebih dari 0.' };

    const idx = state.targets.findIndex(function (t) { return t.id === id; });
    if (idx === -1) return { ok: false, error: 'Target tidak ditemukan.' };

    const target = state.targets[idx];
    const usedWallet = wallet || state.defaultWallet || 'Cash';
    const useDate = date || todayKey();

    if (!options || !options.skipUndo) {
      pushUndoSnapshot(`Setor target ${target.name}`);
    }

    const tx = addTransaction({
      type: 'target',
      direction: 'in',
      label: `Target: ${target.name}`,
      category: 'Target Barang',
      amount: amt,
      wallet: usedWallet,
      date: useDate,
      note: `Tabungan ${target.name}`,
      refKind: 'target_deposit',
      refId: target.id
    }, { skipUndo: true });

    target.saved = (Number(target.saved) || 0) + amt;
    if (!Array.isArray(target.deposits)) target.deposits = [];
    target.deposits.push({
      id: makeId('dep'),
      txId: tx.id,
      amount: amt,
      wallet: usedWallet,
      date: useDate
    });

    let completed = false;
    if (target.saved >= target.price) {
      completed = true;
      const doneDate = useDate >= target.startDate ? useDate : todayKey();
      const completedItem = Object.assign({}, target, {
        completedDate: doneDate,
        durationDays: diffDays(target.startDate, doneDate),
        completedAt: Date.now()
      });
      state.targets.splice(idx, 1);
      state.completedTargets.unshift(completedItem);
      save();
      emit('targets');
      return { ok: true, completed: true, target: completedItem, tx: tx };
    }

    save();
    emit('targets');
    return { ok: true, completed: false, target: target, tx: tx };
  }

  function deleteTarget(id) {
    const idx = state.targets.findIndex(function (t) { return t.id === id; });
    if (idx === -1) return false;
    pushUndoSnapshot(`Hapus target ${state.targets[idx].name}`);
    state.targets.splice(idx, 1);
    save();
    emit('targets');
    return true;
  }

  function getCompletedTargetsSorted(mode) {
    const list = state.completedTargets.slice();
    if (mode === 'termahal') {
      list.sort(function (a, b) { return (b.price || 0) - (a.price || 0); });
    } else if (mode === 'termurah') {
      list.sort(function (a, b) { return (a.price || 0) - (b.price || 0); });
    } else if (mode === 'tercepat') {
      list.sort(function (a, b) {
        const da = a.durationDays !== undefined ? a.durationDays : diffDays(a.startDate, a.completedDate || a.startDate);
        const db = b.durationDays !== undefined ? b.durationDays : diffDays(b.startDate, b.completedDate || b.startDate);
        return da - db;
      });
    } else {
      list.sort(function (a, b) {
        const da = a.completedDate || '';
        const db = b.completedDate || '';
        if (da !== db) return da < db ? 1 : -1;
        return (b.completedAt || 0) - (a.completedAt || 0);
      });
    }
    return list;
  }

  /* -------------------- HUTANG & PIUTANG -------------------- */
  function addDebt(payload, options) {
    const type = payload.type === 'piutang' ? 'piutang' : 'hutang';
    const person = capitalizeWords(payload.person);
    const amount = Math.round(Number(payload.amount) || 0);
    const wallet = payload.wallet || state.defaultWallet || 'Cash';
    const date = payload.date || todayKey();

    if (!person || amount <= 0) {
      return { ok: false, error: 'Nama orang dan nominal wajib diisi.' };
    }
    if (!options || !options.skipUndo) {
      pushUndoSnapshot(`Catat ${type} ${person}`);
    }

    const debtId = makeId('debt');
    const item = {
      id: debtId,
      type: type,
      person: person,
      amount: amount,
      wallet: wallet,
      date: date,
      dueDate: payload.dueDate || '',
      note: String(payload.note || '').trim(),
      status: 'aktif',
      settledDate: '',
      createdAt: Date.now()
    };
    state.debts.unshift(item);

    const tx = addTransaction({
      type: type,
      direction: 'open',
      label: type === 'hutang' ? `Hutang: ${person}` : `Piutang: ${person}`,
      category: type === 'hutang' ? 'Hutang' : 'Piutang',
      amount: amount,
      wallet: wallet,
      date: date,
      note: item.note,
      refKind: 'debt',
      refId: debtId
    }, { skipUndo: true });

    return { ok: true, debt: item, tx: tx };
  }

  function settleDebt(id, wallet, date) {
    const item = state.debts.find(function (d) { return d.id === id; });
    if (!item || item.status === 'lunas') return null;

    pushUndoSnapshot(`Lunasi ${item.type} ${item.person}`);
    item.status = 'lunas';
    item.settledDate = date || todayKey();
    const usedWallet = wallet || item.wallet || state.defaultWallet || 'Cash';

    const tx = addTransaction({
      type: item.type,
      direction: 'pay',
      label: item.type === 'hutang' ? `Bayar Hutang: ${item.person}` : `Terima Piutang: ${item.person}`,
      category: item.type === 'hutang' ? 'Bayar Hutang' : 'Pelunasan Piutang',
      amount: item.amount,
      wallet: usedWallet,
      date: item.settledDate,
      note: `Pelunasan ${item.person}`,
      refKind: 'debt_pay',
      refId: item.id
    }, { skipUndo: true });

    save();
    emit('debts');
    return { debt: item, tx: tx };
  }

  function deleteDebt(id) {
    const idx = state.debts.findIndex(function (d) { return d.id === id; });
    if (idx === -1) return false;
    pushUndoSnapshot(`Hapus ${state.debts[idx].type} ${state.debts[idx].person}`);
    state.debts.splice(idx, 1);
    save();
    emit('debts');
    return true;
  }

  function getDebtSummary() {
    let hutang = 0;
    let piutang = 0;
    state.debts.forEach(function (d) {
      if (d.status === 'lunas') return;
      if (d.type === 'hutang') hutang += Number(d.amount) || 0;
      else piutang += Number(d.amount) || 0;
    });
    return { hutang: hutang, piutang: piutang };
  }

  /* -------------------- STREAK (#10), LATTE FACTOR (#11), MOOD (#12), HEATMAP (#13), SPARKLINE (#14) -------------------- */
  function getEarliestTxDate() {
    if (!state.transactions.length) return null;
    let min = state.transactions[0].date;
    state.transactions.forEach(function (tx) {
      if (tx.date && tx.date < min) min = tx.date;
    });
    return min;
  }

  function getStreaks() {
    const today = todayKey();
    const earliest = getEarliestTxDate();
    if (!earliest) {
      return { incomeStreak: 0, expenseStreak: 0, noSpendDaysMonth: 0 };
    }

    const dailyLimit = Number(state.settings.dailyLimit) || 50000;

    // 1. Streak Pemasukan (berturut-turut ada uang masuk; jika hari ini belum ada, hitung mulai kemarin)
    let incomeStreak = 0;
    let curIn = today;
    const todayIn = (state.dailyRecaps[today] && state.dailyRecaps[today].inTotal) || 0;
    if (todayIn <= 0) {
      curIn = shiftDate(today, -1);
    }
    while (curIn >= earliest) {
      const r = state.dailyRecaps[curIn];
      if (r && r.inTotal > 0) {
        incomeStreak += 1;
        curIn = shiftDate(curIn, -1);
      } else {
        break;
      }
    }

    // 2. Streak Hemat / Pengeluaran terkendali (keluar <= dailyLimit)
    let expenseStreak = 0;
    let curOut = today;
    while (curOut >= earliest) {
      const r = state.dailyRecaps[curOut];
      const out = r ? r.outTotal : 0;
      if (dailyLimit > 0 ? out <= dailyLimit : out === 0) {
        expenseStreak += 1;
        curOut = shiftDate(curOut, -1);
      } else {
        break;
      }
    }

    // Bonus: jumlah hari tanpa pengeluaran bulan ini (sampai hari ini)
    const monthPrefix = getMonthKey(today);
    const dNow = parseDateKey(today);
    let noSpend = 0;
    for (let day = 1; day <= dNow.getDate(); day++) {
      const key = `${monthPrefix}-${pad2(day)}`;
      if (key < earliest) continue;
      const r = state.dailyRecaps[key];
      if (!r || r.outTotal === 0) noSpend += 1;
    }

    return {
      incomeStreak: incomeStreak,
      expenseStreak: expenseStreak,
      noSpendDaysMonth: noSpend
    };
  }

  function getLatteFactor(txList, customThreshold) {
    const threshold = Math.max(1000, Number(customThreshold || state.settings.latteLimit) || 15000);
    const smallTxs = (txList || []).filter(function (tx) {
      return tx.type === 'keluar' && Number(tx.amount) <= threshold;
    });

    const groupsMap = {};
    let total = 0;
    smallTxs.forEach(function (tx) {
      const amt = Number(tx.amount) || 0;
      total += amt;
      const key = capitalizeWords(tx.label || tx.category || 'Jajan Kecil');
      if (!groupsMap[key]) groupsMap[key] = { name: key, count: 0, total: 0 };
      groupsMap[key].count += 1;
      groupsMap[key].total += amt;
    });

    const groups = Object.keys(groupsMap)
      .map(function (k) { return groupsMap[k]; })
      .sort(function (a, b) { return b.total - a.total; });

    return {
      threshold: threshold,
      total: total,
      count: smallTxs.length,
      groups: groups.slice(0, 5),
      items: smallTxs
    };
  }

  function getAssistantMood() {
    const today = todayKey();
    const daily = state.dailyRecaps[today] || createEmptyRecap(today);
    const dailyLimit = Math.max(1, Number(state.settings.dailyLimit) || 50000);
    const totalBalance = getTotalActiveBalance();
    const ratio = daily.outTotal / dailyLimit;
    const persona = state.settings.persona || 'santai';

    if (totalBalance <= 0 || ratio > 1) {
      return {
        id: 'alert',
        icon: '●',
        label: persona === 'tegas' ? 'Mode Siaga' : 'Mode Irit',
        desc: totalBalance <= 0
          ? `Saldo aktif ${formatRupiah(totalBalance)} · Default: ${state.defaultWallet}`
          : `Pengeluaran hari ini melewati batas (${Math.round(ratio * 100)}%)`,
        ratio: ratio,
        persona: persona
      };
    }
    if (ratio >= 0.75) {
      return {
        id: 'warn',
        icon: '●',
        label: 'Mode Waspada',
        desc: `Sudah terpakai ${Math.round(ratio * 100)}% dari batas harian · ${state.defaultWallet}`,
        ratio: ratio,
        persona: persona
      };
    }
    if (daily.inTotal > daily.outTotal && daily.inTotal > 0) {
      return {
        id: 'happy',
        icon: '●',
        label: 'Mode Hemat & Cuan',
        desc: `Surplus hari ini ${formatRupiah(daily.inTotal - daily.outTotal, true)} · Default: ${state.defaultWallet}`,
        ratio: ratio,
        persona: persona
      };
    }
    return {
      id: 'stable',
      icon: '●',
      label: 'Mode Stabil',
      desc: `Batas harian ${Math.round(ratio * 100)}% terpakai · Default: ${state.defaultWallet}`,
      ratio: ratio,
      persona: persona
    };
  }

  function getMonthHeatmap(year, monthIndex) {
    const first = new Date(year, monthIndex, 1);
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const leadingBlanks = (first.getDay() + 6) % 7; // Senin awal pekan
    const dailyLimit = Math.max(10000, Number(state.settings.dailyLimit) || 50000);
    const today = todayKey();
    const cells = [];

    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
      const r = state.dailyRecaps[dateKey];
      const inTotal = r ? r.inTotal : 0;
      const outTotal = r ? r.outTotal : 0;
      const txCount = r ? r.txCount : 0;
      const net = inTotal - outTotal;

      let level = 'empty';
      if (txCount > 0 || inTotal > 0 || outTotal > 0) {
        if (outTotal > dailyLimit) level = 'high';
        else if (outTotal > dailyLimit * 0.55) level = 'mid';
        else if (inTotal > outTotal && inTotal > 0) level = 'surplus';
        else if (outTotal > 0) level = 'low';
        else level = 'surplus';
      }

      cells.push({
        dateKey: dateKey,
        day: day,
        inTotal: inTotal,
        outTotal: outTotal,
        net: net,
        txCount: txCount,
        level: level,
        isToday: dateKey === today
      });
    }

    return {
      year: year,
      monthIndex: monthIndex,
      monthKey: `${year}-${pad2(monthIndex + 1)}`,
      monthLabel: `${MONTH_NAMES[monthIndex]} ${year}`,
      leadingBlanks: leadingBlanks,
      cells: cells
    };
  }

  function getBalanceHistory30Days() {
    const today = todayKey();
    const startKey = shiftDate(today, -29);

    let running = Object.keys(state.openingBalances).reduce(function (sum, w) {
      return sum + (Number(state.openingBalances[w]) || 0);
    }, 0);

    const dailyDelta = {};
    state.transactions.forEach(function (tx) {
      const d = getTransactionWalletDelta(tx);
      const netDelta = Object.keys(d).reduce(function (s, w) { return s + d[w]; }, 0);
      if (!netDelta) return;
      if (tx.date < startKey) {
        running += netDelta;
      } else if (tx.date <= today) {
        dailyDelta[tx.date] = (dailyDelta[tx.date] || 0) + netDelta;
      }
    });

    const points = [];
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < 30; i++) {
      const key = shiftDate(startKey, i);
      running += dailyDelta[key] || 0;
      if (running < min) min = running;
      if (running > max) max = running;
      points.push({ dateKey: key, balance: running });
    }

    const firstBal = points.length ? points[0].balance : 0;
    const lastBal = points.length ? points[points.length - 1].balance : 0;
    const delta = lastBal - firstBal;

    return {
      points: points,
      min: min === Infinity ? 0 : min,
      max: max === -Infinity ? 0 : max,
      delta: delta,
      trend: delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat'
    };
  }

  /* -------------------- CHAT, SETTINGS & BACKUP -------------------- */
  function addChatMessage(role, text, card) {
    const msg = {
      id: makeId('msg'),
      role: role,
      text: String(text || ''),
      card: card || null,
      time: nowTimeStr(),
      createdAt: Date.now()
    };
    state.chat.push(msg);
    if (state.chat.length > MAX_CHAT_ITEMS) {
      state.chat = state.chat.slice(-MAX_CHAT_ITEMS);
    }
    save();
    emit('chat');
    return msg;
  }

  function setDefaultWallet(wallet) {
    if (!state.wallets.includes(wallet)) return;
    state.defaultWallet = wallet;
    save();
    emit('settings');
  }

  function updateSettings(patch) {
    Object.assign(state.settings, patch || {});
    state.settings.dailyLimit = Math.max(0, Number(state.settings.dailyLimit) || 0);
    state.settings.latteLimit = Math.max(1000, Number(state.settings.latteLimit) || 15000);
    save();
    emit('settings');
  }

  function exportJSONString() {
    return JSON.stringify(state, null, 2);
  }

  function csvEscape(val) {
    const s = String(val === undefined || val === null ? '' : val);
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function exportCSVString() {
    const rows = [
      ['Tanggal', 'Waktu', 'Tipe', 'Arah', 'Judul', 'Kategori', 'Dompet', 'Ke Dompet', 'Nominal', 'Catatan']
    ];
    state.transactions
      .slice()
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        return (a.createdAt || 0) - (b.createdAt || 0);
      })
      .forEach(function (tx) {
        rows.push([
          tx.date,
          tx.time || '',
          tx.type,
          tx.direction || '',
          tx.label,
          tx.category,
          tx.wallet,
          tx.toWallet || '',
          tx.amount,
          tx.note || ''
        ]);
      });
    return '\uFEFF' + rows.map(function (r) {
      return r.map(csvEscape).join(',');
    }).join('\n');
  }

  function importJSONString(rawText) {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (_err) {
      return { ok: false, error: 'File JSON tidak valid.' };
    }
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Struktur file backup tidak dikenali.' };
    }
    pushUndoSnapshot('Import backup JSON');
    state = normalizeState(parsed);
    ensureRollovers();
    save();
    emit('import');
    return { ok: true, count: state.transactions.length };
  }

  function loadSampleData() {
    pushUndoSnapshot('Muat data contoh');
    const t = todayKey();
    state = createDefaultState();

    const samples = [
      { d: -16, type: 'masuk', label: 'Uang Saku', cat: 'Uang Saku', amt: 250000, w: 'Cash' },
      { d: -15, type: 'keluar', label: 'Bensin', cat: 'Transportasi', amt: 30000, w: 'Cash' },
      { d: -14, type: 'keluar', label: 'Es Teh', cat: 'Makan', amt: 8000, w: 'Cash' },
      { d: -12, type: 'keluar', label: 'Kopi', cat: 'Makan', amt: 15000, w: 'GoPay' },
      { d: -10, type: 'masuk', label: 'Payment Desain', cat: 'Payment', amt: 180000, w: 'DANA' },
      { d: -9, type: 'keluar', label: 'Parkir', cat: 'Transportasi', amt: 5000, w: 'Cash' },
      { d: -8, type: 'keluar', label: 'Makan Siang', cat: 'Makan', amt: 22000, w: 'Cash' },
      { d: -6, type: 'keluar', label: 'Paket Data', cat: 'Tagihan', amt: 65000, w: 'DANA' },
      { d: -5, type: 'keluar', label: 'Kopi Susu', cat: 'Makan', amt: 14000, w: 'GoPay' },
      { d: -4, type: 'masuk', label: 'Jualan Voucher', cat: 'Jualan', amt: 95000, w: 'DANA' },
      { d: -3, type: 'keluar', label: 'Patungan Party', cat: 'Party', amt: 45000, w: 'GoPay' },
      { d: -2, type: 'keluar', label: 'Gorengan', cat: 'Makan', amt: 10000, w: 'Cash' },
      { d: -1, type: 'masuk', label: 'Uang Saku', cat: 'Uang Saku', amt: 50000, w: 'Cash' },
      { d: -1, type: 'keluar', label: 'Nasi Goreng', cat: 'Makan', amt: 18000, w: 'Cash' },
      { d: 0, type: 'masuk', label: 'Uang Saku', cat: 'Uang Saku', amt: 30000, w: 'Cash' },
      { d: 0, type: 'keluar', label: 'Makan Siang', cat: 'Makan', amt: 15000, w: 'Cash' },
      { d: 0, type: 'keluar', label: 'Es Kopi', cat: 'Makan', amt: 12000, w: 'GoPay' }
    ];

    samples.forEach(function (s) {
      addTransaction({
        type: s.type,
        label: s.label,
        category: s.cat,
        amount: s.amt,
        wallet: s.w,
        date: shiftDate(t, s.d)
      }, { skipUndo: true });
    });

    addTransfer({
      fromWallet: 'DANA',
      toWallet: 'GoPay',
      amount: 50000,
      date: shiftDate(t, -7),
      note: 'Isi saldo GoPay'
    }, { skipUndo: true });

    addEmergencyEntry({
      type: 'in',
      amount: 100000,
      wallet: 'DANA',
      date: shiftDate(t, -10),
      reason: 'Cadangan bulanan'
    }, { skipUndo: true });

    addEmergencyEntry({
      type: 'out',
      amount: 25000,
      wallet: 'Cash',
      date: shiftDate(t, -4),
      reason: 'Ganti kabel charger rusak'
    }, { skipUndo: true });

    // Target aktif + 2 target selesai untuk uji filter Termahal / Termurah / Tercepat
    state.targets.push({
      id: makeId('tgt'),
      name: 'SSD SATA 512GB',
      price: 450000,
      saved: 175000,
      startDate: shiftDate(t, -14),
      note: 'Upgrade penyimpanan PC',
      deposits: [{ id: makeId('dep'), amount: 175000, wallet: 'DANA', date: shiftDate(t, -3) }],
      createdAt: Date.now()
    });

    state.completedTargets.push(
      {
        id: makeId('tgt'),
        name: 'Mouse Wireless',
        price: 185000,
        saved: 185000,
        startDate: shiftDate(t, -42),
        completedDate: shiftDate(t, -35),
        durationDays: 7,
        note: 'Beli online',
        deposits: [],
        completedAt: Date.now() - 35 * 86400000
      },
      {
        id: makeId('tgt'),
        name: 'Headset Gaming',
        price: 360000,
        saved: 360000,
        startDate: shiftDate(t, -70),
        completedDate: shiftDate(t, -20),
        durationDays: 50,
        note: 'Toko komputer langganan',
        deposits: [],
        completedAt: Date.now() - 20 * 86400000
      }
    );

    addDebt({
      type: 'piutang',
      person: 'Razan',
      amount: 25000,
      wallet: 'Cash',
      date: shiftDate(t, -3),
      dueDate: shiftDate(t, 4),
      note: 'Patungan print laporan'
    }, { skipUndo: true });

    addDebt({
      type: 'hutang',
      person: 'Budi',
      amount: 15000,
      wallet: 'Cash',
      date: shiftDate(t, -2),
      dueDate: shiftDate(t, 5),
      note: 'Pinjam beli makan'
    }, { skipUndo: true });

    syncRecapsFromState();
    save();
    emit('sample');
  }

  function clearAllData() {
    pushUndoSnapshot('Hapus semua data');
    state = createDefaultState();
    save();
    emit('clear');
  }

  /* -------------------- NOTIFIKASI LOKAL CAPACITOR -------------------- */
  function getLocalNotifPlugin() {
    return (global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins.LocalNotifications) || null;
  }

  async function scheduleRecurringNotifications() {
    const plugin = getLocalNotifPlugin();
    if (!plugin) return { ok: false, reason: 'browser' };
    try {
      const perm = await plugin.requestPermissions();
      if (perm && perm.display !== 'granted') {
        return { ok: false, reason: 'denied' };
      }
      await plugin.cancel({ notifications: [{ id: 101 }, { id: 102 }] }).catch(function () {});
      await plugin.schedule({
        notifications: [
          {
            id: 101,
            title: 'Rekap Mingguan KAS',
            body: 'Saatnya cek diagram bulat dan pengeluaran minggu lalu di tab Rekap.',
            schedule: { on: { weekday: 2, hour: 6, minute: 0 }, allowWhileIdle: true }
          },
          {
            id: 102,
            title: 'Rekap Bulanan KAS',
            body: 'Laporan bulanan & heatmap sudah siap. Yuk evaluasi dan backup JSON.',
            schedule: { on: { day: 1, hour: 6, minute: 0 }, allowWhileIdle: true }
          }
        ]
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err && err.message ? err.message : 'error' };
    }
  }

  async function sendTestNotification() {
    const plugin = getLocalNotifPlugin();
    const todayRecap = state.dailyRecaps[todayKey()] || createEmptyRecap(todayKey());
    const bodyText = `Hari ini masuk ${formatRupiah(todayRecap.inTotal)}, keluar ${formatRupiah(todayRecap.outTotal)}. Saldo aktif ${formatRupiah(getTotalActiveBalance())}.`;

    if (!plugin) {
      return { ok: false, reason: 'browser', preview: bodyText };
    }
    try {
      const perm = await plugin.requestPermissions();
      if (perm && perm.display !== 'granted') {
        return { ok: false, reason: 'denied' };
      }
      await plugin.schedule({
        notifications: [
          {
            id: 901,
            title: 'Uji Rekap KAS v2',
            body: bodyText,
            schedule: { at: new Date(Date.now() + 1200), allowWhileIdle: true }
          }
        ]
      });
      return { ok: true, preview: bodyText };
    } catch (err) {
      return { ok: false, reason: err && err.message ? err.message : 'error' };
    }
  }

  /* -------------------- INISIALISASI -------------------- */
  function init() {
    try {
      const raw = global.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        state = normalizeState(JSON.parse(raw));
      } else {
        state = tryMigrateLegacy() || createDefaultState();
      }
    } catch (_err) {
      state = createDefaultState();
    }
    ensureRollovers();
    scheduleRecurringNotifications().catch(function () {});
    return state;
  }

  global.KasState = {
    CHART_PALETTE: CHART_PALETTE,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    MONTH_NAMES: MONTH_NAMES,
    MONTH_SHORT: MONTH_SHORT,

    init: init,
    getState: function () { return state; },
    subscribe: subscribe,
    save: save,
    emit: emit,

    // Waktu & format
    todayKey: todayKey,
    toDateKey: toDateKey,
    shiftDate: shiftDate,
    shiftMonth: shiftMonth,
    getMonthKey: getMonthKey,
    getYearFromKey: getYearFromKey,
    getWeekStartKey: getWeekStartKey,
    getWeekEndKey: getWeekEndKey,
    diffDays: diffDays,
    formatDateId: formatDateId,
    formatShortDateId: formatShortDateId,
    formatMonthId: formatMonthId,
    formatWeekLabel: formatWeekLabel,
    formatDurationDays: formatDurationDays,
    formatRupiah: formatRupiah,
    capitalizeWords: capitalizeWords,

    // Undo
    canUndo: canUndo,
    undoLastAction: undoLastAction,
    pushUndoSnapshot: pushUndoSnapshot,

    // Saldo & Dompet
    getWalletBalances: getWalletBalances,
    getTotalActiveBalance: getTotalActiveBalance,
    getEmergencySummary: getEmergencySummary,
    setDefaultWallet: setDefaultWallet,

    // Kategori
    getAllCategories: getAllCategories,
    isDefaultCategory: isDefaultCategory,
    ensureCategory: ensureCategory,
    addCustomCategory: addCustomCategory,
    deleteCustomCategory: deleteCustomCategory,

    // Transaksi & Filter
    addTransaction: addTransaction,
    addTransfer: addTransfer,
    updateTransaction: updateTransaction,
    deleteTransaction: deleteTransaction,
    filterTransactions: filterTransactions,

    // Dana Darurat, Target, Hutang/Piutang
    addEmergencyEntry: addEmergencyEntry,
    addTarget: addTarget,
    depositTarget: depositTarget,
    deleteTarget: deleteTarget,
    getCompletedTargetsSorted: getCompletedTargetsSorted,
    addDebt: addDebt,
    settleDebt: settleDebt,
    deleteDebt: deleteDebt,
    getDebtSummary: getDebtSummary,

    // Rekap, Analitik, Mood, Heatmap, Sparkline
    ensureRollovers: ensureRollovers,
    syncRecapsFromState: syncRecapsFromState,
    getPeriodSummary: getPeriodSummary,
    getYearlySummary: getYearlySummary,
    getAvailableYears: getAvailableYears,
    getStreaks: getStreaks,
    getLatteFactor: getLatteFactor,
    getAssistantMood: getAssistantMood,
    getMonthHeatmap: getMonthHeatmap,
    getBalanceHistory30Days: getBalanceHistory30Days,

    // Chat, Settings & Backup
    addChatMessage: addChatMessage,
    updateSettings: updateSettings,
    exportJSONString: exportJSONString,
    exportCSVString: exportCSVString,
    importJSONString: importJSONString,
    loadSampleData: loadSampleData,
    clearAllData: clearAllData,

    // Notifikasi
    scheduleRecurringNotifications: scheduleRecurringNotifications,
    sendTestNotification: sendTestNotification
  };
})(window);
