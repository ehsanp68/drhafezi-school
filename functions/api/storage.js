// وضعیت فضای ذخیره‌سازی مخزن گیت‌هاب برای صفحه نخست پنل - شاخه‌هوشمند (dev/main)
//
// گیت‌هاب سهمیه قطعی ندارد، اما توصیه می‌کند حجم هر مخزن از ۱ گیگابایت کمتر بماند
// (سقف «به‌شدت توصیه‌شده» ۵ گیگابایت است) و فایل بزرگ‌تر از ۱۰۰ مگابایت را نمی‌پذیرد.
// چون عکس‌های مدرسه از پنل مستقیم در همین مخزن آپلود می‌شوند، این تابع حجم کنونی مخزن را
// با همان سقف پیشنهادی می‌سنجد تا مدیر پیش از پر شدن فضا فرصت کم‌کردن فایل‌های حجیم را داشته باشد.
// سقف نمایش داده‌شده را می‌توان با متغیر محیطی GITHUB_BUDGET_MB (بر حسب مگابایت) تغییر داد.
const REPO = 'ehsanp68/drhafezi-school';
const DEFAULT_BUDGET_MB = 1024; // سقف پیشنهادی گیت‌هاب برای یک مخزن
const STRONG_LIMIT_MB = 5120;   // سقف «به‌شدت توصیه‌شده» گیت‌هاب
const MAX_FILE_MB = 100;        // گیت‌هاب فایل بزرگ‌تر از این را نمی‌پذیرد

const UPLOADS_PREFIX = 'static/images/uploads/';
const CONTENT_PREFIX = 'content/';
const LARGEST_FILES_LIMIT = 8;

function getBranch(context) {
  if (context.env && context.env.CF_PAGES_BRANCH) return context.env.CF_PAGES_BRANCH;
  try {
    const url = context.request ? new URL(context.request.url) : null;
    if (url && (url.hostname.includes('-preview.pages.dev') || url.hostname.includes('dev.'))) return 'dev';
  } catch (e) {}
  return 'main';
}

function checkAuth(request, env) {
  const auth = request.headers.get('Authorization');
  return Boolean(env && env.PANEL_PASSWORD && auth && auth === 'Bearer ' + env.PANEL_PASSWORD);
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function githubHeaders(token) {
  return {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'User-Agent': 'drhafezi-panel',
    'X-GitHub-Api-Version': '2022-11-28',
    'Cache-Control': 'no-cache'
  };
}

// جمع زدن حجم فایل‌های نسخه فعلی شاخه از یک درخواست «درخت گیت»؛ تفکیک هم‌زمان انجام می‌شود
// تا فقط دو درخواست به API گیت‌هاب برود (اطلاعات مخزن + درخت فایل‌ها).
function summarizeTree(tree) {
  let filesBytes = 0;
  let uploadsBytes = 0;
  let contentBytes = 0;
  let count = 0;
  const largest = [];
  for (const entry of tree || []) {
    if (!entry || entry.type !== 'blob' || typeof entry.size !== 'number') continue;
    count += 1;
    filesBytes += entry.size;
    if (entry.path.startsWith(UPLOADS_PREFIX)) uploadsBytes += entry.size;
    else if (entry.path.startsWith(CONTENT_PREFIX)) contentBytes += entry.size;
    largest.push({ path: entry.path, sizeBytes: entry.size });
  }
  largest.sort((a, b) => b.sizeBytes - a.sizeBytes);
  return {
    filesBytes,
    uploadsBytes,
    contentBytes,
    otherBytes: filesBytes - uploadsBytes - contentBytes,
    count,
    largest: largest.slice(0, LARGEST_FILES_LIMIT)
  };
}

export async function onRequestGet(context) {
  const { request, env = {} } = context;
  if (!checkAuth(request, env)) return jsonResponse({ error: 'عدم دسترسی' }, 401);
  if (!env.GH_TOKEN) return jsonResponse({ error: 'دسترسی مخزن برای خواندن فضای ذخیره‌سازی پیکربندی نشده است' }, 503);
  try {
    const branch = getBranch(context);
    const budgetMb = Number(env.GITHUB_BUDGET_MB) > 0 ? Number(env.GITHUB_BUDGET_MB) : DEFAULT_BUDGET_MB;
    const base = `https://api.github.com/repos/${REPO}`;
    const [repoResp, treeResp] = await Promise.all([
      fetch(base, { headers: githubHeaders(env.GH_TOKEN), cache: 'no-store' }),
      fetch(`${base}/git/trees/${encodeURIComponent(branch)}?recursive=1`, { headers: githubHeaders(env.GH_TOKEN), cache: 'no-store' })
    ]);
    if (!repoResp.ok) {
      throw new Error('خواندن اطلاعات مخزن از گیت‌هاب ناموفق بود (' + repoResp.status + ')');
    }
    const repoData = await repoResp.json();

    // «size» در پاسخ گیت‌هاب بر حسب کیلوبایت است و حجم مخزن با تاریخچه را می‌دهد؛
    // همان عددی است که در محدودیت حجم مخزن گیت‌هاب شمرده می‌شود.
    const repoSizeBytes = Math.max(0, Number(repoData.size) || 0) * 1024;
    const totalBytes = budgetMb * 1024 * 1024;
    const usedPercent = totalBytes > 0 ? Math.round((repoSizeBytes / totalBytes) * 1000) / 10 : 0;

    let files = { filesBytes: 0, uploadsBytes: 0, contentBytes: 0, otherBytes: 0, count: 0, largest: [], truncated: false };
    if (treeResp.ok) {
      const treeData = await treeResp.json();
      files = Object.assign(files, summarizeTree(treeData.tree));
      files.truncated = Boolean(treeData.truncated);
    } else if (treeResp.status !== 404) {
      // شاخه خالی (۴۰۴) یعنی هنوز فایلی نیست؛ بقیه خطاها باید دیده شوند.
      throw new Error('خواندن فهرست فایل‌های مخزن ناموفق بود (' + treeResp.status + ')');
    }

    return jsonResponse({
      ok: true,
      branch,
      repoSizeBytes,
      filesBytes: files.filesBytes,
      fileCount: files.count,
      uploadsBytes: files.uploadsBytes,
      contentBytes: files.contentBytes,
      otherBytes: files.otherBytes,
      largestFiles: files.largest,
      treeTruncated: files.truncated,
      budget: {
        totalBytes,
        source: Number(env.GITHUB_BUDGET_MB) > 0 ? 'custom' : 'github-recommended',
        strongLimitBytes: STRONG_LIMIT_MB * 1024 * 1024,
        maxFileBytes: MAX_FILE_MB * 1024 * 1024
      },
      usedPercent,
      updatedAt: new Date().toISOString()
    });
  } catch (error) {
    return jsonResponse({ error: error.message || 'خطا در دریافت فضای ذخیره‌سازی' }, 500);
  }
}

export function onRequestOptions() {
  return new Response(null, {
    headers: {
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    }
  });
}
