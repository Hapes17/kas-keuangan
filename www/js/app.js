/* ==========================================================================
   KAS v2 — www/js/app.js
   Controller UI lengkap: 4 tab, modal CRUD/undo, diagram bulat SVG,
   sparkline 30 hari, heatmap kalender warna, latte factor, streak,
   mood/persona asisten, riwayat target, arsip tahunan, & export PNG offline.
   ========================================================================== */
(function (global) {
  'use strict';

  const S = global.KasState;
  const P = global.KasParser;

  if (!S || !P) {
    console.error('state.js dan parser.js harus dimuat sebelum app.js');
    return;
  }

  /* -------------------- STATE UI SEMENTARA -------------------- */
  const today = S.todayKey();
  const ui = {
    view: 'buku',
    brankasTab: 'darurat',
    rekapTab: 'harian',

    // Buku
    bukuDate: today,
    bukuAllDates: false,
    bukuWallet: 'semua',
    bukuType: 'semua',
    bukuCategory: 'semua',
    bukuSearch: '',

    // Brankas
    targetSort: 'terbaru',
    debtFilter: 'semua',

    // Rekap
    rekapHarianDate: today,
    rekapMingguanStart: S.getWeekStartKey(today),
    rekapBulananKey: S.getMonthKey(today),
    rekapYear: S.getYearFromKey(today),
    chartMode: {
      harian: 'keluar',
      mingguan: 'keluar',
      bulanan: 'keluar'
    },
    heatmapSelectedDate: today,

    // Export PNG
    exportPngDataUrl: '',
    exportPngFilename: 'rekap-kas.png',
    exportPngBlob: null
  };

  let toastTimer = null;

  /* -------------------- HELPER DOM & KEAMANAN -------------------- */
  function $(id) {
    return document.getElementById(id);
  }

  function esc(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, withUndo) {
    const toast = $('undo-toast');
    const msgEl = $('undo-toast-msg');
    const undoBtn = $('btn-undo-action');
    if (!toast || !msgEl || !undoBtn) return;

    msgEl.textContent = message;
    undoBtn.hidden = !(withUndo && S.canUndo());
    toast.hidden = false;

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, withUndo ? 5500 : 3200);
  }

  function openModal(id) {
    const modal = $(id);
    if (modal) modal.hidden = false;
  }

  function closeModal(id) {
    const modal = $(id);
    if (modal) modal.hidden = true;
  }

  function fillWalletSelect(selectEl, selected) {
    if (!selectEl) return;
    const wallets = S.getState().wallets || [];
    selectEl.innerHTML = wallets.map(function (w) {
      const sel = w === selected ? ' selected' : '';
      return `<option value="${esc(w)}"${sel}>${esc(w)}</option>`;
    }).join('');
  }

  function fillCategorySelect(selectEl, type, selected, includeAll) {
    if (!selectEl) return;
    const cats = S.getAllCategories(type);
    const list = includeAll ? ['semua'].concat(cats) : cats.slice();
    if (selected && selected !== 'semua' && !list.some(function (c) { return c.toLowerCase() === selected.toLowerCase(); })) {
      list.push(S.capitalizeWords(selected));
    }
    selectEl.innerHTML = list.map(function (c) {
      if (c === 'semua') {
        return `<option value="semua"${selected === 'semua' ? ' selected' : ''}>Semua Kategori</option>`;
      }
      const isSel = selected && c.toLowerCase() === selected.toLowerCase();
      return `<option value="${esc(c)}"${isSel ? ' selected' : ''}>${esc(c)}</option>`;
    }).join('');
  }

  function getDateDisplayLabel(dateKey) {
    const t = S.todayKey();
    if (dateKey === t) return 'Hari ini';
    if (dateKey === S.shiftDate(t, -1)) return 'Kemarin';
    if (dateKey === S.shiftDate(t, 1)) return 'Besok';
    return S.formatShortDateId(dateKey);
  }

  function applyPrivacyUI() {
    const isPrivate = Boolean(S.getState().settings.privacy);
    const shell = document.querySelector('.app-shell');
    if (shell) shell.classList.toggle('privacy-mode', isPrivate);
    const eyeOpen = $('icon-eye-open');
    const eyeClosed = $('icon-eye-closed');
    if (eyeOpen) eyeOpen.hidden = isPrivate;
    if (eyeClosed) eyeClosed.hidden = !isPrivate;
  }

  function downloadFile(filename, content, mimeType) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }

  /* -------------------- NAVIGASI UTAMA & SUBTAB -------------------- */
  function switchView(viewName) {
    ui.view = viewName;
    document.querySelectorAll('.view').forEach(function (el) {
      const active = el.id === `view-${viewName}`;
      el.classList.toggle('is-active', active);
      el.hidden = !active;
    });
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.view === viewName);
    });
    const main = document.querySelector('.app-main');
    if (main) main.classList.toggle('is-chat-mode', viewName === 'asisten');

    renderCurrentView();
    if (viewName === 'asisten') {
      scrollChatToBottom();
    }
  }

  function switchBrankasTab(tabName) {
    ui.brankasTab = tabName;
    document.querySelectorAll('[data-brankas]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.brankas === tabName);
    });
    ['darurat', 'target', 'hutang'].forEach(function (name) {
      const panel = $(`brankas-${name}`);
      if (panel) panel.hidden = name !== tabName;
    });
    renderBrankas();
  }

  function switchRekapTab(tabName) {
    ui.rekapTab = tabName;
    document.querySelectorAll('[data-rekap]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.rekap === tabName);
    });
    ['harian', 'mingguan', 'bulanan', 'tahunan', 'jadwal'].forEach(function (name) {
      const panel = $(`rekap-${name}`);
      if (panel) panel.hidden = name !== tabName;
    });
    renderRekap();
  }

  function renderCurrentView() {
    applyPrivacyUI();
    if (ui.view === 'buku') renderBuku();
    else if (ui.view === 'asisten') renderAsisten();
    else if (ui.view === 'brankas') renderBrankas();
    else if (ui.view === 'rekap') renderRekap();
  }

  /* -------------------- TAB 1: BUKU -------------------- */
  function renderSparkline() {
    const svg = $('saldo-sparkline');
    const deltaEl = $('sparkline-delta');
    if (!svg || !deltaEl) return;

    const hist = S.getBalanceHistory30Days();
    const pts = hist.points || [];
    const w = 320;
    const h = 56;
    const padX = 4;
    const padY = 8;

    deltaEl.classList.remove('is-up', 'is-down');
    if (hist.trend === 'up') {
      deltaEl.textContent = `${S.formatRupiah(hist.delta, true)} (30 hr)`;
      deltaEl.classList.add('is-up');
    } else if (hist.trend === 'down') {
      deltaEl.textContent = `${S.formatRupiah(hist.delta, true)} (30 hr)`;
      deltaEl.classList.add('is-down');
    } else {
      deltaEl.textContent = 'Stabil (30 hr)';
    }

    if (!pts.length) {
      svg.innerHTML = '';
      return;
    }

    const min = hist.min;
    const max = hist.max;
    const range = max - min;
    const lineColor = hist.trend === 'down' ? '#f26d78' : hist.trend === 'up' ? '#38d399' : '#cfa863';
    const coords = pts.map(function (p, i) {
      const x = padX + (i / Math.max(1, pts.length - 1)) * (w - padX * 2);
      const y = range === 0
        ? h / 2
        : h - padY - ((p.balance - min) / range) * (h - padY * 2);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
    });

    const lineD = coords.map(function (c, i) {
      return `${i === 0 ? 'M' : 'L'}${c.x} ${c.y}`;
    }).join(' ');
    const areaD = `${lineD} L${coords[coords.length - 1].x} ${h} L${coords[0].x} ${h} Z`;
    const last = coords[coords.length - 1];

    svg.innerHTML =
      `<defs>
        <linearGradient id="kasSparkGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${lineColor}" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="${lineColor}" stop-opacity="0.02"/>
        </linearGradient>
      </defs>
      <path d="${areaD}" fill="url(#kasSparkGrad)"></path>
      <path d="${lineD}" fill="none" stroke="${lineColor}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"></path>
      <circle cx="${last.x}" cy="${last.y}" r="3.4" fill="${lineColor}"></circle>`;
  }

  function renderBuku() {
    const state = S.getState();
    const t = S.todayKey();
    const todayRecap = S.getPeriodSummary('harian', t);
    const totalBal = S.getTotalActiveBalance();
    const em = S.getEmergencySummary();
    const streaks = S.getStreaks();
    const balances = S.getWalletBalances();

    // Hero
    $('hero-balance').textContent = S.formatRupiah(totalBal);
    $('hero-in-today').textContent = S.formatRupiah(todayRecap.inTotal);
    $('hero-out-today').textContent = S.formatRupiah(todayRecap.outTotal);
    $('badge-darurat-total').innerHTML = `Darurat <span class="sensitive-val">${esc(S.formatRupiah(em.balance))}</span>`;

    // Sparkline (#14)
    renderSparkline();

    // Streak (#10)
    $('streak-income-val').textContent = `${streaks.incomeStreak} hari`;
    $('streak-expense-val').textContent = `${streaks.expenseStreak} hari`;

    // Wallet strip
    const strip = $('wallet-strip');
    const walletCards = [
      `<button class="wallet-card${ui.bukuWallet === 'semua' ? ' is-active' : ''}" type="button" data-wallet="semua" role="listitem">
        <span class="wallet-name">Semua</span>
        <span class="wallet-balance sensitive-val">${esc(S.formatRupiah(totalBal))}</span>
      </button>`
    ];
    state.wallets.forEach(function (w) {
      const isAct = ui.bukuWallet === w;
      walletCards.push(
        `<button class="wallet-card${isAct ? ' is-active' : ''}" type="button" data-wallet="${esc(w)}" role="listitem">
          <span class="wallet-name">${esc(w)}</span>
          <span class="wallet-balance sensitive-val">${esc(S.formatRupiah(balances[w] || 0))}</span>
        </button>`
      );
    });
    strip.innerHTML = walletCards.join('');

    // Filter kategori & status toolbar
    fillCategorySelect($('buku-category-filter'), 'semua', ui.bukuCategory, true);
    $('buku-search-clear').hidden = !ui.bukuSearch;
    $('date-label').textContent = ui.bukuAllDates ? 'Semua tanggal' : getDateDisplayLabel(ui.bukuDate);
    $('btn-toggle-all-dates').textContent = ui.bukuAllDates ? 'Per hari' : 'Semua tgl';
    $('buku-wallet-active-label').textContent = ui.bukuWallet === 'semua' ? 'Semua dompet' : ui.bukuWallet;

    // Filter & daftar transaksi (#8)
    const list = S.filterTransactions({
      query: ui.bukuSearch,
      type: ui.bukuType,
      category: ui.bukuCategory,
      wallet: ui.bukuWallet,
      dateKey: ui.bukuDate,
      allDates: ui.bukuAllDates
    });

    const txListEl = $('tx-list');
    if (!list.length) {
      const hint = !ui.bukuAllDates && ui.bukuSearch
        ? 'Tidak ada hasil di tanggal ini. Coba ketuk "Semua tgl".'
        : 'Tekan tombol + di kanan atas atau catat langsung lewat tab Asisten.';
      txListEl.innerHTML =
        `<div class="empty-state">
          <span class="empty-title">Belum ada transaksi ditampilkan</span>
          <span class="empty-sub">${esc(hint)}</span>
        </div>`;
      return;
    }

    txListEl.innerHTML = list.map(function (tx) {
      let barCls = 'is-out';
      let amtCls = 'text-red';
      let amtText = `−${S.formatRupiah(tx.amount)}`;

      if (tx.type === 'masuk') {
        barCls = 'is-in';
        amtCls = 'text-green';
        amtText = S.formatRupiah(tx.amount, true);
      } else if (tx.type === 'transfer') {
        barCls = 'is-transfer';
        amtCls = 'text-blue';
        amtText = S.formatRupiah(tx.amount);
      } else if (tx.type === 'darurat') {
        barCls = 'is-emergency';
        amtCls = tx.direction === 'out' ? 'text-green' : 'text-gold';
        amtText = tx.direction === 'out' ? `+${S.formatRupiah(tx.amount)}` : `−${S.formatRupiah(tx.amount)}`;
      } else if (tx.type === 'target') {
        barCls = 'is-target';
        amtCls = 'text-gold';
        amtText = `−${S.formatRupiah(tx.amount)}`;
      } else if (tx.type === 'hutang' || tx.type === 'piutang') {
        barCls = 'is-debt';
        const isIn = (tx.type === 'hutang' && tx.direction !== 'pay') || (tx.type === 'piutang' && tx.direction === 'pay');
        amtCls = isIn ? 'text-green' : 'text-red';
        amtText = isIn ? `+${S.formatRupiah(tx.amount)}` : `−${S.formatRupiah(tx.amount)}`;
      }

      const metaParts = [tx.category || tx.type];
      metaParts.push(tx.type === 'transfer' && tx.toWallet ? `${tx.wallet} → ${tx.toWallet}` : tx.wallet);
      metaParts.push(ui.bukuAllDates ? S.formatShortDateId(tx.date) : (tx.time || ''));
      const subText = metaParts.filter(Boolean).join(' · ');

      return `<button class="tx-item" type="button" data-tx-id="${esc(tx.id)}">
        <span class="tx-bar ${barCls}" aria-hidden="true"></span>
        <div class="tx-main">
          <span class="tx-title">${esc(tx.label)}</span>
          <span class="tx-sub">${esc(subText)}${tx.note ? ` · ${esc(tx.note)}` : ''}</span>
        </div>
        <div class="tx-right">
          <span class="tx-amount sensitive-val ${amtCls}">${esc(amtText)}</span>
          <span class="tx-edit-hint">Edit</span>
        </div>
      </button>`;
    }).join('');
  }

  /* -------------------- TAB 2: ASISTEN (#1, #12) -------------------- */
  function scrollChatToBottom() {
    const box = $('chat-messages');
    if (box) {
      requestAnimationFrame(function () {
        box.scrollTop = box.scrollHeight;
      });
    }
  }

  function renderAsisten() {
    const state = S.getState();
    const mood = S.getAssistantMood();
    const badge = $('assistant-mood-badge');
    if (badge) {
      badge.className = `mood-badge mood-${mood.id}`;
    }
    $('assistant-mood-icon').textContent = mood.icon;
    $('assistant-mood-label').textContent = mood.label;
    $('assistant-mood-desc').textContent = mood.desc;
    $('assistant-persona-btn').textContent = S.capitalizeWords(mood.persona || 'santai');

    const chatEl = $('chat-messages');
    chatEl.innerHTML = (state.chat || []).map(function (msg) {
      const isUser = msg.role === 'user';
      let cardHtml = '';
      if (msg.card) {
        const undoBtn = msg.card.undoable && !msg.card.undone && msg.card.txId
          ? `<button class="chat-undo-btn" type="button" data-chat-undo-msg="${esc(msg.id)}" data-chat-undo-tx="${esc(msg.card.txId)}">Batal</button>`
          : (msg.card.undone ? `<span class="tiny-label">Dibatalkan</span>` : '');
        cardHtml = `<div class="chat-card">
          <div class="chat-card-info">
            <span class="chat-card-title">${esc(msg.card.title || '')}</span>
            <span class="chat-card-sub sensitive-val">${esc(msg.card.subtitle || '')}</span>
          </div>
          ${undoBtn}
        </div>`;
      }
      return `<div class="chat-row ${isUser ? 'is-user' : 'is-bot'}">
        <div class="chat-bubble">${esc(msg.text)}${cardHtml}</div>
        <span class="chat-time">${esc(msg.time || '')}</span>
      </div>`;
    }).join('');

    const chips = P.getQuickChips();
    $('chat-quick-chips').innerHTML = chips.map(function (c) {
      return `<button class="quick-chip" type="button" data-chip="${esc(c)}">${esc(c)}</button>`;
    }).join('');

    scrollChatToBottom();
  }

  function submitChatText(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return;
    S.addChatMessage('user', text);
    const res = P.processMessage(text);
    S.addChatMessage('bot', res.reply, res.card || null);
    renderAsisten();
  }

  /* -------------------- TAB 3: BRANKAS (#4, #6) -------------------- */
  function estimateTargetEta(target) {
    const sisa = Math.max(0, (Number(target.price) || 0) - (Number(target.saved) || 0));
    if (sisa <= 0) return 'Tercapai';
    const saved = Number(target.saved) || 0;
    if (saved <= 0) return 'Belum ada setoran';
    const elapsedDays = Math.max(1, S.diffDays(target.startDate, S.todayKey()) + 1);
    const avgPerDay = saved / elapsedDays;
    if (avgPerDay <= 0) return 'Belum ada ritme';
    const daysLeft = Math.ceil(sisa / avgPerDay);
    if (daysLeft > 3650) return 'Ritme masih sangat pelan';
    return `Est. ${S.formatShortDateId(S.shiftDate(S.todayKey(), daysLeft))} (${daysLeft} hr lagi)`;
  }

  function renderBrankas() {
    const state = S.getState();

    // 3A. Dana Darurat
    const em = S.getEmergencySummary();
    $('darurat-balance').textContent = S.formatRupiah(em.balance);
    $('darurat-total-in').textContent = S.formatRupiah(em.totalIn);
    $('darurat-total-out').textContent = S.formatRupiah(em.totalOut);

    const emListEl = $('emergency-log-list');
    if (!state.emergencyLogs.length) {
      emListEl.innerHTML =
        `<div class="empty-state">
          <span class="empty-title">Belum ada mutasi Dana Darurat</span>
          <span class="empty-sub">Setiap penarikan wajib disertai alasan agar jelas riwayat pemakaiannya.</span>
        </div>`;
    } else {
      emListEl.innerHTML = state.emergencyLogs.map(function (log) {
        const isIn = log.type === 'in';
        return `<div class="log-card">
          <div class="log-head">
            <div>
              <span class="badge-mini ${isIn ? 'badge-in' : 'badge-out'}">${isIn ? 'SETORAN' : 'PENARIKAN'}</span>
              <div class="log-meta">${esc(log.wallet)} · ${esc(S.formatDateId(log.date))} ${esc(log.time || '')}</div>
            </div>
            <span class="log-amount sensitive-val ${isIn ? 'text-green' : 'text-red'}">${isIn ? '+' : '−'}${esc(S.formatRupiah(log.amount))}</span>
          </div>
          <div class="log-reason">Alasan: ${esc(log.reason || '—')}</div>
        </div>`;
      }).join('');
    }

    // 3B. Target Barang (#4)
    const activeTargets = state.targets || [];
    $('target-active-count').textContent = String(activeTargets.length);

    const activeEl = $('target-active-list');
    if (!activeTargets.length) {
      activeEl.innerHTML =
        `<div class="empty-state">
          <span class="empty-title">Belum ada target barang aktif</span>
          <span class="empty-sub">Tekan "+ Target Baru" atau ketik "target baru headset 350k" di Asisten.</span>
        </div>`;
    } else {
      activeEl.innerHTML = activeTargets.map(function (t) {
        const pct = Math.min(100, Math.round(((t.saved || 0) / Math.max(1, t.price || 1)) * 100));
        const sisa = Math.max(0, (t.price || 0) - (t.saved || 0));
        return `<div class="target-card">
          <div class="target-top">
            <div>
              <div class="target-name">${esc(t.name)}</div>
              <div class="target-note">Mulai ${esc(S.formatDateId(t.startDate))}${t.note ? ` · ${esc(t.note)}` : ''}</div>
            </div>
            <span class="badge-mini badge-gold">${pct}%</span>
          </div>
          <div class="target-progress-bar">
            <div class="target-progress-fill" style="width:${pct}%"></div>
          </div>
          <div class="target-stats sensitive-val">
            <span>${esc(S.formatRupiah(t.saved))} / ${esc(S.formatRupiah(t.price))}</span>
            <span>Kurang ${esc(S.formatRupiah(sisa))}</span>
          </div>
          <div class="tiny-label">${esc(estimateTargetEta(t))}</div>
          <div class="target-actions">
            <button class="btn btn-gold btn-sm flex-1" type="button" data-target-deposit="${esc(t.id)}">+ Isi Tabungan</button>
            <button class="btn btn-outline-danger btn-sm" type="button" data-target-del="${esc(t.id)}">Hapus</button>
          </div>
        </div>`;
      }).join('');
    }

    // Target selesai + sorting
    document.querySelectorAll('[data-target-sort]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.targetSort === ui.targetSort);
    });
    const completed = S.getCompletedTargetsSorted(ui.targetSort);
    const compEl = $('target-completed-list');
    if (!completed.length) {
      compEl.innerHTML =
        `<div class="empty-state">
          <span class="empty-title">Belum ada target yang selesai</span>
          <span class="empty-sub">Saat progres mencapai 100%, barang pindah ke sini lengkap dengan tanggal lunas dan durasinya.</span>
        </div>`;
    } else {
      const minDur = completed.reduce(function (m, c) {
        const d = c.durationDays !== undefined ? c.durationDays : S.diffDays(c.startDate, c.completedDate || c.startDate);
        return Math.min(m, d);
      }, Infinity);

      compEl.innerHTML = completed.map(function (c, idx) {
        const dur = c.durationDays !== undefined ? c.durationDays : S.diffDays(c.startDate, c.completedDate || c.startDate);
        const isFastest = dur === minDur;
        let highlight = '';
        if (ui.targetSort === 'termahal' && idx === 0) highlight = '<span class="badge-mini badge-gold">Termahal</span>';
        else if (ui.targetSort === 'termurah' && idx === 0) highlight = '<span class="badge-mini badge-done">Termurah</span>';
        else if (isFastest) highlight = '<span class="badge-mini badge-fast">Tercepat</span>';
        else highlight = '<span class="badge-mini badge-done">Selesai</span>';

        return `<div class="completed-card">
          <div class="target-top">
            <div>
              <div class="target-name">${esc(c.name)}</div>
              <div class="completed-meta">Selesai: ${esc(S.formatDateId(c.completedDate))}</div>
            </div>
            ${highlight}
          </div>
          <div class="target-stats sensitive-val">
            <strong class="text-gold">${esc(S.formatRupiah(c.price))}</strong>
            <span>${esc(S.formatDurationDays(dur))}</span>
          </div>
          <div class="tiny-label">Rentang: ${esc(S.formatDateId(c.startDate))} → ${esc(S.formatDateId(c.completedDate))}${c.note ? ` · ${esc(c.note)}` : ''}</div>
        </div>`;
      }).join('');
    }

    // 3C. Hutang & Piutang
    const debtSum = S.getDebtSummary();
    $('debt-summary-hutang').textContent = S.formatRupiah(debtSum.hutang);
    $('debt-summary-piutang').textContent = S.formatRupiah(debtSum.piutang);

    document.querySelectorAll('[data-debt-filter]').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.debtFilter === ui.debtFilter);
    });

    const filteredDebts = (state.debts || []).filter(function (d) {
      if (ui.debtFilter === 'semua') return true;
      if (ui.debtFilter === 'lunas') return d.status === 'lunas';
      return d.type === ui.debtFilter && d.status !== 'lunas';
    });

    const debtEl = $('debt-list');
    if (!filteredDebts.length) {
      debtEl.innerHTML =
        `<div class="empty-state">
          <span class="empty-title">Tidak ada catatan hutang/piutang di filter ini</span>
          <span class="empty-sub">Catat langsung lewat tombol di atas atau ketik "hutang budi 25k cash" di Asisten.</span>
        </div>`;
    } else {
      const todayKey = S.todayKey();
      debtEl.innerHTML = filteredDebts.map(function (d) {
        const isSettled = d.status === 'lunas';
        const isHutang = d.type === 'hutang';
        const overdue = !isSettled && d.dueDate && d.dueDate < todayKey;
        const badge = isSettled
          ? '<span class="badge-mini badge-done">LUNAS</span>'
          : (overdue ? '<span class="badge-mini badge-out">LEWAT TEMPO</span>' : `<span class="badge-mini ${isHutang ? 'badge-out' : 'badge-in'}">${isHutang ? 'HUTANG' : 'PIUTANG'}</span>`);

        return `<div class="debt-card${isSettled ? ' is-settled' : ''}">
          <div class="debt-head">
            <div>
              <div class="debt-person">${esc(d.person)} ${badge}</div>
              <div class="debt-meta">${esc(d.wallet)} · ${esc(S.formatDateId(d.date))}${d.dueDate ? ` · Tempo ${esc(S.formatShortDateId(d.dueDate))}` : ''}</div>
              ${d.note ? `<div class="tiny-label">${esc(d.note)}</div>` : ''}
              ${isSettled && d.settledDate ? `<div class="tiny-label text-green">Lunas pada ${esc(S.formatDateId(d.settledDate))}</div>` : ''}
            </div>
            <span class="log-amount sensitive-val ${isHutang ? 'text-red' : 'text-green'}">${esc(S.formatRupiah(d.amount))}</span>
          </div>
          <div class="debt-actions">
            ${!isSettled ? `<button class="btn btn-gold btn-sm flex-1" type="button" data-debt-settle="${esc(d.id)}">Tandai Lunas</button>` : ''}
            <button class="btn btn-outline-danger btn-sm" type="button" data-debt-del="${esc(d.id)}">Hapus</button>
          </div>
        </div>`;
      }).join('');
    }
  }

  /* -------------------- TAB 4: REKAP (#2, #9, #11, #13) -------------------- */
  function getChartSegments(recap, mode) {
    if (mode === 'banding') {
      const segs = [];
      if (recap.inTotal > 0) segs.push({ name: 'Pemasukan', value: recap.inTotal, color: '#38d399' });
      if (recap.outTotal > 0) segs.push({ name: 'Pengeluaran', value: recap.outTotal, color: '#f26d78' });
      return { total: recap.inTotal + recap.outTotal, centerLabel: 'Total Arus', segments: segs };
    }

    const mapObj = mode === 'masuk' ? (recap.byCatIn || {}) : (recap.byCatOut || {});
    const entries = Object.keys(mapObj)
      .map(function (k) { return { name: k, value: Number(mapObj[k]) || 0 }; })
      .filter(function (e) { return e.value > 0; })
      .sort(function (a, b) { return b.value - a.value; });

    const total = entries.reduce(function (s, e) { return s + e.value; }, 0);
    const segs = entries.map(function (e, i) {
      return {
        name: e.name,
        value: e.value,
        color: S.CHART_PALETTE[i % S.CHART_PALETTE.length]
      };
    });
    return {
      total: total,
      centerLabel: mode === 'masuk' ? 'Total Masuk' : 'Total Keluar',
      segments: segs
    };
  }

  function renderDonut(containerEl, recap, mode) {
    if (!containerEl) return;
    const data = getChartSegments(recap, mode);
    const r = 70;
    const cx = 92;
    const cy = 92;
    const strokeW = 22;
    const circ = 2 * Math.PI * r;

    if (!data.total || !data.segments.length) {
      containerEl.innerHTML =
        `<div class="donut-container">
          <svg class="donut-svg" viewBox="0 0 184 184">
            <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#222b3d" stroke-width="${strokeW}"></circle>
          </svg>
          <div class="donut-center">
            <span class="donut-center-label">Belum ada data</span>
            <span class="donut-center-val sensitive-val">Rp 0</span>
          </div>
        </div>`;
      return;
    }

    let offset = 0;
    const circles = data.segments.map(function (seg) {
      const frac = seg.value / data.total;
      const len = Math.max(1.5, frac * circ);
      const circle = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${seg.color}" stroke-width="${strokeW}" stroke-dasharray="${len.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"></circle>`;
      offset += frac * circ;
      return circle;
    }).join('');

    const legend = data.segments.map(function (seg) {
      const pct = Math.round((seg.value / data.total) * 100);
      return `<div class="donut-legend-item">
        <div class="donut-legend-left">
          <span class="donut-swatch" style="background:${seg.color}"></span>
          <span class="donut-legend-name">${esc(seg.name)}</span>
        </div>
        <div class="donut-legend-right">
          <span class="donut-legend-pct">${pct}%</span>
          <span class="donut-legend-val sensitive-val">${esc(S.formatRupiah(seg.value))}</span>
        </div>
      </div>`;
    }).join('');

    containerEl.innerHTML =
      `<div class="donut-container">
        <svg class="donut-svg" viewBox="0 0 184 184">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1b2230" stroke-width="${strokeW}"></circle>
          ${circles}
        </svg>
        <div class="donut-center">
          <span class="donut-center-label">${esc(data.centerLabel)}</span>
          <span class="donut-center-val sensitive-val">${esc(S.formatRupiah(data.total))}</span>
        </div>
      </div>
      <div class="donut-legend">${legend}</div>`;
  }

  function renderBreakdown(containerEl, recap, mode) {
    if (!containerEl) return;
    const data = getChartSegments(recap, mode);
    if (!data.segments.length) {
      containerEl.innerHTML = `<div class="tiny-label">Belum ada rincian kategori untuk periode ini.</div>`;
      return;
    }
    containerEl.innerHTML = data.segments.map(function (seg) {
      const pct = data.total > 0 ? Math.round((seg.value / data.total) * 100) : 0;
      return `<div class="breakdown-item">
        <div class="breakdown-top">
          <div class="breakdown-name-wrap">
            <span class="breakdown-swatch" style="background:${seg.color}"></span>
            <span>${esc(seg.name)}</span>
          </div>
          <span class="sensitive-val">${esc(S.formatRupiah(seg.value))} · <span class="tiny-label">${pct}%</span></span>
        </div>
        <div class="breakdown-track">
          <div class="breakdown-fill" style="width:${pct}%; background:${seg.color}"></div>
        </div>
      </div>`;
    }).join('');
  }

  function renderLatteBox(el, txList, periodTitle) {
    if (!el) return;
    const latte = S.getLatteFactor(txList);
    if (!latte.count) {
      el.innerHTML =
        `<div class="latte-head">
          <div>
            <h3 class="card-title">Deteksi Pengeluaran Kecil</h3>
            <p class="card-sub">Ambang ≤ ${esc(S.formatRupiah(latte.threshold))}</p>
          </div>
          <span class="badge-mini badge-done">Aman</span>
        </div>
        <p class="card-sub">Tidak ada jajan/transaksi kecil yang menumpuk pada ${esc(periodTitle)}.</p>`;
      return;
    }

    const itemsHtml = latte.groups.map(function (g) {
      return `<div class="latte-item">
        <span>${esc(g.name)} (${g.count}x)</span>
        <strong class="sensitive-val">${esc(S.formatRupiah(g.total))}</strong>
      </div>`;
    }).join('');

    el.innerHTML =
      `<div class="latte-head">
        <div>
          <h3 class="card-title">Pengeluaran Kecil Bocor</h3>
          <p class="card-sub">${latte.count} transaksi ≤ ${esc(S.formatRupiah(latte.threshold))} pada ${esc(periodTitle)}</p>
        </div>
        <span class="latte-total sensitive-val">${esc(S.formatRupiah(latte.total))}</span>
      </div>
      <div class="latte-items">${itemsHtml}</div>`;
  }

  function renderDeltaPill(el, currentOut, prevOut, labelPrev) {
    if (!el) return;
    el.classList.remove('is-up', 'is-down');
    if (prevOut <= 0 && currentOut <= 0) {
      el.textContent = 'Belum ada pembanding';
      return;
    }
    if (prevOut <= 0) {
      el.textContent = `Baru ada keluar`;
      return;
    }
    const diffPct = Math.round(((currentOut - prevOut) / prevOut) * 100);
    if (diffPct < 0) {
      el.textContent = `Turun ${Math.abs(diffPct)}% vs ${labelPrev}`;
      el.classList.add('is-up');
    } else if (diffPct > 0) {
      el.textContent = `Naik ${diffPct}% vs ${labelPrev}`;
      el.classList.add('is-down');
    } else {
      el.textContent = `Sama vs ${labelPrev}`;
    }
  }

  function renderPeriodArchive(el, recapMap, kind) {
    if (!el) return;
    const keys = Object.keys(recapMap || {}).sort(function (a, b) { return a < b ? 1 : -1; }).slice(0, 30);
    if (!keys.length) {
      el.innerHTML = `<div class="tiny-label">Belum ada arsip tersimpan pada tahun berjalan.</div>`;
      return;
    }
    el.innerHTML = keys.map(function (k) {
      const r = recapMap[k];
      let title = k;
      if (kind === 'harian') title = S.formatDateId(k);
      else if (kind === 'mingguan') title = S.formatWeekLabel(k);
      else if (kind === 'bulanan') title = S.formatMonthId(k);

      return `<button class="archive-item" type="button" data-archive-kind="${kind}" data-archive-key="${esc(k)}">
        <div class="archive-main">
          <span class="archive-title">${esc(title)}</span>
          <span class="archive-sub">${r.txCount || 0} transaksi</span>
        </div>
        <div class="archive-nums sensitive-val">
          <div class="text-green">+${esc(S.formatRupiah(r.inTotal || 0))}</div>
          <div class="text-red">−${esc(S.formatRupiah(r.outTotal || 0))}</div>
        </div>
      </button>`;
    }).join('');
  }

  function renderHeatmap() {
    const [yrStr, moStr] = ui.rekapBulananKey.split('-');
    const yr = Number(yrStr);
    const moIdx = (Number(moStr) || 1) - 1;
    const data = S.getMonthHeatmap(yr, moIdx);

    $('heatmap-month-title').textContent = data.monthLabel;
    const grid = $('heatmap-grid');
    const blanks = [];
    for (let i = 0; i < data.leadingBlanks; i++) {
      blanks.push('<span class="hm-cell hm-blank" aria-hidden="true"></span>');
    }

    const cells = data.cells.map(function (c) {
      const selCls = ui.heatmapSelectedDate === c.dateKey ? ' is-selected' : '';
      const todayCls = c.isToday ? ' is-today' : '';
      return `<button class="hm-cell hm-${c.level}${todayCls}${selCls}" type="button" data-hm-date="${esc(c.dateKey)}">${c.day}</button>`;
    });
    grid.innerHTML = blanks.concat(cells).join('');

    const chosen = data.cells.find(function (c) { return c.dateKey === ui.heatmapSelectedDate; });
    const detail = $('heatmap-day-detail');
    if (chosen) {
      detail.innerHTML =
        `<strong>${esc(S.formatDateId(chosen.dateKey))}</strong> (${chosen.txCount} transaksi)<br>` +
        `Masuk: <span class="text-green sensitive-val">${esc(S.formatRupiah(chosen.inTotal))}</span> · ` +
        `Keluar: <span class="text-red sensitive-val">${esc(S.formatRupiah(chosen.outTotal))}</span> · ` +
        `Selisih: <span class="sensitive-val">${esc(S.formatRupiah(chosen.net, true))}</span> ` +
        `<button class="text-btn" type="button" data-jump-buku="${esc(chosen.dateKey)}">Lihat di Buku</button>`;
    } else {
      detail.textContent = 'Ketuk salah satu tanggal untuk melihat ringkasan harinya.';
    }
  }

  function renderRekap() {
    const state = S.getState();

    // Sync mini-toggle state
    ['harian', 'mingguan', 'bulanan'].forEach(function (kind) {
      const mode = ui.chartMode[kind];
      const box = $(`${kind}-chart-mode`);
      if (box) {
        box.querySelectorAll('.mini-toggle-btn').forEach(function (btn) {
          btn.classList.toggle('is-active', btn.dataset.mode === mode);
        });
      }
    });

    if (ui.rekapTab === 'harian') {
      const r = S.getPeriodSummary('harian', ui.rekapHarianDate);
      $('rekap-harian-date').textContent = getDateDisplayLabel(ui.rekapHarianDate);
      $('harian-in').textContent = S.formatRupiah(r.inTotal);
      $('harian-out').textContent = S.formatRupiah(r.outTotal);
      $('harian-net').textContent = S.formatRupiah(r.net, true);
      $('harian-net').className = `sensitive-val ${r.net >= 0 ? 'text-green' : 'text-red'}`;
      renderDonut($('donut-harian-wrap'), r, ui.chartMode.harian);
      renderBreakdown($('breakdown-harian-list'), r, ui.chartMode.harian);
      renderPeriodArchive($('archive-harian-list'), state.dailyRecaps, 'harian');
    } else if (ui.rekapTab === 'mingguan') {
      const wk = ui.rekapMingguanStart;
      const r = S.getPeriodSummary('mingguan', wk);
      const prevR = S.getPeriodSummary('mingguan', S.shiftDate(wk, -7));
      $('rekap-mingguan-label').textContent = S.formatWeekLabel(wk);
      $('mingguan-in').textContent = S.formatRupiah(r.inTotal);
      $('mingguan-out').textContent = S.formatRupiah(r.outTotal);
      $('mingguan-net').textContent = S.formatRupiah(r.net, true);
      $('mingguan-net').className = `sensitive-val ${r.net >= 0 ? 'text-green' : 'text-red'}`;
      renderDeltaPill($('mingguan-delta'), r.outTotal, prevR.outTotal, 'minggu lalu');
      renderDonut($('donut-mingguan-wrap'), r, ui.chartMode.mingguan);
      renderLatteBox($('latte-mingguan-box'), r.transactions, 'minggu ini');
      renderBreakdown($('breakdown-mingguan-list'), r, ui.chartMode.mingguan);
      renderPeriodArchive($('archive-mingguan-list'), state.weeklyRecaps, 'mingguan');
    } else if (ui.rekapTab === 'bulanan') {
      const mk = ui.rekapBulananKey;
      const r = S.getPeriodSummary('bulanan', mk);
      const prevR = S.getPeriodSummary('bulanan', S.shiftMonth(mk, -1));
      $('rekap-bulanan-label').textContent = S.formatMonthId(mk);
      $('bulanan-in').textContent = S.formatRupiah(r.inTotal);
      $('bulanan-out').textContent = S.formatRupiah(r.outTotal);
      $('bulanan-net').textContent = S.formatRupiah(r.net, true);
      $('bulanan-net').className = `sensitive-val ${r.net >= 0 ? 'text-green' : 'text-red'}`;
      renderDeltaPill($('bulanan-delta'), r.outTotal, prevR.outTotal, 'bulan lalu');
      renderDonut($('donut-bulanan-wrap'), r, ui.chartMode.bulanan);
      renderLatteBox($('latte-bulanan-box'), r.transactions, S.formatMonthId(mk));
      renderHeatmap();
      renderBreakdown($('breakdown-bulanan-list'), r, ui.chartMode.bulanan);
      renderPeriodArchive($('archive-bulanan-list'), state.monthlyRecaps, 'bulanan');
    } else if (ui.rekapTab === 'tahunan') {
      const years = S.getAvailableYears();
      if (!years.includes(ui.rekapYear)) ui.rekapYear = years[0];
      $('yearly-year-select').innerHTML = years.map(function (y) {
        return `<option value="${y}"${y === ui.rekapYear ? ' selected' : ''}>Tahun ${y}</option>`;
      }).join('');

      const yr = S.getYearlySummary(ui.rekapYear);
      $('yearly-total-in').textContent = S.formatRupiah(yr.totalIn);
      $('yearly-total-out').textContent = S.formatRupiah(yr.totalOut);
      $('yearly-total-net').textContent = S.formatRupiah(yr.net, true);
      $('yearly-total-net').className = `sensitive-val ${yr.net >= 0 ? 'text-green' : 'text-red'}`;

      $('yearly-top-out-cat').textContent = yr.topOutCat
        ? `${yr.topOutCat.name} (${S.formatRupiah(yr.topOutCat.amount)})`
        : '—';
      $('yearly-top-in-cat').textContent = yr.topInCat
        ? `${yr.topInCat.name} (${S.formatRupiah(yr.topInCat.amount)})`
        : '—';
      $('yearly-worst-month').textContent = yr.worstMonth
        ? `${yr.worstMonth.name} (${S.formatRupiah(yr.worstMonth.amount)})`
        : '—';
      $('yearly-best-month').textContent = yr.bestMonth
        ? `${yr.bestMonth.name} (${S.formatRupiah(yr.bestMonth.amount, true)})`
        : '—';

      const maxVal = (yr.monthlyTotals || []).reduce(function (m, row) {
        return Math.max(m, row.inTotal || 0, row.outTotal || 0);
      }, 1);
      $('yearly-monthly-bars').innerHTML = (yr.monthlyTotals || []).map(function (row) {
        const hIn = Math.max(2, Math.round(((row.inTotal || 0) / maxVal) * 78));
        const hOut = Math.max(2, Math.round(((row.outTotal || 0) / maxVal) * 78));
        return `<div class="mbar-col" title="${esc(row.name)}: Masuk ${esc(S.formatRupiah(row.inTotal))} · Keluar ${esc(S.formatRupiah(row.outTotal))}">
          <div class="mbar-tracks">
            <div class="mbar-in" style="height:${row.inTotal ? hIn : 2}px"></div>
            <div class="mbar-out" style="height:${row.outTotal ? hOut : 2}px"></div>
          </div>
          <span class="mbar-label">${esc(row.label)}</span>
        </div>`;
      }).join('');

      const archKeys = Object.keys(state.yearlyArchives || {}).sort(function (a, b) { return Number(b) - Number(a); });
      const archEl = $('yearly-archive-list');
      if (!archKeys.length) {
        archEl.innerHTML = `<div class="tiny-label">Belum ada arsip dari tahun sebelumnya. Ringkasan otomatis dibuat saat berganti tahun (1 Januari).</div>`;
      } else {
        archEl.innerHTML = archKeys.map(function (yk) {
          const a = state.yearlyArchives[yk];
          return `<div class="archive-item">
            <div class="archive-main">
              <span class="archive-title">Arsip ${esc(yk)}</span>
              <span class="archive-sub">Boros: ${esc(a.worstMonth ? a.worstMonth.name : '—')} · Untung: ${esc(a.bestMonth ? a.bestMonth.name : '—')}</span>
            </div>
            <div class="archive-nums sensitive-val">
              <div class="text-green">+${esc(S.formatRupiah(a.totalIn))}</div>
              <div class="text-red">−${esc(S.formatRupiah(a.totalOut))}</div>
            </div>
          </div>`;
        }).join('');
      }
    } else if (ui.rekapTab === 'jadwal') {
      $('setting-daily-limit').value = state.settings.dailyLimit || 0;
      $('setting-latte-limit').value = state.settings.latteLimit || 15000;
    }
  }

  /* -------------------- EXPORT KARTU RINGKASAN PNG (#9) -------------------- */
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function generateSummaryPng(kind) {
    const canvas = $('export-summary-canvas');
    if (!canvas || !canvas.getContext) {
      showToast('Browser tidak mendukung render gambar.');
      return;
    }
    const ctx = canvas.getContext('2d');
    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;

    // Latar belakang dark navy editorial
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, '#0b0e14');
    bgGrad.addColorStop(1, '#141a26');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Bingkai halus
    roundRect(ctx, 44, 44, W - 88, H - 88, 36);
    ctx.fillStyle = '#121823';
    ctx.fill();
    ctx.strokeStyle = 'rgba(207,168,99,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Brand header
    ctx.fillStyle = '#cfa863';
    roundRect(ctx, 90, 96, 22, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#f0f3f8';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('KAS  |  LOKAL v2', 128, 118);

    const isYearly = kind === 'tahunan';
    const title = isYearly
      ? `Kilas Balik Tahun ${ui.rekapYear}`
      : `Ringkasan ${S.formatMonthId(ui.rekapBulananKey)}`;

    ctx.fillStyle = '#e0be7c';
    ctx.font = 'bold 54px sans-serif';
    ctx.fillText(title, 90, 200);
    ctx.fillStyle = '#9aa4b8';
    ctx.font = '24px sans-serif';
    ctx.fillText(`Dicetak lokal pada ${S.formatDateId(S.todayKey())}`, 90, 244);

    let inTotal = 0;
    let outTotal = 0;
    let netTotal = 0;
    let segments = [];
    let highlightLines = [];

    if (isYearly) {
      const yr = S.getYearlySummary(ui.rekapYear);
      inTotal = yr.totalIn;
      outTotal = yr.totalOut;
      netTotal = yr.net;
      segments = getChartSegments({ byCatOut: yr.byCatOut }, 'keluar').segments.slice(0, 6);
      highlightLines = [
        ['Pengeluaran Terbesar', yr.topOutCat ? `${yr.topOutCat.name} (${S.formatRupiah(yr.topOutCat.amount)})` : '—'],
        ['Pemasukan Terbesar', yr.topInCat ? `${yr.topInCat.name} (${S.formatRupiah(yr.topInCat.amount)})` : '—'],
        ['Bulan Paling Boros', yr.worstMonth ? `${yr.worstMonth.name} (${S.formatRupiah(yr.worstMonth.amount)})` : '—'],
        ['Bulan Paling Untung', yr.bestMonth ? `${yr.bestMonth.name} (${S.formatRupiah(yr.bestMonth.amount, true)})` : '—']
      ];
      ui.exportPngFilename = `kas-tahunan-${ui.rekapYear}.png`;
    } else {
      const r = S.getPeriodSummary('bulanan', ui.rekapBulananKey);
      const latte = S.getLatteFactor(r.transactions);
      const streaks = S.getStreaks();
      inTotal = r.inTotal;
      outTotal = r.outTotal;
      netTotal = r.net;
      segments = getChartSegments(r, 'keluar').segments.slice(0, 6);
      highlightLines = [
        ['Transaksi Tercatat', `${r.txCount} catatan`],
        ['Pengeluaran Kecil', `${S.formatRupiah(latte.total)} (${latte.count}x)`],
        ['Streak Hemat', `${streaks.expenseStreak} hari berturut-turut`],
        ['Streak Pemasukan', `${streaks.incomeStreak} hari berturut-turut`]
      ];
      ui.exportPngFilename = `kas-bulanan-${ui.rekapBulananKey}.png`;
    }

    // 3 kartu KPI
    const kpiData = [
      { label: 'PEMASUKAN', val: S.formatRupiah(inTotal), color: '#38d399' },
      { label: 'PENGELUARAN', val: S.formatRupiah(outTotal), color: '#f26d78' },
      { label: 'SELISIH', val: S.formatRupiah(netTotal, true), color: netTotal >= 0 ? '#e0be7c' : '#f26d78' }
    ];
    kpiData.forEach(function (k, i) {
      const x = 90 + i * 310;
      roundRect(ctx, x, 290, 280, 128, 20);
      ctx.fillStyle = '#192130';
      ctx.fill();
      ctx.fillStyle = '#9aa4b8';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText(k.label, x + 24, 336);
      ctx.fillStyle = k.color;
      ctx.font = 'bold 30px sans-serif';
      ctx.fillText(k.val, x + 24, 384);
    });

    // Diagram Donut Pengeluaran
    const cx = 310;
    const cy = 650;
    const rad = 160;
    const segSum = segments.reduce(function (s, e) { return s + e.value; }, 0);
    ctx.lineWidth = 48;

    if (segSum <= 0) {
      ctx.strokeStyle = '#222b3d';
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      let startAng = -Math.PI / 2;
      segments.forEach(function (seg) {
        const sweep = (seg.value / segSum) * Math.PI * 2;
        ctx.strokeStyle = seg.color;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, startAng, startAng + sweep);
        ctx.stroke();
        startAng += sweep;
      });
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9aa4b8';
    ctx.font = '22px sans-serif';
    ctx.fillText('Total Keluar', cx, cy - 8);
    ctx.fillStyle = '#f0f3f8';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(S.formatRupiah(outTotal), cx, cy + 30);
    ctx.textAlign = 'left';

    // Legenda kanan diagram
    ctx.fillStyle = '#f0f3f8';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('Distribusi Kategori', 550, 505);
    if (!segments.length) {
      ctx.fillStyle = '#6c778c';
      ctx.font = '22px sans-serif';
      ctx.fillText('Belum ada data pengeluaran', 550, 558);
    } else {
      segments.forEach(function (seg, idx) {
        const y = 558 + idx * 54;
        const pct = Math.round((seg.value / segSum) * 100);
        roundRect(ctx, 550, y - 20, 22, 22, 6);
        ctx.fillStyle = seg.color;
        ctx.fill();
        ctx.fillStyle = '#f0f3f8';
        ctx.font = '24px sans-serif';
        ctx.fillText(seg.name.slice(0, 18), 586, y);
        ctx.fillStyle = '#9aa4b8';
        ctx.font = 'bold 22px sans-serif';
        ctx.fillText(`${pct}% · ${S.formatRupiah(seg.value)}`, 586, y + 26);
      });
    }

    // Kotak Highlight Bawah
    roundRect(ctx, 90, 910, W - 180, 300, 24);
    ctx.fillStyle = '#192130';
    ctx.fill();
    highlightLines.forEach(function (pair, i) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 128 + col * 430;
      const y = 982 + row * 126;
      ctx.fillStyle = '#9aa4b8';
      ctx.font = '22px sans-serif';
      ctx.fillText(pair[0], x, y);
      ctx.fillStyle = '#f0f3f8';
      ctx.font = 'bold 27px sans-serif';
      ctx.fillText(String(pair[1]).slice(0, 28), x, y + 40);
    });

    // Footer
    ctx.fillStyle = '#6c778c';
    ctx.font = '22px sans-serif';
    ctx.fillText('KAS v2 — Aplikasi Keuangan Offline-First', 90, 1264);

    ui.exportPngDataUrl = canvas.toDataURL('image/png');
    $('export-preview-img').src = ui.exportPngDataUrl;
    $('modal-exp-title').textContent = isYearly ? `Kartu Tahunan ${ui.rekapYear}` : `Kartu ${S.formatMonthId(ui.rekapBulananKey)}`;

    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        ui.exportPngBlob = blob;
      }, 'image/png');
    } else {
      ui.exportPngBlob = null;
    }
    openModal('modal-export-preview');
  }

  /* -------------------- MODAL HELPERS -------------------- */
  function openTxModal(editTx) {
    const isEdit = Boolean(editTx);
    const state = S.getState();

    $('modal-tx-title').textContent = isEdit ? 'Edit Transaksi' : 'Catat Transaksi';
    $('tx-edit-id').value = isEdit ? editTx.id : '';
    const txType = isEdit ? editTx.type : 'keluar';
    $('tx-type').value = txType;

    const isStandard = txType === 'masuk' || txType === 'keluar';
    $('tx-type-tabs').hidden = !isStandard;
    $('tx-type-tabs').querySelectorAll('.seg-tab').forEach(function (btn) {
      btn.classList.toggle('is-active', btn.dataset.txType === txType);
    });

    $('tx-label').value = isEdit ? editTx.label : '';
    $('tx-amount').value = isEdit ? editTx.amount : '';
    $('tx-date').value = isEdit ? editTx.date : ui.bukuDate || S.todayKey();
    $('tx-note').value = isEdit ? (editTx.note || '') : '';

    fillWalletSelect($('tx-wallet'), isEdit ? editTx.wallet : state.defaultWallet);
    fillCategorySelect($('tx-category'), isStandard ? txType : 'semua', isEdit ? editTx.category : '', false);

    $('btn-tx-delete').hidden = !isEdit;
    $('btn-tx-save').textContent = isEdit ? 'Simpan Perubahan' : 'Simpan Transaksi';
    openModal('modal-tx');
  }

  function openTransferModal() {
    const wallets = S.getState().wallets;
    const fromW = ui.bukuWallet !== 'semua' ? ui.bukuWallet : (S.getState().defaultWallet || wallets[0]);
    const toW = wallets.find(function (w) { return w !== fromW; }) || wallets[0];
    fillWalletSelect($('trf-from'), fromW);
    fillWalletSelect($('trf-to'), toW);
    $('trf-amount').value = '';
    $('trf-date').value = S.todayKey();
    $('trf-note').value = '';
    openModal('modal-transfer');
  }

  function renderCategoriesModal() {
    const state = S.getState();
    const customEl = $('cat-list-custom');
    if (!state.customCategories.length) {
      customEl.innerHTML = `<span class="tiny-label">Belum ada kategori buatanmu. Contoh: Payment, Party, Uang Saku.</span>`;
    } else {
      customEl.innerHTML = state.customCategories.map(function (c) {
        return `<span class="cat-tag">
          <span>${esc(c.name)}</span>
          <span class="cat-tag-type">${esc(c.type)}</span>
          <button class="cat-tag-del" type="button" data-del-cat="${esc(c.name)}" aria-label="Hapus ${esc(c.name)}">&times;</button>
        </span>`;
      }).join('');
    }

    const defaults = [];
    S.DEFAULT_CATEGORIES.keluar.forEach(function (c) { defaults.push({ name: c, type: 'keluar' }); });
    S.DEFAULT_CATEGORIES.masuk.forEach(function (c) {
      if (!defaults.some(function (d) { return d.name === c; })) defaults.push({ name: c, type: 'masuk' });
    });
    $('cat-list-default').innerHTML = defaults.map(function (c) {
      return `<span class="cat-tag"><span>${esc(c.name)}</span><span class="cat-tag-type">${esc(c.type)}</span></span>`;
    }).join('');
  }

  function openEmergencyModal(type) {
    const isOut = type === 'out';
    $('em-type').value = isOut ? 'out' : 'in';
    $('modal-em-title').textContent = isOut ? 'Tarik Dana Darurat' : 'Setor Dana Darurat';
    $('em-amount').value = '';
    $('em-date').value = S.todayKey();
    $('em-reason').value = '';
    $('em-reason').required = isOut;
    $('em-reason').placeholder = isOut ? 'Wajib diisi, contoh: Servis HP / Obat' : 'Opsional, contoh: Sisihan mingguan';
    $('em-reason-hint').textContent = isOut
      ? 'Alasan wajib diisi saat menarik dana darurat agar riwayat tetap transparan.'
      : 'Alasan opsional saat menyetor ke dana darurat.';
    fillWalletSelect($('em-wallet'), S.getState().defaultWallet);
    openModal('modal-emergency');
  }

  function openTargetDepositModal(targetId) {
    const t = (S.getState().targets || []).find(function (x) { return x.id === targetId; });
    if (!t) return;
    $('tgtd-id').value = t.id;
    $('tgtd-title').textContent = `${t.name} · Progres ${S.formatRupiah(t.saved)} / ${S.formatRupiah(t.price)}`;
    $('tgtd-amount').value = '';
    $('tgtd-date').value = S.todayKey();
    fillWalletSelect($('tgtd-wallet'), S.getState().defaultWallet);
    openModal('modal-target-deposit');
  }

  /* -------------------- BIND SEMUA EVENT -------------------- */
  function bindEvents() {
    // Bottom nav
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchView(btn.dataset.view);
      });
    });

    // Header actions
    $('btn-toggle-privacy').addEventListener('click', function () {
      const next = !S.getState().settings.privacy;
      S.updateSettings({ privacy: next });
      applyPrivacyUI();
    });

    $('btn-quick-add').addEventListener('click', function () {
      openTxModal(null);
    });

    // Undo toast
    $('btn-undo-action').addEventListener('click', function () {
      const label = S.undoLastAction();
      if (label) {
        renderCurrentView();
        showToast(`Dibatalkan: ${label}`, false);
      }
    });

    // Close modals
    document.querySelectorAll('[data-close-modal]').forEach(function (el) {
      el.addEventListener('click', function () {
        closeModal(el.dataset.closeModal);
      });
    });

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        document.querySelectorAll('.modal').forEach(function (m) {
          m.hidden = true;
        });
      }
    });

    // --- BUKU ---
    $('badge-darurat-total').addEventListener('click', function () {
      switchView('brankas');
      switchBrankasTab('darurat');
    });

    $('btn-open-transfer').addEventListener('click', openTransferModal);
    $('btn-manage-categories').addEventListener('click', function () {
      renderCategoriesModal();
      openModal('modal-categories');
    });

    $('wallet-strip').addEventListener('click', function (ev) {
      const card = ev.target.closest('[data-wallet]');
      if (!card) return;
      const w = card.dataset.wallet;
      ui.bukuWallet = w;
      if (w !== 'semua') S.setDefaultWallet(w);
      renderBuku();
    });

    $('buku-search-input').addEventListener('input', function (ev) {
      ui.bukuSearch = ev.target.value;
      renderBuku();
    });

    $('buku-search-clear').addEventListener('click', function () {
      ui.bukuSearch = '';
      $('buku-search-input').value = '';
      renderBuku();
    });

    $('buku-type-filter').addEventListener('click', function (ev) {
      const pill = ev.target.closest('[data-filter-type]');
      if (!pill) return;
      ui.bukuType = pill.dataset.filterType;
      $('buku-type-filter').querySelectorAll('.filter-pill').forEach(function (p) {
        p.classList.toggle('is-active', p === pill);
      });
      renderBuku();
    });

    $('buku-category-filter').addEventListener('change', function (ev) {
      ui.bukuCategory = ev.target.value;
      renderBuku();
    });

    $('date-prev').addEventListener('click', function () {
      ui.bukuAllDates = false;
      ui.bukuDate = S.shiftDate(ui.bukuDate, -1);
      renderBuku();
    });

    $('date-next').addEventListener('click', function () {
      ui.bukuAllDates = false;
      ui.bukuDate = S.shiftDate(ui.bukuDate, 1);
      renderBuku();
    });

    $('btn-toggle-all-dates').addEventListener('click', function () {
      ui.bukuAllDates = !ui.bukuAllDates;
      renderBuku();
    });

    $('tx-list').addEventListener('click', function (ev) {
      const item = ev.target.closest('[data-tx-id]');
      if (!item) return;
      const tx = S.getState().transactions.find(function (t) { return t.id === item.dataset.txId; });
      if (tx) openTxModal(tx);
    });

    // --- ASISTEN ---
    $('assistant-persona-btn').addEventListener('click', function () {
      const order = ['santai', 'tegas', 'hemat'];
      const cur = S.getState().settings.persona || 'santai';
      const next = order[(order.indexOf(cur) + 1) % order.length];
      S.updateSettings({ persona: next });
      renderAsisten();
      showToast(`Gaya bicara asisten: ${S.capitalizeWords(next)}`, false);
    });

    $('chat-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      const input = $('chat-input');
      const val = input.value.trim();
      if (!val) return;
      input.value = '';
      submitChatText(val);
    });

    $('chat-quick-chips').addEventListener('click', function (ev) {
      const chip = ev.target.closest('[data-chip]');
      if (!chip) return;
      submitChatText(chip.dataset.chip);
    });

    $('chat-messages').addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-chat-undo-tx]');
      if (!btn) return;
      const txId = btn.dataset.chatUndoTx;
      const msgId = btn.dataset.chatUndoMsg;
      const removed = S.deleteTransaction(txId);
      const msg = S.getState().chat.find(function (m) { return m.id === msgId; });
      if (msg && msg.card) {
        msg.card.undone = true;
        S.save();
      }
      renderAsisten();
      if (removed) {
        showToast(`Transaksi "${removed.label}" dibatalkan.`, true);
      }
    });

    // --- BRANKAS ---
    document.querySelectorAll('[data-brankas]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchBrankasTab(btn.dataset.brankas);
      });
    });

    $('btn-darurat-in').addEventListener('click', function () { openEmergencyModal('in'); });
    $('btn-darurat-out').addEventListener('click', function () { openEmergencyModal('out'); });

    $('btn-add-target').addEventListener('click', function () {
      $('tgt-name').value = '';
      $('tgt-price').value = '';
      $('tgt-start-date').value = S.todayKey();
      $('tgt-note').value = '';
      openModal('modal-target');
    });

    $('target-active-list').addEventListener('click', function (ev) {
      const depBtn = ev.target.closest('[data-target-deposit]');
      if (depBtn) {
        openTargetDepositModal(depBtn.dataset.targetDeposit);
        return;
      }
      const delBtn = ev.target.closest('[data-target-del]');
      if (delBtn) {
        if (confirm('Hapus target barang ini?')) {
          S.deleteTarget(delBtn.dataset.targetDel);
          renderBrankas();
          showToast('Target dihapus.', true);
        }
      }
    });

    $('target-sort-pills').addEventListener('click', function (ev) {
      const pill = ev.target.closest('[data-target-sort]');
      if (!pill) return;
      ui.targetSort = pill.dataset.targetSort;
      renderBrankas();
    });

    $('btn-add-debt').addEventListener('click', function () {
      $('debt-person').value = '';
      $('debt-amount').value = '';
      $('debt-due-date').value = '';
      $('debt-note').value = '';
      fillWalletSelect($('debt-wallet'), S.getState().defaultWallet);
      openModal('modal-debt');
    });

    $('debt-filter-pills').addEventListener('click', function (ev) {
      const pill = ev.target.closest('[data-debt-filter]');
      if (!pill) return;
      ui.debtFilter = pill.dataset.debtFilter;
      renderBrankas();
    });

    $('debt-list').addEventListener('click', function (ev) {
      const settleBtn = ev.target.closest('[data-debt-settle]');
      if (settleBtn) {
        const res = S.settleDebt(settleBtn.dataset.debtSettle, S.getState().defaultWallet, S.todayKey());
        if (res) {
          renderBrankas();
          showToast(`${res.debt.person} ditandai lunas.`, true);
        }
        return;
      }
      const delBtn = ev.target.closest('[data-debt-del]');
      if (delBtn) {
        if (confirm('Hapus catatan hutang/piutang ini?')) {
          S.deleteDebt(delBtn.dataset.debtDel);
          renderBrankas();
          showToast('Catatan dihapus.', true);
        }
      }
    });

    // --- REKAP ---
    document.querySelectorAll('[data-rekap]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchRekapTab(btn.dataset.rekap);
      });
    });

    $('rekap-harian-prev').addEventListener('click', function () {
      ui.rekapHarianDate = S.shiftDate(ui.rekapHarianDate, -1);
      renderRekap();
    });
    $('rekap-harian-next').addEventListener('click', function () {
      ui.rekapHarianDate = S.shiftDate(ui.rekapHarianDate, 1);
      renderRekap();
    });

    $('rekap-mingguan-prev').addEventListener('click', function () {
      ui.rekapMingguanStart = S.shiftDate(ui.rekapMingguanStart, -7);
      renderRekap();
    });
    $('rekap-mingguan-next').addEventListener('click', function () {
      ui.rekapMingguanStart = S.shiftDate(ui.rekapMingguanStart, 7);
      renderRekap();
    });

    $('rekap-bulanan-prev').addEventListener('click', function () {
      ui.rekapBulananKey = S.shiftMonth(ui.rekapBulananKey, -1);
      renderRekap();
    });
    $('rekap-bulanan-next').addEventListener('click', function () {
      ui.rekapBulananKey = S.shiftMonth(ui.rekapBulananKey, 1);
      renderRekap();
    });

    ['harian', 'mingguan', 'bulanan'].forEach(function (kind) {
      const box = $(`${kind}-chart-mode`);
      if (!box) return;
      box.addEventListener('click', function (ev) {
        const btn = ev.target.closest('[data-mode]');
        if (!btn) return;
        ui.chartMode[kind] = btn.dataset.mode;
        renderRekap();
      });
    });

    // Klik arsip untuk loncat ke periode
    $('view-rekap').addEventListener('click', function (ev) {
      const archBtn = ev.target.closest('[data-archive-kind]');
      if (archBtn) {
        const kind = archBtn.dataset.archiveKind;
        const key = archBtn.dataset.archiveKey;
        if (kind === 'harian') ui.rekapHarianDate = key;
        else if (kind === 'mingguan') ui.rekapMingguanStart = key;
        else if (kind === 'bulanan') ui.rekapBulananKey = key;
        renderRekap();
        return;
      }

      const hmBtn = ev.target.closest('[data-hm-date]');
      if (hmBtn) {
        ui.heatmapSelectedDate = hmBtn.dataset.hmDate;
        renderHeatmap();
        return;
      }

      const jumpBtn = ev.target.closest('[data-jump-buku]');
      if (jumpBtn) {
        ui.bukuAllDates = false;
        ui.bukuDate = jumpBtn.dataset.jumpBuku;
        switchView('buku');
      }
    });

    $('yearly-year-select').addEventListener('change', function (ev) {
      ui.rekapYear = Number(ev.target.value);
      renderRekap();
    });

    $('btn-export-png-monthly').addEventListener('click', function () {
      generateSummaryPng('bulanan');
    });
    $('btn-export-png-yearly').addEventListener('click', function () {
      generateSummaryPng('tahunan');
    });

    $('btn-download-png').addEventListener('click', function () {
      if (ui.exportPngBlob) {
        downloadFile(ui.exportPngFilename, ui.exportPngBlob, 'image/png');
      } else if (ui.exportPngDataUrl) {
        const a = document.createElement('a');
        a.href = ui.exportPngDataUrl;
        a.download = ui.exportPngFilename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      showToast(`Gambar ${ui.exportPngFilename} disiapkan.`, false);
    });

    $('btn-share-png').addEventListener('click', async function () {
      if (ui.exportPngBlob && navigator.share && navigator.canShare) {
        const file = new File([ui.exportPngBlob], ui.exportPngFilename, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({ title: 'Ringkasan KAS', files: [file] });
            return;
          } catch (_err) {
            return;
          }
        }
      }
      // Fallback jika WebView tidak mendukung share file
      $('btn-download-png').click();
    });

    // --- JADWAL & BACKUP ---
    $('btn-save-settings').addEventListener('click', function () {
      const dailyLimit = Number($('setting-daily-limit').value) || 0;
      const latteLimit = Number($('setting-latte-limit').value) || 15000;
      S.updateSettings({ dailyLimit: dailyLimit, latteLimit: latteLimit });
      showToast('Pengaturan batas & detektor disimpan.', false);
    });

    $('btn-test-notif').addEventListener('click', async function () {
      const res = await S.sendTestNotification();
      const statusEl = $('notif-status-text');
      if (res.ok) {
        statusEl.textContent = 'Notifikasi uji dikirim ke HP Android! Seharusnya muncul dalam 1–2 detik.';
        showToast('Notifikasi uji terkirim.', false);
      } else if (res.reason === 'browser') {
        statusEl.textContent = `Pratinjau pesan (notifikasi aktif di APK Android): "${res.preview}"`;
        showToast('Di browser hanya tampil pratinjau; aktif penuh di APK.', false);
      } else if (res.reason === 'denied') {
        statusEl.textContent = 'Izin notifikasi belum diaktifkan. Izinkan di Setelan HP → Aplikasi → KAS.';
        showToast('Izin notifikasi ditolak.', false);
      } else {
        statusEl.textContent = `Gagal menjadwalkan notifikasi: ${res.reason}`;
      }
    });

    $('btn-export-json').addEventListener('click', function () {
      downloadFile(`kas-backup-${S.todayKey()}.json`, S.exportJSONString(), 'application/json');
      showToast('Backup JSON diunduh.', false);
    });

    $('btn-export-csv').addEventListener('click', function () {
      downloadFile(`kas-transaksi-${S.todayKey()}.csv`, S.exportCSVString(), 'text/csv;charset=utf-8');
      showToast('Data CSV diunduh.', false);
    });

    $('btn-import-json').addEventListener('click', function () {
      $('import-json-input').click();
    });

    $('import-json-input').addEventListener('change', function (ev) {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        const res = S.importJSONString(String(reader.result || ''));
        if (res.ok) {
          renderCurrentView();
          showToast(`Berhasil restore ${res.count} transaksi.`, true);
        } else {
          showToast(res.error || 'Gagal restore JSON.', false);
        }
      };
      reader.readAsText(file);
      ev.target.value = '';
    });

    $('btn-load-sample').addEventListener('click', function () {
      if (confirm('Muat data contoh? Data saat ini akan diganti (bisa di-Undo).')) {
        S.loadSampleData();
        renderCurrentView();
        showToast('Data contoh berhasil dimuat.', true);
      }
    });

    $('btn-clear-all').addEventListener('click', function () {
      if (confirm('Yakin hapus SEMUA data aplikasi KAS? Pastikan sudah Export JSON dulu.')) {
        S.clearAllData();
        renderCurrentView();
        showToast('Semua data dikosongkan.', true);
      }
    });

    // --- FORM MODAL 1: TRANSAKSI TAMBAH/EDIT ---
    $('tx-type-tabs').addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-tx-type]');
      if (!btn) return;
      const nextType = btn.dataset.txType;
      $('tx-type').value = nextType;
      $('tx-type-tabs').querySelectorAll('.seg-tab').forEach(function (b) {
        b.classList.toggle('is-active', b === btn);
      });
      fillCategorySelect($('tx-category'), nextType, '', false);
    });

    $('btn-tx-new-cat').addEventListener('click', function () {
      renderCategoriesModal();
      openModal('modal-categories');
    });

    $('form-tx').addEventListener('submit', function (ev) {
      ev.preventDefault();
      const editId = $('tx-edit-id').value;
      const type = $('tx-type').value;
      const label = $('tx-label').value.trim();
      const amount = Math.round(Number($('tx-amount').value) || 0);
      const category = $('tx-category').value || 'Lainnya';
      const wallet = $('tx-wallet').value || S.getState().defaultWallet;
      const date = $('tx-date').value || S.todayKey();
      const note = $('tx-note').value.trim();

      if (!label || amount <= 0) {
        showToast('Nama transaksi dan nominal wajib diisi.', false);
        return;
      }

      if (editId) {
        S.updateTransaction(editId, { label: label, amount: amount, category: category, wallet: wallet, date: date, note: note, type: type });
        closeModal('modal-tx');
        renderCurrentView();
        showToast(`"${label}" diperbarui.`, true);
      } else {
        S.addTransaction({ type: type, label: label, amount: amount, category: category, wallet: wallet, date: date, note: note });
        closeModal('modal-tx');
        renderCurrentView();
        showToast(`"${label}" ditambahkan.`, true);
      }
    });

    $('btn-tx-delete').addEventListener('click', function () {
      const editId = $('tx-edit-id').value;
      if (!editId) return;
      const removed = S.deleteTransaction(editId);
      closeModal('modal-tx');
      renderCurrentView();
      if (removed) {
        showToast(`"${removed.label}" dihapus.`, true);
      }
    });

    // --- FORM MODAL 2: TRANSFER ---
    $('form-transfer').addEventListener('submit', function (ev) {
      ev.preventDefault();
      const res = S.addTransfer({
        fromWallet: $('trf-from').value,
        toWallet: $('trf-to').value,
        amount: Number($('trf-amount').value),
        date: $('trf-date').value || S.todayKey(),
        note: $('trf-note').value.trim()
      });
      if (!res.ok) {
        showToast(res.error, false);
        return;
      }
      closeModal('modal-transfer');
      renderCurrentView();
      showToast('Transfer antar dompet berhasil.', true);
    });

    // --- FORM MODAL 3: KATEGORI KUSTOM ---
    $('form-add-category').addEventListener('submit', function (ev) {
      ev.preventDefault();
      const name = $('cat-new-name').value.trim();
      const type = $('cat-new-type').value;
      const res = S.addCustomCategory(name, type);
      if (!res.ok) {
        showToast(res.error, false);
        return;
      }
      $('cat-new-name').value = '';
      renderCategoriesModal();
      fillCategorySelect($('tx-category'), $('tx-type').value === 'masuk' ? 'masuk' : 'keluar', res.name, false);
      renderCurrentView();
      showToast(`Kategori "${res.name}" ditambahkan.`, true);
    });

    $('cat-list-custom').addEventListener('click', function (ev) {
      const del = ev.target.closest('[data-del-cat]');
      if (!del) return;
      S.deleteCustomCategory(del.dataset.delCat);
      renderCategoriesModal();
      renderCurrentView();
      showToast('Kategori kustom dihapus.', true);
    });

    // --- FORM MODAL 4: DANA DARURAT ---
    $('form-emergency').addEventListener('submit', function (ev) {
      ev.preventDefault();
      const res = S.addEmergencyEntry({
        type: $('em-type').value,
        amount: Number($('em-amount').value),
        wallet: $('em-wallet').value,
        date: $('em-date').value || S.todayKey(),
        reason: $('em-reason').value.trim()
      });
      if (!res.ok) {
        showToast(res.error, false);
        return;
      }
      closeModal('modal-emergency');
      renderCurrentView();
      showToast(res.log.type === 'in' ? 'Setoran Dana Darurat tersimpan.' : 'Penarikan Dana Darurat tercatat.', true);
    });

    // --- FORM MODAL 5: TARGET BARU ---
    $('form-target').addEventListener('submit', function (ev) {
      ev.preventDefault();
      const res = S.addTarget({
        name: $('tgt-name').value.trim(),
        price: Number($('tgt-price').value),
        startDate: $('tgt-start-date').value || S.todayKey(),
        note: $('tgt-note').value.trim()
      });
      if (!res.ok) {
        showToast(res.error, false);
        return;
      }
      closeModal('modal-target');
      renderBrankas();
      showToast(`Target "${res.target.name}" dibuat.`, true);
    });

    // --- FORM MODAL 6: SETOR TARGET ---
    $('form-target-deposit').addEventListener('submit', function (ev) {
      ev.preventDefault();
      const res = S.depositTarget(
        $('tgtd-id').value,
        Number($('tgtd-amount').value),
        $('tgtd-wallet').value,
        $('tgtd-date').value || S.todayKey()
      );
      if (!res.ok) {
        showToast(res.error, false);
        return;
      }
      closeModal('modal-target-deposit');
      renderCurrentView();
      if (res.completed) {
        showToast(`Selamat! "${res.target.name}" selesai dalam ${S.formatDurationDays(res.target.durationDays)}!`, true);
      } else {
        showToast(`Tabungan "${res.target.name}" bertambah.`, true);
      }
    });

    // --- FORM MODAL 7: HUTANG/PIUTANG ---
    $('form-debt').addEventListener('submit', function (ev) {
      ev.preventDefault();
      const res = S.addDebt({
        type: $('debt-type').value,
        wallet: $('debt-wallet').value,
        person: $('debt-person').value.trim(),
        amount: Number($('debt-amount').value),
        dueDate: $('debt-due-date').value || '',
        note: $('debt-note').value.trim(),
        date: S.todayKey()
      });
      if (!res.ok) {
        showToast(res.error, false);
        return;
      }
      closeModal('modal-debt');
      renderCurrentView();
      showToast(`Catatan ${res.debt.type} ${res.debt.person} disimpan.`, true);
    });

    // Cek pergantian hari/tahun setiap kali aplikasi dibuka ulang dari background
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        const notices = S.ensureRollovers();
        if (notices.length) {
          S.addChatMessage('bot', notices.join('\n'));
        }
        renderCurrentView();
      }
    });
  }

  /* -------------------- STARTUP -------------------- */
  function startApp() {
    S.init();
    const state = S.getState();

    // Tampilkan pemberitahuan auto-rekap / arsip tahunan di Asisten bila baru berganti hari/tahun
    if (state.uiMeta && state.uiMeta.lastRolloverNotice) {
      S.addChatMessage('bot', state.uiMeta.lastRolloverNotice);
      state.uiMeta.lastRolloverNotice = null;
      S.save();
    }

    bindEvents();
    renderCurrentView();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startApp);
  } else {
    startApp();
  }
})(window);
