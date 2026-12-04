'use strict';

const KEY = 'nestivity-v1:' + location.pathname.replace(/index\.html$/, '');
const initial = () => ({
  version: 1, tasks: [], projects: [], notes: [], stickies: [], sessions: [], priorities: [], active: null,
  settings: { name: 'Nestiara', areas: ['Proyek Klien', 'Produk Internal', 'S2'], theme: 'light', week: 'monday' }
});
const main = document.querySelector('main');
const dialog = document.querySelector('dialog');
const sidebar = document.querySelector('#sidebar');
const mobileViewport = matchMedia('(max-width: 760px)');
const menuBackdrop = document.querySelector('#menu-backdrop');
const states = ['Akan Dikerjakan', 'Dikerjakan', 'Menunggu', 'Selesai'];
const priorities = ['Biasa', 'Sedang', 'Tinggi'];
const stickyColors = {
  yellow: 'Kuning', lilac: 'Ungu', mint: 'Mint', rose: 'Merah muda', sky: 'Biru', peach: 'Persik'
};
const nav = {
  hari: ['Hari Ini', 'home'], proyek: ['Proyek', 'folder'], tugas: ['Tugas', 'check'],
  kalender: ['Kalender', 'calendar'], fokus: ['Fokus', 'clock'], catatan: ['Catatan', 'note'],
  bisnis: ['Lini Bisnis', 'business'], keuangan: ['Keuangan', 'wallet'], laporan: ['Laporan', 'chart'], clarra: ['Clarra', 'note'], pengaturan: ['Pengaturan', 'gear']
};
const paths = {
  home: '<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-6h6v6"/>',
  folder: '<path d="M3 7V5h7l2 3h9v12H3Z"/>',
  check: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8 12 3 3 5-6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4m8-4v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  note: '<path d="M5 3h14v12l-6 6H5zM13 21v-6h6M8 8h8m-8 4h5"/>',
  business: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V4h8v3M3 12h18m-11 0v2h4v-2"/>',
  wallet: '<path d="M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h13m3 8h-5v3h5"/>',
  chart: '<path d="M3 3v18h18M8 16v-4m5 4V8m5 8V5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="m10 3-1 3-3 1-3 3 2 2-1 3 3 3 3-1 2 3 3-2 3 1 2-3-1-3 2-2-2-3-3-1-2-3z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pin: '<path d="m8 4 8 1-1 6 3 3-13 1 4-4zM11 15l-2 6"/>',
  palette: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><circle cx="12" cy="16" r="3"/>',
  close: '<path d="m6 6 12 12m0-12L6 18"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  play: '<path d="m8 5 12 7-12 7z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  star: '<path d="m12 3 3 6 6 1-4.5 4.5 1 6.5-5.5-3-5.5 3 1-6.5L3 10l6-1z"/>',
  inbox: '<path d="m4 5-2 9v5h20v-5l-2-9zM2 14h6l2 2h4l2-2h6"/>'
};
function icon(name) {
  return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
}
const e = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const uid = () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);
const find = (key, id) => db[key].find(item => item.id === id);
const done = task => task.status === states[3];
const openProjects = () => db.projects.filter(project => !project.archived);
const projectName = id => find('projects', id)?.name || '';
const projectTasks = id => db.tasks.filter(task => task.project === id);
const labelDate = (value, options) => new Intl.DateTimeFormat('id-ID', options).format(value);
const fullDate = value => labelDate(value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const dateKey = (value = new Date()) => {
  const d = new Date(value);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};
const fromKey = key => new Date(key + 'T00:00:00');
const dayLabel = key => key ? labelDate(fromKey(key), { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const timeLabel = value => labelDate(new Date(value), { hour: '2-digit', minute: '2-digit' });
const plusDays = (day, amount) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + amount);
const trim = (str, length = 100) => String(str ?? '').trim().slice(0, length);

let db = initial();
let storageFailed = false;
try {
  const raw = localStorage.getItem(KEY);
  if (raw) db = validate(JSON.parse(raw));
} catch {
  storageFailed = true;
}
let toastTimer;
let menuOpen = false;
let menuTrigger;
let taskQuery = '';
let taskFilter = 'all';
let taskProject = '';
let projectQuery = '';
let projectArea = '';
let projectFilter = 'active';
let noteQuery = '';
let noteProject = '';
let reportDays = 7;
let trendDays = 7;
let trendMetric = 'time';
let trendDate = '';
let selectedDay = dateKey();
let month = fromKey(selectedDay);
let calendarView = 'month';
let projectTab = 'board';
let dateRendered = dateKey();
let dragId = '';

function validate(value) {
  const data = initial();
  if (!value || value.version !== 1 ||
      !['tasks', 'projects', 'notes', 'stickies', 'sessions', 'priorities'].every(key => Array.isArray(value[key]))) {
    throw new Error('Format cadangan Nestivity tidak dikenali.');
  }
  const id = item => typeof item?.id === 'string' && item.id.length > 0;
  const string = item => typeof item === 'string';
  const day = item => item === '' || (string(item) && /^\d{4}-\d{2}-\d{2}$/.test(item) && Number.isFinite(+fromKey(item)));
  const between = stamp => Number.isFinite(stamp) && stamp > 0 && stamp < 8640000000000000;
  const session = item => id(item) && string(item.label) && string(item.project) && string(item.task) && between(item.start);
  const rules = {
    projects: item => id(item) && string(item.name) && string(item.area) && string(item.description) &&
      day(item.deadline) && Array.isArray(item.links) && item.links.every(link => string(link) && validLink(link)) &&
      Array.isArray(item.milestones) && item.milestones.every(entry => string(entry?.text) && typeof entry.done === 'boolean') &&
      typeof item.archived === 'boolean',
    tasks: item => id(item) && string(item.title) && string(item.project) && string(item.description) &&
      states.includes(item.status) && priorities.includes(item.priority) && day(item.scheduled) && day(item.deadline) &&
      (item.completed === null || between(item.completed)) && Array.isArray(item.subtasks) &&
      item.subtasks.every(entry => string(entry?.text) && typeof entry.done === 'boolean'),
    notes: item => id(item) && string(item.title) && string(item.body) && string(item.project) && typeof item.pinned === 'boolean',
    stickies: item => id(item) && string(item.text) && string(item.color) &&
      Object.hasOwn(stickyColors, item.color) && typeof item.pinned === 'boolean',
    sessions: item => session(item) && between(item.end) && item.end >= item.start
  };
  for (const [key, test] of Object.entries(rules)) {
    if (!value[key].every(test) || new Set(value[key].map(item => item.id)).size !== value[key].length) {
      throw new Error('Ada data ' + key + ' yang tidak valid.');
    }
    data[key] = value[key];
  }
  data.priorities = [...new Set(value.priorities.filter(item => data.tasks.some(task => task.id === item)))].slice(0, 3);
  if (value.active !== null && !session(value.active)) throw new Error('Sesi aktif tidak valid.');
  data.active = value.active;
  if (value.finance !== undefined) data.finance = window.NestFinance.validate(value.finance);
  if (value.businesses !== undefined) data.businesses = window.NestBusiness.validate(value.businesses);
  const settings = value.settings;
  if (!settings || !string(settings.name) || !Array.isArray(settings.areas) || !settings.areas.every(string) ||
      !['light','dark'].includes(settings.theme) || !['monday','sunday'].includes(settings.week)) {
    throw new Error('Pengaturan tidak valid.');
  }
  const reminder = settings.reminder;
  data.settings = { ...settings, reminder: reminder && [1, 3, 7].includes(reminder.days) &&
    ['Asia/Jakarta','Asia/Makassar','Asia/Jayapura'].includes(reminder.timezone)
    ? { days: reminder.days, timezone: reminder.timezone } : undefined };
  return data;
}
function save() {
  if (window.NestCloud?.configured) return window.NestCloud.persist();
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
    return true;
  } catch {
    notify('Penyimpanan browser gagal. Unduh cadangan JSON sebelum menutup halaman.');
    return false;
  }
}
function notify(message) {
  clearTimeout(toastTimer);
  document.querySelector('#toast').textContent = message;
  toastTimer = setTimeout(() => document.querySelector('#toast').textContent = '', 4500);
}
function commit(message) {
  const saved = save();
  render();
  if (saved && message) notify(message);
}
function route() {
  const [page, id] = location.hash.slice(1).split('/');
  return [Object.hasOwn(nav, page) ? page : 'hari', id || ''];
}
function button(label, action, options = {}) {
  const { glyph, cls = '', id = '', tip = '' } = options;
  return '<button type="button" class="button ' + cls + '" data-act="' + action + '" data-id="' + e(id) + '"' +
    (tip ? ' title="' + e(tip) + '"' : '') + '>' + (glyph ? icon(glyph) : '') + e(label) + '</button>';
}
function iconButton(glyph, label, action, id, pressed) {
  return '<button type="button" class="icon-button" aria-label="' + e(label) + '" title="' + e(label) +
    '" data-act="' + action + '" data-id="' + e(id) + '"' +
    (pressed === undefined ? '' : ' aria-pressed="' + pressed + '"') + '>' + icon(glyph) + '</button>';
}
const panel = (title, content, actions = '', id = '', glyph = '') =>
  '<section class="panel"' + (id ? ' id="' + id + '"' : '') + '><div class="panel-head"><h2>' +
  (glyph ? icon(glyph) : '') + e(title) + '</h2>' + actions + '</div>' + content + '</section>';
const heading = (title, desc, actions = '') => '<div class="page-head"><div><h1>' + e(title) +
  '</h1>' + (desc ? '<p>' + e(desc) + '</p>' : '') + '</div>' + actions + '</div>';
const empty = (message, glyph = 'inbox') => '<div class="empty">' + icon(glyph) + '<span>' + e(message) + '</span></div>';
const options = (items, selected) => items.map(([value, name]) =>
  '<option value="' + e(value) + '"' + (value === selected ? ' selected' : '') + '>' + e(name) + '</option>').join('');
const pairs = items => items.map(item => [item, item]);
function projectOptions(selected, emptyLabel = 'Tanpa proyek', includeArchived = false) {
  return options([['', emptyLabel], ...db.projects.filter(item => includeArchived || !item.archived || item.id === selected)
    .map(item => [item.id, item.name + (item.archived ? ' (arsip)' : '')])], selected);
}
const select = (name, label, content) => '<label>' + e(label) + '<select name="' + name + '">' + content + '</select></label>';
const input = (name, label, value, type = 'text', attrs = '') => '<label>' + e(label) + '<input name="' + name +
  '" type="' + type + '" value="' + e(value) + '" ' + attrs + '></label>';
const area = (name, label, value, attrs = '') => '<label>' + e(label) + '<textarea name="' + name + '" ' + attrs + '>' + e(value) + '</textarea></label>';
function validLink(url) {
  try { return ['https:', 'http:'].includes(new URL(url).protocol); } catch { return false; }
}
function formatDuration(ms) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}
function totalBetween(start, end, sessions = db.sessions) {
  return sessions.reduce((sum, s) => sum + Math.max(0, Math.min(end, s.end) - Math.max(start, s.start)), 0);
}
function workToday() {
  const start = fromKey(dateKey());
  return totalBetween(+start, +plusDays(start, 1));
}
function isVisible(task) {
  return !find('projects', task.project)?.archived;
}
function sortedTasks(tasks) {
  return [...tasks].sort((a, b) => Number(done(a)) - Number(done(b)) ||
    (a.deadline || '9999').localeCompare(b.deadline || '9999') ||
    priorities.indexOf(b.priority) - priorities.indexOf(a.priority));
}
function taskRow(task, showStar = true) {
  const details = [projectName(task.project), task.deadline && 'Tenggat ' + dayLabel(task.deadline)];
  if (task.scheduled && task.scheduled !== task.deadline) details.push('Jadwal ' + dayLabel(task.scheduled));
  if (task.priority === 'Tinggi') details.push('Prioritas tinggi');
  if (task.status === states[2]) details.push(states[2]);
  const pinned = db.priorities.includes(task.id);
  return '<div class="row"><input class="check" type="checkbox" data-change="task-done" data-id="' + e(task.id) +
    '" aria-label="Tandai ' + e(task.title) + ' selesai"' + (done(task) ? ' checked' : '') + '><div class="grow"><button type="button" class="plain ' +
    (done(task) ? 'done' : '') + '" data-act="task" data-id="' + e(task.id) + '">' + e(task.title) +
    '</button>' + (details.some(Boolean) ? '<div class="meta">' + e(details.filter(Boolean).join(' · ')) + '</div>' : '') +
    '</div>' + (showStar ? iconButton('star', pinned ? 'Lepas dari prioritas' : 'Jadikan prioritas hari ini', 'priority', task.id, pinned) : '') + '</div>';
}
function stat(glyph, title, value) {
  return '<div class="panel stat"><div class="symbol">' + icon(glyph) + '</div><div><span>' + e(title) +
    '</span><strong>' + e(value) + '</strong></div></div>';
}
function sessionRows(list) {
  if (!list.length) return empty('Belum ada sesi tersimpan.', 'clock');
  return [...list].sort((a,b) => b.start - a.start).map(s => '<div class="row"><div class="grow"><strong>' + e(s.label) +
    '</strong><div class="meta">' + e(dayLabel(dateKey(s.start)) + ' · ' + timeLabel(s.start) + '–' + timeLabel(s.end)) +
    '</div></div><span class="small">' + formatDuration(s.end - s.start) + '</span>' +
    button('Edit', 'session', { id: s.id, cls: 'subtle' }) + '</div>').join('');
}
function timerPanel() {
  const active = db.active;
  const timerOptions = [['', 'Kerja tanpa proyek'], ...openProjects().map(p => ['p:' + p.id, p.name]),
    ...sortedTasks(db.tasks.filter(t => !done(t) && isVisible(t))).map(t => ['t:' + t.id, 'Tugas · ' + t.title])];
  const content = '<div class="timer-box"><div class="clock" data-clock>' +
    formatDuration(active ? Date.now() - active.start : 0) + '</div>' +
    (active
      ? '<div class="timer-actions"><div class="grow"><strong>' + e(active.label) + '</strong><div class="small muted">Mulai ' +
        e(timeLabel(active.start)) + '</div></div>' + button('Selesai', 'stop', { cls: 'danger', glyph: 'stop' }) + '</div>'
      : '<div class="timer-actions"><label>Proyek atau tugas<select id="timer-target">' +
        options(timerOptions, '') + '</select></label>' + button('Start', 'start', { cls: 'primary', glyph: 'play' }) + '</div>') + '</div>';
  return panel('Waktu Kerja', content, active ? '<span class="chip live">Sedang berjalan</span>' : '', 'time-panel', 'clock');
}
function stickyPanel() {
  const cards = [...db.stickies].reverse().sort((a,b) => Number(b.pinned) - Number(a.pinned)).map(note => {
    const colors = Object.entries(stickyColors).map(([color, label]) =>
      '<button type="button" class="sticky-swatch" data-color="' + color + '" data-sticky-paint="' + color +
      '" aria-label="' + e(label) + '" title="' + e(label) + '" aria-pressed="' + (note.color === color) + '"></button>').join('');
    return '<article class="sticky" data-note-id="' + e(note.id) + '" data-color="' + note.color +
      '"><div class="sticky-bar"><details class="sticky-palette"><summary aria-label="Warna catatan" title="Warna catatan">' +
      icon('palette') + '</summary><div class="sticky-swatches" role="group" aria-label="Pilih warna catatan">' + colors +
      '</div></details><div class="sticky-actions">' +
      iconButton('pin', note.pinned ? 'Lepas sematan' : 'Sematkan catatan', 'sticky-pin', note.id, note.pinned) +
      iconButton('close', 'Hapus Sticky Note', 'sticky-delete', note.id) + '</div></div>' +
      '<textarea aria-label="Isi Sticky Note" placeholder="Tulis catatan…" maxlength="3000" data-sticky="' +
      e(note.id) + '">\n' + e(note.text) + '</textarea></article>';
  });
  return panel('Sticky Notes', cards.length ? '<div class="notes">' + cards.join('') + '</div>' :
    empty('Tambahkan catatan cepat, ide, atau pengingat.', 'note'),
    button('Catatan', 'sticky-add', { glyph: 'plus' }), 'sticky-panel', 'note');
}
function productivityPanel() {
  const today = fromKey(dateKey());
  const completed = new Map();
  for (const task of db.tasks) {
    if (!done(task) || !task.completed) continue;
    const day = dateKey(task.completed);
    completed.set(day, (completed.get(day) || 0) + 1);
  }
  const days = Array.from({ length: trendDays }, (_, index) => {
    const date = plusDays(today, index + 1 - trendDays);
    const key = dateKey(date);
    return {
      key, date, time: totalBetween(+date, +plusDays(date, 1)),
      tasks: completed.get(key) || 0
    };
  });
  const selected = days.find(day => day.key === trendDate) || days.at(-1);
  const time = trendMetric === 'time';
  const peak = Math.max(...days.map(day => day[trendMetric]));
  const [unit, unitLabel] = !time ? [1, 'tugas'] : peak >= 3_600_000 ?
    [3_600_000, 'jam'] : peak >= 60_000 || !peak ? [60_000, 'menit'] : [1000, 'detik'];
  const step = time && unit === 3_600_000 ? Math.max(.25, Math.ceil(peak / unit) / 4) :
    Math.max(1, Math.ceil(peak / unit / 4));
  const ceiling = step * 4 * unit;
  const coordinates = days.map((day, index) => [index * 100 / (days.length - 1), 100 - day[trendMetric] * 100 / ceiling]);
  const line = coordinates.map(point => point.join(',')).join(' ');
  const [markerX, markerY] = coordinates[days.indexOf(selected)];
  const ticks = [4, 3, 2, 1, 0].map(value =>
    '<span>' + (value * step).toLocaleString('id-ID') + '</span>').join('');
  const shortDate = day => labelDate(day.date, { day:'numeric', month:'short' });
  const dates = [days[0], days[Math.floor((days.length - 1) / 2)], days.at(-1)];
  const label = time ? 'Waktu kerja' : 'Tugas selesai';
  const detail = formatDuration(selected.time) + ' kerja · ' + selected.tasks + ' tugas selesai';
  const graph = '<div class="trend-graph"><div class="trend-axis" aria-hidden="true">' + ticks +
    '</div><div class="trend-plot" role="img" aria-label="' + label + ' harian dalam ' + unitLabel + '. ' + e(fullDate(selected.date)) + ', ' + e(detail) +
    '"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="trend-gridlines" d="M0 0H100 M0 25H100 M0 50H100 M0 75H100 M0 100H100"/>' +
    '<polygon class="trend-fill" points="0,100 ' + line + ' 100,100"/>' +
    '<polyline class="trend-line" points="' + line + '"/></svg>' +
    '<span class="trend-marker" style="--marker-x:' + markerX + '%;--marker-y:' + markerY + '%" aria-hidden="true"></span></div>' +
    '<div class="trend-dates" aria-hidden="true">' + dates.map(day => '<span>' + e(shortDate(day)) + '</span>').join('') + '</div></div>';
  const controls = '<div class="trend-controls"><select aria-label="Metrik produktivitas" data-change="trend-metric">' +
    options([['time','Waktu kerja'],['tasks','Tugas selesai']], trendMetric) + '</select>' +
    '<select aria-label="Periode produktivitas" data-change="trend-days">' +
    options([['7','7 hari'],['30','30 hari']], String(trendDays)) + '</select></div>';
  const dayOptions = options([...days].reverse().map(day => [day.key, fullDate(day.date)]), selected.key);
  return panel('Produktivitas', '<div class="trend-unit small muted">' + e(label + ' · ' + unitLabel) + '</div>' + graph +
    '<div class="trend-detail"><select aria-label="Tanggal detail produktivitas" data-change="trend-date">' + dayOptions +
    '</select><output class="small" aria-live="polite">' + e(detail) + '</output></div>',
    controls, 'productivity-panel', 'chart');
}
function dashboard() {
  const today = dateKey();
  const visible = db.tasks.filter(isVisible);
  const todays = sortedTasks(visible.filter(t => t.scheduled === today || t.deadline === today));
  const upcoming = sortedTasks(visible.filter(t => !done(t) && t.deadline && t.deadline !== today)).slice(0, 5);
  const selected = db.priorities.map(id => find('tasks', id)).filter(t => t && isVisible(t));
  const hour = new Date().getHours();
  const greet = hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 18 ? 'Selamat sore' : 'Selamat malam';
  const hero = '<section class="hero"><div class="intro"><div class="date">' + e(fullDate(new Date())) +
    '</div><h1>' + e(greet + ', ' + db.settings.name) + '</h1><p>Atur prioritas dan mulai catat waktu kerjamu.</p></div>' +
    '<img src="./assets/nestiara-character.webp" alt="" width="700" height="840"></section>';
  const stats = '<div class="stats">' + stat('clock', 'Jam kerja hari ini', formatDuration(workToday())) +
    stat('check', 'Tugas selesai hari ini', visible.filter(t => done(t) && t.completed && dateKey(t.completed) === today).length) +
    stat('folder', 'Proyek aktif', openProjects().length) + '</div>';
  return hero + stats + '<div class="dash-grid"><div class="stack">' + timerPanel() +
    panel('Prioritas Hari Ini', selected.length ? selected.map(t => taskRow(t)).join('') :
      empty('Tekan ikon bintang pada tugas untuk memilih hingga tiga prioritas.', 'star'),
      '<span class="chip">' + selected.length + ' / 3</span>', 'priority-panel', 'star') +
    panel('Tugas Hari Ini', todays.length ? todays.map(t => taskRow(t)).join('') : empty('Belum ada tugas untuk hari ini.'),
      button('Tugas', 'task-new', { glyph: 'plus', id: 'today' }), 'today-panel', 'check') + productivityPanel() +
    '</div><div class="stack">' + stickyPanel() +
    panel('Tenggat Proyek & Tugas', deadlineRows(upcoming, today), '', '', 'calendar') +
    panel('Sesi Kerja Terakhir', sessionRows([...db.sessions].sort((a,b) => b.start - a.start).slice(0, 3)),
      '<a class="button subtle" href="#fokus">Riwayat</a>', '', 'clock') + '</div></div>';
}
function deadlineRows(tasks, today) {
  const events = [...tasks.map(task => ({ date: task.deadline, label: task.title, task })),
    ...openProjects().filter(p => p.deadline).map(project => ({ date: project.deadline, label: project.name, project }))]
    .sort((a,b) => a.date.localeCompare(b.date)).slice(0, 5);
  return events.length ? events.map(item => '<div class="row"><div class="grow">' +
    (item.task ? '<button type="button" class="plain" data-act="task" data-id="' + e(item.task.id) + '">' + e(item.label) + '</button>'
    : '<a class="plain" href="#proyek/' + e(item.project.id) + '">' + e(item.label) + '</a>') +
    '<div class="meta">' + e(dayLabel(item.date)) + '</div></div>' +
    (item.date < today ? '<span class="chip">Terlambat</span>' : '') + '</div>').join('') : empty('Belum ada tenggat.');
}
function tasksPage() {
  return heading('Tugas', 'Kelola tugas dan jadwal dari semua proyek.', button('Tugas Baru', 'task-new', { cls:'primary', glyph:'plus' })) +
    '<section class="panel"><div class="toolbar"><input id="task-query" aria-label="Cari tugas" placeholder="Cari tugas…" value="' + e(taskQuery) +
    '"><select aria-label="Filter tugas" data-change="task-filter">' + options([
      ['all','Semua status'], ['inbox','Inbox'], ...pairs(states)
    ], taskFilter) + '</select><select aria-label="Filter proyek" data-change="task-project">' +
    projectOptions(taskProject, 'Semua proyek') + '</select></div><div id="task-results">' + taskResults() + '</div></section>';
}
function taskResults() {
  const today = dateKey();
  const list = sortedTasks(db.tasks.filter(t => isVisible(t) &&
    (!taskProject || t.project === taskProject) && t.title.toLowerCase().includes(taskQuery.toLowerCase()) &&
    (taskFilter === 'all' || (taskFilter === 'inbox' ? !done(t) && (!t.project || !t.scheduled) : t.status === taskFilter))));
  if (!list.length) return empty('Tidak ada tugas dalam tampilan ini.');
  const groups = [
    ['Terlambat', t => !done(t) && t.deadline && t.deadline < today],
    ['Hari Ini', t => !done(t) && (t.scheduled === today || t.deadline === today)],
    ['Terjadwal', t => !done(t) && (t.scheduled || t.deadline)],
    ['Belum Dijadwalkan', t => !done(t)],
    ['Selesai', () => true]
  ];
  const grouped = new Map();
  for (const task of list) {
    const [title] = groups.find(([, matches]) => matches(task));
    if (!grouped.has(title)) grouped.set(title, []);
    grouped.get(title).push(task);
  }
  return '<div class="stack">' + groups.filter(([title]) => grouped.has(title)).map(([title]) =>
    '<section><h3>' + title + '</h3>' + grouped.get(title).map(t => taskRow(t)).join('') + '</section>').join('') + '</div>';
}
function projectResults() {
  const list = db.projects.filter(p => p.name.toLowerCase().includes(projectQuery.toLowerCase()) &&
    (!projectArea || window.NestBusiness.projectAreaKey(p) === projectArea) && p.archived === (projectFilter === 'archive'));
  return list.length ? '<div class="project-grid">' + list.map(p => {
    const tasks = projectTasks(p.id);
    const completed = tasks.filter(done).length;
    return '<article class="panel project-card"><span class="chip">' + e(window.NestBusiness.projectAreaName(p) || 'Tanpa area') +
      '</span><h2><a href="#proyek/' + e(p.id) + '">' + e(p.name) + '</a></h2><div class="small muted">' +
      e(p.deadline ? 'Tenggat ' + dayLabel(p.deadline) : 'Belum ada tenggat') + '</div><progress aria-label="Progres proyek" value="' +
      completed + '" max="' + Math.max(tasks.length, 1) + '"></progress><span class="small">' +
      completed + ' / ' + tasks.length + ' tugas selesai</span></article>';
  }).join('') + '</div>' : empty('Belum ada proyek di tampilan ini.', 'folder');
}
function projectsPage() {
  return heading('Proyek', 'Kelompokkan pekerjaan berdasarkan area kerja.', button('Proyek Baru', 'project-new', { cls:'primary', glyph:'plus' })) +
    '<div class="toolbar"><input id="project-query" aria-label="Cari proyek" placeholder="Cari proyek…" value="' + e(projectQuery) +
    '"><select aria-label="Area kerja" data-change="project-area">' + options(window.NestBusiness.choices({ filtering:true }), projectArea) + '</select><select aria-label="Status proyek" data-change="project-filter">' +
    options([['active','Aktif'],['archive','Arsip']], projectFilter) + '</select></div><div id="project-results">' + projectResults() + '</div>';
}
function projectDetail(project) {
  const tasks = projectTasks(project.id);
  const completed = tasks.filter(done).length;
  const tabs = [['overview','Ringkasan'], ['board','Board'], ['notes','Catatan & Tautan']];
  const tabBar = '<div class="tabs" aria-label="Bagian proyek">' + tabs.map(([value, title]) =>
    button(title, 'project-tab', { id: value, cls: projectTab === value ? 'primary' : 'secondary' })).join('') + '</div>';
  let content;
  if (projectTab === 'board') {
    content = '<div class="board">' + states.map(status => {
      const group = sortedTasks(tasks.filter(t => t.status === status));
      return '<section class="lane" data-lane="' + status + '"><h3>' + status + ' <span class="chip">' + group.length + '</span></h3>' +
        (group.length ? group.map(t => '<article class="board-task" draggable="true" data-drag="' + e(t.id) + '">' +
          '<button type="button" class="plain" data-act="task" data-id="' + e(t.id) + '">' + e(t.title) + '</button>' +
          (t.deadline ? '<span class="small muted">' + e(dayLabel(t.deadline)) + '</span>' : '') +
          '<select aria-label="Status tugas ' + e(t.title) + '" data-change="board-status" data-id="' + e(t.id) + '">' +
          options(pairs(states), t.status) + '</select></article>').join('') : '<div class="small muted">Belum ada tugas</div>') + '</section>';
    }).join('') + '</div>';
  } else if (projectTab === 'overview') {
    const milestones = project.milestones.map((entry, index) => '<label class="row"><input type="checkbox" class="check" data-change="milestone" data-id="' +
      e(project.id) + '" data-index="' + index + '"' + (entry.done ? ' checked' : '') + '><span>' + e(entry.text) + '</span></label>');
    content = '<div class="stack">' + panel('Ringkasan', '<p class="textblock">' + e(project.description || 'Belum ada deskripsi.') +
      '</p><p class="small muted">' + completed + ' dari ' + tasks.length + ' tugas selesai.</p>') +
      panel('Milestone', milestones.length ? milestones.join('') : empty('Tambahkan milestone melalui Edit Proyek.')) + '</div>';
  } else {
    const notes = db.notes.filter(note => note.project === project.id);
    const links = project.links.map(link => '<div class="row"><a class="grow" href="' + e(link) +
      '" target="_blank" rel="noopener noreferrer">' + e(link) + '</a></div>');
    content = '<div class="stack">' + panel('Tautan', links.length ? links.join('') : empty('Tambahkan tautan melalui Edit Proyek.')) +
      panel('Catatan Proyek', noteCards(notes), button('Catatan', 'note-new', { id: project.id, glyph: 'plus' })) + '</div>';
  }
  return '<a href="#proyek" class="button subtle">Semua Proyek</a>' + heading(project.name,
    [window.NestBusiness.projectAreaName(project), project.deadline && 'Tenggat ' + dayLabel(project.deadline), project.archived && 'Diarsipkan'].filter(Boolean).join(' · '),
    '<div class="toolbar">' + button('Edit Proyek', 'project', { id: project.id, cls:'secondary' }) +
    (project.archived ? '' : (window.NestCloud?.configured ?
      '<a class="button secondary" href="#clarra/' + e(project.id) + '">Breakdown dengan Clarra</a>' : '') +
      button('Tugas Baru', 'task-new', { id: project.id, cls:'primary', glyph:'plus' })) + '</div>') + tabBar + content;
}
function agenda(key) {
  const events = [];
  for (const task of db.tasks.filter(isVisible)) {
    if (task.scheduled === key) events.push({ label: task.title, type: 'Jadwal kerja', task });
    if (task.deadline === key) events.push({ label: task.title, type: 'Tenggat tugas', task });
  }
  for (const project of openProjects()) {
    if (project.deadline === key) events.push({ label: project.name, type: 'Tenggat proyek', project });
  }
  return events;
}
function calendarPage() {
  const sunday = db.settings.week === 'sunday';
  const first = calendarView === 'week' ? fromKey(selectedDay) : new Date(month.getFullYear(), month.getMonth(), 1);
  const start = plusDays(first, -((first.getDay() + (sunday ? 0 : 6)) % 7));
  const range = calendarView === 'week' ? 7 : 42;
  const days = [...Array(range)].map((_, i) => {
    const date = plusDays(start, i);
    const key = dateKey(date);
    const events = agenda(key);
    return '<button type="button" class="day ' + (calendarView === 'month' && date.getMonth() !== month.getMonth() ? 'out' : '') +
      '" data-act="calendar-day" data-id="' + key + '" aria-label="' + e(fullDate(date)) + ', ' + events.length +
      ' agenda" aria-pressed="' + (key === selectedDay) + '"><strong>' + date.getDate() + '</strong>' +
      events.slice(0, 2).map(event => '<span class="event-preview">' + e(event.type + ' · ' + event.label) + '</span>').join('') +
      (events.length ? '<span class="daycount">' + events.length + '</span>' : '') + '</button>';
  }).join('');
  const weekdays = sunday ? ['Min','Sen','Sel','Rab','Kam','Jum','Sab'] : ['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
  const events = agenda(selectedDay);
  return heading('Kalender', '', button('Jadwalkan Tugas', 'task-new', { cls:'primary', glyph:'plus', id:selectedDay })) +
    '<div class="stack">' + panel(labelDate(month, { month:'long', year:'numeric' }),
    '<div class="calendar-grid">' + weekdays.map(item => '<div class="weekday">' + item + '</div>').join('') + days + '</div>',
    '<div class="toolbar">' + button('Sebelumnya', 'calendar-prev') + button('Hari Ini', 'calendar-today', { cls:'secondary' }) +
    button('Berikutnya', 'calendar-next') + '<select aria-label="Tampilan kalender" data-change="calendar-view">' +
    options([['month','Bulan'],['week','Minggu']], calendarView) + '</select></div>') +
    panel(fullDate(fromKey(selectedDay)), events.length ? events.map(event => '<div class="row"><div class="grow">' +
      (event.task ? '<button type="button" class="plain" data-act="task" data-id="' + e(event.task.id) + '">' + e(event.label) + '</button>'
        : '<a class="plain" href="#proyek/' + e(event.project.id) + '">' + e(event.label) + '</a>') +
      '<div class="meta">' + e(event.type) + '</div></div></div>').join('') : empty('Tidak ada jadwal pada tanggal ini.', 'calendar')) + '</div>';
}
function noteCards(items) {
  const ordered = [...items].reverse().sort((a,b) => Number(b.pinned) - Number(a.pinned));
  return ordered.length ? ordered.map(note => '<div class="row"><div class="grow"><button type="button" class="plain" data-act="note" data-id="' +
    e(note.id) + '">' + e(note.title) + '</button><div class="meta">' +
    e([projectName(note.project), note.body.slice(0, 120)].filter(Boolean).join(' · ')) +
    '</div></div>' + iconButton('pin', note.pinned ? 'Lepas sematan' : 'Sematkan catatan', 'note-pin', note.id, note.pinned) + '</div>').join('') :
    empty('Belum ada catatan yang cocok.', 'note');
}
function noteResults() {
  return noteCards(db.notes.filter(n => (!noteProject || n.project === noteProject) &&
    (n.title + ' ' + n.body).toLowerCase().includes(noteQuery.toLowerCase())));
}
function notesPage() {
  return heading('Catatan', 'Simpan catatan rapat, ide, dan referensi proyek.', button('Catatan Baru', 'note-new', { cls:'primary', glyph:'plus' })) +
    '<section class="panel"><div class="toolbar"><input id="note-query" aria-label="Cari catatan" placeholder="Cari catatan…" value="' +
    e(noteQuery) + '"><select aria-label="Filter proyek" data-change="note-project">' +
    projectOptions(noteProject, 'Semua proyek', true) + '</select></div><div id="note-results">' + noteResults() + '</div></section>';
}
function reportsPage() {
  const today = fromKey(dateKey());
  const start = +plusDays(today, 1 - reportDays);
  const end = +plusDays(today, 1);
  const total = totalBetween(start, end);
  const completed = db.tasks.filter(t => done(t) && t.completed >= start && t.completed < end);
  const late = sortedTasks(db.tasks.filter(t => isVisible(t) && !done(t) && t.deadline && t.deadline < dateKey(today)));
  const buckets = new Map();
  for (const session of db.sessions) {
    const duration = totalBetween(start, end, [session]);
    if (duration) {
      const key = session.project || '';
      const old = buckets.get(key);
      buckets.set(key, { label: projectName(key) || (key ? session.label : 'Tanpa proyek'), ms: duration + (old?.ms || 0) });
    }
  }
  return heading('Laporan', dayLabel(dateKey(start)) + ' – ' + dayLabel(dateKey(today)),
    '<select aria-label="Periode laporan" data-change="report-days">' + options([['7','7 hari terakhir'],['30','30 hari terakhir']], String(reportDays)) + '</select>') +
    '<div class="stats">' + stat('clock','Waktu kerja tercatat',formatDuration(total)) + stat('check','Tugas selesai',completed.length) +
    stat('calendar','Tugas terlambat saat ini',late.length) + '</div><div class="stack">' +
    panel('Waktu Kerja per Proyek', buckets.size ? [...buckets.values()].sort((a,b) => b.ms - a.ms).map(item =>
      '<div class="report-line"><span>' + e(item.label) + '</span><progress aria-label="' + e(item.label) + '" max="' +
      total + '" value="' + item.ms + '"></progress><span class="small">' + formatDuration(item.ms) + '</span></div>').join('') :
      empty('Belum ada sesi kerja pada periode ini.')) +
    panel('Tenggat yang Terlewat', late.length ? late.map(t => taskRow(t)).join('') : empty('Tidak ada tugas terlambat.')) + '</div>';
}
function settingsPage() {
  return heading('Pengaturan', '') + '<div class="stack">' + panel('Profil & Tampilan',
    '<form id="settings-form" class="form-grid">' + input('name','Nama panggilan',db.settings.name,'text','required maxlength="40"') +
    area('areas','Area kerja umum (satu per baris)',db.settings.areas.join('\n'),'maxlength="1000"') +
    '<div class="split">' + select('theme','Tema',options([['light','Terang'],['dark','Gelap']], db.settings.theme)) +
    select('week','Awal minggu',options([['monday','Senin'],['sunday','Minggu']], db.settings.week)) +
    '</div><div class="form-actions"><button class="button primary">Simpan Pengaturan</button></div></form>') +
    panel('Cadangan Data', '<div class="stack"><p class="muted">Unduh cadangan JSON untuk menyimpan salinan data. Pemulihan menggantikan data aktif.</p>' +
     '<div class="toolbar">' + button('Unduh Cadangan','export',{ cls:'primary' }) +
     button('Pulihkan Cadangan','import',{ cls:'secondary' }) + '</div></div>') +
    panel('Area Kerja Bisnis', '<p class="muted">Kelola area yang berasal dari lini bisnis melalui menu Lini Bisnis.</p>',
      '<a class="button secondary" href="#bisnis">Kelola Lini Bisnis</a>') +
    panel('Pasang Aplikasi', window.NestPWA.installView()) +
    (window.NestCloud?.settingsView() || '') + '</div>';
}
function render() {
  const [page, id] = route();
  document.documentElement.dataset.theme = db.settings.theme;
  document.title = nav[page][0] + ' · Nestivity';
  const navLink = key => '<a href="#' + key + '"' + (key === page ? ' aria-current="page"' : '') + '>' +
    icon(nav[key][1]) + e(nav[key][0]) + '</a>';
  sidebar.innerHTML = '<div class="sidebar-header"><a class="brand" href="#hari"><img src="./assets/logo.png" alt="" width="40" height="40">Nestivity</a>' +
    '<button type="button" class="sidebar-close" data-act="menu-close" aria-label="Tutup sidebar" title="Tutup sidebar">' +
    icon('close') + '</button></div>' +
    '<nav class="side-nav">' + Object.keys(nav).filter(key => key !== 'pengaturan').map(navLink).join('') + '</nav>' +
    '<div class="sidebar-footer"><nav class="side-nav">' + navLink('pengaturan') + '</nav><div class="profile">' +
    '<img class="avatar" src="./assets/logo.png" alt=""><div><strong>' + e(db.settings.name) + '</strong><span>Ruang kerja pribadi</span></div></div></div>';
  document.querySelector('#topbar').innerHTML = '<div class="crumb">' + iconButton('menu','Buka menu','menu','') +
    '<span>' + e(nav[page][0]) + '</span></div><div class="top-actions"><span class="date">' + e(fullDate(new Date())) +
    '</span>' + button('Tugas Baru','task-new',{ cls:'primary',glyph:'plus' }) + '</div>';
  const pageViews = {
    hari: dashboard, proyek: () => id ? (find('projects',id) ? projectDetail(find('projects', id)) :
      heading('Proyek tidak ditemukan', '', '<a class="button" href="#proyek">Semua Proyek</a>')) : projectsPage(),
    tugas: tasksPage, kalender: calendarPage, fokus: () => heading('Fokus', 'Catat sesi kerja dan tinjau riwayatnya.') +
      '<div class="stack">' + timerPanel() + panel('Riwayat Waktu Kerja',sessionRows(db.sessions),'','','clock') + '</div>',
    catatan: notesPage, bisnis:window.NestBusiness.view, keuangan:window.NestFinance.view, laporan: reportsPage, pengaturan: settingsPage,
    clarra: () => window.NestCloud?.clarraView() || heading('Clarra', 'Memuat asisten…')
  };
  main.innerHTML = pageViews[page]();
  document.querySelector('#mobile-nav').innerHTML = ['hari','proyek','tugas','kalender'].map(navLink).join('') +
    '<button type="button" data-act="menu" aria-controls="sidebar">' + icon('menu') + 'Lainnya</button>';
  updateMenu();
  window.NestPWA.paintInstall();
  window.NestCloud?.paintStatus();
  dateRendered = dateKey();
}
function updateMenu() {
  const open = menuOpen && mobileViewport.matches;
  sidebar.classList.toggle('open', open);
  menuBackdrop.hidden = !open;
  menuBackdrop.classList.toggle('show', open);
  document.body.classList.toggle('drawer-open', open);
  for (const element of document.querySelectorAll('.shell, .skip, #mobile-nav, #clarra-launch')) element.inert = open;
  const toggle = document.querySelector('[data-act="menu"]');
  toggle.classList.add('menu-toggle');
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-controls','sidebar');
  toggle.setAttribute('aria-label', 'Buka menu');
  document.querySelector('#mobile-nav button').setAttribute('aria-expanded', String(open));
  if (open && !sidebar.contains(document.activeElement)) sidebar.querySelector('.sidebar-close').focus();
}
function closeMenu({restoreFocus = true} = {}) {
  if (!menuOpen) return;
  menuOpen = false;
  updateMenu();
  if (restoreFocus && mobileViewport.matches) {
    const fallback = document.querySelector('.menu-toggle');
    (menuTrigger?.isConnected ? menuTrigger : fallback)?.focus();
  }
  menuTrigger = null;
}
function modal(title, kind, fields, id = '', remove = '', submit = 'Simpan') {
  dialog.innerHTML = '<div class="panel-head"><h2 id="dialog-title">' + e(title) + '</h2>' +
    iconButton('close','Tutup','close','') + '</div><form class="form-grid" data-form="' + kind + '" data-id="' + e(id) +
    '">' + fields + '<div class="form-actions">' + remove + button('Batal','close',{ cls:'secondary' }) +
    '<button class="button primary" type="submit">' + e(submit) + '</button></div></form>';
  if (!dialog.open) dialog.showModal();
}
function checklistText(items) {
  return items.map(item => item.text).join('\n');
}
function lines(value) {
  return String(value || '').split(/\r?\n/).map(item => item.trim()).filter(Boolean);
}
function updateChecklist(value, previous) {
  const remaining = [...previous];
  return lines(value).map(text => {
    const index = remaining.findIndex(item => item.text === text);
    return { text, done: index >= 0 ? remaining.splice(index, 1)[0].done : false };
  });
}
function taskEditor(task, preset = {}) {
  const item = task || { project:preset.project || '', title:preset.title || '', priority:'Biasa', status:states[0],
    description:'', scheduled:preset.scheduled || '', deadline:'', subtasks:[] };
  const checks = task?.subtasks.length ? '<fieldset><legend>Centang subtugas selesai</legend>' + task.subtasks.map((sub,index) =>
    '<label class="row"><input type="checkbox" class="check" name="checked-sub" value="' + index +
    '"' + (sub.done ? ' checked' : '') + '><span>' + e(sub.text) + '</span></label>').join('') + '</fieldset>' : '';
  modal(task ? 'Edit Tugas' : 'Tugas Baru', 'task', input('title','Judul tugas',item.title,'text','required maxlength="120"') +
    '<div class="split">' + select('project','Proyek',projectOptions(item.project)) +
    select('priority','Prioritas',options(pairs(priorities),item.priority)) + '</div>' +
    select('status','Status',options(pairs(states),item.status)) + '<div class="split">' +
    input('scheduled','Tanggal pengerjaan',item.scheduled,'date') + input('deadline','Tenggat',item.deadline,'date') + '</div>' +
    area('description','Detail tugas',item.description,'maxlength="5000"') +
    area('subtasks','Subtugas (satu per baris)',checklistText(item.subtasks),'maxlength="3000"') + checks,
    task?.id, task ? button('Hapus','task-delete',{ cls:'danger push', id:task.id }) : '');
}
function projectEditor(project, presetArea = '') {
  const item = project || { name:'', area:'', deadline:'', description:'', links:[], milestones:[] };
  const selectedArea = project ? window.NestBusiness.projectAreaKey(project) : presetArea;
  modal(project ? 'Edit Proyek' : 'Proyek Baru', 'project', input('name','Nama proyek',item.name,'text','required maxlength="90"') +
    '<div class="split">' + select('area','Area kerja',options(window.NestBusiness.choices({ project }),selectedArea)) +
    input('deadline','Tenggat proyek',item.deadline,'date') + '</div>' +
    area('description','Deskripsi',item.description,'maxlength="5000"') +
    area('milestones','Milestone (satu per baris)',checklistText(item.milestones),'maxlength="3000"') +
    area('links','Tautan HTTPS atau HTTP (satu per baris)',item.links.join('\n'),'maxlength="3000"'), project?.id,
    project ? button(project.archived ? 'Pulihkan' : 'Arsipkan','project-archive',{ cls:'push',id:project.id }) : '');
}
function noteEditor(note, project) {
  const item = note || { title:'', body:'', project:project || '' };
  modal(note ? 'Edit Catatan' : 'Catatan Baru', 'note',
    input('title','Judul catatan',item.title,'text','required maxlength="120"') +
    select('project','Proyek',projectOptions(item.project)) +
    area('body','Isi catatan',item.body,'maxlength="20000"'), note?.id, note ?
    button('Hapus','note-delete',{ cls:'danger push',id:note.id }) +
    button('Buat Tugas','note-to-task',{ id:note.id }) : '');
}
function localDateTime(stamp) {
  const date = new Date(stamp);
  const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(part => String(part).padStart(2,'0')).join(':');
  return dateKey(date) + 'T' + time;
}
function sessionEditor(session) {
  modal('Edit Sesi Kerja', 'session', input('label','Judul sesi',session.label,'text','required maxlength="120"') +
    select('project','Proyek',projectOptions(session.project)) +
    input('start','Waktu mulai',localDateTime(session.start),'datetime-local','step="1" required') +
    input('end','Waktu selesai',localDateTime(session.end),'datetime-local','step="1" required'),
    session.id, button('Hapus','session-delete',{ cls:'danger push',id:session.id }));
}
function askDelete(collection, id) {
  modal('Hapus item?', 'remove', '<p>Item ini akan dihapus dari Nestivity.</p>',
    collection + '/' + id, '', 'Hapus');
}
function setTaskState(task, status) {
  if (task.status === status) return;
  task.status = status;
  task.completed = status === states[3] ? Date.now() : null;
}
const submitters = {
  ...window.NestFinance.forms,
  ...window.NestBusiness.forms,
  task(form, data, id) {
    const previous = find('tasks', id);
    const selected = new Set(data.getAll('checked-sub'));
    const title = trim(data.get('title'),120);
    if (!title) throw new Error('Judul tugas wajib diisi.');
    const state = data.get('status');
    const record = { id: previous?.id || uid(), title, project:data.get('project'), status:state,
      priority:data.get('priority'), scheduled:data.get('scheduled'), deadline:data.get('deadline'),
      description:trim(data.get('description'),5000),
      subtasks:updateChecklist(data.get('subtasks'), (previous?.subtasks || []).map((item,index) =>
        ({ text:item.text, done:selected.has(String(index)) }))),
      completed:state === states[3] ? previous?.completed || Date.now() : null };
    if (previous) Object.assign(previous, record);
    else db.tasks.push(record);
    return 'Tugas tersimpan.';
  },
  project(form, data, id) {
    const previous = find('projects', id);
    const name = trim(data.get('name'),90);
    const links = lines(data.get('links'));
    if (!name) throw new Error('Nama proyek wajib diisi.');
    if (!links.every(validLink)) throw new Error('Masukkan tautan lengkap yang diawali https:// atau http://.');
    const record = { id:previous?.id || uid(), name, ...window.NestBusiness.assignment(data.get('area'),previous), deadline:data.get('deadline'),
      description:trim(data.get('description'),5000), links, milestones:updateChecklist(data.get('milestones'),previous?.milestones || []),
      archived:previous?.archived || false };
    if (previous) Object.assign(previous, record);
    else db.projects.push(record);
    if (!previous) location.hash = 'proyek/' + record.id;
    return 'Proyek tersimpan.';
  },
  note(form, data, id) {
    const previous = find('notes',id);
    const title = trim(data.get('title'),120);
    if (!title) throw new Error('Judul catatan wajib diisi.');
    const record = { id:previous?.id || uid(), title, body:trim(data.get('body'),20000), project:data.get('project'),
      pinned:previous?.pinned || false };
    if (previous) Object.assign(previous, record);
    else db.notes.push(record);
    return 'Catatan tersimpan.';
  },
  session(form, data, id) {
    const session = find('sessions',id);
    const start = +new Date(data.get('start'));
    const end = +new Date(data.get('end'));
    const label = trim(data.get('label'),120);
    if (!session) throw new Error('Sesi tidak tersedia.');
    if (!label || !Number.isFinite(start) || !Number.isFinite(end) || end < start || end > Date.now()) {
      throw new Error('Isi judul serta rentang waktu yang valid sampai waktu saat ini.');
    }
    if (db.sessions.some(other => other.id !== id && start < other.end && end > other.start) ||
        (db.active && end > db.active.start)) {
      throw new Error('Waktu sesi bertumpang tindih dengan sesi kerja lain.');
    }
    const project = data.get('project');
    if (project !== session.project) session.task = '';
    Object.assign(session, { label, project, start, end });
    return 'Sesi kerja diperbarui.';
  },
  remove(form, data, composite) {
    const [collection,id] = composite.split('/');
    db[collection] = db[collection].filter(item => item.id !== id);
    if (collection === 'tasks') db.priorities = db.priorities.filter(taskId => taskId !== id);
    return 'Item dihapus.';
  },
  restore() {
    if (!pendingBackup) throw new Error('Cadangan belum dipilih.');
    if (!pendingBackup.finance && db.finance) pendingBackup.finance = db.finance;
    if (!pendingBackup.businesses && db.businesses) pendingBackup.businesses = db.businesses;
    db = pendingBackup;
    pendingBackup = null;
    return 'Cadangan dipulihkan.';
  }
};
document.addEventListener('submit', event => {
  const form = event.target;
  const data = new FormData(form);
  if (form.id === 'settings-form') {
    event.preventDefault();
    const name = trim(data.get('name'),40);
    if (!name) { notify('Nama panggilan wajib diisi.'); return; }
    db.settings = { ...db.settings, name, areas:[...new Set(lines(data.get('areas')))],
      theme:data.get('theme'), week:data.get('week') };
    commit('Pengaturan tersimpan.');
    return;
  }
  const submit = submitters[form.dataset.form];
  if (!submit) return;
  event.preventDefault();
  try {
    const message = submit(form,data,form.dataset.id);
    dialog.close();
    commit(message);
  } catch (error) {
    let status = form.querySelector('.form-error');
    if (!status) {
      form.insertAdjacentHTML('afterbegin','<p class="form-error" role="alert"></p>');
      status = form.querySelector('.form-error');
    }
    status.textContent = error.message;
  }
});
let timerBusy = false;
async function updateTimer(action) {
  if (timerBusy) return;
  timerBusy = true;
  const target = document.querySelector('#timer-target')?.value || '';
  const update = () => {
    try {
      const current = window.NestCloud?.configured ? null : localStorage.getItem(KEY);
      if (current) db = validate(JSON.parse(current));
    } catch { /* Keep the working copy when browser storage is unavailable. */ }
    if (action === 'start' && db.active) {
      render();
      notify('Sudah ada sesi kerja yang berjalan.');
      return;
    }
    if (action === 'stop' && !db.active) {
      render();
      return;
    }
    if (action === 'start') {
      const [type,id] = target.split(':');
      const task = type === 't' ? find('tasks',id) : null;
      const project = type === 'p' ? find('projects',id) : null;
      db.active = { id:uid(), start:Date.now(), label:task?.title || project?.name || 'Kerja tanpa proyek',
        project:task?.project || project?.id || '', task:task?.id || '' };
      commit('Sesi kerja dimulai.');
    } else {
      db.sessions.push({ ...db.active, end:Math.max(Date.now(), db.active.start) });
      db.active = null;
      commit('Sesi kerja tersimpan.');
    }
  };
  try {
    if (navigator.locks) await navigator.locks.request(KEY + ':timer', update);
    else update();
  } finally {
    timerBusy = false;
  }
}
function moveCalendar(direction) {
  if (calendarView === 'week') {
    const date = plusDays(fromKey(selectedDay), direction * 7);
    selectedDay = dateKey(date);
    month = date;
  } else {
    month = new Date(month.getFullYear(), month.getMonth() + direction, 1);
    selectedDay = dateKey(month);
  }
  render();
}
function exportBackup() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(db,null,2)], { type:'application/json' }));
  link.download = 'Nestivity_Cadangan_' + dateKey() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
let pendingBackup;
document.querySelector('#backup-input').addEventListener('change', async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 10_000_000) throw new Error('Ukuran cadangan melebihi 10 MB.');
    pendingBackup = validate(JSON.parse(await file.text()));
    modal('Pulihkan cadangan?', 'restore', '<p>Cadangan akan menggantikan seluruh data Nestivity di browser ini.</p>', '', '', 'Pulihkan');
  } catch (error) {
    notify(error instanceof SyntaxError ? 'File cadangan bukan JSON yang valid.' : error.message);
  }
});
const actions = {
  ...window.NestFinance.actions,
  ...window.NestBusiness.actions,
  menu(id, trigger) {
    if (!mobileViewport.matches) return;
    menuTrigger = trigger;
    menuOpen = true;
    updateMenu();
  },
  'menu-close'() { closeMenu(); },
  close() { dialog.close(); },
  'task-new'(id) {
    taskEditor(null,{ project:find('projects',id)?.id,
      scheduled:id === 'today' ? dateKey() : (/^\d{4}-\d{2}-\d{2}$/.test(id) ? id : '') });
  },
  task(id) { const task = find('tasks',id); if (task) taskEditor(task); },
  'task-delete'(id) { askDelete('tasks',id); },
  priority(id) {
    if (db.priorities.includes(id)) db.priorities = db.priorities.filter(item => item !== id);
    else if (db.priorities.length >= 3) { notify('Lepas satu prioritas sebelum menambahkan yang baru.'); return; }
    else db.priorities.push(id);
    commit();
  },
  'project-new'() { projectEditor(); },
  project(id) { const project = find('projects',id); if (project) projectEditor(project); },
  'project-tab'(id) { projectTab = id; render(); },
  'project-archive'(id) {
    const project = find('projects',id);
    if (!project) return;
    project.archived = !project.archived;
    if (project.archived) db.priorities = db.priorities.filter(task => find('tasks',task)?.project !== id);
    dialog.close();
    commit(project.archived ? 'Proyek diarsipkan.' : 'Proyek dipulihkan.');
  },
  'note-new'(id) { noteEditor(null,id); },
  note(id) { const note = find('notes',id); if (note) noteEditor(note); },
  'note-pin'(id) { const note = find('notes',id); if (note) { note.pinned = !note.pinned; commit(); } },
  'note-delete'(id) { askDelete('notes',id); },
  'note-to-task'(id) {
    const note = find('notes',id);
    if (!note) return;
    const current = new FormData(dialog.querySelector('form'));
    taskEditor(null, { title:trim(current.get('title'),120) || note.title, project:current.get('project') });
    dialog.querySelector('[name="description"]').value = trim(current.get('body'),5000);
  },
  'sticky-add'() {
    const id = uid();
    const colors = Object.keys(stickyColors);
    const lastColor = db.stickies.at(-1)?.color;
    const nextColor = colors[(colors.indexOf(lastColor) + 1) % colors.length];
    db.stickies.push({ id,text:'',color:nextColor,pinned:false });
    commit();
    main.querySelector('[data-sticky="' + id + '"]')?.focus();
  },
  'sticky-pin'(id) { const note = find('stickies',id); if (note) { note.pinned = !note.pinned; commit(); } },
  'sticky-delete'(id) { askDelete('stickies',id); },
  start() { void updateTimer('start'); },
  stop() { void updateTimer('stop'); },
  session(id) { const session = find('sessions',id); if (session) sessionEditor(session); },
  'session-delete'(id) { askDelete('sessions',id); },
  'calendar-prev'() { moveCalendar(-1); },
  'calendar-next'() { moveCalendar(1); },
  'calendar-today'() { month = new Date(); selectedDay = dateKey(month); render(); },
  'calendar-day'(id) { selectedDay = id; month = fromKey(id); render(); },
  export() { exportBackup(); },
  import() { document.querySelector('#backup-input').click(); }
};
document.addEventListener('click', event => {
  const swatch = event.target.closest('[data-sticky-paint]');
  if (swatch) {
    const card = swatch.closest('[data-note-id]');
    const note = find('stickies',card.dataset.noteId);
    const color = swatch.dataset.stickyPaint;
    if (note && Object.hasOwn(stickyColors, color)) {
      note.color = color;
      card.dataset.color = color;
      card.querySelectorAll('.sticky-swatch').forEach(option =>
        option.setAttribute('aria-pressed', String(option === swatch)));
      card.querySelector('details').open = false;
      card.querySelector('summary').focus();
      save();
    }
  }
  const control = event.target.closest('[data-act]');
  if (control) actions[control.dataset.act]?.(control.dataset.id || '', control);
  const menuLink = event.target.closest('#sidebar a[href^="#"]');
  if (menuLink && menuOpen) {
    closeMenu({ restoreFocus: menuLink.hash === location.hash });
  }
});
const filters = {
  'task-filter': value => taskFilter = value,
  'task-project': value => taskProject = value,
  'project-area': value => projectArea = value,
  'project-filter': value => projectFilter = value,
  'note-project': value => noteProject = value,
  'report-days': value => reportDays = Number(value),
  'trend-days': value => trendDays = Number(value),
  'trend-metric': value => trendMetric = value,
  'trend-date': value => trendDate = value,
  'calendar-view': value => calendarView = value
};
document.addEventListener('change', event => {
  const control = event.target;
  const { change, id, index } = control.dataset;
  if (filters[change]) {
    filters[change](control.value);
    const focus = '[data-change="' + change + '"]';
    render();
    main.querySelector(focus)?.focus();
    return;
  }
  if (change === 'task-done' || change === 'board-status') {
    const task = find('tasks',id);
    if (!task) return;
    setTaskState(task,change === 'task-done' ? states[control.checked ? 3 : 0] : control.value);
  } else if (change === 'milestone') {
    const entry = find('projects',id)?.milestones[index];
    if (!entry) return;
    entry.done = control.checked;
  } else return;
  commit();
});
document.addEventListener('input', event => {
  const control = event.target;
  if (control.dataset.sticky) {
    const note = find('stickies',control.dataset.sticky);
    if (note) { note.text = control.value; save(); }
  } else if (control.id === 'task-query') {
    taskQuery = control.value;
    document.querySelector('#task-results').innerHTML = taskResults();
  } else if (control.id === 'project-query') {
    projectQuery = control.value;
    document.querySelector('#project-results').innerHTML = projectResults();
  } else if (control.id === 'note-query') {
    noteQuery = control.value;
    document.querySelector('#note-results').innerHTML = noteResults();
  }
});
function clearDrag() {
  dragId = '';
  main.querySelectorAll('.lane.over').forEach(lane => lane.classList.remove('over'));
}
main.addEventListener('dragstart', event => {
  const card = event.target.closest('[data-drag]');
  if (!card) return;
  dragId = card.dataset.drag;
  event.dataTransfer.setData('text/plain',dragId);
  event.dataTransfer.effectAllowed = 'move';
});
main.addEventListener('dragover', event => {
  const lane = event.target.closest('[data-lane]');
  if (!lane || !dragId) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  main.querySelectorAll('.lane.over').forEach(item => item.classList.toggle('over',item === lane));
  lane.classList.add('over');
});
main.addEventListener('drop', event => {
  const lane = event.target.closest('[data-lane]');
  const task = find('tasks',dragId);
  if (!lane || !task) return;
  event.preventDefault();
  setTaskState(task,lane.dataset.lane);
  clearDrag();
  commit();
});
main.addEventListener('dragend', clearDrag);
window.addEventListener('hashchange', () => {
  closeMenu({ restoreFocus:false });
  projectTab = 'board';
  render();
  main.focus({preventScroll:true});
  window.scrollTo(0,0);
});
window.addEventListener('storage', event => {
  if (window.NestCloud?.configured || event.key !== KEY || !event.newValue) return;
  try {
    db = validate(JSON.parse(event.newValue));
    render();
  } catch { notify('Perubahan dari tab lain tidak dapat dimuat.'); }
});
document.addEventListener('keydown', event => {
  if (!menuOpen || dialog.open) return;
  if (event.key === 'Escape') closeMenu();
  if (event.key !== 'Tab') return;
  const controls = [...sidebar.querySelectorAll('a, button')];
  const first = controls[0];
  const last = controls.at(-1);
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
mobileViewport.addEventListener('change', () => closeMenu({ restoreFocus:false }));
setInterval(() => {
  if (dateRendered !== dateKey() && !dialog.open && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)) render();
  const clock = document.querySelector('[data-clock]');
  if (clock && db.active) clock.textContent = formatDuration(Date.now() - db.active.start);
}, 1000);
render();
if (storageFailed) notify('Data sebelumnya tidak bisa dimuat. Periksa penyimpanan browser atau pulihkan cadangan.');
