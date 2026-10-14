// API مدیریت بنر خوش‌آمدگویی، نوار اخبار فوری، اسلایدر و بخش میانی صفحه اول - شاخه‌هوشمند (dev/main)
// GET  عمومی است (خود سایت برای همگام‌سازی آنی صدا می‌زند) و همیشه پیکربندی کامل با
//      مقدارهای پیش‌فرض برمی‌گرداند.
// PUT  نیازمند رمز پنل است و «تلفیقی» کار می‌کند: هر کلیدی که در بدنه نیامده باشد،
//      مقدار ذخیره‌شده‌اش حفظ می‌شود؛ در نتیجه ذخیره کردن اسلایدر، بنر را خراب نمی‌کند
//      و ذخیره کردن بنر، اسلایدر را.
const REPO = 'ehsanp68/drhafezi-school';
const CONFIG_PATH = 'data/home.json';

const DEFAULT_SLIDER = [
  { image: '/images/slider/slide1.jpg', title: 'به دبستان پسرانه دکتر حافظی خوش آمدید', alt: 'اسلاید ۱' },
  { image: '/images/slider/slide2.jpg', title: 'کادری مجرب و متعهد در خدمت آموزش', alt: 'اسلاید ۲' },
  { image: '/images/slider/slide3.jpg', title: 'محیطی شاد و پویا برای یادگیری', alt: 'اسلاید ۳' },
  { image: '/images/slider/slide4.jpg', title: 'ثبت‌نام سال تحصیلی جدید آغاز شد', alt: 'اسلاید ۴' }
];

const DEFAULT_MIDDLE = {
  "title": "سرمایه انسانی",
  "subtitle": "کادر آموزشی و اداری مدرسه",
  "cards": [
    {
      "image": "/images/human-resources/teachers.png",
      "alt": "معلمان",
      "title": "معلمان برتر",
      "description": "کادری مجرب و متعهد در خدمت آموزش فرزندان شما"
    },
    {
      "image": "/images/human-resources/students.png",
      "alt": "دانش‌آموزان",
      "title": "دانش‌آموزان ممتاز",
      "description": "پرورش استعدادهای درخشان برای آینده‌ای روشن"
    },
    {
      "image": "/images/human-resources/classroom.png",
      "alt": "کلاس",
      "title": "کلاس‌های هوشمند",
      "description": "تجهیزات آموزشی مدرن و فناوری‌های نوین"
    }
  ]
};

const DEFAULT_HOME = {
  welcome: {
    icon: '🎒',
    title: 'به دبستان پسرانه دکتر حافظی خوش آمدید',
    subtitle: '📚 سال تحصیلی ۱۴۰۵-۱۴۰۶ آغاز شد'
  },
  ticker: {
    enabled: true,
    label: '📢 اخبار فوری',
    items: [
      'مراسم تودیع و معارفه اعضای هیئت‌مدیره با حضور مدیرعامل محترم',
      '📚 ثبت‌نام کلاس‌های فوق‌برنامه نیم‌سال دوم آغاز شد',
      '🏆 کسب رتبه اول المپیاد ریاضی توسط دانش‌آموزان پایه ششم'
    ]
  },
  slider: DEFAULT_SLIDER.map(s => ({ ...s }))
};

/* سقف‌های اعتبارسنجی ورودی پنل */
const LIMITS = {
  welcomeIcon: 16,
  welcomeTitle: 200,
  welcomeSubtitle: 300,
  tickerLabel: 100,
  tickerItem: 300,
  tickerItems: 20,
  slides: 8,
  slideImage: 500,
  slideText: 200
};

function getBranch(context) {
  if (context.env && context.env.CF_PAGES_BRANCH) {
    return context.env.CF_PAGES_BRANCH;
  }
  try {
    const url = context.request ? new URL(context.request.url) : null;
    if (url && (url.hostname.includes('-preview.pages.dev') || url.hostname.includes('dev.'))) {
      return 'dev';
    }
  } catch (e) {}
  return 'main';
}

// فقط PUT از این بررسی استفاده می‌کند؛ GET عمومی می‌ماند (خود سایت هم صدا می‌زند).
function checkAuth(request, env) {
  if (!env || !env.PANEL_PASSWORD) return true; // اجرای محلی بدون رمز تنظیم‌شده
  return request.headers.get('Authorization') === 'Bearer ' + env.PANEL_PASSWORD;
}

/* ───────────────────────── اعتبارسنجی و نرمال‌سازی ───────────────────────── */

function asTrimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeWelcome(w) {
  w = (w && typeof w === 'object') ? w : {};
  return {
    icon: asTrimmedString(w.icon) || DEFAULT_HOME.welcome.icon,
    title: asTrimmedString(w.title) || DEFAULT_HOME.welcome.title,
    subtitle: asTrimmedString(w.subtitle) || DEFAULT_HOME.welcome.subtitle
  };
}

function normalizeTicker(t) {
  t = (t && typeof t === 'object') ? t : {};
  const items = Array.isArray(t.items)
    ? t.items.map(i => asTrimmedString(i)).filter(Boolean).slice(0, LIMITS.tickerItems)
    : DEFAULT_HOME.ticker.items.slice();
  return {
    enabled: t.enabled !== false,
    label: asTrimmedString(t.label) || DEFAULT_HOME.ticker.label,
    items: items.length ? items : DEFAULT_HOME.ticker.items.slice()
  };
}

// آرایه خالی یا نامعتبر = بازگشت به اسلایدهای پیش‌فرض سایت
function normalizeSlider(s) {
  if (!Array.isArray(s) || s.length === 0) return DEFAULT_SLIDER.map(x => ({ ...x }));
  const slides = [];
  for (const item of s) {
    if (!item || typeof item !== 'object') continue;
    const image = asTrimmedString(item.image);
    if (!image) continue;
    slides.push({
      image: image.slice(0, LIMITS.slideImage),
      title: asTrimmedString(item.title).slice(0, LIMITS.slideText),
      alt: asTrimmedString(item.alt).slice(0, LIMITS.slideText)
    });
  }
  return slides.length ? slides : DEFAULT_SLIDER.map(x => ({ ...x }));
}

function normalizeMiddle(value) {
  if (validateMiddle(value)) return JSON.parse(JSON.stringify(DEFAULT_MIDDLE));
  return {
    title: value.title.trim(),
    subtitle: value.subtitle.trim(),
    cards: value.cards.map(card => ({
      image: card.image.trim(), alt: card.alt.trim(),
      title: card.title.trim(), description: card.description.trim()
    }))
  };
}

function validateMiddle(value) {
  const record = v => v && typeof v === 'object' && !Array.isArray(v);
  const text = (v, max) => typeof v === 'string' && v.length <= max;
  if (!record(value) || !text(value.title, 200) || !value.title.trim() ||
      !text(value.subtitle, 500) || !Array.isArray(value.cards) || value.cards.length !== 3) {
    return 'بخش میانی باید یک عنوان و دقیقاً سه باکس داشته باشد (عنوان تا ۲۰۰ و زیرعنوان تا ۵۰۰ نویسه)';
  }
  for (const card of value.cards) {
    if (!record(card) || !text(card.title, 200) || !text(card.description, 2000) || !text(card.alt, 200)) {
      return 'متن باکس نامعتبر است؛ عنوان و متن جایگزین تا ۲۰۰ و توضیحات تا ۲۰۰۰ نویسه مجاز است';
    }
    if (!text(card.image, 500) || !/^(\/(?!\/)|https?:\/\/[^/\s])/i.test(card.image.trim()) || /[\s\\]/.test(card.image.trim())) {
      return 'نشانی تصویر هر باکس باید مسیر داخلی سایت با / یا نشانی معتبر http یا https باشد';
    }
  }
  return null;
}

function normalizeHome(data) {
  data = (data && typeof data === 'object' && !Array.isArray(data)) ? data : {};
  return {
    welcome: normalizeWelcome(data.welcome),
    ticker: normalizeTicker(data.ticker),
    slider: normalizeSlider(data.slider),
    middle: normalizeMiddle(data.middle)
  };
}

function validateWelcome(w) {
  if (w.icon.length > LIMITS.welcomeIcon) return 'آیکن بنر بیش از حد طولانی است';
  if (w.title.length > LIMITS.welcomeTitle) return 'عنوان بنر نباید بیشتر از ۲۰۰ نویسه باشد';
  if (w.subtitle.length > LIMITS.welcomeSubtitle) return 'زیرعنوان بنر نباید بیشتر از ۳۰۰ نویسه باشد';
  return null;
}

function validateTicker(t) {
  if (t.label.length > LIMITS.tickerLabel) return 'برچسب اخبار فوری نباید بیشتر از ۱۰۰ نویسه باشد';
  if (t.items.length > LIMITS.tickerItems) return 'حداکثر ۲۰ خبر فوری می‌توانید داشته باشید';
  if (t.items.some(i => i.length > LIMITS.tickerItem)) return 'متن هر خبر فوری نباید بیشتر از ۳۰۰ نویسه باشد';
  return null;
}

function validateSlider(s) {
  if (s.length > LIMITS.slides) return 'حداکثر ۸ اسلاید مجاز است';
  for (const slide of s) {
    if (!slide.image) return 'نشانی تصویر هر اسلاید الزامی است';
    if (!/^(https?:\/\/|\/)/i.test(slide.image)) {
      return 'نشانی تصویر اسلاید باید با / (مسیر داخلی سایت) یا http شروع شود';
    }
    if (slide.image.length > LIMITS.slideImage) return 'نشانی تصویر اسلاید بیش از حد طولانی است';
    if (slide.title.length > LIMITS.slideText || slide.alt.length > LIMITS.slideText) {
      return 'عنوان و متن جایگزین هر اسلاید نباید بیشتر از ۲۰۰ نویسه باشد';
    }
  }
  return null;
}

/* ───────────────────────── خواندن و نوشتن مخزن ───────────────────────── */

async function getHomeFile(token, branch) {
  const headers = {
    'Accept': 'application/vnd.github+json',
    'Authorization': `Bearer ${token}`,
    'User-Agent': 'drhafezi-panel',
    'X-GitHub-Api-Version': '2022-11-28',
    'Cache-Control': 'no-cache'
  };
  const url = `https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}?ref=${branch}&_=${Date.now()}`;
  const resp = await fetch(url, { headers, cache: 'no-store' });
  if (resp.status === 404) {
    return { data: null, sha: null };
  }
  if (!resp.ok) throw new Error('Read failed: ' + resp.status);
  const data = await resp.json();
  const content = decodeURIComponent(escape(atob(data.content.replace(/\s/g, ''))));
  let parsed = null;
  try { parsed = JSON.parse(content); } catch (e) { parsed = null; }
  return { data: parsed, sha: data.sha };
}

async function saveHomeFile(token, sha, data, branch) {
  const content = JSON.stringify(data, null, 2);
  const base64 = btoa(unescape(encodeURIComponent(content)));
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'drhafezi-panel',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  const body = {
    message: 'به‌روزرسانی صفحه اول سایت (بنر، اخبار فوری، اسلایدر و بخش میانی)',
    content: base64,
    branch
  };
  if (sha) body.sha = sha;
  const resp = await fetch(`https://api.github.com/repos/${REPO}/contents/${CONFIG_PATH}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(body)
  });
  if (!resp.ok) {
    const err = await resp.text();
    throw new Error('Write failed ' + resp.status + ': ' + err);
  }
  return await resp.json();
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    }
  });
}

/* ───────────────────────────────── پردازشگرها ───────────────────────────────── */

export async function onRequestGet(context) {
  const { env } = context;
  try {
    const { data } = await getHomeFile(env.GH_TOKEN, getBranch(context));
    return jsonResponse(normalizeHome(data));
  } catch (e) {
    return jsonResponse(normalizeHome(null));
  }
}

export async function onRequestPut(context) {
  const { request, env } = context;
  if (!checkAuth(request, env)) {
    return jsonResponse({ error: 'عدم دسترسی' }, 401);
  }
  try {
    const body = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse({ error: 'داده ارسالی نامعتبر است' }, 400);
    }
    if (body.middle !== undefined) {
      const error = validateMiddle(body.middle);
      if (error) return jsonResponse({ error }, 400);
    }
    const branch = getBranch(context);
    const { data: stored, sha } = await getHomeFile(env.GH_TOKEN, branch);

    // تلفیق: از داده ذخیره‌شده شروع می‌کنیم و فقط کلیدهای ارسالی را جایگزین می‌کنیم.
    const merged = normalizeHome(stored);
    if (body.welcome !== undefined) merged.welcome = normalizeWelcome(body.welcome);
    if (body.ticker !== undefined) merged.ticker = normalizeTicker(body.ticker);
    if (body.slider !== undefined) merged.slider = normalizeSlider(body.slider);

    if (body.middle !== undefined) merged.middle = normalizeMiddle(body.middle);

    const problem =
      validateWelcome(merged.welcome) ||
      validateTicker(merged.ticker) ||
      validateSlider(merged.slider);
    if (problem) return jsonResponse({ error: problem }, 400);

    // کلیدهای ناشناخته احتمالی فایل ذخیره‌شده از بین نمی‌روند.
    const payload = Object.assign(
      {},
      (stored && typeof stored === 'object' && !Array.isArray(stored)) ? stored : {},
      merged
    );

    const result = await saveHomeFile(env.GH_TOKEN, sha, payload, branch);
    return jsonResponse({ success: true, commit: result.commit?.sha });
  } catch (e) {
    return jsonResponse({ error: e.message }, 500);
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
}
