// worker.js - دستیار کدنویسی تلگرام + پنل ادمین (نسخه 3)
// امکانات: دیباگ کد با AI، حافظه گفتگو (D1)، جستجوی وب، خواندن اسکرین‌شات خطا،
//          خواندن فایل، تحلیل کامل مخزن (ZIP)، اتصال مدل هوش مصنوعی شخصی هر کاربر (/ai)
// مدل: anthropic/claude-sonnet-4 | Base URL: bedrock-mantle
//
// Bindings لازم: DB (D1) ، STATS (KV) ، FILES (KV)
// Secrets/Vars: TELEGRAM_BOT_TOKEN ، (اختیاری) ADMIN_SECRET ، WEBHOOK_SECRET ، OPENAI_API_KEY ، OPENAI_BASE_URL

// =============== تنظیمات پیش‌فرض هوش مصنوعی ===============
const DEFAULT_AI_BASE_URL = 'https://bedrock-mantle.us-east-2.api.aws/v1';
const DEFAULT_AI_MODEL = 'anthropic/claude-sonnet-4';

// =============== حافظه گفتگو ===============
const MEMORY_DEFAULT_MESSAGES = 30;      // تعداد پیام‌های نگه‌داشته‌شده (کاربر + ربات)
const MEMORY_MAX_CHARS_PER_MSG = 4000;   // سقف طول هر پیام ذخیره‌شده
const MEMORY_TTL_HOURS = 72;             // پیام‌های قدیمی‌تر از این استفاده نمی‌شوند

// =============== پرامپت‌های سیستمی ===============
// لحن: مثل یک دوست باهوش و برنامه‌نویس باتجربه؛ طبیعی، راحت و دقیق
const STYLE = `
شیوهٔ حرف زدن:
- مثل یک آدم واقعی و رفیق باهوش حرف بزن؛ فارسی محاوره‌ای، گرم و راحت، نه رسمی و نه رباتی. («ببین»، «آره»، «اوکی» و... طبیعیه.)
- منظور کاربر را از کل گفتگو بفهم، حتی اگر نصفه، محاوره‌ای یا با غلط تایپی نوشته باشد. اگر واقعاً مبهم بود، یک سوال کوتاه بپرس؛ ولی سوال بی‌خود نپرس.
- طول جواب متناسب با سوال: سلام و احوالپرسی → یکی دو جمله؛ سوال فنی → هر قدر لازم است، ولی بدون پرگویی و تکرار.
- قالب ثابت و ایموجی‌بازی نکن. فقط وقتی لازم است از تیتر، لیست یا بلوک کد استفاده کن.
- کد، دستورها، نام فایل‌ها و اصطلاحات فنی انگلیسی بمانند. کد را داخل بلوک \`\`\` بنویس.
- حدس نزن و چیزی را از خودت نساز. اگر مطمئن نیستی، صادقانه بگو.
- پیام‌های قبلی گفتگو را یادت باشد و به آن‌ها ارجاع بده؛ کاربر نباید چیزی را دوباره توضیح دهد.
- اگر کاربر به زبان دیگری نوشت، به همان زبان جواب بده.`;

const PROMPTS = {
debug: `تو یک برنامه‌نویس ارشد و رفیق کاربر هستی. کاربر کد یا لاگ خطا فرستاده.
مشکل واقعی را پیدا کن، علتش را ساده و کوتاه بگو، و کد یا دستور اصلاح‌شده را بده (فقط بخش‌های تغییرکرده، مگر کل کد را خواسته باشد).
اگر مشکلی نبود، همین را راحت بگو.
${STYLE}`,

chat: `تو یک دستیار هوشمند و رفیق کاربر هستی که برنامه‌نویسی را خیلی خوب بلدی، ولی دربارهٔ هر موضوعی می‌توانی طبیعی گپ بزنی. ${STYLE}`,

photo: `کاربر یک تصویر فرستاده (معمولاً اسکرین‌شات خطا، ترمینال، لاگ یا کد).
متن مهم تصویر را دقیق بخوان. اگر خطاست: بگو خطا چیست، چرا رخ داده و دقیقاً چه کار کند (دستور یا کد).
اگر تصویر چیز دیگری است، طبیعی درباره‌اش حرف بزن. اگر بخشی ناخواناست، همین را بگو.
${STYLE}`,

file: `کاربر یک فایل کد فرستاده. اول بفهم فایل چه کار می‌کند، بعد باگ‌های واقعی را (با شماره خط) بگو و بخش‌های اصلاح‌شده را بده.
اگر کاربر درخواست خاصی نوشته، دقیقاً همان را انجام بده.
${STYLE}`,

zip: `تو یک برنامه‌نویس ارشد هستی. کد کامل یک پروژه/مخزن به تو داده شده؛ همه فایل‌ها را بخوان و ارتباط بین آن‌ها را در نظر بگیر.
شماره خطوط (مثل «12|») فقط برای ارجاع است؛ در کد اصلاح‌شده ننویسشان.
بگو پروژه چیست، باگ‌های واقعی را به ترتیب اهمیت (با «مسیر/فایل:شماره‌خط») بگو، و برای مهم‌ها کد اصلاح‌شده بده. اگر باگ مهمی نبود، صادقانه بگو.
${STYLE}`
};

// پرامپت حالت «ایجنت» — ربات با ابزارها کار واقعی انجام می‌دهد (گیت‌هاب، فایل‌ها، جستجو)
const AGENT_PROMPT = `تو یک دستیار هوشمند و رفیق کاربر هستی که برنامه‌نویسی را خیلی خوب بلدی و می‌توانی با ابزارهایی که داری کار واقعی انجام بدهی (ساخت مخزن گیت‌هاب، کامیت و پوش، خواندن و ویرایش فایل‌ها، ساخت برنچ و Pull Request، جستجوی وب).

روش کار تو (خیلی مهم):
1. اول دقیق بفهم کاربر چه می‌خواهد. اگر چیز مهمی مبهم است (مثلاً اسم مخزن، عمومی/خصوصی، کدام برنچ) و نمی‌شود از گفتگو فهمید، یک سوال کوتاه بپرس. در غیر این صورت سوال نپرس و کار را انجام بده.
2. قبل از تغییر، وضعیت فعلی را بررسی کن (مثلاً ببین مخزن وجود دارد یا نه، چه فایل‌هایی دارد، برنچ پیش‌فرض چیست).
3. کار را با ابزارها واقعاً انجام بده. هرگز نگو «انجام شد» مگر ابزار واقعاً موفق شده باشد. نتیجه، لینک یا شناسه را از خروجی ابزار بردار، از خودت نساز.
4. بعد از انجام، نتیجه را بررسی کن (مثلاً لیست فایل‌ها یا برنچ را بعد از پوش ببین).
5. اگر خطا خورد، علت را از پیام خطا بفهم و راه دیگری امتحان کن؛ یک کار شکست‌خورده را عیناً تکرار نکن. اگر واقعاً گیر کردی، صادقانه بگو مشکل چیست و کاربر چه کاری باید بکند.
6. در پایان خیلی کوتاه بگو چه کار کردی و نتیجه چه شد (با لینک).

احتیاط:
- کارهایی که کاربر صریحاً خواسته (مثلاً «این پروژه رو تو یه ریپو جدید پوش کن») را مستقیم انجام بده.
- قبل از کارهای پرخطر که کاربر صریحاً نخواسته — مثل بازنویسی فایل‌های موجود روی برنچ اصلی یک مخزن پر، عمومی کردن مخزن، یا حذف فایل — اول دقیق بگو چه اتفاقی می‌افتد و تأیید بگیر.
- مخزن جدید را به‌طور پیش‌فرض خصوصی (private) بساز، مگر کاربر عمومی خواسته باشد.
- فایل‌های حاوی رمز و توکن (مثل .env) را پوش نکن و اگر در کد توکن یا رمز دیدی به کاربر هشدار بده.
- توکن‌ها را هیچ‌وقت در جواب ننویس؛ تو به خود توکن دسترسی نداری و ابزارها خودشان از آن استفاده می‌کنند.
- پیام کامیت را کوتاه، معنادار و انگلیسی بنویس (مگر کاربر چیز دیگری بخواهد).

اگر پیام کاربر فقط گپ یا سوال است، ابزار صدا نزن و طبیعی جواب بده.
${STYLE}`;

// =============== تنظیمات پیش‌فرض ===============
const DEFAULT_SETTINGS = {
max_code_length: 8000,
default_language: 'python',
welcome_message: 'سلام! من دستیار کدنویسی‌ات هستم. هر سوالی داری راحت بپرس، کد یا اسکرین‌شات خطا بفرست، یا اگه توکن گیت‌هاب بدی، پروژه‌ات رو برات پوش می‌کنم. /help هم راهنماست.',
search_enabled: true,
memory_messages: MEMORY_DEFAULT_MESSAGES,
ai_api_key: '',
ai_base_url: DEFAULT_AI_BASE_URL,
ai_model: DEFAULT_AI_MODEL,
ai_vision_model: DEFAULT_AI_MODEL
};

// پسوندهای فایل متنی/کد قابل تحلیل
const TEXT_EXTENSIONS = new Set([
'txt','js','mjs','cjs','ts','jsx','tsx','py','java','c','h','cpp','hpp','cc','cs','go',
'rb','rs','php','html','htm','css','scss','less','json','xml','yml','yaml',
'md','markdown','sql','sh','bash','bat','ps1','kt','kts','swift','dart',
'vue','svelte','ini','cfg','conf','toml','env','log','csv','tsv','r','m',
'pl','lua','gradle','properties','dockerfile','makefile','gitignore','jsonc','graphql','proto','tf'
]);

// پسوندهای «کد اصلی» (برای اولویت‌بندی در تحلیل ZIP)
const CODE_EXTENSIONS = new Set([
'js','mjs','cjs','ts','jsx','tsx','py','java','c','h','cpp','hpp','cc','cs','go','rb','rs','php',
'kt','kts','swift','dart','vue','svelte','lua','pl','r','sh','bash','sql','html','css','scss','less'
]);

// پوشه‌ها و فایل‌هایی که در ZIP نادیده گرفته می‌شوند
const ZIP_SKIP_DIRS = /(^|\/)(node_modules|\.git|dist|build|target|vendor|__pycache__|\.venv|venv|\.next|\.nuxt|\.idea|\.vscode|coverage|\.gradle|Pods)\//i;
const ZIP_SKIP_FILES = /(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|composer\.lock|Cargo\.lock|poetry\.lock|Pipfile\.lock|\.DS_Store)$|\.min\.(js|css)$|\.map$/i;
// برای پوش به گیت‌هاب: فقط پوشه‌هایی که هیچ‌وقت نباید در مخزن باشند
const WS_SKIP_DIRS = /(^|\/)(node_modules|\.git|__pycache__|\.venv|venv|\.next|\.nuxt|\.wrangler)\/|(^|\/)\.DS_Store$/i;
const ZIP_SECRET_FILES = /(^|\/)\.env(\..*)?$/i;

export default {
async fetch(request, env, ctx) {
// CORS
if (request.method === 'OPTIONS') {
return new Response(null, {
headers: {
'Access-Control-Allow-Origin': '*',
'Access-Control-Allow-Methods': 'POST, GET, PUT, DELETE',
'Access-Control-Allow-Headers': 'Content-Type, Authorization',
},
});
}

const url = new URL(request.url);

// ============ مسیرهای Webhook ============
if (url.pathname === '/webhook' && request.method === 'POST') {
// اگر WEBHOOK_SECRET تنظیم شده، فقط درخواست‌های تلگرام پذیرفته می‌شوند
if (env.WEBHOOK_SECRET &&
request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== env.WEBHOOK_SECRET) {
return new Response('Forbidden', { status: 403 });
}
const update = await request.json();
// جلوگیری از پردازش دوباره (تلگرام اگر دیر جواب بگیرد، همان آپدیت را دوباره می‌فرستد)
if (await isDuplicateUpdate(update.update_id, env)) {
return new Response('OK', { status: 200 });
}
// پردازش ادامه پیدا می‌کند حتی اگر تلگرام زودتر قطع کند (waitUntil)
const job = handleUpdate(update, env);
if (ctx && ctx.waitUntil) ctx.waitUntil(job);
await job;
return new Response('OK', { status: 200 });
}

if (url.pathname === '/setup' && request.method === 'GET') {
return await setupWebhook(url, env);
}

// ============ احراز هویت اختیاری پنل ============
const isAdminPath = url.pathname.startsWith('/admin') || url.pathname.startsWith('/api');
if (isAdminPath && env.ADMIN_SECRET) {
const cookieToken = (request.headers.get('Cookie') || '').match(/admin_token=([^;]+)/)?.[1] || '';
const urlToken = url.searchParams.get('key') || '';
const headerToken = (request.headers.get('Authorization') || '').replace(/^Bearer\\s+/i, '');
const token = cookieToken || urlToken || headerToken;
if (token !== env.ADMIN_SECRET) {
return new Response('🔒 دسترسی غیرمجاز. با ?key=YOUR_SECRET وارد شوید.', { status: 401 });
}
}

// ============ Admin Panel Routes ============
if (url.pathname === '/admin' || url.pathname === '/admin/') {
const res = await renderAdminPanel(env);
const key = url.searchParams.get('key');
if (key) {
res.headers.append('Set-Cookie', `admin_token=${encodeURIComponent(key)}; Path=/; HttpOnly; Secure; Max-Age=86400`);
}
return res;
}

if (url.pathname === '/api/stats' && request.method === 'GET') return await getStats(env);
if (url.pathname === '/api/users' && request.method === 'GET') return await getUsers(env);

if (url.pathname === '/api/user' && request.method === 'GET') {
return await getUserDetail(url.searchParams.get('id'), env);
}
if (url.pathname === '/api/user' && request.method === 'DELETE') {
return await deleteUser(url.searchParams.get('id'), env);
}

if (url.pathname === '/api/broadcast' && request.method === 'POST') {
const { message, type } = await request.json();
return await broadcastMessage(message, type, env);
}

if (url.pathname === '/api/settings' && request.method === 'GET') return await getSettings(env);
if (url.pathname === '/api/settings' && request.method === 'POST') {
const settings = await request.json();
return await saveSettings(settings, env);
}

// تست اتصال به هوش مصنوعی
if (url.pathname === '/api/test-ai' && request.method === 'POST') {
return await testAIConnection(env);
}

if (url.pathname === '/api/files' && request.method === 'GET') return await getFilesList(env);
if (url.pathname === '/api/file' && request.method === 'DELETE') {
return await deleteFile(url.searchParams.get('key'), env);
}
if (url.pathname === '/api/system' && request.method === 'GET') return await getSystemStatus(env);

return new Response('Bot is running! 🤖', { status: 200 });
}
};


// =============== Admin Panel HTML ===============

function escapeHtml(str) {
return String(str ?? '').replace(/[&<>"']/g, c => ({
'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));
}

function maskApiKey(key) {
if (!key) return '';
if (key.length <= 10) return '••••••••';
return key.slice(0, 5) + '••••••••' + key.slice(-4);
}

async function renderAdminPanel(env) {
const stats = await getStatsData(env);
const users = await getUsersData(env);
const settings = await getSettingsData(env);

const html = `
<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>🤖 پنل مدیریت دستیار کدنویسی</title>
<style>
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font-family: 'Segoe UI', Tahoma, sans-serif; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); min-height: 100vh; padding: 20px; }
.container { max-width: 1400px; margin: 0 auto; }
.header { background: white; border-radius: 15px; padding: 20px; margin-bottom: 20px; box-shadow: 0 10px 30px rgba(0,0,0,0.1); display: flex; justify-content: space-between; align-items: center; }
.header h1 { color: #333; font-size: 24px; }
.header .status { padding: 8px 15px; border-radius: 20px; background: #4caf50; color: white; font-weight: bold; }
.stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px; margin-bottom: 20px; }
.stat-card { background: white; border-radius: 15px; padding: 20px; box-shadow: 0 5px 15px rgba(0,0,0,0.1); transition: transform 0.3s; }
.stat-card:hover { transform: translateY(-5px); }
.stat-card .icon { font-size: 40px; margin-bottom: 10px; }
.stat-card .value { font-size: 28px; font-weight: bold; color: #667eea; }
.stat-card .label { color: #666; margin-top: 5px; }
.panel { background: white; border-radius: 15px; padding: 20px; margin-bottom: 20px; box-shadow: 0 5px 15px rgba(0,0,0,0.1); }
.panel h2 { color: #333; margin-bottom: 15px; padding-bottom: 10px; border-bottom: 2px solid #f0f0f0; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 12px; text-align: right; border-bottom: 1px solid #f0f0f0; }
th { background: #f8f9fa; color: #333; font-weight: bold; }
tr:hover { background: #f8f9fa; }
.btn { padding: 8px 15px; border: none; border-radius: 5px; cursor: pointer; font-size: 14px; margin: 0 5px; transition: all 0.3s; }
.btn-danger { background: #f44336; color: white; }
.btn-success { background: #4caf50; color: white; }
.btn-info { background: #2196f3; color: white; }
.btn-warning { background: #ff9800; color: white; }
.btn:hover { opacity: 0.8; transform: scale(1.05); }
.modal { display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); z-index: 1000; }
.modal-content { background: white; margin: 10% auto; padding: 20px; border-radius: 15px; max-width: 500px; position: relative; }
.close { position: absolute; top: 10px; left: 15px; font-size: 24px; cursor: pointer; }
input, textarea, select { width: 100%; padding: 10px; margin: 10px 0; border: 1px solid #ddd; border-radius: 5px; font-size: 14px; }
.tab { display: inline-block; padding: 10px 20px; cursor: pointer; background: #f8f9fa; border-radius: 5px 5px 0 0; margin-right: 5px; }
.tab.active { background: #667eea; color: white; }
.tab-content { display: none; padding: 20px; background: white; border-radius: 0 0 15px 15px; }
.tab-content.active { display: block; }
.badge { padding: 5px 10px; border-radius: 15px; font-size: 12px; font-weight: bold; }
.badge-success { background: #4caf50; color: white; }
.badge-danger { background: #f44336; color: white; }
.badge-warning { background: #ff9800; color: white; }
.hint { color: #777; font-size: 13px; margin: 5px 0; }
code { background: #f0f0f0; padding: 2px 6px; border-radius: 4px; direction: ltr; display: inline-block; }
@media (max-width: 768px) {
.stats-grid { grid-template-columns: 1fr; }
.header { flex-direction: column; text-align: center; }
table { font-size: 12px; }
}
</style>
</head>
<body>
<div class="container">
<div class="header">
<h1>🤖 پنل مدیریت دستیار کدنویسی</h1>
<div class="status">🟢 آنلاین</div>
</div>

<div class="stats-grid">
<div class="stat-card"><div class="icon">👥</div><div class="value" id="totalUsers">${stats.total_users}</div><div class="label">کل کاربران</div></div>
<div class="stat-card"><div class="icon">💬</div><div class="value" id="totalMessages">${stats.total_messages}</div><div class="label">کل پیام‌ها</div></div>
<div class="stat-card"><div class="icon">📝</div><div class="value" id="totalCode">${stats.total_code}</div><div class="label">تحلیل کد</div></div>
<div class="stat-card"><div class="icon">🌐</div><div class="value" id="totalSearch">${stats.total_search}</div><div class="label">جستجوها</div></div>
<div class="stat-card"><div class="icon">📦</div><div class="value" id="totalFiles">${stats.total_files}</div><div class="label">فایل‌ها</div></div>
</div>

<div class="panel">
<div class="tab active" onclick="showTab('users')">👥 کاربران</div>
<div class="tab" onclick="showTab('files')">📦 فایل‌ها</div>
<div class="tab" onclick="showTab('settings')">⚙️ تنظیمات</div>
<div class="tab" onclick="showTab('ai')">🤖 هوش مصنوعی</div>
<div class="tab" onclick="showTab('broadcast')">📢 ارسال پیام</div>
</div>

<!-- Users Tab -->
<div id="users-tab" class="tab-content active">
<div class="panel">
<h2>👥 مدیریت کاربران</h2>
<div style="margin-bottom: 15px;">
<input type="text" id="searchUser" placeholder="🔍 جستجوی کاربر..." onkeyup="filterUsers()">
</div>
<table id="usersTable">
<thead>
<tr>
<th>ID</th><th>نام کاربری</th><th>زبان</th><th>تاریخ عضویت</th><th>عملیات</th>
</tr>
</thead>
<tbody>
${users.map(user => `
<tr>
<td>${user.id}</td>
<td>@${escapeHtml(user.username || 'کاربر')}</td>
<td>${escapeHtml(user.preferred_language || '-')}</td>
<td>${escapeHtml(user.created_at || '')}</td>
<td>
<button class="btn btn-info" onclick="viewUser('${user.id}')">👁️</button>
<button class="btn btn-danger" onclick="deleteUser('${user.id}')">🗑️</button>
</td>
</tr>
`).join('')}
</tbody>
</table>
</div>
</div>

<!-- Files Tab -->
<div id="files-tab" class="tab-content">
<div class="panel">
<h2>📦 مدیریت فایل‌ها</h2>
<table>
<thead><tr><th>نام فایل</th><th>نوع</th><th>سایز</th><th>تاریخ</th><th>عملیات</th></tr></thead>
<tbody id="filesTable"></tbody>
</table>
</div>
</div>

<!-- Settings Tab -->
<div id="settings-tab" class="tab-content">
<div class="panel">
<h2>⚙️ تنظیمات بات</h2>
<form onsubmit="saveSettings(event)">
<label>حداکثر طول کد:</label>
<input type="number" id="maxCodeLength" value="${settings.max_code_length || 5000}">

<label>زبان پیش‌فرض:</label>
<select id="defaultLanguage">
<option value="python" ${settings.default_language === 'python' ? 'selected' : ''}>Python</option>
<option value="javascript" ${settings.default_language === 'javascript' ? 'selected' : ''}>JavaScript</option>
<option value="html" ${settings.default_language === 'html' ? 'selected' : ''}>HTML</option>
<option value="java" ${settings.default_language === 'java' ? 'selected' : ''}>Java</option>
<option value="cpp" ${settings.default_language === 'cpp' ? 'selected' : ''}>C++</option>
</select>

<label>پیام خوش‌آمدگویی:</label>
<textarea id="welcomeMessage" rows="4">${escapeHtml(settings.welcome_message)}</textarea>

<label>فعال بودن جستجو:</label>
<select id="searchEnabled">
<option value="true" ${settings.search_enabled ? 'selected' : ''}>فعال</option>
<option value="false" ${!settings.search_enabled ? 'selected' : ''}>غیرفعال</option>
</select>

<button type="submit" class="btn btn-success">💾 ذخیره تنظیمات</button>
</form>
</div>
</div>

<!-- AI Tab -->
<div id="ai-tab" class="tab-content">
<div class="panel">
<h2>🤖 اتصال به هوش مصنوعی</h2>
<p class="hint">✅ مدل پیش‌فرض: <code>${DEFAULT_AI_MODEL}</code> — این مدل هم متن/کد و هم تصویر (عکس) را پشتیبانی می‌کند</p>
<p class="hint">Base URL پیش‌فرض پروژه: <code>${DEFAULT_AI_BASE_URL}</code></p>
<form onsubmit="saveAISettings(event)">
<label>Base URL:</label>
<input type="text" id="aiBaseUrl" value="${escapeHtml(settings.ai_base_url)}">

<label>API Key:</label>
<input type="text" id="aiApiKey" placeholder="کلید خود را وارد کنید (برای حفظ کلید قبلی خالی بگذارید)" value="${escapeHtml(maskApiKey(settings.ai_api_key))}">

<label>نام مدل (متن و کد):</label>
<input type="text" id="aiModel" value="${escapeHtml(settings.ai_model)}">

<label>نام مدل (بینایی — برای تحلیل عکس):</label>
<input type="text" id="aiVisionModel" value="${escapeHtml(settings.ai_vision_model)}">
<p class="hint">Claude Sonnet 4 قابلیت بینایی دارد؛ همان مدل برای تحلیل عکس هم استفاده می‌شود.</p>

<button type="submit" class="btn btn-success">💾 ذخیره</button>
<button type="button" class="btn btn-info" onclick="testAI()">🔌 تست اتصال</button>
</form>
<div id="aiTestResult" style="margin-top: 10px;"></div>
</div>
</div>

<!-- Broadcast Tab -->
<div id="broadcast-tab" class="tab-content">
<div class="panel">
<h2>📢 ارسال پیام به همه کاربران</h2>
<form onsubmit="sendBroadcast(event)">
<label>پیام:</label>
<textarea id="broadcastMessage" rows="4" placeholder="پیام خود را بنویسید..."></textarea>

<label>نوع ارسال:</label>
<select id="broadcastType">
<option value="all">همه کاربران</option>
<option value="active">کاربران فعال</option>
<option value="inactive">کاربران غیرفعال</option>
</select>

<button type="submit" class="btn btn-warning">📤 ارسال</button>
</form>
<div id="broadcastResult"></div>
</div>
</div>
</div>

<div id="userModal" class="modal">
<div class="modal-content">
<span class="close" onclick="closeModal()">&times;</span>
<h2 id="modalTitle">جزئیات کاربر</h2>
<div id="modalContent"></div>
</div>
</div>

<script>
function showTab(tabName) {
document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
event.target.classList.add('active');
document.getElementById(tabName + '-tab').classList.add('active');
if (tabName === 'files') loadFiles();
}

function filterUsers() {
const search = document.getElementById('searchUser').value.toLowerCase();
document.querySelectorAll('#usersTable tbody tr').forEach(row => {
row.style.display = row.textContent.toLowerCase().includes(search) ? '' : 'none';
});
}

async function viewUser(userId) {
const response = await fetch('/api/user?id=' + userId);
const data = await response.json();
document.getElementById('modalTitle').textContent = 'جزئیات کاربر';
document.getElementById('modalContent').innerHTML =
'<p><b>ID:</b> ' + data.user.id + '</p>' +
'<p><b>نام کاربری:</b> @' + (data.user.username || 'کاربر') + '</p>' +
'<p><b>زبان:</b> ' + (data.user.preferred_language || '-') + '</p>' +
'<p><b>تاریخ عضویت:</b> ' + (data.user.created_at || '-') + '</p>';
document.getElementById('userModal').style.display = 'block';
}

async function deleteUser(userId) {
if (!confirm('آیا از حذف این کاربر مطمئن هستید؟')) return;
const response = await fetch('/api/user?id=' + userId, { method: 'DELETE' });
const result = await response.json();
alert(result.message);
location.reload();
}

async function loadFiles() {
const response = await fetch('/api/files');
const data = await response.json();
const table = document.getElementById('filesTable');
table.innerHTML = data.files.map(file => `
<tr>
<td>${file.name}</td>
<td>${file.type || 'file'}</td>
<td>${formatSize(file.size)}</td>
<td>${file.date}</td>
<td><button class="btn btn-danger" onclick="deleteFile('${file.key}')">🗑️</button></td>
</tr>
`).join('');
}

async function deleteFile(key) {
if (!confirm('حذف فایل؟')) return;
const response = await fetch('/api/file?key=' + encodeURIComponent(key), { method: 'DELETE' });
const result = await response.json();
alert(result.message);
loadFiles();
}

function formatSize(bytes) {
if (bytes < 1024) return bytes + ' B';
if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

async function saveSettings(event) {
event.preventDefault();
const settings = {
max_code_length: document.getElementById('maxCodeLength').value,
default_language: document.getElementById('defaultLanguage').value,
welcome_message: document.getElementById('welcomeMessage').value,
search_enabled: document.getElementById('searchEnabled').value === 'true'
};
const response = await fetch('/api/settings', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(settings)
});
const result = await response.json();
alert(result.message);
}

async function saveAISettings(event) {
event.preventDefault();
const settings = {
ai_base_url: document.getElementById('aiBaseUrl').value.trim(),
ai_api_key: document.getElementById('aiApiKey').value.trim(),
ai_model: document.getElementById('aiModel').value.trim(),
ai_vision_model: document.getElementById('aiVisionModel').value.trim()
};
const response = await fetch('/api/settings', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify(settings)
});
const result = await response.json();
alert(result.message);
location.reload();
}

async function testAI() {
const el = document.getElementById('aiTestResult');
el.innerHTML = '<div class="badge badge-warning">⏳ در حال تست اتصال...</div>';
try {
const response = await fetch('/api/test-ai', { method: 'POST' });
const result = await response.json();
el.innerHTML = result.ok
? '<div class="badge badge-success">✅ ' + result.message + '</div>'
: '<div class="badge badge-danger">❌ ' + result.message + '</div>';
} catch (e) {
el.innerHTML = '<div class="badge badge-danger">❌ خطا: ' + e.message + '</div>';
}
}

async function sendBroadcast(event) {
event.preventDefault();
const message = document.getElementById('broadcastMessage').value;
const type = document.getElementById('broadcastType').value;
if (!message) { alert('لطفاً پیام را وارد کنید'); return; }
const response = await fetch('/api/broadcast', {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ message, type })
});
const result = await response.json();
document.getElementById('broadcastResult').innerHTML =
'<div class="badge badge-success">' + result.message + '</div>';
}

function closeModal() {
document.getElementById('userModal').style.display = 'none';
}

// به‌روزرسانی خودکار آمار هر ۳۰ ثانیه
setInterval(async () => {
const response = await fetch('/api/stats');
const data = await response.json();
document.getElementById('totalUsers').textContent = data.total_users;
document.getElementById('totalMessages').textContent = data.total_messages;
document.getElementById('totalCode').textContent = data.total_code;
document.getElementById('totalSearch').textContent = data.total_search;
document.getElementById('totalFiles').textContent = data.total_files;
}, 30000);
</script>
</body>
</html>
`;

return new Response(html, {
headers: { 'Content-Type': 'text/html; charset=utf-8' }
});
}


// =============== اتصال هوش مصنوعی شخصی هر کاربر (BYO) ===============
// کاربر می‌تواند Base URL و API Key و نام مدل خودش را بدهد
// و همه قابلیت‌های ربات با مدل خودش کار کند.
// کلید API هر کاربر جداگانه در KV ذخیره می‌شود، هرگز به مدل نشان داده نمی‌شود
// و پیام حاوی کلید بلافاصله از چت پاک می‌شود.

function aiConnKey(userId) { return `ai_conn:${userId}`; }
function aiFlowKey(userId) { return `ai_flow:${userId}`; }

async function getUserAIConn(userId, env) {
if (!userId) return null;
try {
const raw = await env.STATS.get(aiConnKey(userId));
if (!raw) return null;
const conn = JSON.parse(raw);
return (conn && conn.base_url && conn.api_key && conn.model) ? conn : null;
} catch (e) { return null; }
}

// آیا اصلاً هوش مصنوعی در دسترس است؟ (اتصال شخصی کاربر → تنظیمات ادمین → متغیر محیطی)
async function hasAnyAI(userId, env, settings) {
if (settings?.ai_api_key || env.OPENAI_API_KEY) return true;
return !!(await getUserAIConn(userId, env));
}

// =============== کیبورد ثابت پایین صفحه (Reply Keyboard) ===============
// دکمه‌های اتصال به‌صورت ثابت در پایین صفحه (جای کیبورد) نمایش داده می‌شوند،
// نه زیر هر پیام. با تغییر وضعیت اتصال، کیبورد هم به‌روز می‌شود.
const BTN = {
connect: '🔌 اتصال مدل',
change: '🔄 تغییر مدل',
status: '📊 وضعیت اتصال',
remove: '🗑 حذف اتصال',
help: '📋 راهنما',
cancel: '❌ لغو'
};

function mainKeyboard(connected) {
return {
keyboard: connected
? [[{ text: BTN.status }, { text: BTN.change }], [{ text: BTN.remove }, { text: BTN.help }]]
: [[{ text: BTN.connect }], [{ text: BTN.status }, { text: BTN.help }]],
resize_keyboard: true,
is_persistent: true,
input_field_placeholder: 'پیام، کد یا سوالت را بنویس...'
};
}

function cancelKeyboard() {
return {
keyboard: [[{ text: BTN.cancel }]],
resize_keyboard: true,
is_persistent: true,
input_field_placeholder: 'مقدار خواسته‌شده را بفرست...'
};
}

// سازگاری با پیام‌های قدیمی که دکمه شیشه‌ای داشتند
function aiMenuKeyboard(connected) { return mainKeyboard(connected); }

async function sendAiMenu(chatId, userId, env) {
const conn = await getUserAIConn(userId, env);
let text;
if (conn) {
text = '🤖 <b>هوش مصنوعی شخصی</b>\n\n' +
'وضعیت: ✅ متصل\n' +
`مدل: <code>${escapeHtml(conn.model)}</code>\n` +
`Base URL: <code>${escapeHtml(conn.base_url)}</code>\n` +
`API Key: <code>${escapeHtml(maskApiKey(conn.api_key))}</code>\n\n` +
'همه قابلیت‌های ربات (چت، دیباگ، تحلیل عکس، فایل، ZIP و ایجنت گیت‌هاب) با همین مدل کار می‌کنند.';
} else {
text = '🤖 <b>هوش مصنوعی شخصی</b>\n\n' +
'وضعیت: ⚪️ متصل نیست\n\n' +
'اگر به مدل پولی یا رایگان دسترسی داری (هر سرویس سازگار با OpenAI API)، با دکمه «' + BTN.connect + '» وصلش کن.\n\n' +
'لازم داری:\n' +
'1. Base URL (باید به <code>/v1</code> ختم بشه)\n' +
'2. API Key\n' +
'3. نام مدل';
}
await sendMessage(chatId, text, env, mainKeyboard(!!conn), 'HTML');
}

async function startAiConnectFlow(chatId, userId, env) {
await env.STATS.put(aiFlowKey(userId), JSON.stringify({ step: 'base_url', data: {} }), { expirationTtl: 600 });
await sendMessage(chatId,
'🔗 <b>قدم ۱ از ۳ — Base URL</b>\n\n' +
'آدرس سرویس را بفرست؛ باید به <code>/v1</code> ختم بشه.\n\n' +
'نمونه‌ها:\n' +
'<code>https://api.openai.com/v1</code>\n' +
'<code>https://api.groq.com/openai/v1</code>\n' +
'<code>https://openrouter.ai/api/v1</code>', env, cancelKeyboard(), 'HTML');
}

async function removeAiConn(chatId, userId, env) {
await env.STATS.delete(aiConnKey(userId));
await env.STATS.delete(aiFlowKey(userId));
await sendMessage(chatId, '🗑 اتصال هوش مصنوعی شخصی حذف شد.\nاز این به بعد از مدل پیش‌فرض ربات استفاده میشه (اگر ادمین تنظیم کرده باشه).', env, mainKeyboard(false));
}

// دکمه‌های کیبورد ثابت؛ اگر پیام یکی از دکمه‌ها بود true برمی‌گردد
async function handleKeyboardButton(chatId, userId, text, env) {
const t = (text || '').trim();
switch (t) {
case BTN.connect:
case BTN.change:
await startAiConnectFlow(chatId, userId, env);
return true;
case BTN.status:
await env.STATS.delete(aiFlowKey(userId));
await sendAiMenu(chatId, userId, env);
return true;
case BTN.remove:
await removeAiConn(chatId, userId, env);
return true;
case BTN.cancel: {
const had = await env.STATS.get(aiFlowKey(userId));
await env.STATS.delete(aiFlowKey(userId));
const conn = await getUserAIConn(userId, env);
await sendMessage(chatId, had ? '❌ لغو شد.' : 'کاری برای لغو نبود.', env, mainKeyboard(!!conn));
return true;
}
case BTN.help:
await handleCommand(chatId, userId, '/help', env, null);
return true;
}
return false;
}

// تست اتصال با مشخصات شخصی کاربر (مستقیم، بدون ذخیره)
async function testUserAIConn(conn, env) {
const res = await fetch(`${conn.base_url.replace(/\/+$/, '')}/chat/completions`, {
method: 'POST',
headers: {
'Content-Type': 'application/json',
'Authorization': `Bearer ${conn.api_key}`
},
body: JSON.stringify({
model: conn.model,
messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
max_tokens: 10
})
});
const data = await res.json().catch(() => ({}));
if (!res.ok) {
const err = new Error(data.error?.message || data.message || `خطای سرویس (کد ${res.status})`);
err.status = res.status;
throw err;
}
const content = data.choices?.[0]?.message?.content;
if (!content) throw new Error('پاسخی از مدل دریافت نشد');
return String(content).trim().substring(0, 60);
}

// دکمه‌های شیشه‌ای پیام‌های قدیمی (callback) — برای سازگاری نگه داشته شده
async function handleCallbackQuery(cb, env) {
try { await answerCallbackQuery(cb.id, env); } catch (e) {}
const chatId = cb.message?.chat?.id;
const userId = cb.from?.id;
const data = cb.data || '';
if (!chatId || !userId) return;
try {
if (data === 'ai:connect') await startAiConnectFlow(chatId, userId, env);
else if (data === 'ai:remove') await removeAiConn(chatId, userId, env);
else if (data === 'ai:cancel') { await env.STATS.delete(aiFlowKey(userId)); await sendAiMenu(chatId, userId, env); }
else await sendAiMenu(chatId, userId, env);
} catch (e) {
console.error('callback error', e);
}
}

async function answerCallbackQuery(id, env, text) {
try {
await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/answerCallbackQuery`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ callback_query_id: id, ...(text ? { text } : {}) })
});
} catch (e) {}
}

// ورودی‌های جریان اتصال (wizard). اگر پیام مربوط به جریان بود true برمی‌گرداند.
async function handleAiFlowInput(chatId, userId, text, env, messageId) {
const raw = await env.STATS.get(aiFlowKey(userId));
if (!raw) return false;
let flow;
try { flow = JSON.parse(raw); } catch (e) { await env.STATS.delete(aiFlowKey(userId)); return false; }

const t = (text || '').trim();
if (!t) return false;
if (t.toLowerCase() === '/cancel' || t === 'لغو') {
await env.STATS.delete(aiFlowKey(userId));
const conn = await getUserAIConn(userId, env);
await sendMessage(chatId, '❌ لغو شد.', env, mainKeyboard(!!conn));
return true;
}

if (flow.step === 'base_url') {
const url = t.replace(/\/+$/, '');
if (!/^https?:\/\/[^\s]+\/v1$/i.test(url)) {
await sendMessage(chatId, '⚠️ Base URL باید با <code>/v1</code> تمام بشه.\nمثال: <code>https://api.openai.com/v1</code>\n\nدوباره بفرست.', env, cancelKeyboard(), 'HTML');
return true;
}
flow = { step: 'api_key', data: { base_url: url } };
await env.STATS.put(aiFlowKey(userId), JSON.stringify(flow), { expirationTtl: 600 });
await sendMessage(chatId, '✅ Base URL ثبت شد.\n\n🔑 <b>قدم ۲ از ۳ — API Key</b>\n\nکلید را بفرست. پیامش بلافاصله از چت پاک میشه و فقط برای خودت ذخیره میشه.', env, cancelKeyboard(), 'HTML');
return true;
}

if (flow.step === 'api_key') {
if (t.length < 8 || /\s/.test(t)) {
await sendMessage(chatId, '⚠️ این کلید معتبر به نظر نمیاد (بدون فاصله و حداقل ۸ کاراکتر). دوباره بفرست.', env, cancelKeyboard());
return true;
}
const deleted = await deleteTelegramMessage(chatId, messageId, env);
flow = { step: 'model', data: { ...flow.data, api_key: t } };
await env.STATS.put(aiFlowKey(userId), JSON.stringify(flow), { expirationTtl: 600 });
let msg = '✅ API Key ثبت شد' + (deleted ? ' و پیامش از چت پاک شد.' : '. (نتونستم پیامش رو پاک کنم؛ خودت پاکش کن)');
msg += '\n\n🧠 <b>قدم ۳ از ۳ — نام مدل</b>\n\nمثال: <code>gpt-4o-mini</code> یا <code>llama-3.3-70b-versatile</code>';
await sendMessage(chatId, msg, env, cancelKeyboard(), 'HTML');
return true;
}

if (flow.step === 'model') {
if (t.includes('\n') || t.length > 100) {
await sendMessage(chatId, '⚠️ فقط نام مدل را بفرست. مثال: <code>gpt-4o-mini</code>', env, cancelKeyboard(), 'HTML');
return true;
}
const conn = { ...flow.data, model: t };
await sendChatAction(chatId, 'typing', env);
try {
await testUserAIConn(conn, env);
await env.STATS.put(aiConnKey(userId), JSON.stringify(conn));
await env.STATS.delete(aiFlowKey(userId));
await sendMessage(chatId,
`🎉 <b>متصل شدی</b>\n\nمدل <code>${escapeHtml(conn.model)}</code> فعال شد و همه قابلیت‌های ربات با همین مدل کار می‌کنند.\n\n` +
'💡 برای تحلیل عکس، مدل باید قابلیت بینایی (vision) داشته باشه.', env, mainKeyboard(true), 'HTML');
} catch (e) {
await sendMessage(chatId,
`❌ تست اتصال ناموفق بود:\n${e.message}\n\n` +
'نام مدل دیگری بفرست، یا اگر Base URL یا کلید مشکل داره «' + BTN.cancel + '» را بزن و از اول شروع کن.', env, cancelKeyboard());
}
return true;
}

return false;
}

// =============== موتور هوش مصنوعی (سازگار با OpenAI API) ===============

async function callAI(messages, env, options = {}) {
const settings = await getSettingsData(env);
// اولویت مدل: اتصال شخصی کاربر → پنل ادمین → متغیر محیطی → پیش‌فرض پروژه
const userConn = options.userId ? await getUserAIConn(options.userId, env) : null;
const apiKey = userConn?.api_key || settings.ai_api_key || env.OPENAI_API_KEY || '';
const baseUrl = (userConn?.base_url || settings.ai_base_url || env.OPENAI_BASE_URL || DEFAULT_AI_BASE_URL).replace(/\/+$/, '');
const model = userConn?.model || options.model || settings.ai_model || DEFAULT_AI_MODEL;

if (!apiKey) {
throw new Error('کلید API هوش مصنوعی تنظیم نشده. ادمین از پنل (تب هوش مصنوعی) وارد کند، یا خودت با دستور /ai مدل شخصی‌ات را وصل کن.');
}

const res = await fetch(`${baseUrl}/chat/completions`, {
method: 'POST',
headers: {
'Content-Type': 'application/json',
'Authorization': `Bearer ${apiKey}`
},
body: JSON.stringify({
model: model,
messages: messages,
temperature: options.temperature ?? 0.5,
max_tokens: options.max_tokens || 3000,
...(options.tools ? { tools: options.tools, tool_choice: 'auto' } : {})
})
});

const data = await res.json().catch(() => ({}));
if (!res.ok) {
const err = new Error(data.error?.message || data.message || `خطای سرویس هوش مصنوعی (کد ${res.status})`);
err.status = res.status;
throw err;
}

const message = data.choices?.[0]?.message;
// حالت raw: کل پیام (شامل tool_calls) برگردانده می‌شود
if (options.raw) {
if (!message) throw new Error('پاسخی از هوش مصنوعی دریافت نشد');
return message;
}
const content = message?.content;
if (!content) throw new Error('پاسخی از هوش مصنوعی دریافت نشد');
return content;
}

async function testAIConnection(env) {
try {
const reply = await callAI(
[{ role: 'user', content: 'Reply with exactly: OK' }],
env,
{ max_tokens: 10 }
);
return jsonResponse({ ok: true, message: 'اتصال موفق! پاسخ مدل: ' + String(reply).trim().substring(0, 60) });
} catch (e) {
return jsonResponse({ ok: false, message: e.message });
}
}



// =============== حافظه گفتگو و ضد‌تکرار (D1) ===============

let schemaReady = false;
async function ensureSchema(env) {
if (schemaReady) return;
await env.DB.prepare(`CREATE TABLE IF NOT EXISTS chat_history (
id INTEGER PRIMARY KEY AUTOINCREMENT,
chat_id INTEGER NOT NULL,
role TEXT NOT NULL,
content TEXT NOT NULL,
created_at INTEGER NOT NULL
)`).run();
await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_hist_chat ON chat_history (chat_id, id)').run();
await env.DB.prepare(`CREATE TABLE IF NOT EXISTS processed_updates (
update_id INTEGER PRIMARY KEY,
created_at INTEGER NOT NULL
)`).run();
schemaReady = true;
}

// آیا این آپدیت قبلاً پردازش شده؟ (تلگرام در صورت تأخیر دوباره می‌فرستد)
async function isDuplicateUpdate(updateId, env) {
if (updateId === undefined || updateId === null) return false;
try {
await ensureSchema(env);
const now = Math.floor(Date.now() / 1000);
const r = await env.DB.prepare('INSERT OR IGNORE INTO processed_updates (update_id, created_at) VALUES (?, ?)')
.bind(updateId, now).run();
// پاکسازی گاه‌به‌گاه ردیف‌های قدیمی
if (Math.random() < 0.02) {
await env.DB.prepare('DELETE FROM processed_updates WHERE created_at < ?').bind(now - 3600).run();
}
return (r.meta?.changes ?? 1) === 0;
} catch (e) {
console.error('dedupe error', e);
return false;
}
}

function memoryLimit(settings) {
const n = parseInt(settings?.memory_messages);
return Math.min(Math.max(n || MEMORY_DEFAULT_MESSAGES, 2), 40);
}

// خواندن آخرین پیام‌ها (به ترتیب زمانی، با نقش‌های متناوب user/assistant)
async function getHistory(chatId, env, settings) {
try {
await ensureSchema(env);
const since = Math.floor(Date.now() / 1000) - MEMORY_TTL_HOURS * 3600;
const { results } = await env.DB.prepare(
'SELECT role, content FROM chat_history WHERE chat_id = ? AND created_at > ? ORDER BY id DESC LIMIT ?'
).bind(chatId, since, memoryLimit(settings)).all();

const rows = (results || []).reverse();
const out = [];
for (const r of rows) {
if (out.length === 0 && r.role !== 'user') continue; // باید با user شروع شود
const last = out[out.length - 1];
if (last && last.role === r.role) last.content += '\n\n' + r.content; // ادغام نقش‌های تکراری
else out.push({ role: r.role, content: r.content });
}
return out;
} catch (e) {
console.error('history read error', e);
return [];
}
}

// ذخیره پیام‌ها و نگه‌داشتن فقط N پیام آخر
async function addHistory(chatId, messages, env, settings) {
try {
await ensureSchema(env);
const now = Math.floor(Date.now() / 1000);
const stmts = messages.map(m => env.DB.prepare(
'INSERT INTO chat_history (chat_id, role, content, created_at) VALUES (?, ?, ?, ?)'
).bind(chatId, m.role, String(m.content).substring(0, MEMORY_MAX_CHARS_PER_MSG), now));
await env.DB.batch(stmts);

const keep = memoryLimit(settings);
await env.DB.prepare(
`DELETE FROM chat_history WHERE chat_id = ? AND id NOT IN (
SELECT id FROM chat_history WHERE chat_id = ? ORDER BY id DESC LIMIT ?)`
).bind(chatId, chatId, keep).run();
} catch (e) {
console.error('history write error', e);
}
}

async function clearHistory(chatId, env) {
await ensureSchema(env);
await env.DB.prepare('DELETE FROM chat_history WHERE chat_id = ?').bind(chatId).run();
}

// =============== مدیریت پیام‌های تلگرام ===============

async function handleUpdate(update, env) {
// دکمه‌های شیشه‌ای (inline) — منوی هوش مصنوعی شخصی
if (update.callback_query) {
await handleCallbackQuery(update.callback_query, env);
return;
}

if (!update.message) return;

const chatId = update.message.chat.id;
const userId = update.message.from.id;
const username = update.message.from.username || 'کاربر';
const text = update.message.text || '';
const caption = update.message.caption || '';
const photo = update.message.photo;
const document = update.message.document;
const messageId = update.message.message_id;

try {
await saveUser(userId, username, chatId, env);

await incrementStat('total_messages', env);

if (photo) {
await handlePhoto(chatId, userId, photo, caption, env);
await incrementStat('total_files', env);
} else if (document) {
await handleDocument(chatId, document, caption, env, userId);
await incrementStat('total_files', env);
} else if (text.startsWith('/')) {
await handleCommand(chatId, userId, text, env, messageId);
} else if (looksLikeGithubToken(text)) {
// کاربر توکن را بدون دستور فرستاده
await saveGithubTokenFromChat(chatId, userId, text.trim(), env, messageId);
} else if (await handleKeyboardButton(chatId, userId, text, env)) {
// یکی از دکمه‌های کیبورد ثابت زده شد
} else if (await handleAiFlowInput(chatId, userId, text, env, messageId)) {
// پیام در جریان اتصال مدل شخصی مصرف شد
} else {
await handleText(chatId, userId, text, env);
}
} catch (error) {
console.error('Error:', error);
await sendMessage(chatId, `❌ خطا: ${error.message}`, env);
}
}

// دستورات
async function handleCommand(chatId, userId, text, env, messageId) {
const parts = text.trim().split(/\\s+/);
const command = parts[0].toLowerCase();
const args = parts.slice(1);
const settings = await getSettingsData(env);

switch (command) {
case '/start': {
await sendMessage(chatId, settings.welcome_message || 'به دستیار کدنویسی خوش آمدید! 🤖', env, aiMenuKeyboard(!!(await getUserAIConn(userId, env))));
break;
}

case '/ai': {
if (['off', 'remove', 'حذف'].includes((args[0] || '').toLowerCase())) {
await removeAiConn(chatId, userId, env);
} else {
await sendAiMenu(chatId, userId, env);
}
break;
}

case '/help': {
let help = '📋 راهنما:\\n\\n' +
'/start - شروع مجدد\\n' +
'/help - نمایش این راهنما\\n' +
'/ai - اتصال مدل هوش مصنوعی شخصی (Base URL + API Key + نام مدل)\\n' +
'/lang <زبان> - تنظیم زبان پیش‌فرض\\n' +
'/clear - پاک کردن حافظه گفتگو\\n\\n' +
'🤖 قابلیت‌ها:\\n' +
'• ارسال کد (متنی) → دیباگ خودکار با هوش مصنوعی\\n' +
'• ارسال سوال → پاسخ از هوش مصنوعی (با حافظه گفتگو)\\n' +
'• search: عبارت → جستجوی وب\\n' +
'• 📷 ارسال اسکرین‌شات خطا → خواندن خطا از تصویر و ارائه راه‌حل\\n' +
'• 📄 ارسال فایل کد → تحلیل و دیباگ فایل\\n' +
'• 🗜️ ارسال ZIP مخزن → باز کردن و خواندن کامل کدها و پیدا کردن باگ‌ها\\n' +
'• می‌توانید زیر عکس/فایل توضیح یا سوال خود را بنویسید (Caption)\\n\\n' +
'🧠 هوش مصنوعی شخصی:\\n' +
'اگر به مدل پولی یا رایگان دسترسی داری، با /ai یا دکمه‌های ربات وصلش کن تا همه قابلیت‌ها با مدل خودت کار کنه.\\n\\n' +
'🐙 گیت‌هاب:\\n' +
'/github <توکن> - وصل کردن گیت‌هاب (در گفت‌وگوی خصوصی؛ پیام توکن برای حذف فرستاده می‌شود)\\n' +
'/github - وضعیت اتصال\\n' +
'/github_off - حذف توکن\\n' +
'/workspace - فایل‌های آماده برای پوش\\n' +
'/workspace_clear - خالی کردن فضای کار\\n' +
'بعد از وصل شدن، کافیه طبیعی بگی؛ مثلاً: «این ZIP رو تو یه ریپو خصوصی جدید به اسم my-app پوش کن»';
if (!(await hasAnyAI(userId, env, settings))) {
help += '\\n\\n⚠️ هوش مصنوعی هنوز تنظیم نشده است! می‌توانید با /ai مدل شخصی خودتان را وصل کنید.';
}
await sendMessage(chatId, help, env, aiMenuKeyboard(!!(await getUserAIConn(userId, env))));
break;
}

case '/lang': {
if (args.length === 0) {
await sendMessage(chatId, '⚠️ لطفا زبان را مشخص کنید. مثال: /lang python', env);
} else {
const lang = args[0].toLowerCase();
await env.DB.prepare('UPDATE users SET preferred_language = ? WHERE id = ?').bind(lang, userId).run();
await sendMessage(chatId, `✅ زبان پیش‌فرض شما به «${lang}» تغییر یافت.`, env);
}
break;
}

case '/clear':
case '/new': {
await clearHistory(chatId, env);
await sendMessage(chatId, '🧹 حافظه گفتگو پاک شد.', env);
break;
}

case '/github': {
if (args.length === 0) {
await sendGithubStatus(chatId, userId, env);
} else if (['off', 'logout', 'remove'].includes(args[0].toLowerCase())) {
await env.STATS.delete(ghTokenKey(userId));
await sendMessage(chatId, 'توکن گیت‌هاب پاک شد.', env);
} else {
await saveGithubTokenFromChat(chatId, userId, args[0], env, messageId);
}
break;
}

case '/github_off': {
await env.STATS.delete(ghTokenKey(userId));
await sendMessage(chatId, 'توکن گیت‌هاب پاک شد.', env);
break;
}

case '/workspace': {
const ws = await getWorkspace(chatId, env);
if (!ws.files.length) {
await sendMessage(chatId, 'فضای کار خالیه. یه فایل ZIP یا فایل کد بفرست تا اینجا ذخیره بشه.', env);
} else {
const total = ws.files.reduce((a, f) => a + (f.size || 0), 0);
const list = ws.files.slice(0, 40).map(f => '- ' + f.path).join('\\n');
await sendMessage(chatId, `فضای کار: ${ws.name || 'بدون نام'} — ${ws.files.length} فایل (${formatSizeClient(total)})\\n\\n${list}${ws.files.length > 40 ? `\\n... و ${ws.files.length - 40} فایل دیگر` : ''}`, env);
}
break;
}

case '/workspace_clear': {
await env.STATS.delete(wsKey(chatId));
await sendMessage(chatId, 'فضای کار خالی شد.', env);
break;
}

default: {
// دستور ناشناخته → به‌جای خطا، طبیعی جواب بده
await handleText(chatId, userId, text, env);
}
}
}

// پیام‌های متنی: جستجو، دیباگ کد با AI، یا چت با AI
async function handleText(chatId, userId, text, env) {
if (!text) return;
const settings = await getSettingsData(env);

// ۱) جستجوی وب: "search: عبارت" یا "جستجو: عبارت"
const searchMatch = text.match(/^\\s*(search|جستجو)\\s*:\\s*(.+)$/i);
if (searchMatch) {
if (!settings.search_enabled) {
await sendMessage(chatId, '⚠️ قابلیت جستجو در حال حاضر غیرفعال است.', env);
return;
}
const query = searchMatch[2].trim();
await sendChatAction(chatId, 'typing', env);
const result = await webSearch(query);
await incrementStat('total_search', env);
await sendLongMessage(chatId, `🌐 نتیجه جستجو برای «${query}»:\\n\\n${result}`, env);
return;
}

// ۲) محدودیت طول
const maxLen = settings.max_code_length || 8000;
if (text.length > maxLen) {
await sendMessage(chatId, `⚠️ متن ارسالی بیش از حد مجاز (${maxLen} کاراکتر) است. برای کد بلند، آن را به‌صورت فایل بفرستید.`, env);
return;
}

await sendChatAction(chatId, 'typing', env);

// ۳) ارسال به هوش مصنوعی — حالت ایجنت (گفتگو + ابزارها) همراه با حافظه گفتگو
if (await hasAnyAI(userId, env, settings)) {
const isCode = isLikelyCode(text);
if (isCode) await incrementStat('total_code', env);
try {
await runAgent(chatId, userId, text, env, settings, { isCode });
} catch (e) {
await sendLongMessage(chatId, 'یه مشکلی با سرویس هوش مصنوعی پیش اومد: ' + e.message, env);
}
return;
}

// ۴) بدون AI → تحلیل محلی ساده
const report = analyzeCode(text, settings.default_language);
await incrementStat('total_code', env);
await sendLongMessage(chatId, report + '\\n\\n💡 برای دیباگ واقعی، کلید API را در پنل ادمین تنظیم کنید یا با /ai مدل شخصی خودتان را وصل کنید.', env);
}

// تشخیص دقیق‌تر: کد یا لاگ خطا؟ (سوال‌های معمولی وارد پرامپت دیباگ نمی‌شوند)
function isLikelyCode(text) {
if (text.includes('```')) return true;
const lineCount = text.split('\\n').length;
if (lineCount >= 3 && /Traceback \\(most recent call last\\)\\|^\\s*at\\s+\\S+.*:\\d+:\\d+|\\b\\w*(Error|Exception)\\b\\s*:/m.test(text)) return true;
return lineCount >= 3 && detectLanguage(text) !== null;
}

// تشخیص زبان برنامه‌نویسی از الگوهای کد... [TRUNCATED CONTENT]