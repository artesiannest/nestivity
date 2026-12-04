'use strict';

(() => {
  const config = window.NESTIVITY_CONFIG || {};
  const endpoint = String(config.supabaseUrl || '').trim().replace(/\/+$/, '');
  const key = String(config.supabasePublishableKey || '').trim();
  const configured = /^https:\/\/[^/?#]+$/.test(endpoint) && Boolean(key);
  const authKey = KEY + ':auth:' + endpoint;
  const reminders = { days:1, timezone:'Asia/Jakarta' };
  const zones = [['Asia/Jakarta','WIB'], ['Asia/Makassar','WITA'], ['Asia/Jayapura','WIT']];
  const authScreen = document.querySelector('#auth-screen');
  const launcher = document.querySelector('#clarra-launch');
  const channel = 'nestivity-cloud:' + endpoint + ':' + KEY;
  let account = null;
  let session = null;
  let revision = 0;
  let dirty = false;
  let sequence = 0;
  let generation = 0;
  let timer;
  let writeJob;
  let readJob;
  let refreshJob;
  let conflict = null;
  let storageOk = true;
  let syncLabel = 'Menghubungkan…';
  let pushEnabled = null;
  let pushBusy = false;
  let messages = [];
  let sending = false;
  let chatError = '';
  let chatDraft = '';
  let pendingBreakdown = null;
  let breakdown = newBreakdown();

  function newBreakdown() {
    return { projectId:null, focus:'', tasks:[], busy:false, ready:false, error:'', added:0 };
  }

  const parse = name => {
    try { return JSON.parse(localStorage.getItem(name)); } catch { return null; }
  };
  const cacheKey = () => KEY + ':workspace:' + endpoint + ':' + account?.id;
  const pendingSave = () => dirty || Boolean(writeJob);
  function setSync(label) {
    syncLabel = label;
    paintStatus();
  }
  function paintStatus() {
    const top = document.querySelector('.top-actions');
    let badge = document.querySelector('#cloud-badge');
    if (!top || !configured) return;
    if (!badge) {
      badge = document.createElement('a');
      badge.id = 'cloud-badge';
      badge.href = '#pengaturan';
      badge.className = 'chip sync-badge';
      top.prepend(badge);
    }
    badge.textContent = syncLabel;
    const detail = document.querySelector('#sync-detail');
    if (detail) detail.textContent = syncLabel;
    const actions = document.querySelector('#sync-conflict');
    if (actions) actions.hidden = !conflict;
    const description = document.querySelector('#cloud-account');
    if (description) description.textContent = account?.email || '';
  }

  function storeSession(data) {
    session = data?.access_token && data?.refresh_token && data?.user?.id
      ? { ...data, expires_at:Number(data.expires_at) || Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600) }
      : null;
    try {
      if (session) localStorage.setItem(authKey, JSON.stringify(session));
      else localStorage.removeItem(authKey);
    } catch { /* Login still works for the current tab. */ }
    return session;
  }

  async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
    const response = await fetch(endpoint + path, {
      method, signal:AbortSignal.timeout(30000),
      headers:{ apikey:key, ...(token ? { Authorization:'Bearer ' + token } : {}),
        ...(body === undefined ? {} : { 'Content-Type':'application/json' }), ...headers },
      body:body === undefined ? undefined : JSON.stringify(body),
    });
    const raw = await response.text();
    let result;
    if (raw) {
      try { result = JSON.parse(raw); } catch { result = null; }
    }
    if (!response.ok) {
      const error = new Error(result?.error_description || result?.msg || result?.message ||
        (typeof result?.error === 'string' ? result.error : '') || 'Layanan Supabase tidak dapat diakses.');
      error.status = response.status;
      throw error;
    }
    return result;
  }

  async function accessToken(forceRefresh = false) {
    if (!session) throw new Error('Silakan login kembali.');
    if (!forceRefresh && session.expires_at * 1000 > Date.now() + 45000) return session.access_token;
    if (refreshJob) return refreshJob;
    const original = session;
    const stamp = generation;
    const refresh = async () => {
      if (stamp !== generation || !session) throw new Error('Sesi telah berubah.');
      const shared = parse(authKey);
      if (shared?.user?.id === original.user.id && shared.refresh_token !== original.refresh_token &&
          shared.expires_at * 1000 > Date.now() + 45000) {
        session = shared;
        return shared.access_token;
      }
      const result = await call('/auth/v1/token?grant_type=refresh_token', {
        method:'POST', body:{ refresh_token:original.refresh_token },
      });
      if (stamp !== generation || !session) throw new Error('Sesi telah berubah.');
      if (!storeSession(result)) throw new Error('Silakan login kembali.');
      return session.access_token;
    };
    refreshJob = (navigator.locks ? navigator.locks.request(channel + ':refresh', refresh) : refresh())
      .finally(() => { refreshJob = null; });
    return refreshJob;
  }

  async function authenticated(path, options) {
    const stamp = generation;
    const token = await accessToken();
    if (stamp !== generation) throw new Error('Sesi telah berubah.');
    try {
      return await call(path, { ...options, token });
    } catch (error) {
      if (error.status !== 401 || stamp !== generation) throw error;
      const fresh = await accessToken(true);
      if (stamp !== generation) throw new Error('Sesi telah berubah.');
      return call(path, { ...options, token:fresh });
    }
  }

  function cache() {
    if (!account) return false;
    try {
      localStorage.setItem(cacheKey(), JSON.stringify({ revision, dirty, payload:db }));
      storageOk = true;
    } catch {
      storageOk = false;
      notify('Penyimpanan lokal penuh. Unduh cadangan jika sinkronisasi belum selesai.');
    }
    return storageOk;
  }

  function persist() {
    if (!account) return false;
    sequence += 1;
    dirty = true;
    cache();
    if (!conflict) {
      setSync('Menunggu sinkronisasi');
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), 350);
    }
    // The active session can continue in memory while a network write is pending.
    return storageOk;
  }

  async function serverState() {
    const userId = account?.id;
    const result = await authenticated('/rest/v1/nestivity_workspaces?select=payload,revision&user_id=eq.' +
      encodeURIComponent(userId));
    const row = result?.[0];
    return row ? { revision:Number(row.revision), payload:validate(row.payload) } : { revision:0, payload:initial() };
  }
  function accept(row) {
    revision = row.revision;
    db = row.payload;
    dirty = false;
    conflict = null;
    cache();
    setSync(revision ? 'Tersinkron' : 'Akun siap');
    if (!dialog.open) render();
  }
  async function flush() {
    if (writeJob) return writeJob;
    if (!account || conflict || !dirty) return Boolean(account && !conflict);
    if (!navigator.onLine) { setSync('Offline · Menunggu sinkronisasi'); return false; }
    const stamp = generation;
    const sentSequence = sequence;
    const attempted = JSON.parse(JSON.stringify(db));
    const expected = revision;
    writeJob = (async () => {
      try {
        setSync('Menyinkronkan…');
        const saved = await authenticated('/rest/v1/rpc/nestivity_save', {
          method:'POST', body:{ p_revision:expected, p_payload:attempted },
        });
        if (stamp !== generation) return false;
        if (saved == null) {
          const latest = await serverState();
          if (stamp !== generation) return false;
          if (canonical(latest.payload) === canonical(attempted)) {
            // The original write may have completed even if its response was lost.
            revision = latest.revision;
          } else {
            conflict = latest;
            setSync('Perubahan dari perangkat lain');
            return false;
          }
        } else revision = Number(saved);
        dirty = sentSequence !== sequence;
        cache();
        setSync(dirty ? 'Menunggu sinkronisasi' : 'Tersinkron');
        return !dirty;
      } catch (error) {
        if (stamp === generation) {
          setSync(error.status === 401 || error.status === 400 && /refresh/i.test(error.message)
            ? 'Sesi perlu login ulang' : 'Perubahan belum tersinkron');
        }
        return false;
      }
    })().finally(() => {
      writeJob = null;
      if (stamp === generation && sentSequence !== sequence && !conflict && dirty) {
        clearTimeout(timer);
        timer = setTimeout(() => void flush(), 350);
      }
    });
    return writeJob;
  }

  function canonical(value) {
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.keys(value)
      .filter(k => value[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
    return JSON.stringify(value);
  }

  async function pull({ force = false } = {}) {
    if (!account || readJob || writeJob) return;
    if (!navigator.onLine) { setSync('Mode offline'); return; }
    if (!force && (dialog.open || document.activeElement?.matches('input, textarea, select') || sending)) return;
    if (dirty && !conflict) { await flush(); return; }
    const stamp = generation;
    const startSequence = sequence;
    readJob = (async () => {
      try {
        const row = await serverState();
        if (stamp !== generation || startSequence !== sequence || writeJob) return;
        if (!force && (dialog.open || document.activeElement?.matches('input, textarea, select') || sending)) return;
        if (conflict) {
          conflict = row;
          setSync('Perubahan dari perangkat lain');
        } else if (!dirty && (revision !== row.revision || force)) accept(row);
        else if (!dirty) setSync(revision ? 'Tersinkron' : 'Akun siap');
      } catch {
        if (stamp === generation) setSync('Supabase belum terhubung');
      }
    })().finally(() => { readJob = null; });
    return readJob;
  }

  const supportedPush = () => window.isSecureContext && 'serviceWorker' in navigator &&
    'PushManager' in window && 'Notification' in window;
  const registration = window.NestPWA.registration;
  async function checkPush() {
    if (!account) return;
    const stamp = generation;
    try {
      const sub = await (await registration)?.pushManager.getSubscription();
      const rows = sub && await authenticated('/rest/v1/nestivity_push_devices?select=endpoint&endpoint=eq.' +
        encodeURIComponent(sub.endpoint));
      if (stamp !== generation) return;
      pushEnabled = Boolean(rows?.length);
    } catch {
      if (stamp !== generation) return;
      pushEnabled = null;
    }
    paintPush();
  }
  function paintPush() {
    const control = document.querySelector('#push-control');
    if (!control) return;
    control.disabled = pushBusy || !supportedPush() || !configured || !account;
    control.textContent = pushBusy ? 'Memproses…' : pushEnabled ? 'Nonaktifkan di perangkat ini' : 'Aktifkan di perangkat ini';
    const check = document.querySelector('#push-status');
    if (check) check.textContent = !supportedPush() ? 'Web Push belum tersedia di browser ini.' :
      pushEnabled ? 'Notifikasi aktif di perangkat ini.' : 'Aktifkan izin browser untuk menerima pengingat saat tab tertutup.';
  }
  function keyBytes(value) {
    return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), char => char.charCodeAt(0));
  }
  async function togglePush() {
    if (pushBusy || !account) return;
    const stamp = generation;
    pushBusy = true;
    paintPush();
    try {
      const disabling = pushEnabled === true;
      const value = String(config.vapidPublicKey || '').trim();
      if (!disabling && !/^[A-Za-z0-9_-]{87}$/.test(value)) {
        throw new Error('Isi VAPID public key di config.js terlebih dahulu.');
      }
      if (!disabling && await Notification.requestPermission() !== 'granted') {
        throw new Error('Izin notifikasi belum diberikan. Periksa pengaturan situs di browser.');
      }
      const worker = await registration;
      if (!worker || stamp !== generation) throw new Error('Notifikasi browser belum siap.');
      let subscription = await worker.pushManager.getSubscription();
      if (disabling) {
        if (subscription) {
          await authenticated('/rest/v1/nestivity_push_devices?endpoint=eq.' + encodeURIComponent(subscription.endpoint),
            { method:'DELETE' });
          await subscription.unsubscribe();
        }
        pushEnabled = false;
        notify('Notifikasi Clarra dinonaktifkan di perangkat ini.');
        return;
      }
      if (!revision && !dirty) persist();
      if (!await flush()) throw new Error('Sinkronkan ruang kerja sebelum mengaktifkan notifikasi.');
      if (stamp !== generation) return;
      const newKey = keyBytes(value);
      if (subscription && subscription.options.applicationServerKey &&
          String(new Uint8Array(subscription.options.applicationServerKey)) !== String(newKey)) {
        await subscription.unsubscribe();
        subscription = null;
      }
      if (!subscription) subscription = await worker.pushManager.subscribe({
        userVisibleOnly:true, applicationServerKey:newKey,
      });
      const entry = subscription.toJSON();
      const register = () => authenticated('/rest/v1/nestivity_push_devices?on_conflict=endpoint', {
        method:'POST', headers:{ Prefer:'resolution=merge-duplicates,return=minimal' },
        body:{ endpoint:entry.endpoint, p256dh:entry.keys.p256dh, auth_key:entry.keys.auth },
      });
      try { await register(); } catch (error) {
        if (![403,409].includes(error.status) || stamp !== generation) throw error;
        await subscription.unsubscribe();
        subscription = await worker.pushManager.subscribe({ userVisibleOnly:true, applicationServerKey:newKey });
        const next = subscription.toJSON();
        await authenticated('/rest/v1/nestivity_push_devices', {
          method:'POST', body:{ endpoint:next.endpoint, p256dh:next.keys.p256dh, auth_key:next.keys.auth },
        });
      }
      if (stamp !== generation) return;
      pushEnabled = true;
      notify('Notifikasi Clarra aktif di perangkat ini.');
    } catch (error) {
      if (stamp === generation) notify(error.message || 'Notifikasi belum bisa diaktifkan.');
    } finally {
      if (stamp === generation) { pushBusy = false; paintPush(); }
    }
  }

  function showLogin(message = '') {
    closeMenu({ restoreFocus:false });
    document.body.classList.add('cloud-locked');
    authScreen.hidden = false;
    authScreen.innerHTML = '<div class="auth-card"><img src="./assets/logo.png" alt="" width="58" height="58">' +
      '<h1>Nestivity</h1><p class="muted">Masuk ke ruang kerja pribadimu.</p>' +
      '<form id="cloud-login" class="form-grid"><label>Email<input type="email" name="email" autocomplete="username" required></label>' +
      '<label>Kata sandi<input type="password" name="password" autocomplete="current-password" required></label>' +
      '<button class="button primary" type="submit">Masuk</button><p id="auth-result" class="auth-result" role="status">' +
      e(message) + '</p></form></div>';
    window.NestPWA.hideLoading();
  }

  async function enter(user, offline = false) {
    window.NestPWA.showLoading('Membuka ruang kerja…');
    try {
      await openWorkspace(user, offline);
    } finally {
      window.NestPWA.hideLoading();
    }
  }

  async function openWorkspace(user, offline) {
    generation += 1;
    account = user;
    revision = 0;
    sequence = 0;
    dirty = false;
    conflict = null;
    messages = [];
    chatError = '';
    chatDraft = '';
    breakdown = newBreakdown();
    pendingBreakdown = null;
    pushEnabled = null;
    pushBusy = false;
    db = initial();
    const saved = parse(cacheKey());
    if (saved) {
      try {
        db = validate(saved.payload);
        revision = Number(saved.revision) || 0;
        dirty = Boolean(saved.dirty);
      } catch { /* A valid remote copy can still be loaded. */ }
    }
    if (offline) setSync(dirty ? 'Offline · Menunggu sinkronisasi' : 'Mode offline');
    else {
      setSync('Menghubungkan…');
      if (dirty) await flush();
      else await pull({ force:true });
    }
    authScreen.hidden = true;
    document.body.classList.remove('cloud-locked');
    render();
    if (!offline) void checkPush();
  }

  async function signOut(remote = true) {
    if (!account) return;
    if (dirty && !cache()) {
      notify('Unduh cadangan sebelum keluar. Perubahan masih tersimpan dalam tab ini.');
      return;
    }
    if (remote && pendingSave() && !conflict) await flush();
    const token = session?.access_token;
    // Always release the application lock locally, even when the server is offline.
    generation += 1;
    clearTimeout(timer);
    account = null;
    session = null;
    conflict = null;
    dirty = false;
    messages = [];
    chatDraft = '';
    breakdown = newBreakdown();
    pendingBreakdown = null;
    sending = false;
    db = initial();
    if (dialog.open) dialog.close();
    if (remote) storeSession(null);
    showLogin();
    if (remote && token) {
      try { await call('/auth/v1/logout?scope=local', { method:'POST', token }); }
      catch { /* The local session has already been cleared. */ }
    }
  }

  function settingsView() {
    if (!configured) return panel('Sinkronisasi Supabase',
      '<p class="muted">Mode lokal. Isi konfigurasi Supabase untuk mengaktifkan login, sinkronisasi, dan Clarra.</p>');
    const legacy = parse(KEY);
    const hasLegacy = legacy?.version === 1 && ['tasks','projects','notes','stickies','sessions']
      .some(name => legacy[name]?.length) || legacy?.active || legacy?.finance || legacy?.businesses?.length;
    return panel('Akun & Sinkronisasi', '<div class="stack"><p id="cloud-account" class="muted"></p>' +
      '<p id="sync-detail" role="status">' + e(syncLabel) + '</p>' +
      '<div id="sync-conflict" class="conflict-box"' + (conflict ? '' : ' hidden') +
      '><p>Dua perangkat mengubah data sebelum sempat tersinkron. Pilih versi yang akan dipakai. Nestivity akan mengunduh cadangan perubahan yang sedang terbuka saat kamu memilih versi Supabase.</p>' +
      '<div class="toolbar"><button class="button secondary" data-cloud="server">Gunakan versi Supabase</button>' +
      '<button class="button danger" data-cloud="device">Gunakan versi perangkat ini</button></div></div>' +
      '<div class="toolbar"><button class="button secondary" data-cloud="sync">Sinkronkan sekarang</button>' +
      (hasLegacy ? '<button class="button" data-cloud="legacy">Impor data dari versi lokal</button>' : '') +
      '<button class="button subtle" data-cloud="logout">Keluar</button></div></div>');
  }

  function dateInZone(zone) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit',
    }).formatToParts(new Date());
    return ['year','month','day'].map(kind => parts.find(part => part.type === kind)?.value).join('-');
  }
  function upcomingView() {
    const settings = db.settings.reminder || reminders;
    const today = fromKey(dateInZone(settings.timezone));
    const first = dateKey(plusDays(today,1));
    const last = dateKey(plusDays(today,settings.days));
    const within = day => day && day >= first && day <= last;
    const tasks = db.tasks.filter(t => !done(t) && isVisible(t) && (within(t.scheduled) || within(t.deadline)));
    const eventDate = task => [task.scheduled,task.deadline].filter(within).sort()[0];
    tasks.sort((a,b) => eventDate(a).localeCompare(eventDate(b)));
    return (tasks.map(task => taskRow(task, false)).join('') ||
      empty('Belum ada tugas dalam periode pengingat ini.', 'calendar'));
  }
  const portrait = '<img class="clarra-avatar" src="./assets/clarra.webp" alt="" width="40" height="40">';
  function messageView() {
    const greetings = { role:'assistant', content:'Hai, ' + db.settings.name +
      '! Aku Clarra. Kamu bisa tanya soal tugas mendatang, tenggat, atau prioritas kerja.' };
    return [greetings,...messages].map(message => '<div class="clarra-message ' +
      (message.role === 'user' ? 'clarra-user' : 'clarra-assistant') + '">' +
      (message.role === 'assistant' ? portrait : '') +
      '<div><strong class="small">' + (message.role === 'user' ? 'Nestiara' : 'Clarra') + '</strong>' +
      (message.role === 'assistant' ? '<div class="clarra-answer">' + window.NestClarraFormat.render(message.content,e) + '</div>' :
        '<p>' + e(message.content) + '</p>') +
      (message.review === breakdown && breakdown.tasks.length ? '<button type="button" class="button secondary clarra-review-link" data-cloud="show-breakdown">Lihat Rancangan Tugas</button>' : '') +
      '</div></div>').join('') +
      (sending ? '<p class="small muted">Clarra sedang menyiapkan jawaban…</p>' : '') +
      (chatError ? '<div class="clarra-error" role="alert">' + e(chatError) + '</div>' : '');
  }
  const breakdownTitle = value => value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();

  function breakdownPanel(enabled) {
    const activeProjects = openProjects();
    const shortcut = activeProjects.find(project => project.id === route()[1]);
    const selected = breakdown.projectId ?? shortcut?.id ?? '';
    const status = breakdown.error ? '<p class="clarra-error" role="alert">' + e(breakdown.error) + '</p>' :
      breakdown.added ? '<p class="small muted" role="status">' + breakdown.added + ' tugas ditambahkan ke proyek.</p>' :
      breakdown.ready && !breakdown.tasks.length ? '<p class="small muted" role="status">Belum ada saran tugas baru. Coba tambahkan fokus yang lebih spesifik.</p>' : '';
    const controls = !enabled ? '<p class="muted">Masuk dengan akun Supabase untuk membuat breakdown.</p>' : !activeProjects.length
      ? '<p class="muted">Daftarkan proyek terlebih dahulu.</p><a href="#proyek" class="button secondary">Buka Proyek</a>'
      : '<form id="clarra-breakdown" class="stack"><fieldset' + (breakdown.busy ? ' disabled' : '') + '>' +
      '<label>Proyek<select name="projectId" required>' + options([['','Pilih proyek'], ...activeProjects.map(project =>
        [project.id,project.name + (project.deadline ? ' · ' + dayLabel(project.deadline) : '')])],selected) + '</select></label>' +
      area('focus','Fokus tambahan (opsional)',breakdown.focus,'rows="2" maxlength="750" placeholder="Misalnya: dahulukan persiapan konten dan jadwal publikasi"') +
      '<button type="submit" class="button primary">' + (breakdown.busy ? 'Clarra sedang menyusun…' : 'Buat Breakdown') +
      '</button></fieldset></form>';
    const review = breakdown.tasks.length ? '<form id="clarra-add-tasks" class="stack">' +
      '<p class="small muted">Centang tugas yang ingin dimasukkan ke proyek.</p><ol class="clarra-breakdown-list">' +
      breakdown.tasks.map((task,index) => '<li><label><input type="checkbox" name="task" value="' + index + '"' +
        (task.selected ? ' checked' : '') + '><span><strong>' + e(task.title) + '</strong>' +
        (task.description ? '<span>' + e(task.description) + '</span>' : '') +
        '<small>' + e([task.priority,task.scheduled && 'Kerjakan ' + dayLabel(task.scheduled),
          task.deadline && 'Tenggat ' + dayLabel(task.deadline)].filter(Boolean).join(' · ')) + '</small></span></label></li>').join('') +
      '</ol><button type="submit" class="button primary"' + (breakdown.busy ? ' disabled' : '') + '>Tambahkan Tugas Terpilih</button></form>' : '';
    const link = breakdown.added ? '<a href="#proyek/' + e(breakdown.projectId) + '" class="button secondary">Lihat Board Proyek</a>' : '';
    return panel('Breakdown Proyek', '<div class="clarra-breakdown-content">' + controls + status + review + link + '</div>', '', 'clarra-breakdown-panel','check');
  }

  function refreshBreakdown() {
    if (route()[0] !== 'clarra') return;
    const current = document.querySelector('#clarra-breakdown-panel');
    if (current) current.outerHTML = breakdownPanel(configured && account);
  }

  async function planBreakdown(projectId, focus) {
    if (!account || breakdown.busy) return null;
    focus = trim(focus,750);
    const stamp = generation;
    const currentPlan = { ...newBreakdown(), projectId, focus, busy:true };
    breakdown = currentPlan;
    const isCurrent = () => stamp === generation && breakdown === currentPlan;
    refreshBreakdown();
    try {
      if (!navigator.onLine) throw new Error('Sambungkan internet untuk membuat breakdown.');
      if (conflict || (pendingSave() && !await flush())) {
        throw new Error('Sinkronkan proyek terlebih dahulu sebelum membuat breakdown.');
      }
      if (!isCurrent()) return;
      const result = await authenticated('/functions/v1/clarra-chat', { method:'POST',
        body:{ mode:'breakdown', projectId, focus } });
      if (!isCurrent()) return;
      if (result.projectId !== projectId || !Array.isArray(result.tasks)) {
        throw new Error('Breakdown belum tersedia. Pastikan Edge Function Clarra sudah diperbarui.');
      }
      breakdown.tasks = result.tasks.slice(0,10).filter(task => typeof task?.title === 'string' && task.title.trim())
        .map(task => ({ ...task, selected:true }));
      breakdown.ready = true;
    } catch (error) {
      if (isCurrent()) breakdown.error = error.message || 'Breakdown gagal dibuat.';
    } finally {
      if (isCurrent()) { breakdown.busy = false; refreshBreakdown(); }
    }
    return isCurrent() ? currentPlan : null;
  }

  function addBreakdownTasks() {
    if (!account || breakdown.busy) return;
    const project = openProjects().find(item => item.id === breakdown.projectId);
    const picked = breakdown.tasks.filter(task => task.selected);
    if (!project || !picked.length || conflict) {
      breakdown.error = !project ? 'Proyek tidak tersedia atau sudah diarsipkan.' :
        conflict ? 'Selesaikan konflik sinkronisasi sebelum menambahkan tugas.' : 'Pilih minimal satu tugas.';
      refreshBreakdown();
      return;
    }
    const titles = new Set(projectTasks(project.id).map(task => breakdownTitle(task.title)));
    const today = dateKey();
    const validDate = (value, limit) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      value >= today && (!limit || value <= limit) && Number.isFinite(+fromKey(value)) && dateKey(fromKey(value)) === value ? value : '';
    const added = [];
    for (const candidate of picked) {
      const title = trim(candidate.title,120);
      const key = breakdownTitle(title);
      if (!title || titles.has(key)) continue;
      titles.add(key);
      const deadline = validDate(candidate.deadline,project.deadline);
      added.push({ id:uid(),title,project:project.id,status:states[0],completed:null,subtasks:[],
        priority:priorities.includes(candidate.priority) ? candidate.priority : priorities[0],
        description:trim(candidate.description,500), deadline,
        scheduled:validDate(candidate.scheduled,deadline || project.deadline) });
    }
    breakdown.added += added.length;
    breakdown.tasks = breakdown.tasks.filter(task => !titles.has(breakdownTitle(task.title)));
    breakdown.error = added.length ? '' : 'Tugas terpilih sudah ada di proyek.';
    if (!added.length) { refreshBreakdown(); return; }
    db.tasks.push(...added);
    commit(added.length + ' tugas ditambahkan.');
    void flush();
  }

  function chatProjectPicker() {
    if (!pendingBreakdown || !openProjects().length) return '';
    return '<form class="clarra-project-picker" id="clarra-chat-project">' +
      '<label>Pilih proyek untuk breakdown<select name="projectId" required>' +
      options([['','Pilih proyek'],...openProjects().map(project => [project.id,project.name])],'') +
      '</select></label><button type="submit" class="button primary">Buat Breakdown</button>' +
      '<button type="button" class="button subtle" data-cloud="cancel-project-picker">Batal</button></form>';
  }

  const normalizeProjectText = value => value.normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();

  function chatBreakdownIntent(question) {
    const text = normalizeProjectText(question);
    const projects = openProjects();
    const exact = projects.filter(project => normalizeProjectText(project.name) === text);
    if (pendingBreakdown && exact.length === 1) return { focus:pendingBreakdown, project:exact[0] };
    const action = /\b(?:buat(?:kan)?|bikin(?:kan)?|susun(?:kan)?|pecah(?:kan)?|uraikan|rincikan|tambahkan|generate|create)\b/.test(text);
    const breakdownWord = /\b(?:break\s?down(?:nya)?|rincian tugas(?:nya)?|list tasks?(?:nya)?|daftar (?:tugas|tasks?)(?:nya)?)\b/.test(text);
    const taskWord = /\b(?:(?:tasks?|tugas)(?:nya)?|to do(?: list)?)\b/.test(text);
    if (!action && !/^(?:(?:tolong|bantu|bisa)\s+)*(?:break\s?down|list tasks?|rincian tugas)(?:nya)?\b/.test(text)) return null;
    if (!breakdownWord && !(taskWord && /\b(?:buat(?:kan)?|bikin(?:kan)?|pecah(?:kan)?|uraikan|rincikan|tambahkan|generate|create)\b/.test(text))) return null;
    const padded = ' ' + text + ' ';
    const matches = projects.flatMap(project => {
      const name = normalizeProjectText(project.name);
      const phrase = ' ' + name + ' ';
      if (!name) return [];
      const spans = [];
      let from = 0;
      for (let start; (start = padded.indexOf(phrase,from)) !== -1; from = start + 1) {
        spans.push([start,start + phrase.length]);
      }
      return spans.length ? [{ project, spans }] : [];
    });
    const standalone = matches.filter(match => match.spans.some(([start,end]) => !matches.some(other =>
      other !== match && other.spans.some(([a,b]) => a <= start && b >= end && (a < start || b > end)))));
    let project = standalone.length === 1 ? standalone[0].project : null;
    if (!standalone.length && /\bproyek (?:ini|tersebut)\b/.test(text)) {
      project = projects.find(item => item.id === route()[1]) || null;
    }
    return { focus:question, project };
  }

  async function generateFromChat(project, focus) {
    const stamp = generation;
    pendingBreakdown = null;
    chatError = '';
    sending = true;
    updateChat();
    try {
      const plan = await planBreakdown(project.id,focus);
      if (stamp !== generation) return;
      if (!plan) {
        messages.push({ role:'assistant', content:'Ada breakdown lain yang sedang diproses. Coba lagi setelah proses selesai.' });
      } else if (plan.error) {
        messages.push({ role:'assistant', content:plan.error });
      } else if (plan.tasks.length) {
        messages.push({ role:'assistant', content:'Aku sudah menyiapkan ' + plan.tasks.length +
          ' saran tugas untuk ' + project.name + '. Buka rancangan, lalu pilih tugas yang ingin dimasukkan ke board.', review:plan });
      } else {
        messages.push({ role:'assistant', content:'Belum ada saran tugas baru untuk ' + project.name +
          '. Kamu bisa mencoba lagi dengan fokus yang lebih spesifik.' });
      }
    } finally {
      if (stamp === generation) {
        sending = false;
        updateChat({ revealAnswer:true });
      }
    }
  }

  function clarraView() {
    const settings = db.settings.reminder || reminders;
    const enabled = configured && account;
    const control = enabled ? '<div class="clarra-quick"><button class="button" type="button" data-cloud="prompt" data-prompt="Apa tugas saya besok?">Tugas besok</button>' +
      '<button class="button" type="button" data-cloud="prompt" data-prompt="Bantu saya susun prioritas dari tugas yang masih terbuka.">Bantu susun prioritas</button></div>' +
      '<form id="clarra-chat"><label><span class="sr-only">Pesan untuk Clarra</span>' +
      '<textarea name="question" rows="2" maxlength="1600" enterkeyhint="send" placeholder="Tanya ke Clarra…" required>' + '\n' + e(chatDraft) +
      '</textarea></label><button type="submit" class="button primary"' + (sending ? ' disabled' : '') + '>Kirim</button></form>' +
      '<p class="muted small">Enter untuk kirim · Shift + Enter untuk baris baru.</p>' +
      '<p class="muted small">Pertanyaan, percakapan ini, dan ringkasan tugas terbuka diproses oleh Groq.</p>'
      : '<p class="muted small">Hubungkan Supabase dan Groq untuk mulai mengobrol.</p>';
    return '<div class="clarra-hero"><div><h1>Clarra</h1><p>Asisten AI untuk jadwal, prioritas, dan pengingat tugas.</p></div>' +
      '<img src="./assets/clarra.webp" alt="Karakter Clarra"></div><div class="clarra-grid">' +
      panel('Chat dengan Clarra', '<div id="clarra-thread" role="log" aria-live="polite">' + messageView() +
        '</div>' + chatProjectPicker() + control, messages.length && !sending ? '<button class="button subtle" data-cloud="clear-chat">Bersihkan chat</button>' : '', '', 'note') +
      '<div class="stack">' + breakdownPanel(enabled) +
      panel('Pengingat Clarra', '<div class="form-grid"><p class="small muted">Clarra memeriksa jadwal dan tenggat mulai pukul 08.00 zona pilihanmu.</p>' +
        '<div class="split">' + select('reminder-days','Rentang pengingat',options([['1','Besok'],['3','3 hari ke depan'],['7','7 hari ke depan']],String(settings.days))) +
        select('reminder-zone','Zona waktu',options(zones,settings.timezone)) +
        '</div><button type="button" id="push-control" class="button primary" data-cloud="push"' +
        (!enabled || !supportedPush() || pushBusy ? ' disabled' : '') + '>' +
        (pushBusy ? 'Memproses…' : pushEnabled ? 'Nonaktifkan di perangkat ini' : 'Aktifkan di perangkat ini') +
        '</button><p class="small muted" id="push-status">' + (!enabled ? 'Butuh konfigurasi Supabase dan VAPID.' :
          !supportedPush() ? 'Web Push belum tersedia di browser ini.' :
          pushEnabled ? 'Notifikasi aktif di perangkat ini.' : 'Aktifkan izin browser untuk menerima pengingat saat tab tertutup.') +
        '</p></div>', '', '', 'clock') + panel('Tugas Mendatang', upcomingView(), '', '', 'calendar') + '</div></div>';
  }

  function updateChat({ focus = false, revealAnswer = false } = {}) {
    if (route()[0] !== 'clarra') return;
    render();
    const thread = document.querySelector('#clarra-thread');
    if (thread) {
      const reply = revealAnswer ? thread.lastElementChild : null;
      thread.scrollTop = reply?.offsetHeight > thread.clientHeight ? reply.offsetTop : thread.scrollHeight;
    }
    if (focus) document.querySelector('#clarra-chat textarea')?.focus({ preventScroll:true });
  }
  async function send(question) {
    question = question.trim();
    if (!question || sending || !account) return;
    if (!navigator.onLine) {
      chatError = 'Clarra membutuhkan koneksi internet untuk menjawab.';
      updateChat();
      return;
    }
    const request = chatBreakdownIntent(question);
    if (request) {
      chatDraft = '';
      chatError = '';
      messages.push({ role:'user', content:question });
      if (request.project) {
        await generateFromChat(request.project,request.focus);
      } else {
        pendingBreakdown = request.focus;
        messages.push({ role:'assistant', content:openProjects().length ?
          'Pilih proyek yang ingin aku pecah menjadi tugas. Setelah dipilih, aku akan langsung menyusun rancangannya.' :
          'Belum ada proyek aktif. Buat atau aktifkan proyek dari menu Proyek, lalu minta aku menyusun breakdown.' });
        updateChat({ revealAnswer:true });
        document.querySelector('#clarra-chat-project select')?.focus({ preventScroll:true });
      }
      return;
    }
    const stamp = generation;
    const history = messages.slice(-8).map(({ role,content }) => ({ role,content }));
    sending = true;
    chatError = '';
    chatDraft = '';
    const ownMessage = { role:'user', content:question };
    messages.push(ownMessage);
    updateChat();
    try {
      if (pendingSave() && !await flush()) {
        throw new Error('Sinkronkan dulu perubahan terakhir agar Clarra membaca jadwal yang terbaru.');
      }
      if (stamp !== generation) return;
      const result = await authenticated('/functions/v1/clarra-chat', { method:'POST', body:{ question, history } });
      if (stamp !== generation) return;
      if (typeof result?.answer !== 'string') throw new Error('Clarra belum mengembalikan jawaban.');
      messages.push({ role:'assistant', content:result.answer });
    } catch (error) {
      if (stamp !== generation) return;
      messages = messages.filter(message => message !== ownMessage);
      chatDraft ||= question;
      chatError = error.message || 'Clarra belum bisa menjawab. Coba lagi.';
    } finally {
      if (stamp === generation) {
        sending = false;
        updateChat({ focus:true, revealAnswer:!chatError });
      }
    }
  }
  window.NestCloud = { configured, persist, settingsView, clarraView, paintStatus };
  launcher.addEventListener('click', () => { location.hash = 'clarra'; });

  document.addEventListener('keydown', event => {
    if (!event.target.matches('#clarra-chat textarea') || event.key !== 'Enter' ||
        event.shiftKey || event.ctrlKey || event.altKey || event.metaKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat && !sending && event.target.value.trim()) event.target.form.requestSubmit();
  });

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.id === 'clarra-chat-project') {
      event.preventDefault();
      const id = new FormData(form).get('projectId');
      const project = openProjects().find(item => item.id === id);
      if (!sending && project && pendingBreakdown) void generateFromChat(project,pendingBreakdown);
    } else if (form.id === 'clarra-breakdown' || form.id === 'clarra-add-tasks') {
      event.preventDefault();
      if (form.id === 'clarra-breakdown') {
        const fields = new FormData(form);
        void planBreakdown(String(fields.get('projectId') || ''), fields.get('focus'));
      } else addBreakdownTasks();
    } else if (form.id === 'clarra-chat') {
      event.preventDefault();
      void send(String(new FormData(form).get('question') || ''));
    } else if (form.id === 'cloud-login') {
      event.preventDefault();
      const fields = new FormData(form);
      const status = form.querySelector('#auth-result');
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      status.textContent = 'Menghubungkan…';
      try {
        const result = await call('/auth/v1/token?grant_type=password', {
          method:'POST', body:{ email:String(fields.get('email')).trim(), password:fields.get('password') },
        });
        if (!storeSession(result)) throw new Error('Sesi login tidak tersedia.');
        await enter(session.user);
      } catch (error) {
        status.textContent = error.status === 400 || error.status === 401
          ? 'Login tidak berhasil. Periksa email dan kata sandi akun Supabase.' : 'Supabase belum dapat dihubungi.';
        submit.disabled = false;
      }
    }
  });

  document.addEventListener('input', event => {
    if (event.target.matches('#clarra-chat textarea')) chatDraft = event.target.value;
    if (event.target.matches('#clarra-breakdown [name="focus"]')) breakdown.focus = event.target.value;
  });
  document.addEventListener('change', event => {
    const control = event.target;
    if (control.matches('#clarra-breakdown [name="projectId"]')) {
      breakdown = { ...newBreakdown(), projectId:control.value, focus:breakdown.focus };
      const selected = control.value;
      refreshBreakdown();
      const field = document.querySelector('#clarra-breakdown [name="projectId"]');
      if (field) { field.value = selected; field.focus({ preventScroll:true }); }
      return;
    }
    if (control.matches('#clarra-add-tasks [name="task"]')) {
      const task = breakdown.tasks[Number(control.value)];
      if (task) task.selected = control.checked;
      return;
    }
    if (!['reminder-days','reminder-zone'].includes(control.name)) return;
    const settings = { ...(db.settings.reminder || reminders) };
    if (control.name === 'reminder-days') settings.days = Number(control.value);
    else settings.timezone = control.value;
    db.settings.reminder = settings;
    commit();
    document.querySelector('[name="' + control.name + '"]')?.focus();
  });
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-cloud]');
    if (!button) return;
    switch (button.dataset.cloud) {
      case 'push': await togglePush(); break;
      case 'prompt': chatDraft = button.dataset.prompt; updateChat({ focus:true }); break;
      case 'clear-chat': messages = []; pendingBreakdown = null; chatError = ''; updateChat(); break;
      case 'cancel-project-picker': pendingBreakdown = null; updateChat({ focus:true }); break;
      case 'show-breakdown':
        document.querySelector('#clarra-add-tasks')?.scrollIntoView({ block:'start' });
        document.querySelector('#clarra-add-tasks input')?.focus({ preventScroll:true });
        break;
      case 'logout': await signOut(); break;
      case 'sync': await pull({ force:true }); break;
      case 'server':
        if (!conflict) break;
        exportBackup();
        accept(conflict);
        notify('Versi Supabase dimuat. Cadangan versi perangkat telah diminta untuk diunduh.');
        break;
      case 'device':
        if (!conflict || !window.confirm('Pakai data dari perangkat ini dan ganti versi di Supabase?')) break;
        revision = conflict.revision;
        conflict = null;
        persist();
        await flush();
        break;
      case 'legacy':
        try {
          const data = validate(parse(KEY));
          if (!window.confirm('Impor data lama untuk menggantikan data akun Nestivity yang sedang aktif?')) break;
          if (revision || dirty) exportBackup();
          if (!data.finance && db.finance) data.finance = db.finance;
          if (!data.businesses && db.businesses) data.businesses = db.businesses;
          db = data;
          commit('Data versi lokal diimpor.');
        } catch { notify('Data versi lokal tidak dapat dibaca.'); }
        break;
    }
  });

  window.addEventListener('storage', event => {
    if (configured && event.key === authKey && account) {
      const shared = parse(authKey);
      if (!shared || shared.user?.id !== account.id) void signOut(false);
    }
  });
  window.addEventListener('focus', () => void pull());
  window.addEventListener('offline', () => { if (account) setSync('Mode offline'); });
  window.addEventListener('online', () => {
    void pull();
    if (account) void checkPush();
  });
  window.addEventListener('hashchange', () => {
    const [page,id] = route();
    if (page !== 'clarra') return;
    if (id && id !== breakdown.projectId) {
      breakdown = { ...newBreakdown(), projectId:id };
      refreshBreakdown();
    }
    paintPush();
  });
  if (configured) {
    document.body.classList.add('cloud-locked');
    window.NestPWA.showLoading('Memeriksa sesi…');
    setInterval(() => { if (document.visibilityState === 'visible') void pull(); }, 25000);
    (async () => {
      session = parse(authKey);
      if (!session) { showLogin(); return; }
      const offlineAccount = session.user?.id && Number(session.expires_at) * 1000 > Date.now() &&
        parse(KEY + ':workspace:' + endpoint + ':' + session.user.id);
      if (!navigator.onLine && offlineAccount) {
        await enter(session.user, true);
        return;
      }
      try {
        const user = await authenticated('/auth/v1/user');
        if (!user?.id) throw new Error('Sesi tidak valid.');
        await enter(user);
      } catch (error) {
        if (!error.status && offlineAccount) {
          await enter(session.user, true);
          return;
        }
        if ([400,401,403].includes(error.status)) storeSession(null);
        showLogin(navigator.onLine ? 'Masuk kembali untuk membuka ruang kerja.' : 'Sambungkan internet untuk masuk atau memperbarui sesi akun.');
      }
    })();
  } else {
    render();
    window.NestPWA.hideLoading();
  }
})();
