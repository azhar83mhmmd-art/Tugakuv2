/* ===================================================
   KelasKu — Vercel Edition
   Pure frontend: localStorage + BroadcastChannel
   Tidak butuh server / Node.js
   =================================================== */

// ===== KODE RAHASIA GURU =====
const KODE_GURU = 'KENZO';

// ===== STORAGE KEYS =====
const SK = {
  users:       'kku_users',
  tugas:       'kku_tugas',
  pengumpulan: 'kku_pengumpulan',
  session:     'kku_session',
  stamp:       'kku_stamp',
};

// ===== STATE =====
let currentUser  = null;
let users        = [];
let tugas        = [];
let pengumpulan  = [];
let notifikasi   = [];
let filterStatus = 'semua';
let signupRole   = 'siswa';       // 'siswa' | 'guru'
let rtChannel    = null;
let rtPollTimer  = null;
let lastStamp    = 0;

// ===== UTILS =====
function uid() { return '_' + Math.random().toString(36).slice(2,9) + Date.now().toString(36); }
function av(nama) { return (nama||'?').trim()[0].toUpperCase(); }
function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'})
       + ' ' + d.toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'});
}
function getCountdown(dl) {
  const diff = new Date(dl) - new Date();
  if (diff <= 0) return { text:'Kadaluarsa', type:'expired' };
  const h = Math.floor(diff/3600000), m = Math.floor((diff%3600000)/60000);
  if (h < 24) return { text: h > 0 ? `${h}j ${m}m lagi` : `${m}m lagi`, type: h < 6 ? 'urgent' : 'warning' };
  const d = Math.floor(h/24);
  return { text:`${d} hari lagi`, type: d <= 2 ? 'warning' : 'normal' };
}
function mc(m) { return 'mapel-' + (m||'').replace(/\s/g,''); }
function cc(m) { return 'color-' + (m ? m.replace(/\s/g,'') : 'default'); }
function rg(s) {
  const g = ['#4f46e5,#7c3aed','#0ea5e9,#2563eb','#10b981,#059669','#f59e0b,#d97706',
             '#ef4444,#dc2626','#ec4899,#db2777','#06b6d4,#0891b2'];
  return g[(s||'a').charCodeAt(0) % g.length];
}

// ===== STORAGE =====
function saveAll() {
  localStorage.setItem(SK.users,       JSON.stringify(users));
  localStorage.setItem(SK.tugas,       JSON.stringify(tugas));
  localStorage.setItem(SK.pengumpulan, JSON.stringify(pengumpulan));
  const ts = Date.now();
  localStorage.setItem(SK.stamp, ts);
  lastStamp = ts;
  if (rtChannel) rtChannel.postMessage('sync');
}

function loadAll() {
  users       = JSON.parse(localStorage.getItem(SK.users)       || '[]');
  tugas       = JSON.parse(localStorage.getItem(SK.tugas)       || '[]');
  pengumpulan = JSON.parse(localStorage.getItem(SK.pengumpulan) || '[]');
}

// ===== REAL-TIME (BroadcastChannel + polling fallback) =====
function initRT() {
  try {
    rtChannel = new BroadcastChannel('kku_rt');
    rtChannel.onmessage = () => onExternalSync();
  } catch(e) { rtChannel = null; }
  rtPollTimer = setInterval(() => {
    const ts = +localStorage.getItem(SK.stamp);
    if (ts > lastStamp) { lastStamp = ts; onExternalSync(); }
  }, 1500);
}

function onExternalSync() {
  if (!currentUser) return;
  loadAll();
  // Cek apakah user sendiri di-kick
  const stillExists = users.find(u => u.id === currentUser.id);
  if (!stillExists && currentUser.role !== 'admin_hardcoded') {
    showToast('⛔ Akunmu telah dihapus oleh guru.', 'error');
    setTimeout(doLogout, 2000);
    return;
  }
  rerender();
  showToast('🔄 Data diperbarui.', 'info');
}

function rerender() {
  const sec = (document.querySelector('.section.active') || {}).id || '';
  const name = sec.replace('section-','');
  updateFilterMapel();
  if (name === 'dashboard')   renderDashboard();
  if (name === 'tugas')       renderTugasList();
  if (name === 'leaderboard') renderLeaderboard();
  if (name === 'laporan')     renderLaporan();
}

// ===== SIGNUP ROLE TABS =====
function switchSignupRole(role) {
  signupRole = role;
  document.getElementById('roleTabSiswa').classList.toggle('active', role === 'siswa');
  document.getElementById('roleTabGuru').classList.toggle('active', role === 'guru');
  document.getElementById('guruKodeWrap').classList.toggle('hidden', role === 'siswa');
  document.getElementById('signupBtnText').textContent =
    role === 'guru' ? 'Daftar sebagai Guru' : 'Daftar sebagai Siswa';
}

// ===== NAVIGATION: LOGIN / SIGNUP =====
function showSignup() {
  document.getElementById('loginPage').classList.remove('active');
  document.getElementById('signupPage').classList.add('active');
  ['signupNama','signupUsername','signupPassword','guruKode'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  document.getElementById('signupError').classList.add('hidden');
  document.getElementById('signupSuccess').classList.add('hidden');
  switchSignupRole('siswa');
}

function showLogin() {
  document.getElementById('signupPage').classList.remove('active');
  document.getElementById('loginPage').classList.add('active');
  document.getElementById('loginUsername').value = '';
  document.getElementById('loginPassword').value = '';
  document.getElementById('loginError').classList.add('hidden');
}

// ===== LOGIN =====
function handleLogin() {
  const username = document.getElementById('loginUsername').value.trim().toLowerCase();
  const password = document.getElementById('loginPassword').value;
  if (!username || !password) { showLoginError('Username dan password wajib diisi!'); return; }

  loadAll();
  const user = users.find(u => u.username === username && u.password === password);
  if (!user) { showLoginError('Username atau password salah!'); return; }

  currentUser = user;
  sessionStorage.setItem(SK.session, JSON.stringify(user));
  document.getElementById('loginError').classList.add('hidden');
  initApp();
}

function showLoginError(msg) {
  const el = document.getElementById('loginError');
  el.querySelector('span').textContent = msg;
  el.classList.remove('hidden');
}

// ===== SIGNUP =====
function handleSignup() {
  const nama     = document.getElementById('signupNama').value.trim();
  const username = document.getElementById('signupUsername').value.trim().toLowerCase();
  const password = document.getElementById('signupPassword').value;
  const kode     = document.getElementById('guruKode').value;
  const errEl    = document.getElementById('signupError');
  const sucEl    = document.getElementById('signupSuccess');
  errEl.classList.add('hidden'); sucEl.classList.add('hidden');

  // Validasi
  if (!nama)             { showSignupError('Nama lengkap wajib diisi!'); return; }
  if (!username)         { showSignupError('Username wajib diisi!'); return; }
  if (username.length < 3) { showSignupError('Username minimal 3 karakter!'); return; }
  if (/\s/.test(username)) { showSignupError('Username tidak boleh mengandung spasi!'); return; }
  if (!password)         { showSignupError('Password wajib diisi!'); return; }
  if (password.length < 6) { showSignupError('Password minimal 6 karakter!'); return; }
  if (signupRole === 'guru' && kode !== KODE_GURU) {
    showSignupError('Kode guru salah! Hubungi kepala sekolah.'); return;
  }

  loadAll();
  if (users.find(u => u.username === username)) {
    showSignupError('Username sudah dipakai, coba yang lain!'); return;
  }

  const newUser = {
    id:       uid(),
    nama,
    username,
    password,
    role:     signupRole === 'guru' ? 'admin' : 'siswa',
    avatar:   av(nama),
    dibuat:   new Date().toISOString(),
  };
  users.push(newUser);
  saveAll();

  sucEl.querySelector('span').textContent = `Akun "${nama}" berhasil dibuat! Silakan masuk.`;
  sucEl.classList.remove('hidden');
  showToast(`✅ Pendaftaran berhasil!`, 'success');
  setTimeout(() => {
    showLogin();
    document.getElementById('loginUsername').value = username;
  }, 1600);
}

function showSignupError(msg) {
  const el = document.getElementById('signupError');
  el.querySelector('span').textContent = msg;
  el.classList.remove('hidden');
}

// ===== TOGGLE PASSWORD =====
function togglePassword() {
  const inp = document.getElementById('loginPassword');
  const btn = document.querySelector('#loginPage .toggle-pass i');
  inp.type = inp.type === 'password' ? 'text' : 'password';
  btn.className = inp.type === 'password' ? 'fas fa-eye' : 'fas fa-eye-slash';
}
function togglePasswordSignup() {
  const inp = document.getElementById('signupPassword');
  const btn = document.querySelector('#signupPage .toggle-pass i');
  inp.type = inp.type === 'password' ? 'text' : 'password';
  btn.className = inp.type === 'password' ? 'fas fa-eye' : 'fas fa-eye-slash';
}

// ===== LOGOUT =====
function handleLogout() { doLogout(); }
function doLogout() {
  currentUser = null;
  sessionStorage.removeItem(SK.session);
  if (rtPollTimer) { clearInterval(rtPollTimer); rtPollTimer = null; }
  if (rtChannel)   { rtChannel.close(); rtChannel = null; }
  document.getElementById('appPage').classList.remove('active');
  document.getElementById('loginPage').classList.add('active');
  document.getElementById('loginUsername').value = '';
  document.getElementById('loginPassword').value = '';
}

// ===== INIT APP =====
function initApp() {
  loadAll();
  document.getElementById('loginPage').classList.remove('active');
  document.getElementById('signupPage').classList.remove('active');
  document.getElementById('appPage').classList.add('active');

  document.getElementById('sidebarName').textContent   = currentUser.nama;
  document.getElementById('sidebarAvatar').textContent = av(currentUser.nama);
  document.getElementById('topbarAvatar').textContent  = av(currentUser.nama);
  document.getElementById('sidebarRole').textContent   =
    currentUser.role === 'admin' ? '👑 Admin / Guru' : '🎓 Siswa';

  document.querySelectorAll('.admin-only').forEach(el =>
    el.style.display = currentUser.role === 'admin' ? '' : 'none');

  updateFilterMapel();
  cekDeadlineNotif();
  updateNotifBadge();

  // Mulai real-time sync
  if (rtPollTimer) clearInterval(rtPollTimer);
  initRT();
  lastStamp = +localStorage.getItem(SK.stamp) || 0;

  // Auto-refresh countdown tiap menit
  setInterval(() => { if (currentUser) rerender(); }, 60000);

  navigateTo('dashboard', document.querySelector('.nav-item[data-section="dashboard"]'));
}

function updateFilterMapel() {
  const mapels = [...new Set(tugas.map(t => t.mapel).filter(Boolean))];
  const el = document.getElementById('filterMapel'); if (!el) return;
  const cur = el.value;
  el.innerHTML = '<option value="">Semua Mapel</option>';
  mapels.forEach(m => el.innerHTML += `<option value="${m}"${m===cur?' selected':''}>${m}</option>`);
}

// ===== NAVIGASI =====
function navigateTo(section, el) {
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (el) el.classList.add('active');
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  const target = document.getElementById('section-' + section);
  if (target) target.classList.add('active');
  document.getElementById('filterBar').style.display = section === 'tugas' ? '' : 'none';
  if (section === 'dashboard')   renderDashboard();
  if (section === 'tugas')       renderTugasList();
  if (section === 'leaderboard') renderLeaderboard();
  if (section === 'laporan')     renderLaporan();
}

// ===== DASHBOARD =====
function renderDashboard() {
  if (!currentUser) return;
  const jam = new Date().getHours();
  const sapa = jam<12?'Selamat Pagi':jam<15?'Selamat Siang':jam<18?'Selamat Sore':'Selamat Malam';
  document.getElementById('dashGreeting').textContent = `${sapa}, ${currentUser.nama.split(' ')[0]}! 👋`;
  document.getElementById('dashSub').textContent = new Date().toLocaleDateString('id-ID',
    {weekday:'long',day:'numeric',month:'long',year:'numeric'});
  renderStats();

  if (currentUser.role === 'siswa') {
    document.getElementById('progressSection').classList.remove('hidden');
    const total = tugas.length;
    const done  = pengumpulan.filter(p => p.siswaId===currentUser.id && p.status==='selesai').length;
    const pct   = total > 0 ? Math.round((done/total)*100) : 0;
    document.getElementById('progressFill').style.width = pct + '%';
    document.getElementById('progressText').textContent = pct + '%';
    document.getElementById('progressDesc').textContent = `${done} dari ${total} tugas telah diselesaikan`;
  } else {
    document.getElementById('progressSection').classList.add('hidden');
  }

  const urgent = [...tugas].sort((a,b)=>new Date(a.deadline)-new Date(b.deadline))
    .filter(t=>getCountdown(t.deadline).type!=='expired').slice(0,5);
  const uEl = document.getElementById('urgentTugas');
  uEl.innerHTML = urgent.length === 0
    ? '<p style="color:var(--text-light);font-size:13px;text-align:center;padding:20px">Tidak ada tugas mendekati deadline 🎉</p>'
    : urgent.map(t => {
        const cd = getCountdown(t.deadline);
        const col = cd.type==='urgent'?'var(--danger)':cd.type==='warning'?'var(--warning)':'var(--success)';
        return `<div class="task-mini" onclick="openModal('${t.id}')">
          <div class="task-mini-color" style="background:${col}"></div>
          <div class="task-mini-info">
            <div class="task-mini-title">${t.judul}</div>
            <div class="task-mini-mapel"><span class="mapel-tag ${mc(t.mapel)}">${t.mapel}</span></div>
          </div>
          <div class="task-mini-right"><div class="countdown-badge ${cd.type}">${cd.text}</div></div>
        </div>`;
      }).join('');

  if (currentUser.role === 'admin') {
    document.getElementById('adminSubmitCard').classList.remove('hidden');
    renderAdminSubmitTable();
  }

  const belum = currentUser.role==='siswa' ? tugas.filter(t=>statusTugas(t.id)==='belum').length : 0;
  const badge = document.getElementById('tugasBadge');
  badge.textContent = belum;
  badge.style.display = belum > 0 ? '' : 'none';
}

function renderStats() {
  const el = document.getElementById('statsGrid'); if (!el) return;
  let stats = [];
  if (currentUser.role === 'siswa') {
    const total  = tugas.length;
    const done   = pengumpulan.filter(p=>p.siswaId===currentUser.id&&p.status==='selesai').length;
    const proses = pengumpulan.filter(p=>p.siswaId===currentUser.id&&p.status==='proses').length;
    stats = [
      {icon:'fa-tasks',       color:'blue',  num:total,                         label:'Total Tugas'},
      {icon:'fa-check-circle',color:'green', num:done,                          label:'Sudah Dikumpulkan'},
      {icon:'fa-hourglass-half',color:'yellow',num:proses,                      label:'Sedang Dikerjakan'},
      {icon:'fa-times-circle',color:'red',   num:Math.max(0,total-done-proses), label:'Belum Dikerjakan'},
      {icon:'fa-star',        color:'purple',num:hitungPoin(currentUser.id),    label:'Total Poin'},
    ];
  } else {
    const siswaList = getSiswaList();
    stats = [
      {icon:'fa-clipboard-list',color:'blue',  num:tugas.length,                                   label:'Total Tugas'},
      {icon:'fa-users',         color:'green', num:siswaList.length,                               label:'Jumlah Siswa'},
      {icon:'fa-check-double',  color:'purple',num:pengumpulan.filter(p=>p.status==='selesai').length, label:'Total Pengumpulan'},
      {icon:'fa-calendar-day',  color:'yellow',num:tugas.filter(t=>new Date(t.deadline).toDateString()===new Date().toDateString()).length, label:'Deadline Hari Ini'},
    ];
  }
  el.innerHTML = stats.map(s => `
    <div class="stat-card">
      <div class="stat-icon ${s.color}"><i class="fas ${s.icon}"></i></div>
      <div class="stat-info"><div class="stat-num">${s.num}</div><div class="stat-label">${s.label}</div></div>
    </div>`).join('');
}

function renderAdminSubmitTable() {
  const el = document.getElementById('adminSubmitTable'); if (!el) return;
  const siswaList  = getSiswaList();
  const recentTugas = [...tugas].sort((a,b)=>new Date(b.dibuat)-new Date(a.dibuat)).slice(0,5);
  if (!recentTugas.length) { el.innerHTML='<p style="color:var(--text-light);font-size:13px;text-align:center;padding:20px">Belum ada tugas</p>'; return; }
  if (!siswaList.length)   { el.innerHTML='<p style="color:var(--text-light);font-size:13px;text-align:center;padding:20px">Belum ada siswa terdaftar</p>'; return; }
  el.innerHTML = `<div style="overflow-x:auto"><table class="submit-table">
    <thead><tr><th>Nama Siswa</th>
      ${recentTugas.map(t=>`<th title="${t.judul}">${t.judul.slice(0,14)}${t.judul.length>14?'…':''}</th>`).join('')}
      <th>Poin</th></tr></thead>
    <tbody>${siswaList.map(s=>`<tr>
      <td><strong>${s.nama}</strong></td>
      ${recentTugas.map(t=>{
        const p=pengumpulan.find(x=>x.tugasId===t.id&&x.siswaId===s.id);
        if(!p) return '<td><span class="status-badge belum">Belum</span></td>';
        if(p.status==='selesai') return '<td><span class="status-badge selesai">✓ Kumpul</span></td>';
        return '<td><span class="status-badge proses">Proses</span></td>';
      }).join('')}
      <td><strong style="color:var(--primary)">${hitungPoin(s.id)}</strong></td>
    </tr>`).join('')}</tbody>
  </table></div>`;
}

// ===== TUGAS LIST =====
function renderTugasList() {
  const q = document.getElementById('searchInput').value.toLowerCase();
  const mp = document.getElementById('filterMapel').value;
  const filtered = tugas.filter(t => {
    const ms = t.judul.toLowerCase().includes(q) || t.mapel.toLowerCase().includes(q);
    const mm = !mp || t.mapel === mp;
    const mst = filterStatus==='semua' || statusTugas(t.id)===filterStatus;
    return ms && mm && mst;
  });
  const listEl = document.getElementById('tugasList');
  const empEl  = document.getElementById('tugasEmpty');
  if (!filtered.length) { listEl.innerHTML=''; empEl.classList.remove('hidden'); return; }
  empEl.classList.add('hidden');
  listEl.innerHTML = filtered.map(t => {
    const cd = getCountdown(t.deadline), st = statusTugas(t.id);
    const stL = {belum:'Belum Dikerjakan',proses:'Sedang Dikerjakan',selesai:'Sudah Dikumpulkan'};
    return `<div class="task-card" onclick="openModal('${t.id}')">
      <div class="task-card-color-bar ${cc(t.mapel)}"></div>
      <div class="task-card-body">
        <div class="task-card-meta">
          <span class="mapel-tag ${mc(t.mapel)}">${t.mapel}</span>
          <span class="status-badge ${st}">${stL[st]}</span>
        </div>
        <div class="task-card-title">${t.judul}</div>
        <div class="task-card-desc">${t.deskripsi}</div>
        <div class="task-card-footer">
          <div class="deadline-info"><i class="fas fa-clock"></i>
            <span class="countdown-badge ${cd.type}">${cd.text}</span>
          </div>
          <span class="poin-tag">⭐ ${t.poin} poin</span>
        </div>
      </div>
    </div>`;
  }).join('');
}

function statusTugas(tugasId) {
  if (currentUser.role === 'admin') return 'selesai';
  const p = pengumpulan.find(x => x.tugasId===tugasId && x.siswaId===currentUser.id);
  return p ? p.status : 'belum';
}
function setFilter(s, el) {
  filterStatus = s;
  document.querySelectorAll('.chip').forEach(c=>c.classList.remove('active'));
  el.classList.add('active');
  renderTugasList();
}
function filterTugas() { renderTugasList(); }

// ===== MODAL TUGAS =====
function openModal(tugasId) {
  const t = tugas.find(x=>x.id===tugasId); if (!t) return;
  const cd      = getCountdown(t.deadline);
  const st      = statusTugas(t.id);
  const isAdmin = currentUser.role === 'admin';
  const exist   = pengumpulan.find(p=>p.tugasId===tugasId&&p.siswaId===currentUser.id);
  const siswaList  = getSiswaList();
  const kumpulCnt  = pengumpulan.filter(p=>p.tugasId===tugasId&&p.status==='selesai').length;
  const prosesCnt  = pengumpulan.filter(p=>p.tugasId===tugasId&&p.status==='proses').length;

  let submitHTML = '';
  if (!isAdmin) {
    if (st === 'selesai') {
      submitHTML = `<div class="modal-submit-section">
        <div class="alert alert-success"><i class="fas fa-check-circle"></i> Dikumpulkan pada ${formatDate(exist.waktu)}</div>
        ${exist.catatan?`<p style="font-size:13px;color:var(--text-light)">Catatan: ${exist.catatan}</p>`:''}
      </div>`;
    } else {
      submitHTML = `<div class="modal-submit-section">
        <h4>📤 Kumpulkan Tugas</h4>
        <div class="upload-area" id="ua-${t.id}" ondragover="dragOver(event)" ondragleave="dragLeave(event)" ondrop="dropFile(event,'${t.id}')">
          <i class="fas fa-cloud-upload-alt"></i>
          <p>Klik untuk upload file atau drag & drop</p>
          <p style="font-size:11px;margin-top:4px">PDF, Gambar, atau Dokumen</p>
          <input type="file" id="fi-${t.id}" onchange="fileSelected(this,'${t.id}')" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"/>
        </div>
        <div id="fp-${t.id}" class="upload-preview hidden"></div>
        <textarea class="catatan-input" id="cn-${t.id}" rows="2" placeholder="Catatan tambahan (opsional)..."></textarea>
        <div class="modal-actions">
          ${st==='belum'?`<button class="btn-secondary" onclick="updateStatus('${t.id}','proses')"><i class="fas fa-play"></i> Sedang Dikerjakan</button>`:''}
          <button class="btn-success" onclick="kumpulkanTugas('${t.id}')"><i class="fas fa-paper-plane"></i> Kumpulkan Tugas</button>
        </div>
      </div>`;
    }
  } else {
    const rows = siswaList.length === 0
      ? '<tr><td colspan="4" style="text-align:center;color:var(--text-light)">Belum ada siswa terdaftar</td></tr>'
      : siswaList.map(s => {
          const p  = pengumpulan.find(x=>x.tugasId===tugasId&&x.siswaId===s.id);
          const s2 = p ? p.status : 'belum';
          const lbl= {belum:'❌ Belum',proses:'⏳ Proses',selesai:'✅ Sudah Kumpul'};
          return `<tr><td>${s.nama}</td>
            <td><span class="status-badge ${s2}">${lbl[s2]}</span></td>
            <td>${p?formatDate(p.waktu):'-'}</td>
            <td>${p&&p.catatan?p.catatan:'-'}</td>
          </tr>`;
        }).join('');
    submitHTML = `<div class="modal-submit-section">
      <h4>👥 Status Pengumpulan Siswa</h4>
      <div style="overflow-x:auto"><table class="submit-table">
        <thead><tr><th>Nama</th><th>Status</th><th>Waktu</th><th>Catatan</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <div style="margin-top:16px">
        <button class="btn-danger" onclick="hapusTugas('${t.id}')">
          <i class="fas fa-trash"></i> Hapus Tugas Ini
        </button>
      </div>
    </div>`;
  }

  document.getElementById('modalContent').innerHTML = `
    <div class="modal-mapel-tag"><span class="mapel-tag ${mc(t.mapel)}">${t.mapel}</span></div>
    <div class="modal-title">${t.judul}</div>
    <div class="modal-desc">${t.deskripsi}</div>
    <div class="modal-info-grid">
      <div class="modal-info-item"><div class="modal-info-label">Deadline</div><div class="modal-info-value">${formatDate(t.deadline)}</div></div>
      <div class="modal-info-item"><div class="modal-info-label">Sisa Waktu</div><div class="modal-info-value"><span class="countdown-badge ${cd.type}">${cd.text}</span></div></div>
      <div class="modal-info-item"><div class="modal-info-label">Jenis</div><div class="modal-info-value">${t.jenis==='kelompok'?'👥 Kelompok':'👤 Individu'}</div></div>
      <div class="modal-info-item"><div class="modal-info-label">Poin</div><div class="modal-info-value">⭐ ${t.poin} poin</div></div>
      ${isAdmin?`
      <div class="modal-info-item"><div class="modal-info-label">Sudah Kumpul</div><div class="modal-info-value" style="color:var(--success)">${kumpulCnt}/${siswaList.length} siswa</div></div>
      <div class="modal-info-item"><div class="modal-info-label">Sedang Proses</div><div class="modal-info-value" style="color:var(--warning)">${prosesCnt} siswa</div></div>
      `:''}
    </div>
    ${submitHTML}`;
  document.getElementById('modalOverlay').classList.remove('hidden');
}

function closeModal() { document.getElementById('modalOverlay').classList.add('hidden'); }
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('modalOverlay').addEventListener('click', function(e) {
    if (e.target === this) closeModal();
  });
});

// ===== PENGUMPULAN =====
function updateStatus(tugasId, status) {
  const ex = pengumpulan.find(p=>p.tugasId===tugasId&&p.siswaId===currentUser.id);
  if (ex) { ex.status=status; ex.waktu=new Date().toISOString(); }
  else pengumpulan.push({id:uid(),tugasId,siswaId:currentUser.id,status,catatan:'',waktu:new Date().toISOString()});
  saveAll(); closeModal();
  showToast('Status tugas diperbarui!','info');
  renderDashboard(); renderTugasList();
}

function kumpulkanTugas(tugasId) {
  const catatan = document.getElementById('cn-'+tugasId)?.value||'';
  const t = tugas.find(x=>x.id===tugasId);
  const ex = pengumpulan.find(p=>p.tugasId===tugasId&&p.siswaId===currentUser.id);
  if (ex) { ex.status='selesai'; ex.waktu=new Date().toISOString(); ex.catatan=catatan; }
  else pengumpulan.push({id:uid(),tugasId,siswaId:currentUser.id,status:'selesai',catatan,waktu:new Date().toISOString()});
  saveAll(); closeModal();
  showToast(`🎉 Tugas "${t.judul}" berhasil dikumpulkan!`,'success');
  addNotif({icon:'✅',text:`Tugas "${t.judul}" berhasil dikumpulkan.`,time:new Date().toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})});
  renderDashboard(); renderTugasList();
}

function fileSelected(inp, id) { if(inp.files[0]) showFP(id,inp.files[0].name); }
function dragOver(e)  { e.preventDefault(); e.currentTarget.classList.add('dragover'); }
function dragLeave(e) { e.currentTarget.classList.remove('dragover'); }
function dropFile(e, id) { e.preventDefault(); e.currentTarget.classList.remove('dragover'); if(e.dataTransfer.files[0]) showFP(id,e.dataTransfer.files[0].name); }
function showFP(id, name) {
  const el = document.getElementById('fp-'+id);
  if (el) { el.classList.remove('hidden'); el.innerHTML=`<i class="fas fa-file" style="color:var(--primary)"></i> <strong>${name}</strong> <span style="color:var(--success);margin-left:auto">✓ Siap diunggah</span>`; }
}

// ===== BUAT TUGAS (ADMIN) =====
function buatTugas() {
  const judul    = document.getElementById('formJudul').value.trim();
  const mapel    = document.getElementById('formMapel').value;
  const deadline = document.getElementById('formDeadline').value;
  const deskripsi= document.getElementById('formDeskripsi').value.trim();
  const jenis    = document.getElementById('formJenis').value;
  const poin     = parseInt(document.getElementById('formPoin').value)||10;
  const errEl    = document.getElementById('formError');
  const sucEl    = document.getElementById('formSuccess');

  if (!judul||!mapel||!deadline||!deskripsi) {
    errEl.querySelector('span').textContent='Semua kolom wajib diisi!';
    errEl.classList.remove('hidden'); sucEl.classList.add('hidden'); return;
  }
  if (new Date(deadline) <= new Date()) {
    errEl.querySelector('span').textContent='Deadline tidak boleh di masa lalu!';
    errEl.classList.remove('hidden'); return;
  }

  tugas.unshift({
    id: uid(), judul, mapel, deskripsi,
    deadline: new Date(deadline).toISOString(),
    jenis, poin, dibuat: new Date().toISOString(), oleh: currentUser.id
  });
  saveAll();
  updateFilterMapel();
  errEl.classList.add('hidden');
  sucEl.querySelector('span').textContent = `Tugas "${judul}" berhasil dibuat!`;
  sucEl.classList.remove('hidden');
  showToast(`📝 Tugas "${judul}" berhasil dibuat!`,'success');
  setTimeout(()=>{ sucEl.classList.add('hidden'); resetForm(); },2000);
}

function resetForm() {
  ['formJudul','formDeskripsi'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('formMapel').value='';
  document.getElementById('formDeadline').value='';
  document.getElementById('formJenis').value='individu';
  document.getElementById('formPoin').value='10';
  document.getElementById('formError').classList.add('hidden');
  document.getElementById('formSuccess').classList.add('hidden');
}

function hapusTugas(tugasId) {
  if (!confirm('Yakin ingin menghapus tugas ini? Data pengumpulan juga akan terhapus.')) return;
  tugas       = tugas.filter(t=>t.id!==tugasId);
  pengumpulan = pengumpulan.filter(p=>p.tugasId!==tugasId);
  saveAll(); closeModal();
  showToast('Tugas berhasil dihapus.','info');
  renderDashboard(); renderTugasList();
}

// ===== LEADERBOARD =====
function renderLeaderboard() {
  const el = document.getElementById('leaderboardList');
  const list = getSiswaList();
  if (!list.length) {
    el.innerHTML='<div class="empty-state"><i class="fas fa-users"></i><p>Belum ada siswa terdaftar</p></div>';
    return;
  }
  const isGuru = currentUser.role === 'admin';
  const ranked = list.map(s=>({
    ...s,
    poin:   hitungPoin(s.id),
    kumpul: pengumpulan.filter(p=>p.siswaId===s.id&&p.status==='selesai').length,
  })).sort((a,b)=>b.poin-a.poin);
  const medals=['🥇','🥈','🥉'], rc=['gold','silver','bronze'];
  const grads=['#f59e0b,#d97706','#94a3b8,#64748b','#b45309,#92400e'];
  el.innerHTML = ranked.map((s,i)=>`
    <div class="leaderboard-item">
      <div class="lb-rank ${rc[i]||''}">${i<3?medals[i]:'#'+(i+1)}</div>
      <div class="lb-avatar" style="background:linear-gradient(135deg,${grads[i]||rg(s.username)})">${av(s.nama)}</div>
      <div class="lb-info">
        <div class="lb-name">${s.nama}</div>
        <div class="lb-detail">@${s.username} · ${s.kumpul} tugas dikumpulkan</div>
      </div>
      <div class="lb-right">
        <div class="lb-poin"><div class="lb-poin-num">${s.poin}</div><div class="lb-poin-label">poin</div></div>
        ${isGuru?`<button class="btn-kick" onclick="konfirmasiKick('${s.id}','${s.nama.replace(/'/g,"\\'")}','${s.username}')"><i class="fas fa-user-times"></i> Kick</button>`:''}
      </div>
    </div>`).join('');
}

function hitungPoin(uid2) {
  return pengumpulan.filter(p=>p.siswaId===uid2&&p.status==='selesai')
    .reduce((s,p)=>{ const t=tugas.find(x=>x.id===p.tugasId); return s+(t?t.poin:0); },0);
}

// ===== KICK SISWA =====
function konfirmasiKick(id, nama, username) {
  document.getElementById('kickNama').textContent     = nama;
  document.getElementById('kickUsername').textContent = '@'+username;
  document.getElementById('kickTargetId').value       = id;
  document.getElementById('kickModal').classList.remove('hidden');
}
function tutupKickModal() { document.getElementById('kickModal').classList.add('hidden'); }
function eksekusiKick() {
  const id = document.getElementById('kickTargetId').value;
  const u  = users.find(x=>x.id===id);
  if (!u) return;
  users       = users.filter(x=>x.id!==id);
  pengumpulan = pengumpulan.filter(p=>p.siswaId!==id);
  saveAll();
  tutupKickModal();
  showToast(`🚫 Akun @${u.username} telah dihapus dari kelas.`,'warning');
  renderLeaderboard();
  renderDashboard();
}

// ===== LAPORAN =====
function renderLaporan() {
  const el = document.getElementById('laporanContent');
  const list = getSiswaList();
  if (!tugas.length) {
    el.innerHTML='<div class="empty-state"><i class="fas fa-chart-bar"></i><p>Belum ada tugas</p></div>'; return;
  }
  const html = tugas.map(t=>{
    const k=pengumpulan.filter(p=>p.tugasId===t.id&&p.status==='selesai').length;
    const pr=pengumpulan.filter(p=>p.tugasId===t.id&&p.status==='proses').length;
    const tot=list.length||1, b=Math.max(0,tot-k-pr);
    const pK=Math.round(k/tot*100),pP=Math.round(pr/tot*100),pB=Math.round(b/tot*100);
    return `<div class="laporan-tugas-item">
      <div class="laporan-tugas-title">${t.judul}</div>
      <div class="laporan-tugas-mapel"><span class="mapel-tag ${mc(t.mapel)}">${t.mapel}</span> • Deadline: ${formatDate(t.deadline)}</div>
      <div class="laporan-bar"><div class="laporan-bar-label"><span>✅ Sudah kumpul: ${k}</span><span>${pK}%</span></div><div class="laporan-bar-bg"><div class="laporan-bar-fill green" style="width:${pK}%"></div></div></div>
      <div class="laporan-bar"><div class="laporan-bar-label"><span>⏳ Sedang proses: ${pr}</span><span>${pP}%</span></div><div class="laporan-bar-bg"><div class="laporan-bar-fill yellow" style="width:${pP}%"></div></div></div>
      <div class="laporan-bar"><div class="laporan-bar-label"><span>❌ Belum: ${b}</span><span>${pB}%</span></div><div class="laporan-bar-bg"><div class="laporan-bar-fill red" style="width:${pB}%"></div></div></div>
    </div>`;
  }).join('');
  el.innerHTML=`<div class="laporan-grid">${html}</div>`;
}

// ===== HELPERS =====
function getSiswaList() { return users.filter(u=>u.role==='siswa'); }

// ===== NOTIFIKASI =====
function addNotif(n) {
  notifikasi.unshift({...n,id:uid()});
  if (notifikasi.length>20) notifikasi.pop();
  updateNotifBadge();
}
function cekDeadlineNotif() {
  tugas.forEach(t=>{ const cd=getCountdown(t.deadline); if(cd.type==='urgent') addNotif({icon:'🚨',text:`Deadline mendekat! "${t.judul}" — ${cd.text}`,time:'Baru saja'}); });
}
function updateNotifBadge() { document.getElementById('notifDot').classList.toggle('show',notifikasi.length>0); }
function toggleNotif() {
  const p=document.getElementById('notifPanel');
  if(p.classList.toggle('hidden')===false) renderNotifList();
}
function renderNotifList() {
  const el=document.getElementById('notifList');
  if(!notifikasi.length){el.innerHTML='<div class="notif-empty"><i class="fas fa-bell-slash" style="display:block;font-size:28px;margin-bottom:8px;opacity:0.3"></i>Tidak ada notifikasi</div>';return;}
  el.innerHTML=notifikasi.slice(0,10).map(n=>`<div class="notif-item"><div class="notif-icon">${n.icon}</div><div><div class="notif-text">${n.text}</div><div class="notif-time">${n.time}</div></div></div>`).join('');
}
function clearNotif() { notifikasi=[]; updateNotifBadge(); renderNotifList(); document.getElementById('notifDot').classList.remove('show'); }
document.addEventListener('click', e=>{
  const p=document.getElementById('notifPanel'),b=document.getElementById('notifBtn');
  if(p&&b&&!p.contains(e.target)&&!b.contains(e.target)) p.classList.add('hidden');
});

// ===== TOAST =====
function showToast(msg, type='info') {
  const icons={success:'✅',error:'❌',info:'ℹ️',warning:'⚠️'};
  const t=document.createElement('div');
  t.className=`toast ${type}`;
  t.innerHTML=`<span>${icons[type]}</span><span>${msg}</span>`;
  document.getElementById('toastContainer').appendChild(t);
  setTimeout(()=>{ t.style.animation='toastOut .3s ease forwards'; setTimeout(()=>t.remove(),300); },3500);
}

// ===== CHATBOT =====
function toggleChat() { document.getElementById('chatbotBox').classList.toggle('hidden'); }
function sendChat() {
  const inp=document.getElementById('chatInput'), msg=inp.value.trim();
  if(!msg) return;
  addChatMsg(msg,'user'); inp.value='';
  setTimeout(()=>addChatMsg(aiReply(msg.toLowerCase()),'bot'),600);
}
function addChatMsg(text,role) {
  const el=document.getElementById('chatMessages');
  const d=document.createElement('div'); d.className=`chat-msg ${role}`;
  d.innerHTML=`<div class="chat-bubble">${text}</div>`;
  el.appendChild(d); el.scrollTop=el.scrollHeight;
}
function aiReply(msg) {
  if(msg.includes('hari ini')||msg.includes('tugas apa')){
    const td=tugas.filter(t=>new Date(t.deadline).toDateString()===new Date().toDateString());
    return td.length?`Deadline hari ini:<br>${td.map(t=>`• ${t.judul} (${t.mapel})`).join('<br>')}`:'Tidak ada tugas deadline hari ini 😊';
  }
  if((msg.includes('belum selesai')||msg.includes('tugas belum'))&&currentUser.role==='siswa'){
    const b=tugas.filter(t=>statusTugas(t.id)==='belum');
    return b.length?`${b.length} tugas belum dikerjakan:<br>${b.map(t=>`• ${t.judul}`).join('<br>')}`:'Semua tugasmu sudah dikerjakan! 🎉';
  }
  if((msg.includes('belum kumpul')||msg.includes('siapa yang belum'))&&currentUser.role==='admin'){
    const bl=getSiswaList().filter(s=>tugas.some(t=>!pengumpulan.find(p=>p.siswaId===s.id&&p.tugasId===t.id&&p.status==='selesai')));
    return bl.length?`Belum kumpul:<br>${bl.map(s=>`• ${s.nama}`).join('<br>')}`:'Semua siswa sudah mengumpulkan! 🎉';
  }
  if(msg.includes('berapa tugas')||msg.includes('total tugas')) return `Total tugas: <strong>${tugas.length}</strong> 📚`;
  if((msg.includes('poin')||msg.includes('nilai'))&&currentUser.role==='siswa') return `Poinmu: <strong>${hitungPoin(currentUser.id)} poin</strong> ⭐`;
  if(msg.includes('deadline')||msg.includes('terdekat')){
    const s=[...tugas].filter(t=>getCountdown(t.deadline).type!=='expired').sort((a,b)=>new Date(a.deadline)-new Date(b.deadline)).slice(0,3);
    return s.length?`Deadline terdekat:<br>${s.map(t=>`• ${t.judul} — ${getCountdown(t.deadline).text}`).join('<br>')}`:'Tidak ada tugas aktif.';
  }
  if(msg.includes('halo')||msg.includes('hai')||msg.includes('hello')) return `Halo, ${currentUser.nama.split(' ')[0]}! 👋 Ada yang bisa saya bantu?`;
  if(msg.includes('berapa siswa')||msg.includes('jumlah siswa')) return `Ada <strong>${getSiswaList().length} siswa</strong> terdaftar.`;
  return `Maaf, belum bisa menjawab itu 😅<br>Coba: "Tugas hari ini?", "Deadline terdekat?", "Berapa tugas?", "Siapa yang belum kumpul?"`;
}

// ===== SIDEBAR =====
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebarOverlay').classList.toggle('show');
}

// ===== AUTO LOGIN =====
window.addEventListener('DOMContentLoaded', () => {
  const saved = sessionStorage.getItem(SK.session);
  if (saved) {
    loadAll();
    const u = JSON.parse(saved);
    const stillExists = users.find(x=>x.id===u.id);
    if (stillExists) { currentUser = stillExists; initApp(); }
    else sessionStorage.removeItem(SK.session);
  }
});
