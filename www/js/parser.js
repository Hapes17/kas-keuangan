/* ==========================================================================
   KAS v2 — www/js/parser.js
   AI Agent komunikatif offline, mood/persona dinamis, parser bersih tanpa
   kata perintah, kategori kustom otomatis, dana darurat (wajib alasan saat
   tarik), target barang, hutang/piutang, transfer internal, & quick chips.
   ========================================================================== */
(function (global) {
  'use strict';

  const S = global.KasState;

  /* -------------------- ALIAS DOMPET & KATEGORI -------------------- */
  const WALLET_ALIASES = [
    { key: 'gopay', wallet: 'GoPay' },
    { key: 'go-pay', wallet: 'GoPay' },
    { key: 'go pay', wallet: 'GoPay' },
    { key: 'dana', wallet: 'DANA' },
    { key: 'ovo', wallet: 'OVO' },
    { key: 'cash', wallet: 'Cash' },
    { key: 'tunai', wallet: 'Cash' },
    { key: 'kas', wallet: 'Cash' },
    { key: 'bank', wallet: 'Bank' },
    { key: 'bca', wallet: 'Bank' },
    { key: 'bri', wallet: 'Bank' },
    { key: 'bni', wallet: 'Bank' },
    { key: 'bsi', wallet: 'Bank' },
    { key: 'mandiri', wallet: 'Bank' },
    { key: 'seabank', wallet: 'Bank' },
    { key: 'jago', wallet: 'Bank' },
    { key: 'rekening', wallet: 'Bank' },
    { key: 'rek', wallet: 'Bank' },
    { key: 'atm', wallet: 'Bank' },
    { key: 'qris', wallet: 'Bank' }
  ];

  const CATEGORY_KEYWORDS = {
    keluar: {
      Makan: [
        'makan', 'makanan', 'nasi', 'kopi', 'es teh', 'teh', 'minum', 'minuman',
        'bakso', 'mie', 'ayam', 'geprek', 'soto', 'sate', 'gorengan', 'jajan',
        'snack', 'roti', 'sarapan', 'warteg', 'angkringan', 'kafe', 'cafe',
        'boba', 'matcha', 'indomaret', 'alfamart', 'cemilan', 'camilan', 'es'
      ],
      Transportasi: [
        'bensin', 'pertalite', 'pertamax', 'solar', 'parkir', 'ojek', 'ojol',
        'gojek', 'grab', 'maxim', 'angkot', 'bus', 'kereta', 'tol', 'transport',
        'servis motor', 'tambal ban', 'cuci motor', 'oli'
      ],
      Belanja: [
        'belanja', 'baju', 'celana', 'sepatu', 'tas', 'kaos', 'jaket', 'shopee',
        'tokopedia', 'lazada', 'sabun', 'sampo', 'skincare', 'aksesoris', 'kabel',
        'charger', 'mouse', 'keyboard', 'headset', 'flashdisk', 'ssd', 'ram'
      ],
      Hiburan: [
        'game', 'topup', 'top up', 'diamond', 'steam', 'valorant', 'netflix',
        'spotify', 'bioskop', 'nonton', 'karaoke', 'warnet', 'main', 'nongkrong'
      ],
      Tagihan: [
        'kuota', 'paket data', 'pulsa', 'listrik', 'token', 'wifi', 'internet',
        'indihome', 'air', 'pdam', 'kos', 'sewa', 'cicilan', 'bpjs', 'admin',
        'langganan', 'iuran', 'kas kelas', 'spp'
      ],
      Konten: [
        'domain', 'hosting', 'iklan', 'ads', 'canva', 'capcut', 'server',
        'cloud', 'software', 'tools', 'print', 'fotokopi', 'materai'
      ],
      Investasi: [
        'saham', 'reksadana', 'emas', 'crypto', 'bibit', 'deposito', 'nabung'
      ]
    },
    masuk: {
      'Uang Saku': ['uang saku', 'saku', 'sangu', 'kiriman', 'jajan ortu', 'ortu', 'orang tua'],
      Gaji: ['gaji', 'upah', 'salary', 'honor'],
      Bonus: ['bonus', 'thr', 'hadiah', 'cashback', 'tip', 'insentif', 'angpao', 'refund'],
      Jualan: ['jualan', 'omzet', 'laku', 'dagang', 'laba', 'untung', 'orderan', 'komisi', 'affiliate', 'fee', 'cuan']
    }
  };

  const INCOME_TRIGGERS = [
    'pemasukan', 'masuk', 'pendapatan', 'dapet', 'dapat', 'terima', 'dikasih',
    'diberi', 'gajian', 'cair', 'untung', 'bonus', 'thr', 'omzet', 'jualan',
    'saku', 'sangu', 'komisi', 'affiliate', 'refund', 'cashback'
  ];

  const EXPENSE_TRIGGERS = [
    'pengeluaran', 'keluar', 'beli', 'bayar', 'jajan', 'habis', 'belanja',
    'pakai', 'pake', 'pesan', 'checkout', 'patungan', 'ongkir', 'tarif'
  ];

  const STRIP_COMMAND_WORDS = new Set([
    'pemasukan', 'pengeluaran', 'masuk', 'keluar', 'pendapatan', 'catat',
    'catatkan', 'input', 'tambahkan', 'tambah', 'simpan', 'masukkan', 'masukin',
    'beli', 'bayar', 'habis', 'dapet', 'dapat', 'terima', 'dikasih', 'diberi',
    'pakai', 'pake', 'lewat', 'via', 'dari', 'ke', 'di', 'untuk', 'buat',
    'sebesar', 'senilai', 'nominal', 'rp', 'rupiah', 'nih', 'dong', 'ya', 'yah',
    'yuk', 'aja', 'saja', 'barusan', 'tadi', 'baru', 'plis', 'please', 'tolong',
    'hari', 'ini'
  ]);

  /* -------------------- UTILITAS PARSER & GAYA BAHASA -------------------- */
  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function escapeRegex(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function cleanRawInput(raw) {
    return String(raw || '')
      .replace(/[*_`~]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function hasWord(textLower, words) {
    return words.some(function (w) {
      const re = new RegExp(`(?:^|\\s|[.,!?])${escapeRegex(w)}(?:$|\\s|[.,!?])`, 'i');
      return re.test(textLower);
    });
  }

  function parseNumberToken(numStr, multiplier) {
    let cleaned = String(numStr || '').trim().replace(/\s+/g, '');
    if (multiplier > 1) {
      // contoh: 1,5jt atau 1.5k
      cleaned = cleaned.replace(/,/g, '.');
      const val = parseFloat(cleaned);
      return Number.isFinite(val) ? Math.round(val * multiplier) : 0;
    }
    // Format ribuan Indonesia: 15.000 atau 1.250.000
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(/,/g, '.');
    }
    const val = parseFloat(cleaned);
    return Number.isFinite(val) ? Math.round(val) : 0;
  }

  function extractAmount(text) {
    const patterns = [
      { re: /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:jt|juta)\b/i, mult: 1000000 },
      { re: /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:k|rb|ribu)\b/i, mult: 1000 },
      { re: /rp\.?\s*(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)/i, mult: 1 },
      { re: /\b(\d{1,3}(?:\.\d{3})+)\b/, mult: 1 },
      { re: /\b(\d{4,10})\b/, mult: 1 }
    ];

    for (let i = 0; i < patterns.length; i++) {
      const m = text.match(patterns[i].re);
      if (m) {
        const val = parseNumberToken(m[1], patterns[i].mult);
        if (val > 0) {
          const rest = (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length))
            .replace(/\s+/g, ' ')
            .trim();
          return { amount: val, matched: m[0], rest: rest };
        }
      }
    }
    return { amount: 0, matched: '', rest: text };
  }

  function getKnownWalletMatchers() {
    const state = S.getState();
    const matchers = [];
    const seen = new Set();

    // Dompet yang benar-benar ada di state diprioritaskan
    (state.wallets || []).forEach(function (w) {
      const k = w.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        matchers.push({ key: k, wallet: w });
      }
    });

    WALLET_ALIASES.forEach(function (a) {
      if (!seen.has(a.key)) {
        seen.add(a.key);
        matchers.push(a);
      }
    });

    // Urutkan dari yang paling panjang supaya "go pay" cocok lebih dulu daripada kata pendek
    matchers.sort(function (a, b) { return b.key.length - a.key.length; });
    return matchers;
  }

  function extractWallet(text) {
    const matchers = getKnownWalletMatchers();
    for (let i = 0; i < matchers.length; i++) {
      const m = matchers[i];
      const re = new RegExp(`(?:^|\\s|[.,;:(])${escapeRegex(m.key)}(?:$|\\s|[.,;:)])`, 'i');
      const found = text.match(re);
      if (found) {
        // Jangan salah menangkap kata "kas" di "terima kasih" atau "kasus"
        if (m.key === 'kas' && /terima\s+kas|kasus|kasir|kasar/i.test(text)) continue;
        const removeRe = new RegExp(`\\b${escapeRegex(m.key)}\\b`, 'i');
        return {
          wallet: m.wallet,
          matched: m.key,
          rest: text.replace(removeRe, ' ').replace(/\s+/g, ' ').trim()
        };
      }
    }
    return { wallet: null, matched: '', rest: text };
  }

  function extractTransferWallets(text) {
    const matchers = getKnownWalletMatchers();
    const walletTokens = matchers.map(function (m) { return escapeRegex(m.key); }).join('|');

    const patterns = [
      new RegExp(`dari\\s+(${walletTokens})\\s+(?:ke|to|->|→)\\s+(${walletTokens})`, 'i'),
      new RegExp(`(${walletTokens})\\s+(?:ke|to|->|→)\\s+(${walletTokens})`, 'i')
    ];

    function resolveWalletName(tok) {
      const low = String(tok || '').toLowerCase().trim();
      const found = matchers.find(function (m) { return m.key === low; });
      return found ? found.wallet : S.capitalizeWords(tok);
    }

    for (let i = 0; i < patterns.length; i++) {
      const m = text.match(patterns[i]);
      if (m) {
        return {
          fromWallet: resolveWalletName(m[1]),
          toWallet: resolveWalletName(m[2]),
          rest: (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length))
            .replace(/\b(transfer|tf|pindah|pindahkan|geser|saldo|uang|tarik)\b/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim()
        };
      }
    }
    return null;
  }

  function extractCleanLabel(text) {
    const cleaned = String(text || '')
      .replace(/[.,;:!?()[\]{}]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!cleaned) return '';

    const tokens = cleaned.split(' ').filter(Boolean);
    const kept = tokens.filter(function (tok) {
      return !STRIP_COMMAND_WORDS.has(tok.toLowerCase());
    });

    const result = kept.join(' ').trim();
    return S.capitalizeWords(result);
  }

  function detectCategory(label, type) {
    const state = S.getState();
    const lowLabel = String(label || '').toLowerCase().trim();
    if (!lowLabel) return 'Lainnya';

    // 1. Cek kategori kustom buatan pengguna terlebih dahulu
    const customMatch = (state.customCategories || []).find(function (c) {
      if (c.type !== 'semua' && c.type !== type) return false;
      const ck = c.name.toLowerCase();
      return lowLabel === ck || new RegExp(`\\b${escapeRegex(ck)}\\b`, 'i').test(lowLabel);
    });
    if (customMatch) return customMatch.name;

    // 2. Cek kamus kata kunci bawaan sesuai tipe
    const dict = CATEGORY_KEYWORDS[type] || {};
    const catNames = Object.keys(dict);
    for (let i = 0; i < catNames.length; i++) {
      const cat = catNames[i];
      const keywords = dict[cat];
      for (let j = 0; j < keywords.length; j++) {
        const kw = keywords[j];
        if (lowLabel === kw || new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i').test(lowLabel)) {
          return cat;
        }
      }
    }

    // 3. Dinamis: pakai kata pertama / label bersih sebagai kategori baru (contoh: Party, Payment)
    const words = label.split(/\s+/).filter(Boolean);
    if (words.length === 1) return S.capitalizeWords(words[0]);
    if (words.length <= 2) return S.capitalizeWords(words.join(' '));
    // Untuk label panjang seperti "Payment Desain Logo", kelompokkan ke kata depan "Payment"
    return S.capitalizeWords(words[0]);
  }

  function getPersonaTone(textOptions) {
    const mood = S.getAssistantMood();
    const p = mood.persona || 'santai';
    if (textOptions[p]) return textOptions[p];
    return textOptions.santai || '';
  }

  function buildSpendWarningSuffix() {
    const state = S.getState();
    const today = S.todayKey();
    const recap = S.getPeriodSummary('harian', today);
    const limit = Number(state.settings.dailyLimit) || 0;
    if (limit <= 0) return '';

    const pct = Math.round((recap.outTotal / limit) * 100);
    const mood = S.getAssistantMood();

    if (recap.outTotal > limit) {
      return getPersonaTone({
        santai: `\nCatatan kecil: pengeluaran hari ini sudah ${pct}% dari batas harian (${S.formatRupiah(limit)}). Mulai rem dulu ya!`,
        tegas: `\nPeringatan: melewati batas harian ${S.formatRupiah(limit)} (${pct}%). Hentikan pengeluaran non-penting hari ini.`,
        hemat: `\nMode Irit aktif! Pengeluaran hari ini tembus ${pct}% dari batas ${S.formatRupiah(limit)}. Cukup sampai sini dulu ya.`
      });
    }
    if (pct >= 75) {
      return getPersonaTone({
        santai: `\nInfo: sudah terpakai ${pct}% dari batas harianmu. Sisa aman hari ini ${S.formatRupiah(Math.max(0, limit - recap.outTotal))}.`,
        tegas: `\nPerhatian: ${pct}% batas harian terpakai. Sisa kuota ${S.formatRupiah(Math.max(0, limit - recap.outTotal))}.`,
        hemat: `\nHampir mentok batas harian (${pct}%). Sisa jatah ${S.formatRupiah(Math.max(0, limit - recap.outTotal))}.`
      });
    }
    if (mood.id === 'happy') {
      return '';
    }
    return '';
  }

  /* -------------------- HANDLER TRANSAKSI KHUSUS -------------------- */
  function handleTransferCommand(cleaned) {
    const amtInfo = extractAmount(cleaned);
    if (!amtInfo.amount) {
      return {
        reply: 'Mau transfer berapa nominalnya? Contoh: "transfer dana ke cash 50k".'
      };
    }
    const pair = extractTransferWallets(amtInfo.rest);
    if (!pair) {
      return {
        reply: 'Sebutkan dompet asal dan tujuannya ya. Contoh: "transfer dana ke cash 50k".'
      };
    }
    const res = S.addTransfer({
      fromWallet: pair.fromWallet,
      toWallet: pair.toWallet,
      amount: amtInfo.amount,
      date: S.todayKey(),
      note: extractCleanLabel(pair.rest)
    });
    if (!res.ok) {
      return { reply: res.error };
    }
    const bals = S.getWalletBalances();
    return {
      reply: getPersonaTone({
        santai: `Beres! Saldo ${S.formatRupiah(amtInfo.amount)} dipindah dari ${pair.fromWallet} ke ${pair.toWallet}. Tidak dihitung sebagai pemasukan/pengeluaran.\nSaldo ${pair.fromWallet}: ${S.formatRupiah(bals[pair.fromWallet])} · ${pair.toWallet}: ${S.formatRupiah(bals[pair.toWallet])}.`,
        tegas: `Transfer tercatat: ${pair.fromWallet} → ${pair.toWallet} sebesar ${S.formatRupiah(amtInfo.amount)}.\nSaldo terkini: ${pair.fromWallet} ${S.formatRupiah(bals[pair.fromWallet])} | ${pair.toWallet} ${S.formatRupiah(bals[pair.toWallet])}.`,
        hemat: `Pindah dompet rapi! ${S.formatRupiah(amtInfo.amount)} dari ${pair.fromWallet} ke ${pair.toWallet} tanpa mengacaukan rekap pengeluaran.`
      }),
      card: {
        txId: res.tx.id,
        title: `${pair.fromWallet} → ${pair.toWallet}`,
        subtitle: `Transfer · ${S.formatRupiah(amtInfo.amount)}`,
        undoable: true
      }
    };
  }

  function handleEmergencyCommand(cleaned, low) {
    const isWithdraw = /\b(tarik|ambil|pakai|pake|keluar)\b/i.test(low);
    const amtInfo = extractAmount(cleaned);
    const wInfo = extractWallet(amtInfo.rest);
    const wallet = wInfo.wallet || S.getState().defaultWallet;

    if (!amtInfo.amount) {
      const em = S.getEmergencySummary();
      return {
        reply: `Saldo Dana Darurat saat ini ${S.formatRupiah(em.balance)} (Setor ${S.formatRupiah(em.totalIn)}, Terpakai ${S.formatRupiah(em.totalOut)}).\nUntuk setor ketik: "darurat 20k cash".\nUntuk tarik ketik: "tarik darurat 25k cash servis hp".`
      };
    }

    const reasonText = extractCleanLabel(
      wInfo.rest
        .replace(/\b(darurat|dana|emergency|tarik|ambil|setor|isi)\b/gi, ' ')
    );

    if (isWithdraw && !reasonText) {
      return {
        reply: 'Untuk menarik Dana Darurat wajib sertakan alasannya supaya transparan.\nContoh: "tarik darurat 25k cash servis hp".'
      };
    }

    const res = S.addEmergencyEntry({
      type: isWithdraw ? 'out' : 'in',
      amount: amtInfo.amount,
      wallet: wallet,
      date: S.todayKey(),
      reason: reasonText || 'Setoran dana darurat'
    });
    if (!res.ok) {
      return { reply: res.error };
    }

    const em = S.getEmergencySummary();
    return {
      reply: isWithdraw
        ? `Dana Darurat ditarik ${S.formatRupiah(amtInfo.amount)} ke ${wallet}.\nAlasan tercatat: "${res.log.reason}".\nSisa Dana Darurat: ${S.formatRupiah(em.balance)}.`
        : getPersonaTone({
            santai: `Mantap! ${S.formatRupiah(amtInfo.amount)} diamankan ke Dana Darurat dari ${wallet}.\nTotal Dana Darurat sekarang ${S.formatRupiah(em.balance)}.`,
            tegas: `Setoran Dana Darurat masuk: ${S.formatRupiah(amtInfo.amount)} (${wallet}). Total terkunci: ${S.formatRupiah(em.balance)}.`,
            hemat: `Bagus sekali! Menyisihkan ${S.formatRupiah(amtInfo.amount)} ke Dana Darurat bikin keuangan lebih tenang. Total: ${S.formatRupiah(em.balance)}.`
          }),
      card: {
        txId: res.tx.id,
        title: isWithdraw ? `Tarik Darurat: ${res.log.reason}` : 'Setor Dana Darurat',
        subtitle: `Dana Darurat · ${wallet} · ${S.formatRupiah(amtInfo.amount)}`,
        undoable: true
      }
    };
  }

  function handleTargetCommand(cleaned, low) {
    const state = S.getState();
    const amtInfo = extractAmount(cleaned);
    const wInfo = extractWallet(amtInfo.rest);
    const isCreate = /\b(baru|bikin|buat|set|harga)\b/i.test(low);

    if (!amtInfo.amount) {
      return handleTargetQuery();
    }

    const namePart = extractCleanLabel(
      wInfo.rest.replace(/\b(target|barang|nabung|tabung|isi|setor|baru|bikin|buat|set|harga|wishlist)\b/gi, ' ')
    );

    if (isCreate && namePart) {
      const res = S.addTarget({
        name: namePart,
        price: amtInfo.amount,
        startDate: S.todayKey()
      });
      if (!res.ok) return { reply: res.error };
      return {
        reply: `Target baru "${res.target.name}" senilai ${S.formatRupiah(res.target.price)} sudah dibuat!\nKalau mau nabung ke target ini tinggal ketik: "target ${res.target.name.toLowerCase()} 25k cash".`
      };
    }

    if (!state.targets.length) {
      if (namePart) {
        const res = S.addTarget({
          name: namePart,
          price: amtInfo.amount,
          startDate: S.todayKey()
        });
        if (!res.ok) return { reply: res.error };
        return {
          reply: `Belum ada target aktif sebelumnya, jadi "${res.target.name}" (${S.formatRupiah(res.target.price)}) langsung saya daftarkan sebagai Target Barang baru.`
        };
      }
      return { reply: 'Belum ada target barang aktif. Buat dulu dengan: "target baru headset 350k".' };
    }

    // Cari target aktif yang cocok dengan nama
    let matched = null;
    if (namePart) {
      const lowName = namePart.toLowerCase();
      matched = state.targets.find(function (t) {
        const tn = t.name.toLowerCase();
        return tn === lowName || tn.includes(lowName) || lowName.includes(tn);
      });
    }
    if (!matched && state.targets.length === 1) {
      matched = state.targets[0];
    }
    if (!matched) {
      const names = state.targets.map(function (t) { return `• ${t.name}`; }).join('\n');
      return {
        reply: `Target mana yang mau diisi? Target aktifmu saat ini:\n${names}\nContoh: "target ${state.targets[0].name.toLowerCase()} ${Math.round(amtInfo.amount / 1000)}k cash".`
      };
    }

    const wallet = wInfo.wallet || state.defaultWallet;
    const res = S.depositTarget(matched.id, amtInfo.amount, wallet, S.todayKey());
    if (!res.ok) return { reply: res.error };

    if (res.completed) {
      return {
        reply: `Selamat! Target "${res.target.name}" (${S.formatRupiah(res.target.price)}) resmi tercapai hari ini dalam ${S.formatDurationDays(res.target.durationDays)}!\nBarang sudah dipindahkan ke Riwayat Target Selesai di tab Brankas.`,
        card: {
          txId: res.tx.id,
          title: `Target Tercapai: ${res.target.name}`,
          subtitle: `${wallet} · ${S.formatRupiah(amtInfo.amount)}`,
          undoable: true
        }
      };
    }

    const sisa = Math.max(0, res.target.price - res.target.saved);
    const pct = Math.min(100, Math.round((res.target.saved / res.target.price) * 100));
    return {
      reply: `Mantap! Tabungan "${res.target.name}" bertambah ${S.formatRupiah(amtInfo.amount)} dari ${wallet}.\nProgres: ${pct}% (${S.formatRupiah(res.target.saved)} / ${S.formatRupiah(res.target.price)}), kurang ${S.formatRupiah(sisa)} lagi.`,
      card: {
        txId: res.tx.id,
        title: `Target: ${res.target.name}`,
        subtitle: `${wallet} · ${S.formatRupiah(amtInfo.amount)}`,
        undoable: true
      }
    };
  }

  function handleDebtCommand(cleaned, low) {
    const isPiutang = /\b(piutang|pinjemin|pinjamin|minjemin|dihutangi)\b/i.test(low);
    const debtType = isPiutang ? 'piutang' : 'hutang';
    const amtInfo = extractAmount(cleaned);
    const wInfo = extractWallet(amtInfo.rest);

    if (!amtInfo.amount) {
      return handleDebtQuery();
    }

    const cleanedRemainder = extractCleanLabel(
      wInfo.rest.replace(/\b(hutang|utang|piutang|pinjam|pinjem|pinjemin|pinjamin|minjemin|dihutangi|ke|sama|orang|catatan)\b/gi, ' ')
    );

    if (!cleanedRemainder) {
      return {
        reply: `Sebutkan nama orangnya ya. Contoh: "${debtType} budi 25k cash makan".`
      };
    }

    const words = cleanedRemainder.split(' ');
    const person = S.capitalizeWords(words[0]);
    const note = words.slice(1).join(' ');
    const wallet = wInfo.wallet || S.getState().defaultWallet;

    const res = S.addDebt({
      type: debtType,
      person: person,
      amount: amtInfo.amount,
      wallet: wallet,
      date: S.todayKey(),
      note: note
    });
    if (!res.ok) return { reply: res.error };

    return {
      reply: debtType === 'hutang'
        ? `Dicatat! Hutang ke ${person} sebesar ${S.formatRupiah(amtInfo.amount)} masuk ke ${wallet}${note ? ` (${note})` : ''}.\nKalau sudah lunas, tinggal ketuk "Lunasi" di tab Brankas → Hutang & Piutang.`
        : `Dicatat! Piutang dari ${person} sebesar ${S.formatRupiah(amtInfo.amount)} keluar dari ${wallet}${note ? ` (${note})` : ''}.\nNanti saat dibayar, tandai lunas di tab Brankas.`,
      card: {
        txId: res.tx.id,
        title: `${debtType === 'hutang' ? 'Hutang' : 'Piutang'}: ${person}`,
        subtitle: `${wallet} · ${S.formatRupiah(amtInfo.amount)}`,
        undoable: true
      }
    };
  }

  function handleAddCategoryCommand(cleaned) {
    const isIn = /\b(masuk|pemasukan|income)\b/i.test(cleaned);
    const isOut = /\b(keluar|pengeluaran|expense)\b/i.test(cleaned);
    const catType = isIn && !isOut ? 'masuk' : isOut && !isIn ? 'keluar' : 'semua';

    const name = extractCleanLabel(
      cleaned.replace(/\b(kategori|category|buat|bikin|tambah|tambahkan|baru|masuk|pemasukan|keluar|pengeluaran|income|expense|tipe)\b/gi, ' ')
    );

    if (!name) {
      return { reply: 'Sebutkan nama kategorinya. Contoh: "tambah kategori party" atau "kategori baru payment masuk".' };
    }
    const res = S.addCustomCategory(name, catType);
    if (!res.ok) return { reply: res.error };
    return {
      reply: `Siap! Kategori "${res.name}" (${catType === 'semua' ? 'masuk & keluar' : catType}) sudah ditambahkan. Sekarang bisa langsung dipakai di chat maupun tab Buku.`
    };
  }

  /* -------------------- HANDLER PERTANYAAN & OBROLAN (#1, #12) -------------------- */
  function handleBalanceQuery(low) {
    const bals = S.getWalletBalances();
    const total = S.getTotalActiveBalance();
    const em = S.getEmergencySummary();
    const wInfo = extractWallet(low);

    if (wInfo.wallet && bals[wInfo.wallet] !== undefined) {
      return {
        reply: `Saldo dompet ${wInfo.wallet} saat ini ${S.formatRupiah(bals[wInfo.wallet])}.\n(Total semua dompet aktif: ${S.formatRupiah(total)} · Dana Darurat: ${S.formatRupiah(em.balance)})`
      };
    }

    const lines = Object.keys(bals)
      .filter(function (w) { return bals[w] !== 0 || w === 'Cash' || w === 'DANA' || w === 'GoPay'; })
      .map(function (w) { return `• ${w}: ${S.formatRupiah(bals[w])}`; });

    return {
      reply: `Saldo aktifmu sekarang ${S.formatRupiah(total)}.\n${lines.join('\n')}\n• Dana Darurat terkunci: ${S.formatRupiah(em.balance)}`
    };
  }

  function handleRecapQuery(low) {
    const today = S.todayKey();
    if (/\btahun\b/i.test(low)) {
      const y = S.getYearFromKey(today);
      const yr = S.getYearlySummary(y);
      const topOut = yr.topOutCat ? `${yr.topOutCat.name} (${S.formatRupiah(yr.topOutCat.amount)})` : '—';
      const worst = yr.worstMonth ? `${yr.worstMonth.name} (${S.formatRupiah(yr.worstMonth.amount)})` : '—';
      const best = yr.bestMonth ? `${yr.bestMonth.name} (${S.formatRupiah(yr.bestMonth.amount, true)})` : '—';
      return {
        reply: `Rekap tahun ${y}:\n• Total masuk: ${S.formatRupiah(yr.totalIn)}\n• Total keluar: ${S.formatRupiah(yr.totalOut)}\n• Selisih: ${S.formatRupiah(yr.net, true)}\n• Kategori paling boros: ${topOut}\n• Bulan paling boros: ${worst}\n• Bulan paling untung: ${best}`
      };
    }

    if (/\bbulan\b/i.test(low)) {
      const mk = S.getMonthKey(today);
      const r = S.getPeriodSummary('bulanan', mk);
      const latte = S.getLatteFactor(r.transactions);
      return {
        reply: `Rekap ${S.formatMonthId(mk)}:\n• Masuk: ${S.formatRupiah(r.inTotal)}\n• Keluar: ${S.formatRupiah(r.outTotal)}\n• Selisih: ${S.formatRupiah(r.net, true)}\n• Pengeluaran kecil (≤${S.formatRupiah(latte.threshold)}): ${S.formatRupiah(latte.total)} (${latte.count}x).\nCek diagram bulat & heatmap lengkapnya di tab Rekap → Bulanan.`
      };
    }

    if (/\bminggu\b/i.test(low)) {
      const wk = S.getWeekStartKey(today);
      const r = S.getPeriodSummary('mingguan', wk);
      return {
        reply: `Rekap minggu ini (${S.formatWeekLabel(wk)}):\n• Masuk: ${S.formatRupiah(r.inTotal)}\n• Keluar: ${S.formatRupiah(r.outTotal)}\n• Selisih: ${S.formatRupiah(r.net, true)}\n• Total transaksi: ${r.txCount} catatan.`
      };
    }

    // Default: ringkasan hari ini + mood + saran
    const r = S.getPeriodSummary('harian', today);
    const streaks = S.getStreaks();
    const limit = Number(S.getState().settings.dailyLimit) || 50000;
    let tip = '';
    if (r.outTotal === 0 && r.inTotal === 0) {
      tip = 'Belum ada catatan transaksi hari ini. Yuk mulai catat begitu ada uang masuk atau keluar.';
    } else if (r.outTotal > limit) {
      tip = getPersonaTone({
        santai: `Hari ini agak kenceng nih (lewat batas ${S.formatRupiah(limit)}). Besok coba rem di jajan kecil ya.`,
        tegas: `Pengeluaran hari ini melewati batas ${S.formatRupiah(limit)}. Kurangi belanja non-primer besok.`,
        hemat: `Melebihi batas ${S.formatRupiah(limit)}. Saatnya aktifkan mode irit penuh sampai akhir hari!`
      });
    } else if (r.inTotal >= r.outTotal) {
      tip = `Arus kas hari ini sehat! Sisa jatah aman hari ini ${S.formatRupiah(Math.max(0, limit - r.outTotal))}.`;
    } else {
      tip = `Keluar lebih besar dari masuk hari ini, tapi masih terkendali (${S.formatRupiah(Math.max(0, limit - r.outTotal))} tersisa dari batas harian).`;
    }

    return {
      reply: `Kondisi hari ini (${S.formatShortDateId(today)}):\n• Masuk: ${S.formatRupiah(r.inTotal)}\n• Keluar: ${S.formatRupiah(r.outTotal)}\n• Saldo aktif: ${S.formatRupiah(S.getTotalActiveBalance())}\n• Streak hemat: ${streaks.expenseStreak} hari | Streak pemasukan: ${streaks.incomeStreak} hari\n\n${tip}`
    };
  }

  function handleTargetQuery() {
    const state = S.getState();
    const active = state.targets || [];
    const done = state.completedTargets || [];
    if (!active.length && !done.length) {
      return {
        reply: 'Belum ada target barang tersimpan.\nBuat lewat chat dengan: "target baru headset 350k", atau tekan tombol "+ Target Baru" di tab Brankas.'
      };
    }

    const lines = [];
    if (active.length) {
      lines.push('Target aktif:');
      active.slice(0, 5).forEach(function (t) {
        const pct = Math.min(100, Math.round((t.saved / t.price) * 100));
        lines.push(`• ${t.name}: ${pct}% (${S.formatRupiah(t.saved)} / ${S.formatRupiah(t.price)})`);
      });
    }
    if (done.length) {
      const fastest = S.getCompletedTargetsSorted('tercepat')[0];
      lines.push(`\nTarget selesai: ${done.length} barang.`);
      if (fastest) {
        lines.push(`Tercepat: ${fastest.name} (${S.formatDurationDays(fastest.durationDays)}).`);
      }
    }
    return { reply: lines.join('\n') };
  }

  function handleDebtQuery() {
    const state = S.getState();
    const sum = S.getDebtSummary();
    const activeCount = (state.debts || []).filter(function (d) { return d.status !== 'lunas'; }).length;
    if (!activeCount) {
      return { reply: 'Bersih! Tidak ada hutang atau piutang aktif saat ini.' };
    }
    return {
      reply: `Ringkasan Hutang & Piutang (${activeCount} aktif):\n• Hutangmu: ${S.formatRupiah(sum.hutang)}\n• Piutang (dihutangi teman): ${S.formatRupiah(sum.piutang)}\n\nKetuk tab Brankas → Hutang & Piutang untuk menandai lunas.`
    };
  }

  function handleLatteQuery() {
    const wk = S.getWeekStartKey(S.todayKey());
    const r = S.getPeriodSummary('mingguan', wk);
    const latte = S.getLatteFactor(r.transactions);
    if (!latte.count) {
      return {
        reply: `Aman! Minggu ini belum ada pengeluaran kecil (≤${S.formatRupiah(latte.threshold)}) yang terdeteksi bocor.`
      };
    }
    const top = latte.groups.slice(0, 3)
      .map(function (g) { return `• ${g.name} (${g.count}x): ${S.formatRupiah(g.total)}`; })
      .join('\n');
    return {
      reply: `Deteksi pengeluaran kecil minggu ini (≤${S.formatRupiah(latte.threshold)}):\nTotal ${S.formatRupiah(latte.total)} dari ${latte.count} transaksi.\n${top}`
    };
  }

  function handleAffordQuery(cleaned) {
    const amtInfo = extractAmount(cleaned);
    if (!amtInfo.amount) {
      return { reply: 'Mau cek barang harga berapa? Contoh: "aman gak beli sepatu 150k?"' };
    }
    const total = S.getTotalActiveBalance();
    const remain = total - amtInfo.amount;
    const item = extractCleanLabel(
      amtInfo.rest.replace(/\b(aman|gak|ga|enggak|tidak|bisa|cukup|boleh|mampu|beli|kalau|kalo|harga)\b/gi, ' ')
    ) || 'barang ini';
    const limit = Number(S.getState().settings.dailyLimit) || 50000;

    if (remain < 0) {
      return {
        reply: `Belum aman buat beli ${item} (${S.formatRupiah(amtInfo.amount)}). Saldo aktifmu cuma ${S.formatRupiah(total)}, masih kurang ${S.formatRupiah(Math.abs(remain))}.`
      };
    }
    if (remain < limit) {
      return {
        reply: `Secara saldo cukup, tapi agak mepet. Setelah beli ${item} (${S.formatRupiah(amtInfo.amount)}), saldo aktif tinggal ${S.formatRupiah(remain)} (di bawah batas harian ${S.formatRupiah(limit)}).`
      };
    }
    return {
      reply: `Masih aman! Setelah beli ${item} (${S.formatRupiah(amtInfo.amount)}), saldo aktifmu masih tersisa ${S.formatRupiah(remain)}. Pastikan memang butuh ya, bukan impulsif.`
    };
  }

  function handleWhatIfTarget(cleaned) {
    const amtInfo = extractAmount(cleaned);
    const active = S.getState().targets || [];
    if (!amtInfo.amount || !active.length) {
      return { reply: 'Contoh simulasi: "kalau nabung 10k sehari kapan target tercapai?" (pastikan ada target aktif di Brankas).' };
    }
    const target = active[0];
    const sisa = Math.max(0, target.price - target.saved);
    const days = Math.ceil(sisa / amtInfo.amount);
    const estDate = S.shiftDate(S.todayKey(), days);
    return {
      reply: `Simulasi target "${target.name}" (kurang ${S.formatRupiah(sisa)}):\nJika nabung ${S.formatRupiah(amtInfo.amount)}/hari, perkiraan tercapai dalam ${days} hari (sekitar ${S.formatDateId(estDate)}).`
    };
  }

  function handleGreeting() {
    const mood = S.getAssistantMood();
    const streaks = S.getStreaks();
    const hour = new Date().getHours();
    const greet = hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 19 ? 'Selamat sore' : 'Selamat malam';

    const byMood = {
      happy: `${greet}! Kondisi keuanganmu lagi cakep hari ini (streak hemat ${streaks.expenseStreak} hari). Mau catat transaksi apa atau cek laporan?`,
      stable: `${greet}! Dompetmu lagi di mode stabil. Tinggal ketik transaksi langsung, tanya saldo, atau minta rekap mingguan/bulanan.`,
      warn: `${greet}! Sedikit pengingat: hari ini sudah masuk mode waspada karena pengeluaran mendekati batas. Ada yang mau dicatat?`,
      alert: `${greet}! Saldo atau batas harianmu lagi tipis nih (mode irit aktif). Yuk jaga pengeluaran dan catat tiap arus uang!`
    };
    return { reply: byMood[mood.id] || byMood.stable };
  }

  function handleHelp() {
    return {
      reply:
        'Daftar perintah & obrolan yang saya pahami:\n' +
        '• Pemasukan: "pemasukan cash uang saku 15k"\n' +
        '• Pengeluaran: "kopi 18k gopay" / "party 45k cash"\n' +
        '• Transfer: "transfer dana ke cash 50k"\n' +
        '• Dana Darurat: "darurat 20k cash" / "tarik darurat 25k cash servis hp"\n' +
        '• Target Barang: "target baru headset 350k" / "target headset 50k cash"\n' +
        '• Hutang/Piutang: "hutang budi 25k cash" / "piutang razan 30k"\n' +
        '• Kategori baru: "tambah kategori payment masuk"\n' +
        '• Tanya-tanya: "saldo", "rekap bulan ini", "jajan kecil", "streak", "aman gak beli sepatu 150k?", "kalau nabung 10k kapan tercapai?"'
    };
  }

  /* -------------------- ROUTER UTAMA PESAN CHAT -------------------- */
  function processMessage(rawText) {
    const cleaned = cleanRawInput(rawText);
    if (!cleaned) {
      return { reply: 'Ketik pesan dulu ya, contoh: "makan 15k cash" atau "saldo".' };
    }
    const low = cleaned.toLowerCase();

    // 1. Tambah kategori eksplisit
    if (/\b(tambah|bikin|buat)\s+kategori\b/i.test(low) || /\bkategori\s+baru\b/i.test(low)) {
      return handleAddCategoryCommand(cleaned);
    }

    // 2. Simulasi "kalau nabung ... kapan target ..."
    if (/\b(kalau|kalo|jika)\b/i.test(low) && /\b(nabung|tabung|sisih)\b/i.test(low)) {
      return handleWhatIfTarget(cleaned);
    }

    // 3. Kalkulator "aman gak beli ..."
    if (/\b(aman gak|aman ga|bisa beli|cukup gak|cukup ga|mampu beli|boleh beli)\b/i.test(low)) {
      return handleAffordQuery(cleaned);
    }

    // 4. Transfer antar dompet
    if (/\b(transfer|tf|pindah saldo|pindahkan|geser saldo)\b/i.test(low) || extractTransferWallets(cleaned)) {
      if (/\b(transfer|tf|pindah|geser)\b/i.test(low) || extractAmount(cleaned).amount > 0) {
        return handleTransferCommand(cleaned);
      }
    }

    // 5. Dana Darurat
    if (/\b(darurat|emergency)\b/i.test(low)) {
      return handleEmergencyCommand(cleaned, low);
    }

    // 6. Target Barang
    if (/\b(target|wishlist)\b/i.test(low)) {
      return handleTargetCommand(cleaned, low);
    }

    // 7. Hutang & Piutang
    if (/\b(hutang|utang|piutang|pinjemin|pinjamin|minjemin|dihutangi)\b/i.test(low)) {
      return handleDebtCommand(cleaned, low);
    }

    // 8. Cek apakah ada nominal — jika ada, proses sebagai Pemasukan / Pengeluaran bersih!
    const amtInfo = extractAmount(cleaned);
    if (amtInfo.amount > 0) {
      const state = S.getState();
      const wInfo = extractWallet(amtInfo.rest);
      const wallet = wInfo.wallet || state.defaultWallet || 'Cash';

      const explicitIn = hasWord(low, ['pemasukan', 'masuk', 'pendapatan', 'dapet', 'dapat', 'terima', 'dikasih', 'diberi']);
      const explicitOut = hasWord(low, ['pengeluaran', 'keluar', 'beli', 'bayar', 'jajan', 'habis', 'belanja', 'patungan']);

      let type = 'keluar';
      if (explicitIn && !explicitOut) type = 'masuk';
      else if (explicitOut && !explicitIn) type = 'keluar';
      else if (hasWord(low, INCOME_TRIGGERS) && !hasWord(low, EXPENSE_TRIGGERS)) type = 'masuk';
      else type = 'keluar';

      let label = extractCleanLabel(wInfo.rest);
      if (!label) {
        label = type === 'masuk' ? 'Pemasukan' : 'Pengeluaran';
      }

      const category = detectCategory(label, type);
      const isNewCustom = !S.isDefaultCategory(category) &&
        !(state.customCategories || []).some(function (c) { return c.name.toLowerCase() === category.toLowerCase(); });

      const tx = S.addTransaction({
        type: type,
        label: label,
        category: category,
        amount: amtInfo.amount,
        wallet: wallet,
        date: S.todayKey(),
        note: ''
      });

      const totalBalance = S.getTotalActiveBalance();
      const catTag = tx.label.toLowerCase() === tx.category.toLowerCase()
        ? tx.category
        : `${tx.label} (${tx.category})`;
      const newCatNote = isNewCustom ? ` Kategori baru "${tx.category}" ikut tersimpan.` : '';

      if (type === 'masuk') {
        const streaks = S.getStreaks();
        return {
          reply: getPersonaTone({
            santai: pick([
              `Sip! ${catTag} sebesar ${S.formatRupiah(tx.amount)} sudah masuk ke ${wallet}. Saldo aktif sekarang ${S.formatRupiah(totalBalance)}.${newCatNote}`,
              `Cakep! +${S.formatRupiah(tx.amount)} (${catTag}) tercatat di ${wallet}. Streak pemasukan: ${streaks.incomeStreak} hari.${newCatNote}`
            ]),
            tegas: `Pemasukan dicatat: ${catTag} +${S.formatRupiah(tx.amount)} → ${wallet}. Saldo aktif: ${S.formatRupiah(totalBalance)}.${newCatNote}`,
            hemat: `Mantap, uang masuk ${S.formatRupiah(tx.amount)} (${catTag}) ke ${wallet}! Sebaiknya sisihkan sebagian ke Dana Darurat atau Target Barang.${newCatNote}`
          }),
          card: {
            txId: tx.id,
            title: tx.label,
            subtitle: `${tx.category} · ${wallet} · ${S.formatRupiah(tx.amount, true)}`,
            undoable: true
          }
        };
      }

      // Pengeluaran
      const warnSuffix = buildSpendWarningSuffix();
      const latteNote = tx.amount <= (state.settings.latteLimit || 15000)
        ? ' (Masuk pantauan pengeluaran kecil.)'
        : '';

      return {
        reply: getPersonaTone({
          santai: pick([
            `Noted, ${catTag} ${S.formatRupiah(tx.amount)} dari ${wallet}. Sisa saldo aktif ${S.formatRupiah(totalBalance)}.${newCatNote}${warnSuffix}`,
            `Oke, tercatat ${tx.label} −${S.formatRupiah(tx.amount)} lewat ${wallet}. Saldo aktif sekarang ${S.formatRupiah(totalBalance)}.${newCatNote}${warnSuffix}`
          ]),
          tegas: `Pengeluaran dicatat: ${catTag} −${S.formatRupiah(tx.amount)} (${wallet}). Saldo tersisa: ${S.formatRupiah(totalBalance)}.${newCatNote}${warnSuffix}`,
          hemat: `Tercatat ${tx.label} −${S.formatRupiah(tx.amount)} dari ${wallet}${latteNote}. Sisa saldo aktif: ${S.formatRupiah(totalBalance)}.${newCatNote}${warnSuffix}`
        }),
        card: {
          txId: tx.id,
          title: tx.label,
          subtitle: `${tx.category} · ${wallet} · −${S.formatRupiah(tx.amount)}`,
          undoable: true
        }
      };
    }

    // 9. Pertanyaan & obrolan bebas (tanpa nominal)
    if (/\b(bantuan|help|cara|panduan|contoh|command|perintah|bisa apa)\b/i.test(low)) {
      return handleHelp();
    }
    if (/\b(halo|hai|hi|hello|pagi|siang|sore|malam|assalamualaikum|permisi|tes|test|woy|oy)\b/i.test(low) || low === 'p') {
      return handleGreeting();
    }
    if (/\b(makasih|terima kasih|thanks|thank you|sip|mantap|keren|oke|ok|siap)\b/i.test(low)) {
      return { reply: 'Sama-sama! Kalau ada transaksi baru atau mau tanya kondisi dompet, tinggal ketik lagi ya.' };
    }
    if (/\b(streak|konsisten)\b/i.test(low)) {
      const st = S.getStreaks();
      return {
        reply: `Streak kamu saat ini:\n• Streak pemasukan: ${st.incomeStreak} hari berturut-turut\n• Streak hemat (≤ batas harian): ${st.expenseStreak} hari\n• Hari tanpa pengeluaran bulan ini: ${st.noSpendDaysMonth} hari`
      };
    }
    if (/\b(latte|bocor|jajan kecil|receh|pengeluaran kecil)\b/i.test(low)) {
      return handleLatteQuery();
    }
    if (/\b(rekap|laporan|ringkasan|evaluasi|gimana|bagaimana|kondisi|boros|hemat)\b/i.test(low)) {
      return handleRecapQuery(low);
    }
    if (/\b(saldo|sisa|duit|uangku|dompet)\b/i.test(low)) {
      return handleBalanceQuery(low);
    }
    if (/\b(target|barang)\b/i.test(low)) {
      return handleTargetQuery();
    }
    if (/\b(hutang|utang|piutang)\b/i.test(low)) {
      return handleDebtQuery();
    }
    if (/\b(darurat)\b/i.test(low)) {
      return handleEmergencyCommand(cleaned, low);
    }

    // Fallback komunikatif
    return {
      reply:
        'Aku masih belum nangkep maksudnya nih. Kalau mau catat transaksi, sertakan nominalnya (contoh: "pemasukan cash uang saku 15k" atau "kopi 18k gopay").\n' +
        'Kalau mau ngobrol soal keuangan, coba ketik "gimana keuanganku hari ini?", "saldo", "rekap bulan ini", atau "bantuan".'
    };
  }

  function getQuickChips() {
    const state = S.getState();
    const base = [
      'saldo',
      'gimana hari ini?',
      'makan 15k cash',
      'kopi 18k gopay',
      'pemasukan cash uang saku 25k',
      'jajan kecil'
    ];
    // Sisipkan 1–2 kategori kustom terbaru agar cepat dipakai
    const customs = (state.customCategories || []).slice(-2);
    customs.forEach(function (c) {
      base.splice(2, 0, `${c.name.toLowerCase()} 20k ${state.defaultWallet.toLowerCase()}`);
    });
    return base.slice(0, 7);
  }

  global.KasParser = {
    processMessage: processMessage,
    getQuickChips: getQuickChips,
    extractAmount: extractAmount,
    extractCleanLabel: extractCleanLabel,
    detectCategory: detectCategory
  };
})(window);
