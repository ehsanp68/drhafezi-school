/* ───────────────────────────────────────────────────────────────────────────
   پنل روبینو — منطق رابط کاربری
   ─────────────────────────────────────────────────────────────────────────── */
(() => {
  'use strict';

  // آدرس APIها: همان مسیر /rubino/api روی Cloudflare Pages (Functions)
  const API_BASE = '/rubino/api/';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const state = {
    token: localStorage.getItem('rubinoPanelToken') || '',
    session: null,
    profile: null,
    posts: [],
    stories: [],
    storeReady: true,
    sessionEncryptionReady: true,
    post: { file: null, url: null, thumbnail: null, width: null, height: null, duration: null },
    story: { file: null, url: null, thumbnail: null, width: null, height: null, duration: null },
    login: { challengeId: null, phone: '' },
    transport: null,
    diagnostics: null,
    networkCheck: null,
    networkRunning: false,
  };

  // ── ابزارهای عمومی ────────────────────────────────────────────────────────
  function toast(message, type = '', extra = '') {
    if (extra) message += '\n' + extra;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    $('#toasts').appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity .3s';
      setTimeout(() => el.remove(), 320);
    }, 5200);
  }

  function toastError(err) {
    let msg = (err && err.message) || 'خطای نامشخص';
    if (err && Array.isArray(err.attempts) && err.attempts.length) {
      msg += '\n' + err.attempts
        .map((attempt) => `${attempt.host || 'DC'}: ${attempt.ok ? 'پاسخ داد' : attempt.summary || attempt.error || 'خطا'}`)
        .join(' · ');
    }
    if (err && err.platformTimeout) {
      msg += '\nراهنما: اتصال حساب → «بررسی تشخیصی شبکه»؛ اگر نتیجه blocked بود، مسیر جایگزین امن از سرور مدرسه (RUBINO_UPSTREAM_URL) را تنظیم کنید.';
      refreshNetworkCardSoon();
    } else if (err && err.networkBlocked) {
      msg += '\nاین خطا پیش از تأیید شماره و کد رخ داده است؛ مسیر شبکهٔ سرور پنل تا روبیکا را بررسی کنید. کارت «وضعیت شبکهٔ روبیکا» در داشبورد و «بررسی تشخیصی شبکه» در اتصال حساب، دوباره امتحان می‌شوند.';
      refreshNetworkCardSoon();
    }
    if (err && err.code === 'NO_STORE') {
      msg += '\nراهنما: بخش «اتصال حساب» → کارت «راه‌اندازی یک‌بارهٔ پنل».';
    }
    if (err && err.code === 'SESSION_STORE') {
      msg += '\nنشست در KV رمزگذاری می‌شود؛ SESSION_SECRET را بررسی کنید. اگر این رمز تغییر کرده، طبق پیام سرور نشست قبلی را پاک و دوباره وصل کنید.';
    }
    if (err && err.code === 'SESSION_SECRET_MISSING') {
      msg += '\nدر تنظیمات Cloudflare → Workers & Pages → drhafezi-school → Settings → Variables and Secrets، یک SESSION_SECRET تصادفی و بلند اضافه و Redeploy کنید.';
    }
    toast(msg, 'err');
  }

  const faNum = (n) => {
    const num = Number(n);
    if (!Number.isFinite(num)) return '۰';
    return num.toLocaleString('fa-IR');
  };

  function faDate(ms) {
    if (!ms) return '';
    try {
      return new Intl.DateTimeFormat('fa-IR', {
        dateStyle: 'medium',
        timeStyle: 'short',
        calendar: 'persian',
      }).format(new Date(ms));
    } catch {
      return new Date(ms).toLocaleString();
    }
  }

  function relative(ms) {
    if (!ms) return '';
    const diff = Date.now() - ms;
    const min = Math.floor(diff / 60000);
    if (min < 1) return 'همین حالا';
    if (min < 60) return `${faNum(min)} دقیقه پیش`;
    const hours = Math.floor(min / 60);
    if (hours < 24) return `${faNum(hours)} ساعت پیش`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${faNum(days)} روز پیش`;
    return faDate(ms);
  }

  function initials(name) {
    const clean = String(name || 'ح').trim();
    return clean ? clean[0] : 'ح';
  }

  function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function normalizeDigits(value) {
    return String(value ?? '').replace(/[\u06f0-\u06f9\u0660-\u0669]/g, (digit) => {
      const code = digit.charCodeAt(0);
      return String(code >= 0x06f0 && code <= 0x06f9 ? code - 0x06f0 : code - 0x0660);
    });
  }

  async function extractVideoPreview(file) {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('خواندن اطلاعات ویدیو بیش از حد طول کشید.')), 12000);
        video.addEventListener('loadeddata', () => { clearTimeout(timeout); resolve(); }, { once: true });
        video.addEventListener('error', () => { clearTimeout(timeout); reject(new Error('مرورگر نتوانست ویدیو را برای ساخت تصویر پیش‌نمایش باز کند.')); }, { once: true });
      });
      const width = video.videoWidth || 1080;
      const height = video.videoHeight || 1920;
      const scale = Math.min(1, 720 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('ساخت تصویر پیش‌نمایش ویدیو در این مرورگر پشتیبانی نمی‌شود.');
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
      if (!blob) throw new Error('ساخت تصویر پیش‌نمایش ویدیو ناموفق بود.');
      return {
        thumbnail: new File([blob], 'video-thumbnail.jpg', { type: 'image/jpeg' }),
        width,
        height,
        duration: Number.isFinite(video.duration) ? Math.round(video.duration * 1000) / 1000 : null,
      };
    } finally {
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    }
  }

  function isVideoFile(file) {
    return Boolean(file && (file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(file.name)));
  }

  function isImageFile(file) {
    return Boolean(file && (file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name)));
  }

  async function prepareVideo(target) {
    const item = state[target];
    if (!item.file || !isVideoFile(item.file)) return item;
    if (item.thumbnail) return item;
    const metadata = await extractVideoPreview(item.file);
    Object.assign(item, metadata);
    return item;
  }

  // سکوی Cloudflare درخواست‌های طولانی (~۳۰ ثانیه) را با صفحهٔ خطای HTML و
  // وضعیت ۵۰۲ می‌بندد؛ چند ثانیه زودتر خود ما درخواست را قطع می‌کنیم تا پیام
  // راهنمای فارسی نشان داده شود، نه یک انتظار بی‌پایان.
  const API_TIMEOUT_MS = 29000;

  async function api(path, { method = 'GET', body, form, auth = true } = {}) {
    const headers = {};
    if (auth && state.token) headers.Authorization = `Bearer ${state.token}`;
    let payload;
    if (form) {
      payload = form;
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
    let res;
    try {
      res = await fetch(API_BASE + path, { method, headers, body: payload, signal: controller.signal });
    } catch (networkErr) {
      clearTimeout(timer);
      const aborted = networkErr && networkErr.name === 'AbortError';
      const err = new Error(
        aborted
          ? 'پاسخ سرور پنل در مهلت ۲۹ ثانیه نرسید. اگر ارتباط سرور با روبیکا کند یا مسدود باشد این اتفاق می‌افتد؛ در «اتصال حساب» → «بررسی تشخیصی شبکه» وضعیت را ببینید و در صورت blocked بودن مسیر جایگزین سرور مدرسه را تنظیم کنید.'
          : 'ارتباط با سرور پنل برقرار نشد (قطعی شبکه یا خطای ۵۰۲ سکوی Cloudflare). کمی بعد دوباره تلاش کنید؛ اگر تکرار شد، «بررسی تشخیصی شبکه» را بزنید.'
      );
      err.platformTimeout = true;
      err.networkBlocked = true;
      throw err;
    }
    clearTimeout(timer);
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }
    if (res.status === 401 && data.code === 'PANEL_AUTH') {
      logout(true);
      throw new Error('نشست پنل منقضی شد؛ دوباره وارد شوید.');
    }
    if (!res.ok) {
      // پاسخ‌های ۵xx بدون بدنهٔ JSON معمولاً صفحهٔ خطای خود سکوی Cloudflareاند
      // (مثلاً پایان مهلت اجرای Function)، نه پیام فارسی خود پنل.
      if (!data.error && res.status >= 500) {
        const err = new Error(
          `سرور پنل پاسخ معتبر نداد (خطای ${res.status} از سکوی Cloudflare). این خطا معمولاً با طولانی‌شدن ارتباط با روبیکا رخ می‌دهد؛ چند ثانیه بعد دوباره تلاش کنید و اگر تکرار شد، در «اتصال حساب» «بررسی تشخیصی شبکه» را اجرا کنید.`
        );
        err.platformTimeout = true;
        err.networkBlocked = true;
        throw err;
      }
      const err = new Error(data.error || `خطای سرور (${res.status})`);
      err.code = data.code;
      err.hint = data.hint;
      err.networkBlocked = Boolean(data.networkBlocked);
      err.attempts = Array.isArray(data.attempts) ? data.attempts : null;
      err.diagnostics = data.diagnostics || null;
      throw err;
    }
    return data;
  }

  function withProgressUpload(path, formData, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', API_BASE + path);
      if (state.token) xhr.setRequestHeader('Authorization', `Bearer ${state.token}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        let data = {};
        try {
          data = JSON.parse(xhr.responseText || '{}');
        } catch {
          data = {};
        }
        if (xhr.status === 401 && data.code === 'PANEL_AUTH') {
          logout(true);
          return reject(new Error('نشست پنل منقضی شد؛ دوباره وارد شوید.'));
        }
        if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
        const err = new Error(data.error || `خطای سرور (${xhr.status})`);
        err.code = data.code;
        err.networkBlocked = Boolean(data.networkBlocked);
        err.attempts = Array.isArray(data.attempts) ? data.attempts : null;
        reject(err);
      };
      xhr.onerror = () => reject(new Error('ارتباط با پنل قطع شد.'));
      xhr.send(formData);
    });
  }

  // ── ورود و خروج ──────────────────────────────────────────────────────────
  function showApp() {
    $('#loginScreen').hidden = true;
    $('#app').hidden = false;
  }

  function showLogin() {
    $('#app').hidden = true;
    $('#loginScreen').hidden = false;
    $('#loginPassword').focus();
  }

  function logout(silent = false) {
    state.token = '';
    localStorage.removeItem('rubinoPanelToken');
    state.session = null;
    showLogin();
    if (!silent) toast('از پنل خارج شدید.');
  }

  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = $('#loginError');
    errorEl.hidden = true;
    const password = $('#loginPassword').value;
    try {
      const data = await api('login', { method: 'POST', body: { password }, auth: false });
      state.token = data.token;
      localStorage.setItem('rubinoPanelToken', data.token);
      state.storeReady = data.storeReady !== false;
      $('#loginPassword').value = '';
      showApp();
      await bootPanel();
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.hidden = false;
    }
  });

  $('#logoutBtn').addEventListener('click', () => logout());

  // ── ناوبری ───────────────────────────────────────────────────────────────
  const TITLES = {
    dashboard: 'داشبورد',
    compose: 'پست جدید',
    story: 'استوری جدید',
    posts: 'پست‌های من',
    comments: 'نظرات',
    profile: 'صفحهٔ من',
    connect: 'اتصال حساب',
  };

  function showView(name) {
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    $$('.view').forEach((v) => { v.hidden = v.dataset.view !== name; });
    $('#viewTitle').textContent = TITLES[name] || '';
    $('.sidebar').classList.remove('open');
    if (name === 'dashboard') loadDashboard();
    if (name === 'posts' || name === 'comments') loadPosts();
    if (name === 'profile') loadProfile();
    if (name === 'connect') loadConnectState();
  }

  $('#nav').addEventListener('click', (e) => {
    const btn = e.target.closest('.nav-item');
    if (btn) showView(btn.dataset.view);
  });
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-goto]');
    if (go) showView(go.dataset.goto);
  });
  $('#menuBtn').addEventListener('click', () => $('.sidebar').classList.toggle('open'));
  $('#refreshBtn').addEventListener('click', () => {
    refreshSession().then(() => showView($('.nav-item.active')?.dataset.view || 'dashboard'));
  });

  // ── وضعیت اتصال حساب ────────────────────────────────────────────────────
  async function refreshSession() {
    try {
      state.session = await api('session');
      if (typeof state.session.storeReady === 'boolean') state.storeReady = state.session.storeReady;
      renderConnection(state.session);
      return state.session;
    } catch (err) {
      toastError(err);
      return null;
    }
  }

  function renderConnection(session) {
    const badge = $('#connBadge');
    const banner = $('#notConnectedBanner');
    if (session && session.connected) {
      badge.textContent = session.accountName ? `متصل: ${session.accountName}` : 'به روبینو متصل است';
      badge.className = 'conn-badge ok';
      banner.hidden = true;
    } else {
      badge.textContent = 'اتصال به روبینو برقرار نیست';
      badge.className = 'conn-badge off';
      banner.hidden = false;
    }
    const secureStorageReady = state.storeReady && state.sessionEncryptionReady;
    const setupBanner = $('#setupBanner');
    setupBanner.hidden = secureStorageReady;
    if (!state.storeReady) {
      $('#setupBannerText').textContent = '⚠️ فضای ذخیره‌سازی امن (RUBINO_KV) وصل نیست.';
    } else if (!state.sessionEncryptionReady) {
      $('#setupBannerText').textContent = '⚠️ برای ذخیرهٔ امن نشست، SESSION_SECRET را تنظیم کنید.';
    }
    const setupCard = $('#setupCard');
    if (setupCard) setupCard.hidden = secureStorageReady;
  }

  async function bootPanel() {
    await refreshSession();
    showView('dashboard');
  }

  // ── داشبورد ───────────────────────────────────────────────────────────────
  async function loadDashboard() {
    // وضعیت شبکه حتی وقتی حساب وصل نیست هم بررسی می‌شود؛ چون همین حالت
    // معمولاً یعنی مسیر خروجی Cloudflare بسته است.
    loadNetworkStatus();
    if (!state.session?.connected) {
      $('#dashName').textContent = 'حساب روبینو وصل نیست';
      $('#dashUsername').textContent = 'از بخش «اتصال حساب» وصل شوید';
      return;
    }
    try {
      const { profile } = await api('profile');
      state.profile = profile;
      renderProfileSummary(profile);
    } catch (err) {
      toastError(err);
    }
    loadDashboardPosts();
    loadDashboardStories();
  }

  function renderProfileSummary(profile) {
    if (!profile) return;
    $('#dashAvatar').textContent = initials(profile.name);
    $('#dashName').textContent = profile.name || '—';
    $('#dashUsername').textContent = profile.username ? '@' + profile.username : '—';
    $('#dashBio').textContent = profile.bio || '';
    $('#statPosts').textContent = faNum(profile.posts);
    $('#statFollowers').textContent = faNum(profile.followers);
    $('#statFollowing').textContent = faNum(profile.following);
    $('#previewAvatar').textContent = initials(profile.name);
    $('#previewName').textContent = profile.name || 'صفحهٔ شما';
    $('#previewUser').textContent = profile.username ? '@' + profile.username : '';
  }

  async function loadDashboardPosts() {
    const box = $('#dashPosts');
    try {
      const { posts } = await api('posts?limit=5');
      state.posts = posts;
      if (!posts.length) {
        box.innerHTML = '<p class="muted small">هنوز پستی منتشر نشده است.</p>';
        return;
      }
      box.innerHTML = posts.slice(0, 5).map((p) => `
        <div class="mini-item">
          <div class="thumb">${p.isVideo ? '🎬' : '🖼️'}</div>
          <div class="body">
            <strong>${escapeHtml(p.caption || '(بدون کپشن)')}</strong>
            <span>${relative(p.createdAt)} · ${faNum(p.likes)} لایک · ${faNum(p.comments)} نظر</span>
          </div>
          ${p.shareLink ? `<a href="${escapeHtml(p.shareLink)}" target="_blank" rel="noopener">مشاهده</a>` : ''}
        </div>`).join('');
    } catch (err) {
      box.innerHTML = `<p class="muted small">${escapeHtml(err.message)}</p>`;
    }
  }

  async function loadDashboardStories() {
    const box = $('#dashStories');
    try {
      const { stories } = await api('stories');
      state.stories = stories;
      $('#storiesCount').textContent = stories.length ? `${faNum(stories.length)} استوری` : '';
      if (!stories.length) {
        box.innerHTML = '<p class="muted small">استوری فعالی روی صفحه نیست.</p>';
        return;
      }
      box.innerHTML = stories.map((s) => `
        <div class="story-chip">
          <div class="ring"><span>${s.type === 'Video' || /video/i.test(s.type || '') ? '🎬' : '⚡'}</span></div>
          <span>${relative(s.createdAt)}</span>
          <span>${faNum(s.views)} بازدید</span>
        </div>`).join('');
    } catch (err) {
      box.innerHTML = `<p class="muted small">${escapeHtml(err.message)}</p>`;
    }
  }

  // ── انتخاب فایل ──────────────────────────────────────────────────────────
  function wireDropzone({ zoneSel, inputSel, previewSel, target }) {
    const zone = $(zoneSel);
    const input = $(inputSel);

    const open = () => input.click();
    zone.addEventListener('click', open);
    zone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
    });
    ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => {
      e.preventDefault(); zone.classList.add('drag');
    }));
    ['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, (e) => {
      e.preventDefault(); zone.classList.remove('drag');
    }));
    zone.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) setFile(file);
    });
    input.addEventListener('change', () => {
      if (input.files?.[0]) setFile(input.files[0]);
    });

    function setFile(file) {
      const isImage = isImageFile(file);
      const isVideo = isVideoFile(file);
      if (!isImage && !isVideo) return toast('فقط عکس یا ویدیو قابل ارسال است.', 'err');
      if (file.size > 60 * 1024 * 1024) return toast('حجم فایل بیش از ۶۰ مگابایت است.', 'err');
      if (state[target].url) URL.revokeObjectURL(state[target].url);
      state[target].file = file;
      state[target].thumbnail = null;
      state[target].width = null;
      state[target].height = null;
      state[target].duration = null;
      state[target].url = URL.createObjectURL(file);
      const tag = isVideo
        ? `<video src="${state[target].url}" controls playsinline></video>`
        : `<img src="${state[target].url}" alt="پیش‌نمایش" />`;
      if (target === 'post') {
        $('#postPreview').innerHTML = tag;
        zone.querySelector('.drop-inner').innerHTML =
          `<strong>${escapeHtml(file.name)}</strong><span class="muted small">${faNum((file.size / 1024 / 1024).toFixed(1))} مگابایت — برای تغییر کلیک کنید</span>`;
      } else {
        $('#storyPreview').innerHTML = tag;
        zone.querySelector('.drop-inner').innerHTML =
          `<strong>${escapeHtml(file.name)}</strong><span class="muted small">برای تغییر کلیک کنید</span>`;
      }
    }
  }

  // ── ساخت پست ─────────────────────────────────────────────────────────────
  wireDropzone({ zoneSel: '#postDrop', inputSel: '#postFile', target: 'post' });
  wireDropzone({ zoneSel: '#storyDrop', inputSel: '#storyFile', target: 'story' });

  $('#postCaption').addEventListener('input', (e) => {
    $('#captionCount').textContent = faNum(e.target.value.length);
    $('#captionPreview').textContent = e.target.value;
  });

  $$('.chip').forEach((chip) => chip.addEventListener('click', () => {
    const ta = $('#postCaption');
    const text = chip.dataset.insert || '';
    ta.value = (ta.value ? ta.value.trimEnd() + ' ' : '') + text;
    ta.dispatchEvent(new Event('input'));
    ta.focus();
  }));

  // چسباندن تصویر از کلیپ‌بورد (Ctrl+V) در صفحهٔ پست جدید
  document.addEventListener('paste', (e) => {
    if ($('.view[data-view="compose"]').hidden) return;
    const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
    if (!item) return;
    const file = item.getAsFile();
    if (!file) return;
    const dt = new DataTransfer();
    dt.items.add(new File([file], `paste-${Date.now()}.png`, { type: file.type }));
    const input = $('#postFile');
    input.files = dt.files;
    input.dispatchEvent(new Event('change'));
  });

  $('#clearPostBtn').addEventListener('click', () => {
    state.post.file = null;
    state.post.thumbnail = null;
    state.post.width = null;
    state.post.height = null;
    state.post.duration = null;
    if (state.post.url) URL.revokeObjectURL(state.post.url);
    state.post.url = null;
    $('#postCaption').value = '';
    $('#captionCount').textContent = '۰';
    $('#captionPreview').textContent = '';
    $('#postPreview').textContent = 'تصویری انتخاب نشده';
    $('#postFile').value = '';
    $('#postDrop').querySelector('.drop-inner').innerHTML =
      '<span class="drop-icon">⬆️</span><strong>فایل را اینجا رها کنید یا کلیک کنید</strong><span class="muted small">عکس: JPG / PNG / WebP — ویدیو: MP4 / MOV — حداکثر ۶۰ مگابایت</span>';
    $('#postStatus').textContent = '';
  });

  $('#publishPostBtn').addEventListener('click', async () => {
    const btn = $('#publishPostBtn');
    const status = $('#postStatus');
    if (!state.post.file) return toast('اول عکس یا ویدیوی پست را انتخاب کنید.', 'err');
    if (!state.session?.connected) return toast('ابتدا حساب روبینو را وصل کنید.', 'err');

    const form = new FormData();
    form.append('file', state.post.file, state.post.file.name);
    form.append('caption', $('#postCaption').value);

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> در حال ارسال…';
    status.textContent = 'در حال آماده‌سازی و آپلود فایل…';
    try {
      if (isVideoFile(state.post.file)) {
        const media = await prepareVideo('post');
        if (media.thumbnail) form.append('thumbnail', media.thumbnail, media.thumbnail.name);
        if (media.width) form.append('width', String(media.width));
        if (media.height) form.append('height', String(media.height));
        if (media.duration) form.append('duration', String(media.duration));
      }
      const data = await withProgressUpload('posts', form, (pct) => {
        status.textContent = `آپلود: ${faNum(pct)}٪`;
      });
      status.textContent = 'پست با موفقیت منتشر شد ✅';
      toast('پست در روبینو منتشر شد.', 'ok');
      if (data.post?.shareLink) {
        status.innerHTML = `پست منتشر شد — <a href="${escapeHtml(data.post.shareLink)}" target="_blank" rel="noopener">مشاهده در روبینو</a>`;
      }
      $('#clearPostBtn').click();
    } catch (err) {
      status.textContent = '';
      toastError(err);
    } finally {
      btn.disabled = false;
      btn.textContent = 'انتشار در روبینو';
    }
  });

  // ── استوری ───────────────────────────────────────────────────────────────
  $('#clearStoryBtn').addEventListener('click', () => {
    state.story.file = null;
    state.story.thumbnail = null;
    state.story.width = null;
    state.story.height = null;
    state.story.duration = null;
    if (state.story.url) URL.revokeObjectURL(state.story.url);
    state.story.url = null;
    $('#storyFile').value = '';
    $('#storyPreview').textContent = 'استوری انتخاب نشده';
    $('#storyDrop').querySelector('.drop-inner').innerHTML =
      '<span class="drop-icon">⚡</span><strong>عکس یا ویدیوی استوری را انتخاب کنید</strong><span class="muted small">نسبت پیشنهادی ۹:۱۶ (عمودی)</span>';
    $('#storyStatus').textContent = '';
  });

  $('#publishStoryBtn').addEventListener('click', async () => {
    const btn = $('#publishStoryBtn');
    const status = $('#storyStatus');
    if (!state.story.file) return toast('اول فایل استوری را انتخاب کنید.', 'err');
    if (!state.session?.connected) return toast('ابتدا حساب روبینو را وصل کنید.', 'err');

    const form = new FormData();
    form.append('file', state.story.file, state.story.file.name);
    form.append('duration', $('#storyDuration').value);

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> در حال ارسال…';
    status.textContent = 'در حال آماده‌سازی و آپلود استوری…';
    try {
      if (isVideoFile(state.story.file)) {
        const media = await prepareVideo('story');
        if (media.thumbnail) form.append('thumbnail', media.thumbnail, media.thumbnail.name);
        if (media.width) form.append('width', String(media.width));
        if (media.height) form.append('height', String(media.height));
      }
      await withProgressUpload('stories', form, (pct) => {
        status.textContent = `آپلود: ${faNum(pct)}٪`;
      });
      status.textContent = 'استوری منتشر شد ✅';
      toast('استوری منتشر شد.', 'ok');
      $('#clearStoryBtn').click();
    } catch (err) {
      status.textContent = '';
      toastError(err);
    } finally {
      btn.disabled = false;
      btn.textContent = 'انتشار استوری';
    }
  });

  // ── پست‌های من ───────────────────────────────────────────────────────────
  async function loadPosts() {
    const box = $('#postsList');
    if (!state.session?.connected) {
      box.innerHTML = '<p class="muted small">ابتدا حساب روبینو را وصل کنید.</p>';
      return;
    }
    box.innerHTML = '<p class="skeleton"><span class="spinner"></span> در حال دریافت پست‌ها…</p>';
    try {
      const { posts } = await api('posts?limit=40');
      state.posts = posts;
      renderPosts(posts);
      renderCommentSelect(posts);
    } catch (err) {
      box.innerHTML = `<p class="muted small">${escapeHtml(err.message)}</p>`;
    }
  }

  function renderPosts(posts) {
    const box = $('#postsList');
    if (!posts.length) {
      box.innerHTML = '<p class="muted small">هنوز پستی روی این صفحه نیست. اولین پست را از «پست جدید» بسازید.</p>';
      return;
    }
    box.innerHTML = posts.map((p) => `
      <article class="post-item">
        <div class="post-top">
          <span class="pill">${p.isVideo ? '🎬 ویدیو' : '🖼️ عکس'}</span>
          <span class="muted small">${faDate(p.createdAt)}</span>
        </div>
        <div class="post-caption">${escapeHtml(p.caption || '(بدون کپشن)')}</div>
        <div class="post-metrics">
          <span>❤️ <b>${faNum(p.likes)}</b> لایک</span>
          <span>💬 <b>${faNum(p.comments)}</b> نظر</span>
          <span>👁️ <b>${faNum(p.views)}</b> بازدید</span>
        </div>
        <div class="post-actions">
          ${p.shareLink ? `<a class="btn btn-ghost small" href="${escapeHtml(p.shareLink)}" target="_blank" rel="noopener">مشاهده در روبینو</a>` : ''}
          <button class="btn btn-ghost small" data-comments="${escapeHtml(p.id || '')}" data-profile="${escapeHtml(p.profileId || '')}">نظرات این پست</button>
        </div>
      </article>`).join('');

    box.querySelectorAll('[data-comments]').forEach((btn) => {
      btn.addEventListener('click', () => openCommentsModal(btn.dataset.comments, btn.dataset.profile));
    });
  }

  $('#reloadPostsBtn').addEventListener('click', loadPosts);

  // ── نظرات ────────────────────────────────────────────────────────────────
  function renderCommentSelect(posts) {
    const sel = $('#commentPostSelect');
    const current = sel.value;
    sel.innerHTML = '<option value="">انتخاب پست…</option>' + posts.map((p) => {
      const label = (p.caption || '(بدون کپشن)').slice(0, 45);
      return `<option value="${escapeHtml(p.id || '')}" data-profile="${escapeHtml(p.profileId || '')}">${escapeHtml(label)} — ${faDate(p.createdAt)}</option>`;
    }).join('');
    if (current) sel.value = current;
  }

  function renderComments(comments) {
    if (!comments.length) return '<p class="muted small">نظری برای این پست ثبت نشده است.</p>';
    return comments.map((c) => `
      <div class="comment-item">
        <div class="c-head"><strong>${escapeHtml(c.author)}</strong><span class="muted">${relative(c.createdAt)}</span></div>
        <p>${escapeHtml(c.text)}</p>
      </div>`).join('');
  }

  async function loadComments(postId, postProfileId, target) {
    const box = target || $('#commentsList');
    box.innerHTML = '<p class="skeleton"><span class="spinner"></span> در حال دریافت نظرات…</p>';
    try {
      const q = new URLSearchParams({ postId });
      if (postProfileId) q.set('postProfileId', postProfileId);
      const { comments } = await api('comments?' + q.toString());
      box.innerHTML = renderComments(comments);
      return comments;
    } catch (err) {
      box.innerHTML = `<p class="muted small">${escapeHtml(err.message)}</p>`;
      return [];
    }
  }

  $('#commentPostSelect').addEventListener('change', (e) => {
    const opt = e.target.selectedOptions[0];
    if (!e.target.value) return;
    loadComments(e.target.value, opt?.dataset.profile);
  });

  $('#sendReplyBtn').addEventListener('click', async () => {
    const sel = $('#commentPostSelect');
    const text = $('#replyText').value.trim();
    if (!sel.value) return toast('اول پست را انتخاب کنید.', 'err');
    if (!text) return toast('متن پاسخ خالی است.', 'err');
    try {
      await api('comments', {
        method: 'POST',
        body: { postId: sel.value, postProfileId: sel.selectedOptions[0]?.dataset.profile, text },
      });
      $('#replyText').value = '';
      toast('پاسخ ارسال شد.', 'ok');
      loadComments(sel.value, sel.selectedOptions[0]?.dataset.profile);
    } catch (err) {
      toastError(err);
    }
  });

  // ── مودال ────────────────────────────────────────────────────────────────
  function openModal(title) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = '<p class="skeleton"><span class="spinner"></span> در حال بارگذاری…</p>';
    $('#modal').hidden = false;
  }
  function closeModal() { $('#modal').hidden = true; }
  $('#modalClose').addEventListener('click', closeModal);
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

  function openCommentsModal(postId, postProfileId) {
    if (!postId) return toast('شناسهٔ این پست در دسترس نیست.', 'err');
    openModal('نظرات پست');
    loadComments(postId, postProfileId, $('#modalBody'));
  }

  // ── صفحهٔ من ─────────────────────────────────────────────────────────────
  async function loadProfile() {
    if (!state.session?.connected) return;
    try {
      const { profile } = await api('profile');
      state.profile = profile;
      $('#pName').value = profile?.name || '';
      $('#pUser').value = profile?.username ? '@' + profile.username : '';
      $('#pEmail').value = profile?.email || '';
      $('#pBio').value = profile?.bio || '';
      renderProfileSummary(profile);
    } catch (err) {
      toastError(err);
    }
    renderProfileList();
  }

  $('#saveProfileBtn').addEventListener('click', async () => {
    const btn = $('#saveProfileBtn');
    btn.disabled = true;
    try {
      const { profile } = await api('profile', {
        method: 'PUT',
        body: {
          name: $('#pName').value.trim(),
          bio: $('#pBio').value.trim(),
          email: $('#pEmail').value.trim(),
        },
      });
      state.profile = profile;
      renderProfileSummary(profile);
      $('#profileStatus').textContent = 'تغییرات ذخیره شد ✅';
      toast('اطلاعات صفحه به‌روزرسانی شد.', 'ok');
    } catch (err) {
      toastError(err);
    } finally {
      btn.disabled = false;
    }
  });

  function renderProfileList() {
    const box = $('#profileList');
    const profiles = state.session?.profiles || [];
    if (!profiles.length) {
      box.innerHTML = '<p class="muted small">صفحه‌ای یافت نشد.</p>';
      return;
    }
    box.innerHTML = profiles.map((p) => `
      <button class="profile-option ${p.id === state.session.profileId ? 'active' : ''}" data-profile-id="${escapeHtml(p.id)}">
        <span class="phone-avatar">${escapeHtml(initials(p.name))}</span>
        <span class="body">
          <strong>${escapeHtml(p.name)}</strong>
          <span>${p.username ? '@' + escapeHtml(p.username) : ''} · ${faNum(p.followers)} دنبال‌کننده</span>
        </span>
        ${p.id === state.session.profileId ? '<span class="pill">فعال</span>' : ''}
      </button>`).join('');
    box.querySelectorAll('[data-profile-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const { session } = await api('profiles/select', { method: 'POST', body: { profileId: btn.dataset.profileId } });
          state.session = session;
          renderConnection(session);
          renderProfileList();
          toast('صفحهٔ فعال تغییر کرد.', 'ok');
          loadProfile();
        } catch (err) {
          toastError(err);
        }
      });
    });
  }

  // ── بررسی تشخیصی شبکه ────────────────────────────────────────────────────
  const PROBE_VIA = { direct: 'مستقیم', relay: 'مسیر جایگزین' };

  function diagBadge(probe) {
    if (probe.ok) return '<span class="diag-badge ok">✅ پاسخ داد</span>';
    if (probe.networkBlocked) return '<span class="diag-badge bad">⛔ بی‌پاسخ / مسدود</span>';
    return '<span class="diag-badge warn">⚠️ پاسخ نامعتبر</span>';
  }

  function diagRow(probe) {
    return `<div class="diag-row">
      <span class="diag-host" dir="ltr">${escapeHtml(probe.host || probe.label || probe.url || '')}</span>
      ${diagBadge(probe)}
      <span class="diag-meta">${escapeHtml(probe.statusText || '')}</span>
      <span class="diag-meta">${probe.httpStatus ? 'HTTP ' + escapeHtml(String(probe.httpStatus)) : '—'}</span>
      <span class="diag-meta">${probe.latencyMs ? faNum(probe.latencyMs) + ' ms' : '—'}</span>
      <span class="diag-meta">${PROBE_VIA[probe.via] || escapeHtml(probe.via || '—')}</span>
    </div>`;
  }

  function diagGroup(title, probes) {
    if (!probes || !probes.length) return '';
    return `<h4 class="diag-title">${title}</h4><div class="diag-list">${probes.map(diagRow).join('')}</div>`;
  }

  function transportText(transport) {
    return transport.mode === 'relay'
      ? 'فقط مسیر جایگزین'
      : transport.mode === 'fallback'
        ? 'مستقیم، سپس مسیر جایگزین'
        : 'مستقیم (Cloudflare)';
  }

  /**
   * نمایش گزارش تشخیصی در هر ظرفی (داشبورد یا صفحهٔ اتصال حساب).
   * compact فقط چکیده و ردیف DCها را نشان می‌دهد تا داشبورد شلوغ نشود.
   */
  function renderDiagnostics(data, box = $('#diagnosticsResult'), { compact = false } = {}) {
    if (!box || !data) return;
    const verdictClass = data.verdict === 'ok' ? 'ok' : data.verdict === 'relay' ? 'warn' : 'bad';
    const verdictIcon = data.verdict === 'ok' ? '✅' : data.verdict === 'relay' ? '🔁' : '⛔';
    const transport = data.transport || {};
    const relay = transport.relay || {};
    const egress = data.egress || {};
    const tally = data.counts || {};
    const relayState = relay.ready
      ? '✅ آماده — ' + escapeHtml(relay.host || '')
      : relay.configured
        ? '⚠️ تنظیم ناقص'
        : 'تنظیم نشده';
    const facts = compact
      ? `
      <div class="diag-facts">
        <div><span>مسیر خروج پنل</span><strong>${transportText(transport)}</strong></div>
        <div><span>مراکز دادهٔ روبیکا</span><strong>${faNum(tally.directDataCenters || 0)} مستقیم · ${faNum(tally.relayDataCenters || 0)} جایگزین</strong></div>
        <div><span>میزبان‌های روبینو</span><strong>${faNum(tally.directRubino || 0)} مستقیم · ${faNum(tally.relayRubino || 0)} جایگزین</strong></div>
        <div><span>مدت بررسی</span><strong>${faNum(Math.round((data.durationMs || 0) / 100) / 10)} ثانیه</strong></div>
      </div>`
      : `
      <div class="diag-facts">
        <div><span>مسیر خروج پنل</span><strong>${transportText(transport)}</strong></div>
        <div><span>مسیر جایگزین (سرور مدرسه)</span><strong>${relayState}</strong></div>
        <div><span>مراکز دادهٔ روبیکا</span><strong>${faNum(tally.directDataCenters || 0)} مستقیم · ${faNum(tally.relayDataCenters || 0)} جایگزین</strong></div>
        <div><span>میزبان‌های روبینو</span><strong>${faNum(tally.directRubino || 0)} مستقیم · ${faNum(tally.relayRubino || 0)} جایگزین</strong></div>
        ${egress.colo ? `<div><span>خروجی Cloudflare</span><strong dir="ltr">${escapeHtml([egress.colo, egress.country].filter(Boolean).join(' · '))}</strong></div>` : ''}
        <div><span>مدت بررسی</span><strong>${faNum(Math.round((data.durationMs || 0) / 100) / 10)} ثانیه</strong></div>
      </div>`;
    box.innerHTML = `
      <div class="diag-verdict ${verdictClass}${compact ? ' compact' : ''}">
        <strong>${verdictIcon} ${escapeHtml(data.message || '')}</strong>
      </div>
      ${facts}
      ${compact && data.verdict !== 'ok' && (data.recommendations || []).length ? `<p class="small diag-next">👉 قدم بعدی: ${escapeHtml(data.recommendations[0])}</p>` : ''}
      ${compact ? '' : diagGroup('کشف نشانی مراکز داده', data.discovery?.sources || [])}
      ${diagGroup(compact ? 'مراکز دادهٔ روبیکا' : 'مراکز دادهٔ روبیکا (api_version ۶)', (data.dataCenters || []).slice(0, compact ? 3 : 20))}
      ${compact ? '' : diagGroup('میزبان‌های روبینو (api_version ۰)', data.rubino || [])}
      ${compact ? '' : (data.recommendations || []).length ? `<h4 class="diag-title">قدم‌های بعدی</h4><ul class="diag-reco">${data.recommendations.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : ''}
      ${compact ? '<p class="muted small diag-more">برای گزارش کامل (کشف DC، همهٔ میزبان‌های روبینو و قدم‌های اصلاح) دکمهٔ «جزئیات و بررسی کامل» را بزنید.</p>' : ''}
    `;
  }

  /** بررسی خودکار/دستی وضعیت شبکه با کش ۵ دقیقه‌ای. */
  async function loadNetworkStatus({ force = false } = {}) {
    const box = $('#dashNetwork');
    if (!box) return null;
    const cached = state.networkCheck;
    if (!force && cached?.data && Date.now() - cached.at < 5 * 60 * 1000) {
      renderDiagnostics(cached.data, box, { compact: true });
      return cached.data;
    }
    if (state.networkRunning) return null;
    state.networkRunning = true;
    box.innerHTML = '<p class="muted small"><span class="spinner"></span> در حال بررسی مسیر شبکه… (تا ۲۰ ثانیه)</p>';
    try {
      const data = await api('diagnostics?scope=quick');
      state.diagnostics = data;
      state.networkCheck = { at: Date.now(), data };
      renderDiagnostics(data, box, { compact: true });
      renderNetworkBanner(data);
      return data;
    } catch (err) {
      box.innerHTML = `<p class="error-text">${escapeHtml(err.message || 'بررسی مسیر شبکه ناموفق بود.')}</p>`;
      return null;
    } finally {
      state.networkRunning = false;
    }
  }

  async function runDiagnostics(scope = 'quick', { box = $('#diagnosticsResult'), compact = false } = {}) {
    const buttons = $$('#runDiagnosticsBtn, #runDiagnosticsFullBtn');
    buttons.forEach((button) => { button.disabled = true; });
    const target = box || $('#diagnosticsResult');
    if (target) {
      target.innerHTML = '<p class="muted small"><span class="spinner"></span> در حال بررسی مسیرهای شبکه… ممکن است تا ۲۰ ثانیه طول بکشد.</p>';
    }
    try {
      const data = await api('diagnostics?scope=' + scope);
      state.diagnostics = data;
      if (scope !== 'full') state.networkCheck = { at: Date.now(), data };
      renderDiagnostics(data, target, { compact });
      renderNetworkBanner(data);
      if (data.verdict === 'ok') toast('مسیر مستقیم Cloudflare به روبیکا باز است.', 'ok');
      else if (data.verdict === 'relay') toast('مسیر مستقیم بسته است، اما مسیر جایگزین پاسخ می‌دهد.');
      else toast('خروجی Cloudflare به روبیکا بسته است؛ قدم‌های مسیر جایگزین را ببینید.', 'err');
      return data;
    } catch (err) {
      if (target) target.innerHTML = `<p class="error-text">${escapeHtml(err.message || 'بررسی ناموفق بود.')}</p>`;
      return null;
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  }

  $('#runDiagnosticsBtn').addEventListener('click', () => runDiagnostics('quick'));
  $('#runDiagnosticsFullBtn').addEventListener('click', () => runDiagnostics('full'));
  $('#dashDiagnosticsBtn').addEventListener('click', () => loadNetworkStatus({ force: true }));

  /** بنر هشدار در بالای همهٔ صفحه‌ها وقتی مسیر شبکه بسته است. */
  function renderNetworkBanner(data) {
    const banner = $('#networkBanner');
    if (!banner) return;
    const blocked = Boolean(data && (data.verdict === 'blocked' || data.networkBlocked));
    banner.hidden = !blocked;
    if (blocked) {
      const text = $('#networkBannerText');
      const relay = data.transport?.relay;
      const relayHint = relay && relay.ready
        ? 'مسیر جایگزین تنظیم شده اما پاسخ نداد؛ وضعیت سرور رله را بررسی کنید.'
        : 'مسیر جایگزین از سرور مدرسه تنظیم نشده است.';
      if (text) text.textContent = '⛔ خروجی سرور پنل به روبیکا بسته است. ' + relayHint;
    }
  }

  /** بعد از خطای شبکه، کارت داشبورد بدون کندکردن پاسخ UI تازه می‌شود. */
  function refreshNetworkCardSoon() {
    if (state.networkRunning) return;
    const cached = state.networkCheck;
    if (cached && Date.now() - cached.at < 60 * 1000) return;
    setTimeout(() => { loadNetworkStatus({ force: true }); }, 0);
  }

  function transportLabel() {
    const transport = state.transport;
    if (!transport) return 'نامشخص';
    if (transport.mode === 'relay') return '🔁 فقط مسیر جایگزین (سرور مدرسه)';
    if (transport.mode === 'fallback') {
      return transport.relay && transport.relay.ready
        ? '🔁 مستقیم، در صورت خطا مسیر جایگزین'
        : '⚠️ فقط مستقیم (مسیر جایگزین تنظیم نشده)';
    }
    return 'مستقیم (Cloudflare)';
  }

  // ── اتصال حساب ───────────────────────────────────────────────────────────
  async function loadConnectState() {
    const box = $('#connectState');
    try {
      const health = await api('health');
      state.storeReady = Boolean(health.storeReady);
      state.sessionEncryptionReady = Boolean(health.sessionSecretConfigured);
      state.transport = health.transport || null;
      const configReady = Boolean(state.storeReady && state.sessionEncryptionReady);
      const weakSecret = health.sessionSecretConfigured && health.sessionSecretStrength === 'weak';
      const status = $('#setupStatus');
      if (status) {
        status.className = 'setup-status ' + (configReady && !weakSecret ? 'ok' : health.storeReady ? 'warn' : 'bad');
        status.textContent = !health.storeReady
          ? '❌ پیوند RUBINO_KV پیدا نشد؛ تا زمان اتصال KV امکان اتصال حساب نیست.'
          : !health.sessionSecretConfigured
            ? '⚠️ KV وصل است، اما SESSION_SECRET تنظیم نشده؛ برای رمزگذاری نشست حساب، آن را در Cloudflare تعریف و Redeploy کنید.'
            : weakSecret
              ? '⚠️ SESSION_SECRET اعمال شده، اما کوتاه یا ساده است. نشست با PBKDF2 محافظت می‌شود، ولی برای امنیت کامل در Cloudflare یک رشتهٔ تصادفی حداقل ۳۲ نویسه‌ای بگذارید، Redeploy کنید و حساب را دوباره وصل کنید.'
              : '✅ ذخیره‌سازی امن (RUBINO_KV) و رمزنگاری نشست آماده است.';
      }
      if ($('#setupCard')) $('#setupCard').hidden = configReady;
      $('#setupBanner').hidden = configReady;
    } catch (err) {
      toastError(err);
    }
    await refreshSession();
    const s = state.session;
    if (!s?.connected) {
      box.innerHTML = `
        <p class="muted small">حساب روبینو وصل نیست.</p>
        <div class="row"><span>مسیر خروج</span><span>${transportLabel()}</span></div>`;
      $('#disconnectBtn').hidden = true;
      $('#refreshProfilesBtn').hidden = true;
      return;
    }
    box.innerHTML = `
      <div class="row"><span>وضعیت</span><span>✅ متصل</span></div>
      <div class="row"><span>شماره</span><span dir="ltr">${escapeHtml(s.phone || '—')}</span></div>
      <div class="row"><span>صفحهٔ فعال</span><span>${escapeHtml(s.accountName || 'صفحه پیدا نشده')}</span></div>
      <div class="row"><span>تاریخ اتصال</span><span>${s.connectedAt ? faDate(new Date(s.connectedAt).getTime()) : '—'}</span></div>
      <div class="row"><span>ذخیره‌سازی امن</span><span>${state.storeReady && state.sessionEncryptionReady ? '✅ KV رمزگذاری‌شده' : '⚠️ تنظیمات ناقص'}</span></div>
      <div class="row"><span>مسیر خروج</span><span>${transportLabel()}</span></div>
      ${s.warning ? `<p class="error-text">${escapeHtml(s.warning)}</p>` : ''}`;
    $('#disconnectBtn').hidden = false;
    $('#refreshProfilesBtn').hidden = false;
  }

  $('#refreshProfilesBtn').addEventListener('click', async () => {
    const button = $('#refreshProfilesBtn');
    button.disabled = true;
    try {
      const result = await api('profiles');
      state.session = result.session;
      renderConnection(result.session);
      renderProfileList();
      toast(result.profiles.length ? 'صفحه‌های روبینو به‌روزرسانی شد.' : 'صفحه‌ای پیدا نشد؛ روبینو را در اپ بررسی کنید.', result.profiles.length ? 'ok' : 'err');
      await loadDashboard();
    } catch (err) {
      toastError(err);
    } finally {
      button.disabled = false;
    }
  });

  $('#sendCodeBtn').addEventListener('click', async () => {
    const btn = $('#sendCodeBtn');
    const status = $('#connectStatus');
    const phone = normalizeDigits($('#phoneInput').value).trim();
    if (!phone) return toast('شمارهٔ موبایل را وارد کنید.', 'err');
    btn.disabled = true;
    status.textContent = 'در حال ارسال کد…';
    try {
      const data = await api('connect/send-code', {
        method: 'POST',
        body: { phone, passKey: $('#passKeyInput').value.trim() || null },
      });
      state.login = { challengeId: data.challengeId, phone: data.phone };
      $('#connectStep1').hidden = true;
      $('#connectStep2').hidden = false;
      status.textContent = 'کد ارسال‌شده در پیامک یا اعلان ورود روبیکا را وارد کنید. این درخواست تا ۱۰ دقیقه معتبر است.';
      $('#codeInput').focus();
    } catch (err) {
      if (err.code === 'NEED_PASS_KEY') {
        $('#passKeyWrap').hidden = false;
        $('#passKeyHint').textContent = err.hint ? `راهنما: ${err.hint}` : '';
        status.textContent = 'این حساب رمز دومرحله‌ای دارد؛ رمز را وارد و دوباره «ارسال کد» را بزنید.';
      } else {
        status.textContent = '';
        toastError(err);
      }
    } finally {
      btn.disabled = false;
    }
  });

  $('#verifyCodeBtn').addEventListener('click', async () => {
    const btn = $('#verifyCodeBtn');
    const status = $('#connectStatus');
    const code = normalizeDigits($('#codeInput').value).replace(/\D/g, '');
    if (!/^\d{4,6}$/.test(code)) return toast('کد ورود باید ۴ تا ۶ رقم باشد.', 'err');
    btn.disabled = true;
    status.textContent = 'در حال تأیید و ساخت نشست…';
    try {
      const { session } = await api('connect/verify', {
        method: 'POST',
        body: { challengeId: state.login.challengeId, code },
      });
      state.session = session;
      renderConnection(session);
      status.textContent = session.warning || 'اتصال با موفقیت انجام شد ✅';
      toast(session.warning || 'حساب روبینو وصل شد.', session.warning ? 'err' : 'ok');
      $('#connectStep1').hidden = false;
      $('#connectStep2').hidden = true;
      $('#codeInput').value = '';
      state.login = { challengeId: null, phone: '' };
      await loadConnectState();
      await loadDashboard();
    } catch (err) {
      status.textContent = '';
      toastError(err);
    } finally {
      btn.disabled = false;
    }
  });

  $('#backToPhoneBtn').addEventListener('click', () => {
    $('#connectStep1').hidden = false;
    $('#connectStep2').hidden = true;
    $('#connectStatus').textContent = '';
    $('#codeInput').value = '';
    state.login = { challengeId: null, phone: '' };
  });

  $('#sessionConnectBtn').addEventListener('click', async () => {
    const auth = $('#authInput').value.trim();
    const privateKey = $('#privateInput').value.trim();
    if (!auth) return toast('auth را وارد کنید.', 'err');
    try {
      const { session } = await api('connect/session', { method: 'POST', body: { auth, privateKey: privateKey || null } });
      state.session = session;
      renderConnection(session);
      toast('حساب با نشست آماده وصل شد.', 'ok');
      await loadConnectState();
      await loadDashboard();
    } catch (err) {
      toastError(err);
    }
  });

  $('#disconnectBtn').addEventListener('click', async () => {
    if (!confirm('اتصال حساب روبینو قطع شود؟ برای ارسال بعدی باید دوباره وصل کنید.')) return;
    try {
      const { session } = await api('disconnect', { method: 'POST' });
      state.session = session;
      renderConnection(session);
      toast('اتصال قطع شد.');
      loadConnectState();
    } catch (err) {
      toastError(err);
    }
  });

  // ── شروع ─────────────────────────────────────────────────────────────────
  async function checkPanelHealth() {
    try {
      const res = await fetch(API_BASE + 'health', { headers: { Accept: 'application/json' } });
      const health = await res.json();
      state.storeReady = health.storeReady !== false;
      state.sessionEncryptionReady = Boolean(health.sessionSecretConfigured);
      const hint = $('#loginHint');
      if (!hint) return;
      if (health.passwordSource === 'derived') {
        hint.innerHTML =
          'رمز فعلی: رمز پنل سایت (<code>PANEL_PASSWORD</code>) به‌علاوهٔ <code>-rubino</code>. ' +
          'برای رمز مستقل، <code>RUBINO_PANEL_PASSWORD</code> را تنظیم کنید.';
      } else if (health.passwordSource === 'missing') {
        hint.innerHTML = '⚠️ هنوز رمزی تنظیم نشده؛ <code>RUBINO_PANEL_PASSWORD</code> را در تنظیمات Cloudflare اضافه کنید.';
      } else if (health.passwordSource === 'dedicated') {
        hint.innerHTML = 'رمز از متغیر <code>RUBINO_PANEL_PASSWORD</code> خوانده می‌شود (جدا از رمز پنل سایت).';
      }
      if (!health.sessionSecretConfigured) {
        hint.innerHTML += '<br><span class="error-text">پیش از اتصال حساب، متغیر <code>SESSION_SECRET</code> را در Cloudflare تعریف کنید.</span>';
      }
    } catch {
      /* بدون اینترنت هم صفحهٔ ورود نمایش داده می‌شود */
    }
  }

  async function start() {
    await checkPanelHealth();
    if (!state.token) {
      showLogin();
      return;
    }
    try {
      state.session = await api('session');
      showApp();
      await bootPanel();
    } catch {
      showLogin();
    }
  }

  start();
})();
