'use strict';

window.NestBusiness = (() => {
  const all = () => db.businesses || [];
  const byId = id => all().find(item => item.id === id);
  const areaKey = name => name ? 'area:' + name : '';
  const businessKey = id => 'business:' + id;
  const identifier = /^[a-z0-9-]{8,80}$/i;
  let viewFilter = 'active';

  function validate(value) {
    if (!Array.isArray(value) || value.some(item => !item ||
        typeof item.id !== 'string' || !identifier.test(item.id) ||
        typeof item.name !== 'string' || !item.name.trim() || item.name.length > 90 ||
        typeof item.category !== 'string' || item.category.length > 70 ||
        typeof item.description !== 'string' || item.description.length > 700 ||
        typeof item.url !== 'string' || item.url.length > 512 || (item.url && !validLink(item.url)) ||
        typeof item.archived !== 'boolean') ||
        new Set(value.map(item => item.id)).size !== value.length) {
      throw new Error('Data lini bisnis Nestivity tidak valid.');
    }
    return value;
  }

  function projectAreaKey(project) {
    return byId(project.businessId) ? businessKey(project.businessId) : areaKey(project.area);
  }

  function projectAreaName(project) {
    return byId(project.businessId)?.name || project.area;
  }

  function choices({ project, filtering = false } = {}) {
    const current = project ? projectAreaKey(project) : '';
    const manual = [...new Set([
      ...db.settings.areas,
      ...(filtering ? db.projects.filter(item => !byId(item.businessId)).map(item => item.area) : [project?.area && !byId(project.businessId) ? project.area : '']),
    ].filter(Boolean))];
    const companies = all().filter(item => filtering || !item.archived || businessKey(item.id) === current);
    return [
      ['', filtering ? 'Semua area' : 'Tanpa area'],
      ...manual.map(name => [areaKey(name),name]),
      ...companies.map(item => [businessKey(item.id), item.name + (item.archived ? ' (lini bisnis diarsipkan)' : ' (lini bisnis)')]),
    ];
  }

  function assignment(key, previous) {
    if (!key) return { area:'',businessId:'' };
    if (!choices({ project:previous }).some(([value]) => value === key)) {
      throw new Error('Area kerja ini sudah tidak tersedia. Pilih area lain.');
    }
    if (key.startsWith('business:')) {
      const item = byId(key.slice('business:'.length));
      return { area:item.name,businessId:item.id };
    }
    return { area:key.slice('area:'.length),businessId:'' };
  }

  function view() {
    const listed = all().filter(item => item.archived === (viewFilter === 'archive'));
    const tabs = '<div class="tabs business-tabs" aria-label="Tampilan lini bisnis">' +
      button('Aktif','business-filter',{ id:'active',cls:viewFilter === 'active' ? 'primary' : 'secondary' }) +
      button('Arsip','business-filter',{ id:'archive',cls:viewFilter === 'archive' ? 'primary' : 'secondary' }) + '</div>';
    const cards = listed.map(item => {
      const linked = db.projects.filter(project => project.businessId === item.id && !project.archived).length;
      const line = linked + ' proyek aktif';
      return '<article class="panel business-card"><div class="business-card-top"><span class="business-icon">' + icon('business') +
        '</span>' + (item.category ? '<span class="chip">' + e(item.category) + '</span>' : '') +
        '</div><h2>' + e(item.name) + '</h2>' +
        (item.description ? '<p class="muted textblock">' + e(item.description) + '</p>' : '') +
        '<div class="business-card-meta"><span class="small muted">' + e(line) + '</span>' +
        button('Lihat Proyek','business-projects',{ id:item.id,cls:'subtle' }) + '</div>' +
        '<div class="business-card-actions">' + (item.url ?
          '<a class="button primary" href="' + e(item.url) + '" target="_blank" rel="noopener noreferrer">Buka Lini Bisnis</a>' : '') +
        button('Edit','business-edit',{ id:item.id,cls:'secondary',tip:'Edit ' + item.name }) +
        (!item.archived ? button('Proyek Baru','business-new-project',{ id:item.id,cls:'secondary' }) : '') + '</div></article>';
    });
    return heading('Lini Bisnis','Kelola profil bisnis dan proyek di tiap area kerja.',
      button('Tambah Lini Bisnis','business-add',{ cls:'primary',glyph:'plus' })) + tabs +
      (cards.length ? '<div class="business-grid">' + cards.join('') + '</div>' :
        empty(viewFilter === 'archive' ? 'Belum ada lini bisnis di arsip.' : 'Tambahkan lini bisnis untuk membuat area kerja baru.', 'business'));
  }

  function editor(item) {
    const business = item || { name:'', category:'', description:'', url:'' };
    modal(item ? 'Edit Lini Bisnis' : 'Tambah Lini Bisnis','business',
      '<div class="business-form-intro"><span class="business-icon">' + icon('business') +
      '</span><div><strong>Profil Bisnis</strong><p class="small muted">Nama bisnis akan muncul sebagai pilihan area kerja proyek.</p></div></div>' +
      '<div class="split">' + input('name','Nama bisnis',business.name,'text','required maxlength="90"') +
      input('category','Bidang usaha',business.category,'text','maxlength="70" placeholder="Contoh: Jasa teknologi"') + '</div>' +
      area('description','Informasi bisnis',business.description,'maxlength="700" placeholder="Ceritakan layanan atau fokus bisnis kamu"') +
      '<div class="business-link-field">' + input('url','Tautan utama',business.url,'url','maxlength="512" placeholder="https://"') +
      '<p class="small muted">Website, katalog, toko online, atau kanal bisnis yang paling sering kamu buka.</p></div>',
      item?.id, item ? button(item.archived ? 'Pulihkan' : 'Arsipkan','business-archive',{ id:item.id,cls:'push secondary' }) : '');
  }

  const forms = {
    business(form,data,id) {
      const current = id ? byId(id) : null;
      if (id && !current) throw new Error('Lini bisnis ini sudah tidak tersedia.');
      const name = trim(data.get('name'),90);
      const url = trim(data.get('url'),512);
      if (!name) throw new Error('Masukkan nama lini bisnis.');
      if (url && !validLink(url)) throw new Error('Masukkan tautan lengkap yang diawali https:// atau http://.');
      if (all().some(item => item.id !== id && item.name.toLocaleLowerCase('id-ID') === name.toLocaleLowerCase('id-ID'))) {
        throw new Error('Nama lini bisnis ini sudah dipakai.');
      }
      const record = { id:current?.id || uid(), name, category:trim(data.get('category'),70),
        description:trim(data.get('description'),700), url, archived:current?.archived || false };
      db.businesses = validate(current ? all().map(item => item.id === id ? record : item) : [...all(),record]);
      for (const project of db.projects.filter(item => item.businessId === record.id)) project.area = record.name;
      if (!current) viewFilter = 'active';
      return 'Lini bisnis tersimpan.';
    },
  };
  const actions = {
    'business-filter'(value) { viewFilter = value === 'archive' ? 'archive' : 'active'; render(); },
    'business-add'() { editor(); },
    'business-edit'(id) { const item = byId(id); if (item) editor(item); },
    'business-archive'(id) {
      const item = byId(id);
      if (!item) return;
      item.archived = !item.archived;
      dialog.close();
      commit(item.archived ? 'Lini bisnis diarsipkan.' : 'Lini bisnis dipulihkan.');
    },
    'business-projects'(id) {
      if (!byId(id)) return;
      projectArea = businessKey(id);
      projectFilter = 'active';
      projectQuery = '';
      location.hash = 'proyek';
    },
    'business-new-project'(id) {
      const item = byId(id);
      if (item && !item.archived) projectEditor(null,businessKey(id));
    },
  };
  return { validate, projectAreaKey, projectAreaName, choices, assignment, view, forms, actions };
})();
