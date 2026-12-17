// worker.js - دستیار کدنویسی تلگرام + پنل ادمین (نسخه 5)
// امکانات: دیباگ کد با AI، حافظه گفتگو (D1)، جستجوی وب، خواندن اسکرین‌شات خطا،
//          خواندن فایل، تحلیل کامل مخزن (ZIP)، اتصال هر نوع مدل هوش مصنوعی با کلید خودت (/ai)
//          نسخه 5: اجرای کد (/run و ابزار run_code)، دکمه‌های سریع زیر جواب‌ها، حالت پروژه (/project)،
//          پوش و Pull Request با یک دستور (/push، /pr)
//
// Bindings لازم: DB (D1) ، STATS (KV) ، FILES (KV)
// Secrets/Vars: TELEGRAM_BOT_TOKEN ، (اختیاری) WEBHOOK_SECRET ، ADMIN_SECRET ، OWNER_ID
// هیچ کلید یا سرویس پیش‌فرضی در کد نیست؛ اتصال هوش مصنوعی را خودت با /ai (یا پنل ادمین) تنظیم می‌کنی.

// =============== سرویس‌های هوش مصنوعی پشتیبانی‌شده ===============
// هر سرویسی که API سازگار با OpenAI دارد، یا Anthropic و Gemini رسمی، از همین‌جا وصل می‌شود.
const AI_PROVIDERS = {
openai: { name: 'OpenAI', type: 'openai', base_url: 'https://api.openai.com/v1', needs_key: true, models: 'gpt-4o-mini، gpt-4o، o4-mini' },
anthropic: { name: 'Anthropic (Claude)', type: 'anthropic', base_url: 'https://api.anthropic.com/v1', needs_key: true, models: 'claude-sonnet-4-20250514، claude-3-5-haiku-20241022' },
gemini: { name: 'Google Gemini', type: 'gemini', base_url: 'https://generativelanguage.googleapis.com/v1beta', needs_key: true, models: 'gemini-2.5-flash، gemini-2.5-pro' },
openrouter: { name: 'OpenRouter', type: 'openai', base_url: 'https://openrouter.ai/api/v1', needs_key: true, models: 'openai/gpt-4o-mini، anthropic/claude-sonnet-4، deepseek/deepseek-chat' },
groq: { name: 'Groq', type: 'openai', base_url: 'https://api.groq.com/openai/v1', needs_key: true, models: 'llama-3.3-70b-versatile، llama-3.1-8b-instant' },
github: { name: 'GitHub Models', type: 'openai', base_url: 'https://models.github.ai/inference', needs_key: true, models: 'openai/gpt-4o-mini، openai/gpt-4.1' },
cloudflare: { name: 'Cloudflare Workers AI', type: 'openai', base_url: '', needs_key: true, needs_account: true, models: '@cf/meta/llama-3.3-70b-instruct-fp8-fast، @cf/openai/gpt-oss-120b' },
deepseek: { name: 'DeepSeek', type: 'openai', base_url: 'https://api.deepseek.com/v1', needs_key: true, models: 'deepseek-chat، deepseek-reasoner' },
mistral: { name: 'Mistral', type: 'openai', base_url: 'https://api.mistral.ai/v1', needs_key: true, models: 'mistral-large-latest، mistral-small-latest' },
xai: { name: 'xAI (Grok)', type: 'openai', base_url: 'https://api.x.ai/v1', needs_key: true, models: 'grok-3-mini، grok-4' },
ollama: { name: 'Ollama (محلی/سرور خودت)', type: 'openai', base_url: 'http://localhost:11434/v1', needs_key: false, models: 'llama3.2، qwen2.5-coder' },
custom: { name: 'سفارشی (هر سرویس سازگار با OpenAI)', type: 'openai', base_url: '', needs_key: false, models: 'نام مدل را از سرویس خودت بردار' }
};
const AI_PROVIDER_ORDER = ['openai', 'anthropic', 'gemini', 'openrouter', 'groq', 'github', 'cloudflare', 'deepseek', 'mistral', 'xai', 'ollama', 'custom'];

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
const AGENT_PROMPT = `تو یک دستیار هوشمند و رفیق کاربر هستی که برنامه‌نویسی را خیلی خوب بلدی و می‌توانی با ابزارهایی که داری کار واقعی انجام بدهی (ساخت مخزن گیت‌هاب، کامیت و پوش، خواندن و ویرایش فایل‌ها، ساخت برنچ و Pull Request، اجرای کد، مدیریت پروژه‌ها، جستجوی وب).

روش کار تو (خیلی مهم):
1. اول دقیق بفهم کاربر چه می‌خواهد. اگر چیز مهمی مبهم است (مثلاً اسم مخزن، عمومی/خصوصی، کدام برنچ) و نمی‌شود از گفتگو فهمید، یک سوال کوتاه بپرس. در غیر این صورت سوال نپرس و کار را انجام بده.
2. قبل از تغییر، وضعیت فعلی را بررسی کن (مثلاً ببین مخزن وجود دارد یا نه، چه فایل‌هایی دارد، برنچ پیش‌فرض چیست).
3. کار را با ابزارها واقعاً انجام بده. هرگز نگو «انجام شد» مگر ابزار واقعاً موفق شده باشد. نتیجه، لینک یا شناسه را از خروجی ابزار بردار، از خودت نساز.
4. بعد از انجام، نتیجه را بررسی کن (مثلاً لیست فایل‌های مخزن را بعد از پوش ببین).
5. اگر خطا خورد، علت را از پیام خطا بفهم و راه دیگری امتحان کن؛ یک کار شکست‌خورده را عیناً تکرار نکن. اگر واقعاً گیر کردی، صادقانه بگو مشکل چیست و کاربر چه کاری باید بکند.
6. اگر کد نوشتی و می‌خواهی مطمئن شوی درست کار می‌کند، با ابزار run_code اجرا و تستش کن و خروجی واقعی را بگو.
7. در پایان خیلی کوتاه بگو چه کار کردی و نتیجه چه شد (با لینک).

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
// هیچ سرویس، مدل یا کلید پیش‌فرضی وجود ندارد؛ همه خالی هستند تا خودت وصل کنی.
const DEFAULT_SETTINGS = {
max_code_length: 8000,
default_language: 'python',
welcome_message: 'سلام! من دستیار کدنویسی‌ات هستم. هر سوالی داری راحت بپرس، کد یا اسکرین‌شات خطا بفرست، یا اگه توکن گیت‌هاب بدی، پروژه‌ات رو برات پوش می‌کنم. برای وصل کردن مدل هوش مصنوعی /ai رو بزن. /help هم راهنماست.',
search_enabled: true,
memory_messages: MEMORY_DEFAULT_MESSAGES,
ai_provider: '',
ai_api_key: '',
ai_base_url: '',
ai_model: '',
ai_vision_model: ''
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

// ============ احراز هویت پنل (ادمین = خودت) ============
// اگر ADMIN_SECRET تنظیم شده باشد با آن وارد می‌شوی، وگرنه کلید ورود همان آیدی تلگرام خودت (OWNER_ID) است.
const isAdminPath = url.pathname.startsWith('/admin') || url.pathname.startsWith('/api');
if (isAdminPath) {
const cookieToken = (request.headers.get('Cookie') || '').match(/admin_token=([^;]+)/)?.[1] || '';
const urlToken = url.searchParams.get('key') || '';
const headerToken = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
const token = cookieToken || urlToken || headerToken;
let valid = false;
if (env.ADMIN_SECRET) {
valid = token === env.ADMIN_SECRET;
} else {
const ownerId = await getOwnerId(env);
valid = ownerId ? token === String(ownerId) : true;
}
if (!valid) {
return new Response('🔒 دسترسی غیرمجاز. آدرس را با ?key= باز کن (کلید ادمین یا آیدی تلگرام خودت).', { status: 401 });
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
<p class="hint">هیچ کلید، سرویس یا مدل پیش‌فرضی در کد نیست. اینجا می‌تونی یک اتصال کلی برای ربات بذاری؛ یا از خود تلگرام با دستور <code>/ai</code> هر سرویسی را با کلید خودت وصل کنی.</p>
<p class="hint">سرویس‌های آماده در ربات: OpenAI، Anthropic (Claude)، Google Gemini، OpenRouter، Groq، GitHub Models، Cloudflare Workers AI، DeepSeek، Mistral، xAI (Grok)، Ollama و هر سرویس دلخواه سازگار با OpenAI.</p>
<form onsubmit="saveAISettings(event)">
<label>سرویس:</label>
<select id="aiProvider">
<option value="" ${!settings.ai_provider ? 'selected' : ''}>— سفارشی / انتخاب نشده —</option>
${AI_PROVIDER_ORDER.map(k => `<option value="${k}" ${settings.ai_provider === k ? 'selected' : ''}>${escapeHtml(AI_PROVIDERS[k].name)}</option>`).join('')}
</select>

<label>Base URL:</label>
<input type="text" id="aiBaseUrl" value="${escapeHtml(settings.ai_base_url || '')}" placeholder="https://api.openai.com/v1">

<label>API Key:</label>
<input type="text" id="aiApiKey" placeholder="کلید خود را وارد کنید (برای حفظ کلید قبلی خالی بگذارید)" value="${escapeHtml(maskApiKey(settings.ai_api_key))}">

<label>نام مدل (متن و کد):</label>
<input type="text" id="aiModel" value="${escapeHtml(settings.ai_model || '')}" placeholder="gpt-4o-mini">

<label>نام مدل (بینایی — برای تحلیل عکس):</label>
<input type="text" id="aiVisionModel" value="${escapeHtml(settings.ai_vision_model || '')}" placeholder="خالی = همان مدل بالا">
<p class="hint">اگر مدل بینایی جداگانه نمی‌خواهی، خالی بگذار تا از همان مدل اصلی استفاده شود.</p>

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
table.innerHTML = data.files.map(file => \`
<tr>
<td>\${file.name}</td>
<td>\${file.type || 'file'}</td>
<td>\${formatSize(file.size)}</td>
<td>\${file.date}</td>
<td><button class="btn btn-danger" onclick="deleteFile('\${file.key}')">🗑️</button></td>
</tr>
\`).join('');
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
ai_provider: document.getElementById('aiProvider').value,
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


// =============== اتصال هوش مصنوعی (BYO) — هر سرویس، هر کلید، هر مدل ===============
// هیچ کلید یا سرویس پیش‌فرضی وجود ندارد. با /ai سرویس را انتخاب می‌کنی،
// کلید خودت را وارد می‌کنی (پیامش از چت پاک می‌شود) و نام مدل را می‌دهی.
// پشتیبانی: OpenAI-compatible (OpenAI، OpenRouter، Groq، GitHub Models، Cloudflare،
// DeepSeek، Mistral، xAI، Ollama، هر سرویس دلخواه) + Anthropic و Gemini رسمی.

function aiConnKey(userId) { return `ai_conn:${userId}`; }
function aiFlowKey(userId) { return `ai_flow:${userId}`; }

// ---------- ادمین / صاحب ربات ----------
// فقط خودت از ربات استفاده می‌کنی: اولین کسی که به ربات پیام بدهد خودکار صاحب و ادمین می‌شود،
// یا می‌توانی در کلادفلر متغیر OWNER_ID (آیدی تلگرام خودت) را بگذاری تا از قبل مشخص باشد.
async function getOwnerId(env) {
if (env.OWNER_ID) return String(env.OWNER_ID).trim();
try { return await env.STATS.get('owner_id'); } catch (e) { return null; }
}

async function claimOwnerIfNeeded(userId, env) {
if (env.OWNER_ID) return String(env.OWNER_ID).trim();
let owner = null;
try { owner = await env.STATS.get('owner_id'); } catch (e) {}
if (!owner) {
owner = String(userId);
try { await env.STATS.put('owner_id', owner); } catch (e) {}
}
return owner;
}

async function getUserAIConn(userId, env) {
if (!userId) return null;
try {
const raw = await env.STATS.get(aiConnKey(userId));
if (!raw) return null;
const conn = JSON.parse(raw);
return (conn && conn.base_url && conn.model) ? conn : null;
} catch (e) { return null; }
}

// آیا اصلاً هوش مصنوعی در دسترس است؟ (اتصال شخصی کاربر → تنظیمات پنل ادمین)
async function hasAnyAI(userId, env, settings) {
if (settings?.ai_api_key && settings?.ai_model && settings?.ai_base_url) return true;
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

function providerLabel(key) {
const p = AI_PROVIDERS[key];
return p ? p.name : 'سرویس سازگار با OpenAI';
}

// پیدا کردن سرویس از متن/دکمه‌ای که کاربر فرستاده
function providerFromInput(text) {
const t = (text || '').trim().toLowerCase();
if (AI_PROVIDERS[t]) return t;
for (const k of AI_PROVIDER_ORDER) {
if (AI_PROVIDERS[k].name.toLowerCase() === t) return k;
}
for (const k of AI_PROVIDER_ORDER) {
const n = AI_PROVIDERS[k].name.toLowerCase();
if (t && (t.includes(n) || n.includes(t))) return k;
}
return null;
}

function providerKeyboard() {
const rows = [];
for (let i = 0; i < AI_PROVIDER_ORDER.length; i += 2) {
rows.push(AI_PROVIDER_ORDER.slice(i, i + 2).map(k => ({ text: AI_PROVIDERS[k].name })));
}
rows.push([{ text: BTN.cancel }]);
return {
keyboard: rows,
resize_keyboard: true,
is_persistent: true,
input_field_placeholder: 'سرویس هوش مصنوعی‌ات را انتخاب کن...'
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
`سرویس: <b>${escapeHtml(providerLabel(conn.provider))}</b>\n` +
`مدل: <code>${escapeHtml(conn.model)}</code>\n` +
`Base URL: <code>${escapeHtml(conn.base_url)}</code>\n` +
`API Key: <code>${escapeHtml(maskApiKey(conn.api_key))}</code>\n\n` +
'همه قابلیت‌های ربات (چت، دیباگ، تحلیل عکس، فایل، ZIP و ایجنت گیت‌هاب) با همین مدل کار می‌کنند.';
} else {
text = '🤖 <b>هوش مصنوعی شخصی</b>\n\n' +
'وضعیت: ⚪️ متصل نیست\n\n' +
'هیچ سرویس یا کلید پیش‌فرضی وجود ندارد. با دکمه «' + BTN.connect + '» هر سرویس و مدلی که کلیدش را داری وصل کن.\n\n' +
'سرویس‌های آماده: OpenAI، Anthropic (Claude)، Google Gemini، OpenRouter، Groq، GitHub Models، Cloudflare Workers AI، DeepSeek، Mistral، xAI (Grok)، Ollama و هر سرویس دلخواه سازگار با OpenAI.';
}
await sendMessage(chatId, text, env, mainKeyboard(!!conn), 'HTML');
}

async function startAiConnectFlow(chatId, userId, env) {
await env.STATS.put(aiFlowKey(userId), JSON.stringify({ step: 'provider', data: {} }), { expirationTtl: 600 });
let text = '🔗 <b>قدم ۱ — انتخاب سرویس</b>\n\n';
text += 'هر سرویسی که کلیدش را داری از دکمه‌های پایین انتخاب کن:\n\n';
text += AI_PROVIDER_ORDER.map(k => `• <b>${escapeHtml(AI_PROVIDERS[k].name)}</b>`).join('\n');
text += '\n\nهر سرویس دیگری هم که API سازگار با OpenAI دارد، با گزینه «سفارشی» وصل می‌شود.';
await sendMessage(chatId, text, env, providerKeyboard(), 'HTML');
}

async function removeAiConn(chatId, userId, env) {
await env.STATS.delete(aiConnKey(userId));
await env.STATS.delete(aiFlowKey(userId));
await sendMessage(chatId, '🗑 اتصال هوش مصنوعی حذف شد.\nبرای استفاده دوباره با /ai یا دکمه «' + BTN.connect + '» وصل کن.', env, mainKeyboard(false));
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

async function askForApiKey(chatId, providerKey, env) {
const p = AI_PROVIDERS[providerKey] || AI_PROVIDERS.custom;
let text = '🔑 <b>قدم بعدی — API Key</b>\n\n';
if (p.needs_key) {
text += 'کلید API را بفرست. پیامش بلافاصله از چت پاک می‌شود و فقط برای خودت ذخیره می‌شود.\n\n';
if (providerKey === 'cloudflare') {
text += 'توکن کلادفلر را از dash.cloudflare.com/profile/api-tokens با دسترسی <b>Workers AI</b> بساز.';
} else if (providerKey === 'github') {
text += 'توکن گیت‌هاب را از github.com/settings/tokens بساز (برای GitHub Models دسترسی models:read کافی است).';
} else {
text += 'کلید را از پنل همان سرویس بردار.';
}
} else {
text += 'اگر کلید داری بفرست؛ اگر نه «-» را بفرست تا بدون کلید ادامه دهیم.';
}
await sendMessage(chatId, text, env, cancelKeyboard(), 'HTML');
}

function modelPromptText(providerKey) {
const p = AI_PROVIDERS[providerKey] || AI_PROVIDERS.custom;
return '🧠 <b>قدم آخر — نام مدل</b>\n\n' +
`مثلاً: <code>${escapeHtml(p.models)}</code>\n\n` +
'نام دقیق مدل را که می‌خواهی استفاده کنی بفرست.';
}

async function askForModel(chatId, providerKey, env) {
await sendMessage(chatId, modelPromptText(providerKey), env, cancelKeyboard(), 'HTML');
}

// تست اتصال با مشخصات شخصی کاربر (مستقیم، بدون ذخیره)
async function testUserAIConn(conn, env) {
const reply = await callAI(
[{ role: 'user', content: 'Reply with exactly: OK' }],
env,
{ conn, max_tokens: 16 }
);
return String(reply).trim().substring(0, 60);
}

// دکمه‌های شیشه‌ای پیام‌های قدیمی (callback) — برای سازگاری نگه داشته شده
async function handleCallbackQuery(cb, env) {
try { await answerCallbackQuery(cb.id, env); } catch (e) {}
const chatId = cb.message?.chat?.id;
const userId = cb.from?.id;
const data = cb.data || '';
if (!chatId || !userId) return;
try {
if (data.startsWith('qa|')) {
const [, ansId, act] = data.split('|');
await handleQuickAction(chatId, userId, ansId, act, env);
} else if (data === 'ai:connect') await startAiConnectFlow(chatId, userId, env);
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

// ورودی‌های جریان اتصال مدل (wizard). اگر پیام مربوط به جریان بود true برمی‌گردد.
async function handleAiFlowInput(chatId, userId, text, env, messageId) {
const raw = await env.STATS.get(aiFlowKey(userId));
if (!raw) return false;
let flow;
try { flow = JSON.parse(raw); } catch (e) { await env.STATS.delete(aiFlowKey(userId)); return false; }

const t = (text || '').trim();
if (!t) return false;
if (t.toLowerCase() === '/cancel' || t === 'لغو' || t === BTN.cancel) {
await env.STATS.delete(aiFlowKey(userId));
const conn = await getUserAIConn(userId, env);
await sendMessage(chatId, '❌ لغو شد.', env, mainKeyboard(!!conn));
return true;
}

const saveFlow = async (step, data) => {
flow = { step, data };
await env.STATS.put(aiFlowKey(userId), JSON.stringify(flow), { expirationTtl: 600 });
};

if (flow.step === 'provider') {
const key = providerFromInput(t);
if (!key) {
await sendMessage(chatId, '⚠️ از دکمه‌های پایین یکی از سرویس‌ها را انتخاب کن.', env, providerKeyboard());
return true;
}
const p = AI_PROVIDERS[key];
if (p.needs_account) {
await saveFlow('account', { provider: key });
await sendMessage(chatId,
`☁️ <b>${escapeHtml(p.name)}</b>\n\n` +
'<b>قدم ۲ — Account ID</b>\n\n' +
'آیدی حساب کلادفلر را بفرست (از داشبورد کلادفلر → Workers &amp; Pages → Account details، یا انتهای آدرس داشبورد بعد از /accounts/).',
env, cancelKeyboard(), 'HTML');
return true;
}
if (!p.base_url) {
await saveFlow('base_url', { provider: key });
await sendMessage(chatId,
`🔗 <b>${escapeHtml(p.name)}</b>\n\n` +
'<b>قدم ۲ — Base URL</b>\n\n' +
'آدرس سرویس را بفرست.\n' +
'مثال: <code>https://api.example.com/v1</code>',
env, cancelKeyboard(), 'HTML');
return true;
}
await saveFlow('api_key', { provider: key, base_url: p.base_url });
await askForApiKey(chatId, key, env);
return true;
}

if (flow.step === 'account') {
if (!/^[A-Za-z0-9_-]{8,}$/.test(t)) {
await sendMessage(chatId, '⚠️ Account ID نامعتبر است (حداقل ۸ کاراکتر، بدون فاصله). دوباره بفرست.', env, cancelKeyboard());
return true;
}
const base_url = `https://api.cloudflare.com/client/v4/accounts/${t}/ai/v1`;
await saveFlow('api_key', { provider: 'cloudflare', base_url, account_id: t });
await askForApiKey(chatId, 'cloudflare', env);
return true;
}

if (flow.step === 'base_url') {
let url = t.replace(/\/+$/, '');
if (!/^https?:\/\/[^\s]+$/i.test(url)) {
await sendMessage(chatId, '⚠️ آدرس باید با http:// یا https:// شروع شود. دوباره بفرست.', env, cancelKeyboard());
return true;
}
url = url.replace(/\/chat\/completions$/i, '').replace(/\/+$/, '');
const providerKey = flow.data.provider || 'custom';
await saveFlow('api_key', { ...flow.data, base_url: url });
await askForApiKey(chatId, providerKey, env);
return true;
}

if (flow.step === 'api_key') {
const providerKey = flow.data.provider || 'custom';
const p = AI_PROVIDERS[providerKey] || AI_PROVIDERS.custom;
const optional = !p.needs_key;
const skip = t === '-' || t.toLowerCase() === 'skip' || t === 'بدون کلید' || t === 'ندارم';
if (optional && skip) {
await deleteTelegramMessage(chatId, messageId, env);
await saveFlow('model', { ...flow.data, api_key: '' });
await askForModel(chatId, providerKey, env);
return true;
}
if (t.length < 8 || /\s/.test(t)) {
await sendMessage(chatId, optional
? '⚠️ کلید معتبر به نظر نمی‌رسد (بدون فاصله و حداقل ۸ کاراکتر). اگر کلید نداری «-» را بفرست.'
: '⚠️ این کلید معتبر به نظر نمی‌رسد (بدون فاصله و حداقل ۸ کاراکتر). دوباره بفرست.', env, cancelKeyboard());
return true;
}
const deleted = await deleteTelegramMessage(chatId, messageId, env);
await saveFlow('model', { ...flow.data, api_key: t });
let msg = '✅ API Key ثبت شد' + (deleted ? ' و پیامش از چت پاک شد.' : '. (نتوانستم پیامش را پاک کنم؛ خودت پاکش کن)');
msg += '\n\n' + modelPromptText(providerKey);
await sendMessage(chatId, msg, env, cancelKeyboard(), 'HTML');
return true;
}

if (flow.step === 'model') {
if (t.includes('\n') || t.length > 120) {
await sendMessage(chatId, '⚠️ فقط نام مدل را بفرست (یک خط، حداکثر ۱۲۰ کاراکتر).', env, cancelKeyboard());
return true;
}
const providerKey = flow.data.provider || 'custom';
const p = AI_PROVIDERS[providerKey] || AI_PROVIDERS.custom;
const conn = {
provider: providerKey,
base_url: flow.data.base_url,
api_key: flow.data.api_key || '',
model: t,
...(flow.data.account_id ? { account_id: flow.data.account_id } : {})
};
await sendChatAction(chatId, 'typing', env);
try {
await testUserAIConn(conn, env);
await env.STATS.put(aiConnKey(userId), JSON.stringify(conn));
await env.STATS.delete(aiFlowKey(userId));
await sendMessage(chatId,
`🎉 <b>متصل شدی</b>\n\n` +
`سرویس: <b>${escapeHtml(p.name)}</b>\n` +
`مدل: <code>${escapeHtml(conn.model)}</code>\n\n` +
'از این به بعد همه قابلیت‌های ربات (چت، دیباگ، عکس، فایل، ZIP و ایجنت گیت‌هاب) با همین مدل کار می‌کنند.\n\n' +
'💡 اگر مدلت بینایی (vision) داشته باشد، تحلیل عکس هم کار می‌کند.', env, mainKeyboard(true), 'HTML');
} catch (e) {
// جریان در همین قدم می‌ماند تا کاربر نام مدل دیگری بفرستد
await sendMessage(chatId,
`❌ تست اتصال ناموفق بود:\n${e.message}\n\n` +
'یک نام مدل دیگر بفرست، یا اگر سرویس/کلید مشکل دارد «' + BTN.cancel + '» را بزن و از اول شروع کن.', env, cancelKeyboard());
}
return true;
}

return false;
}

// =============== موتور هوش مصنوعی (OpenAI-compatible + Anthropic + Gemini) ===============

function normalizeBaseUrl(url) {
let u = String(url || '').trim().replace(/\/+$/, '');
u = u.replace(/\/chat\/completions$/i, '').replace(/\/+$/, '');
return u;
}

function makeAIError(data, status) {
const rawMsg = data?.error?.message || data?.message || (typeof data?.error === 'string' ? data.error : '');
const err = new Error(rawMsg || `خطای سرویس هوش مصنوعی (کد ${status})`);
err.status = status;
return err;
}

// ساخت اتصال مؤثر: اول اتصال شخصی کاربر، بعد اتصال کلی پنل ادمین. هیچ پیش‌فرضی نیست.
async function resolveConn(env, settings, options) {
if (options.conn) {
const c = options.conn;
const pdef = AI_PROVIDERS[c.provider] || AI_PROVIDERS.custom;
return { provider: c.provider || 'custom', type: pdef.type || 'openai', base_url: normalizeBaseUrl(c.base_url), api_key: c.api_key || '', model: c.model };
}
const userConn = options.userId ? await getUserAIConn(options.userId, env) : null;
if (userConn) {
const pdef = AI_PROVIDERS[userConn.provider] || AI_PROVIDERS.custom;
return { provider: userConn.provider || 'custom', type: pdef.type || 'openai', base_url: normalizeBaseUrl(userConn.base_url), api_key: userConn.api_key || '', model: userConn.model };
}
if (settings?.ai_api_key && settings?.ai_model && settings?.ai_base_url) {
const pdef = AI_PROVIDERS[settings.ai_provider] || AI_PROVIDERS.custom;
return { provider: settings.ai_provider || 'custom', type: pdef.type || 'openai', base_url: normalizeBaseUrl(settings.ai_base_url), api_key: settings.ai_api_key, model: options.model || settings.ai_model };
}
return null;
}

async function callAI(messages, env, options = {}) {
const settings = await getSettingsData(env);
const conn = await resolveConn(env, settings, options);
if (!conn) {
throw new Error('هیچ اتصال هوش مصنوعی تنظیم نشده. با /ai یک مدل وصل کن (سرویس، کلید خودت و نام مدل).');
}
if (!conn.base_url) throw new Error('Base URL تنظیم نشده.');
if (!conn.model) throw new Error('نام مدل تنظیم نشده.');
const pdef = AI_PROVIDERS[conn.provider] || AI_PROVIDERS.custom;
if (pdef.needs_key && !conn.api_key) throw new Error('برای این سرویس کلید API لازم است.');

if (conn.type === 'anthropic') return await callAnthropic(conn, messages, options);
if (conn.type === 'gemini') return await callGemini(conn, messages, options);
return await callOpenAICompatible(conn, messages, options);
}

// ---------- OpenAI-compatible (OpenAI، OpenRouter، Groq، GitHub Models، Cloudflare، DeepSeek، Mistral، xAI، Ollama، سفارشی) ----------
async function callOpenAICompatible(conn, messages, options = {}) {
const headers = { 'Content-Type': 'application/json' };
if (conn.api_key) headers['Authorization'] = `Bearer ${conn.api_key}`;
const body = {
model: conn.model,
messages: messages,
temperature: options.temperature ?? 0.5,
max_tokens: options.max_tokens || 3000,
...(options.tools ? { tools: options.tools, tool_choice: 'auto' } : {})
};
const doFetch = async (b) => {
const res = await fetch(`${conn.base_url}/chat/completions`, {
method: 'POST',
headers,
body: JSON.stringify(b)
});
const data = await res.json().catch(() => ({}));
return { res, data };
};
let { res, data } = await doFetch(body);

// بعضی مدل‌های استدلالی (o1/o3/gpt-5) پارامترهای temperature/max_tokens را قبول نمی‌کنند
if (!res.ok && res.status === 400) {
const em = String(data?.error?.message || data?.message || '').toLowerCase();
if (/temperature|max_tokens|max_completion|unsupported parameter|unknown parameter/.test(em)) {
const retryBody = { ...body };
delete retryBody.temperature;
if (retryBody.max_tokens) { retryBody.max_completion_tokens = retryBody.max_tokens; delete retryBody.max_tokens; }
({ res, data } = await doFetch(retryBody));
}
}

if (!res.ok) throw makeAIError(data, res.status);

const message = data.choices?.[0]?.message;
if (options.raw) {
if (!message) throw new Error('پاسخی از هوش مصنوعی دریافت نشد');
return { role: 'assistant', content: message.content ?? '', tool_calls: message.tool_calls };
}
const content = message?.content;
if (!content) throw new Error('پاسخی از هوش مصنوعی دریافت نشد');
return content;
}

// ---------- Anthropic (Claude) رسمی ----------
function parseDataUrl(url) {
const m = /^data:([^;]+);base64,(.+)$/s.exec(url || '');
return m ? { mime: m[1], data: m[2] } : null;
}

function toAnthropicMessages(messages) {
let system = '';
const out = [];
const push = (role, blocks) => {
const last = out[out.length - 1];
if (last && last.role === role) {
if (typeof last.content === 'string') last.content = [{ type: 'text', text: last.content }];
last.content = last.content.concat(blocks);
} else {
out.push({ role, content: blocks });
}
};
for (const m of messages) {
if (m.role === 'system') {
system += (system ? '\n\n' : '') + (typeof m.content === 'string' ? m.content : '');
continue;
}
if (m.role === 'user') {
if (typeof m.content === 'string') {
push('user', [{ type: 'text', text: m.content || ' ' }]);
} else {
const blocks = [];
for (const part of (m.content || [])) {
if (part.type === 'text') blocks.push({ type: 'text', text: part.text || '' });
else if (part.type === 'image_url') {
const img = parseDataUrl(part.image_url?.url);
if (img) blocks.push({ type: 'image', source: { type: 'base64', media_type: img.mime, data: img.data } });
}
}
if (!blocks.length) blocks.push({ type: 'text', text: ' ' });
push('user', blocks);
}
} else if (m.role === 'assistant') {
const blocks = [];
if (m.content) blocks.push({ type: 'text', text: m.content });
for (const tc of (m.tool_calls || [])) {
let input = {};
try { input = JSON.parse(tc.function?.arguments || '{}'); } catch (e) {}
blocks.push({ type: 'tool_use', id: tc.id, name: tc.function?.name, input });
}
if (blocks.length) push('assistant', blocks);
} else if (m.role === 'tool') {
push('user', [{ type: 'tool_result', tool_use_id: m.tool_call_id, content: String(m.content ?? '') }]);
}
}
return { system, messages: out };
}

async function callAnthropic(conn, messages, options = {}) {
const { system, messages: am } = toAnthropicMessages(messages);
const body = {
model: conn.model,
max_tokens: options.max_tokens || 3000,
temperature: options.temperature ?? 0.5,
messages: am
};
if (system) body.system = system;
if (options.tools) {
body.tools = options.tools.map(t => ({
name: t.function.name,
description: t.function.description,
input_schema: t.function.parameters || { type: 'object', properties: {} }
}));
}
const res = await fetch(`${conn.base_url}/messages`, {
method: 'POST',
headers: {
'Content-Type': 'application/json',
'x-api-key': conn.api_key,
'anthropic-version': '2023-06-01'
},
body: JSON.stringify(body)
});
const data = await res.json().catch(() => ({}));
if (!res.ok) throw makeAIError(data, res.status);
const blocks = Array.isArray(data.content) ? data.content : [];
let content = '';
const tool_calls = [];
for (const b of blocks) {
if (b.type === 'text') content += b.text || '';
else if (b.type === 'tool_use') {
tool_calls.push({ id: b.id, type: 'function', function: { name: b.name, arguments: JSON.stringify(b.input || {}) } });
}
}
const message = { role: 'assistant', content, tool_calls: tool_calls.length ? tool_calls : undefined };
if (options.raw) {
if (!content && !tool_calls.length) throw new Error('پاسخی از هوش مصنوعی دریافت نشد');
return message;
}
if (!content) throw new Error('پاسخی از هوش مصنوعی دریافت نشد');
return content;
}

// ---------- Google Gemini رسمی ----------
function toGeminiContents(messages) {
let systemText = '';
const contents = [];
const callNames = {};
const push = (role, parts) => {
const last = contents[contents.length - 1];
if (last && last.role === role) last.parts = last.parts.concat(parts);
else contents.push({ role, parts });
};
for (const m of messages) {
if (m.role === 'system') {
systemText += (systemText ? '\n\n' : '') + (typeof m.content === 'string' ? m.content : '');
continue;
}
if (m.role === 'user') {
const parts = [];
if (typeof m.content === 'string') {
parts.push({ text: m.content || ' ' });
} else {
for (const p of (m.content || [])) {
if (p.type === 'text') parts.push({ text: p.text || '' });
else if (p.type === 'image_url') {
const img = parseDataUrl(p.image_url?.url);
if (img) parts.push({ inline_data: { mime_type: img.mime, data: img.data } });
}
}
}
if (!parts.length) parts.push({ text: ' ' });
push('user', parts);
} else if (m.role === 'assistant') {
const parts = [];
if (m.content) parts.push({ text: m.content });
for (const tc of (m.tool_calls || [])) {
let args = {};
try { args = JSON.parse(tc.function?.arguments || '{}'); } catch (e) {}
callNames[tc.id] = tc.function?.name;
parts.push({ functionCall: { name: tc.function?.name, args } });
}
if (parts.length) push('model', parts);
} else if (m.role === 'tool') {
let responseObj;
try {
responseObj = JSON.parse(String(m.content ?? ''));
if (typeof responseObj !== 'object' || responseObj === null || Array.isArray(responseObj)) responseObj = { result: responseObj };
} catch (e) { responseObj = { result: String(m.content ?? '') }; }
push('user', [{ functionResponse: { name: callNames[m.tool_call_id] || 'tool', response: responseObj } }]);
}
}
return { systemText, contents };
}

async function callGemini(conn, messages, options = {}) {
const { systemText, contents } = toGeminiContents(messages);
const body = {
contents,
generationConfig: {
temperature: options.temperature ?? 0.5,
maxOutputTokens: options.max_tokens || 3000
}
};
if (systemText) body.systemInstruction = { parts: [{ text: systemText }] };
if (options.tools) {
body.tools = [{
functionDeclarations: options.tools.map(t => ({
name: t.function.name,
description: t.function.description,
parameters: t.function.parameters || { type: 'object', properties: {} }
}))
}];
}
const url = `${conn.base_url}/models/${encodeURIComponent(conn.model)}:generateContent`;
const res = await fetch(url, {
method: 'POST',
headers: { 'Content-Type': 'application/json', 'x-goog-api-key': conn.api_key },
body: JSON.stringify(body)
});
const data = await res.json().catch(() => ({}));
if (!res.ok) throw makeAIError(data, res.status);
const candidate = data.candidates?.[0];
const parts = candidate?.content?.parts || [];
let content = '';
const tool_calls = [];
for (const part of parts) {
if (part.text) content += part.text;
if (part.functionCall) {
tool_calls.push({
id: `call_${tool_calls.length}_${Date.now()}`,
type: 'function',
function: { name: part.functionCall.name, arguments: JSON.stringify(part.functionCall.args || {}) }
});
}
}
if (!content && !tool_calls.length) {
const blocked = data.promptFeedback?.blockReason || candidate?.finishReason;
throw new Error('پاسخی از هوش مصنوعی دریافت نشد' + (blocked ? ` (${blocked})` : ''));
}
if (options.raw) return { role: 'assistant', content, tool_calls: tool_calls.length ? tool_calls : undefined };
if (!content) throw new Error('پاسخی از هوش مصنوعی دریافت نشد');
return content;
}

async function testAIConnection(env) {
try {
const reply = await callAI(
[{ role: 'user', content: 'Reply with exactly: OK' }],
env,
{ max_tokens: 16 }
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

// =============== اجرای کد (سندباکس آنلاین) ===============
// کد در یک سندباکس عمومی (Judge0 CE) اجرا می‌شود و خروجی/خطا برمی‌گردد.
const JUDGE0_URL = 'https://ce.judge0.com/submissions?base64_encoded=false&wait=true';
const JUDGE0_LANGS = {
python: 71, python3: 71, py: 71,
javascript: 63, js: 63, node: 63, nodejs: 63, typescript: 74, ts: 74,
java: 62, c: 50, cpp: 54, 'c++': 54, cxx: 54, csharp: 51, 'c#': 51, cs: 51,
go: 60, golang: 60, rust: 73, rs: 73, php: 68, ruby: 72, rb: 72,
bash: 46, sh: 46, shell: 46, kotlin: 78, kt: 78, swift: 83, r: 80,
sql: 82, sqlite: 82, lua: 64
};

function normalizeRunLanguage(lang) {
const l = String(lang || '').trim().toLowerCase();
return JUDGE0_LANGS[l] ? l : null;
}

function guessLanguage(code) {
const d = detectLanguage(code);
if (d === 'Python') return 'python';
if (d === 'JavaScript') return 'javascript';
if (d === 'Java') return 'java';
if (d === 'PHP') return 'php';
if (d === 'C/C++') return /iostream|std::|cout|cin/.test(code) ? 'cpp' : 'c';
return null;
}

// پیدا کردن اولین کد قابل اجرا در یک متن (بلوک ``` یا خود متن)
function extractRunnableCode(text) {
const src = String(text || '');
const re = /```([\w+#.-]*)[ \t]*\n([\s\S]*?)```/g;
let m;
while ((m = re.exec(src))) {
const tag = (m[1] || '').toLowerCase();
const code = m[2].trim();
if (!code) continue;
let lang = tag ? normalizeRunLanguage(tag) : null;
if (!lang && tag && !['html', 'css', 'json', 'markdown', 'md', 'txt', 'yaml', 'yml', 'xml', 'diff', 'log'].includes(tag)) continue;
if (!lang) lang = guessLanguage(code);
if (lang) return { language: lang, code };
}
if (!/```/.test(src)) {
const lang = guessLanguage(src);
if (lang) return { language: lang, code: src.trim() };
}
return null;
}

function trimRunOutput(s, max = 3000) {
s = String(s || '');
return s.length > max ? s.slice(0, max) + '\n... [کوتاه شد]' : s;
}

async function runCodeInSandbox({ language, code, stdin = '' }) {
const id = JUDGE0_LANGS[String(language || '').toLowerCase()];
if (!id) throw new Error(`زبان «${language}» برای اجرا پشتیبانی نمی‌شود`);
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 30000);
try {
const res = await fetch(JUDGE0_URL, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ source_code: code, language_id: id, stdin: stdin || undefined, cpu_time_limit: 10, wall_time_limit: 15 }),
signal: controller.signal
});
const data = await res.json().catch(() => ({}));
if (!res.ok) throw new Error(data.error || data.message || `HTTP ${res.status}`);
const sid = data.status?.id;
return {
language,
status: data.status?.description || 'نامشخص',
ok: sid === 3 || sid === 4,
stdout: data.stdout || '',
stderr: data.stderr || '',
compile: data.compile_output || '',
time: data.time || ''
};
} finally {
clearTimeout(timer);
}
}

function formatRunResult(r, language) {
const head = r.ok ? '✅ اجرا شد' : `⚠️ ${r.status}`;
let out = `▶️ <b>${escapeHtml(language || r.language)}</b> — ${escapeHtml(head)}${r.time ? ` (${escapeHtml(r.time)} ثانیه)` : ''}\n\n`;
if (r.compile) out += `<b>خطای کامپایل:</b>\n<pre>${escapeHtml(trimRunOutput(r.compile))}</pre>\n`;
if (r.stdout) out += `<b>خروجی:</b>\n<pre>${escapeHtml(trimRunOutput(r.stdout))}</pre>\n`;
if (r.stderr) out += `<b>خطا:</b>\n<pre>${escapeHtml(trimRunOutput(r.stderr))}</pre>\n`;
if (!r.compile && !r.stdout && !r.stderr) out += '(خروجی نداشت)';
return out.trim();
}

// دستور /run — اجرای کد یا اجرای کد پیام ریپلای‌شده
async function handleRunCommand(chatId, userId, text, message, env) {
const body = text.replace(/^\/run(@\S+)?\s*/i, '').trim();
const replied = message?.reply_to_message?.text || message?.reply_to_message?.caption || '';
const repliedCode = replied ? extractRunnableCode(replied) : null;
let code = '', lang = null;

if (body) {
const onlyLang = body.toLowerCase().match(/^([\w+#]+)$/);
if (onlyLang && JUDGE0_LANGS[onlyLang[1]] && repliedCode) {
code = repliedCode.code; lang = onlyLang[1];
} else {
const m = body.match(/^(python3?|py|js|javascript|node|ts|typescript|java|cpp|c\+\+|c|cs|csharp|c#|go|rust|php|ruby|bash|sh|shell|kotlin|swift|r|sql|lua)\s+([\s\S]+)$/i);
if (m && JUDGE0_LANGS[m[1].toLowerCase()]) {
lang = m[1].toLowerCase(); code = m[2].trim();
} else {
const fence = extractRunnableCode(body);
if (fence) { lang = fence.language; code = fence.code; }
else { code = body; lang = guessLanguage(code) || 'python'; }
}
}
} else if (repliedCode) {
code = repliedCode.code; lang = repliedCode.language;
}

if (!code) {
await sendMessage(chatId,
'🧪 <b>اجرای کد</b>\n\n' +
'سه راه داری:\n' +
'• /run python print(2+2) → زبان + کد در یک خط\n' +
'• کد رو تو بلوک ``` بنویس و بعدش /run بزن\n' +
'• روی پیامی که کد داره ریپلای کن و /run بزن\n\n' +
'زبان‌ها: python، javascript، typescript، java (کلاس اصلی Main)، c، cpp، csharp، go، rust، php، ruby، bash، kotlin، swift، r، sql، lua',
env, null, 'HTML');
return;
}

await sendChatAction(chatId, 'typing', env);
await sendMessage(chatId, `⏳ در حال اجرای کد ${lang}...`, env);
try {
const r = await runCodeInSandbox({ language: lang, code });
await incrementStat('total_runs', env);
await sendMessage(chatId, formatRunResult(r, lang), env, null, 'HTML');
} catch (e) {
await sendMessage(chatId, '❌ اجرای کد ناموفق بود: ' + e.message, env);
}
}

// =============== دکمه‌های سریع زیر جواب‌های هوش مصنوعی ===============
function answersKey(chatId) { return `answers:${chatId}`; }

async function saveAnswer(chatId, text, env) {
let list = [];
try {
const raw = await env.STATS.get(answersKey(chatId));
if (raw) list = JSON.parse(raw);
} catch (e) { list = []; }
if (!Array.isArray(list)) list = [];
const id = Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 4);
list.push({ id, text: String(text).slice(0, 20000), ts: Date.now() });
list = list.slice(-8);
await env.STATS.put(answersKey(chatId), JSON.stringify(list), { expirationTtl: 24 * 3600 });
return id;
}

async function getAnswer(chatId, id, env) {
try {
const raw = await env.STATS.get(answersKey(chatId));
const list = raw ? JSON.parse(raw) : [];
if (!Array.isArray(list)) return null;
return list.find(a => a.id === id) || null;
} catch (e) { return null; }
}

function quickKeyboard(id, hasCode) {
const rows = [];
if (hasCode) rows.push([{ text: '▶️ اجرای کد', callback_data: `qa|${id}|run` }]);
rows.push([{ text: '✏️ بیشتر توضیح بده', callback_data: `qa|${id}|explain` }, { text: '🔁 نسخه بهتر بده', callback_data: `qa|${id}|improve` }]);
rows.push([{ text: '🐞 باگ‌هاش رو پیدا کن', callback_data: `qa|${id}|debug` }]);
return rows;
}

// ارسال جواب همراه دکمه‌های سریع (روی آخرین بخش پیام)
async function sendAnswerWithQuickButtons(chatId, text, env) {
let id = null;
try { id = await saveAnswer(chatId, text, env); } catch (e) { console.error('saveAnswer', e); }
const hasCode = !!extractRunnableCode(text);
const kb = id ? quickKeyboard(id, hasCode) : null;
const chunks = splitMessage(String(text), 3500);
for (let i = 0; i < chunks.length; i++) {
await sendFormatted(chatId, chunks[i], env, i === chunks.length - 1 ? kb : null);
}
}

async function handleQuickAction(chatId, userId, id, act, env) {
const ans = await getAnswer(chatId, id, env);
if (!ans) {
await sendMessage(chatId, 'این جواب دیگه در دسترس نیست. دوباره سوالت رو بپرس تا جواب جدید بسازم.', env);
return;
}
if (act === 'run') {
const c = extractRunnableCode(ans.text);
if (!c) {
await sendMessage(chatId, 'توی این جواب کد قابل اجرایی پیدا نکردم. کد رو به‌صورت بلوک ``` بده یا از /run استفاده کن.', env);
return;
}
await sendMessage(chatId, `⏳ در حال اجرای کد ${c.language}...`, env);
try {
const r = await runCodeInSandbox({ language: c.language, code: c.code });
await incrementStat('total_runs', env);
await sendMessage(chatId, formatRunResult(r, c.language), env, null, 'HTML');
} catch (e) {
await sendMessage(chatId, '❌ اجرای کد ناموفق بود: ' + e.message, env);
}
return;
}
const settings = await getSettingsData(env);
if (!(await hasAnyAI(userId, env, settings))) {
await sendMessage(chatId, 'اول با /ai مدلت رو وصل کن.', env);
return;
}
const prompts = {
explain: 'درباره جواب قبلی‌ات بیشتر توضیح بده. ساده و کامل بنویس.',
improve: 'نسخه بهتر، کامل‌تر و تمیزتری از جواب قبلی بده.',
debug: 'جواب و کد قبلی رو بررسی کن، باگ‌هاش رو پیدا کن و اصلاح‌شده‌اش رو بده.'
};
await handleText(chatId, userId, prompts[act] || prompts.explain, env);
}

// =============== پوش و PR با یک دستور (/push و /pr) ===============
function lastRepoKey(chatId) { return `last_repo:${chatId}`; }

async function wsFilesForPush(chatId, env) {
const ws = await getWorkspace(chatId, env);
const files = ws.files
.filter(f => !ZIP_SECRET_FILES.test(f.path) && !WS_SKIP_DIRS.test(f.path))
.map(f => ({ path: f.path, text: f.text, b64: f.b64 }));
return { ws, files };
}

async function handlePushCommand(chatId, userId, args, env) {
const token = await getGithubToken(userId, env);
if (!token) {
await sendMessage(chatId, '🐙 اول گیت‌هاب رو وصل کن: /github <توکن>', env);
return;
}
const { ws, files } = await wsFilesForPush(chatId, env);
if (!files.length) {
await sendMessage(chatId, 'فضای کار خالیه. اول یه فایل یا ZIP بفرست تا بعد پوشش کنم.', env);
return;
}
if (!args.length) {
await sendMessage(chatId, '📤 شکل استفاده:\n/push <اسم ریپو> [پیام کامیت]\nمثلا: /push my-app اصلاح باگ لاگین\nاگه ریپو نباشه، خصوصی ساخته می‌شه.', env);
return;
}
const repoArg = args[0];
const commitMsg = args.slice(1).join(' ') || 'Upload project files';
const ctx = { env, chatId, userId, token, login: null };
const full = await resolveRepo(token, repoArg, ctx);
const me = ctx.login || (await githubWhoAmI(token)).login;
const [owner, name] = full.split('/');

let created = false;
try {
await ghRequest(token, 'GET', `/repos/${full}`);
} catch (e) {
if (e.status !== 404) throw e;
const path = owner.toLowerCase() === me.toLowerCase() ? '/user/repos' : `/orgs/${encodeURIComponent(owner)}/repos`;
await ghRequest(token, 'POST', path, { name, private: true, auto_init: false });
created = true;
}

await sendMessage(chatId, `⏳ در حال پوش ${files.length} فایل به ${full}...`, env);
const result = await githubPushFiles(token, full, { message: commitMsg, files });
await env.STATS.put(lastRepoKey(chatId), full, { expirationTtl: 30 * 24 * 3600 });
let reply = created ? `🆕 ریپوی خصوصی ${full} ساخته شد.\n` : '';
reply += `✅ ${result.files_pushed || files.length} فایل پوش شد به ${full}`;
if (result.note) reply += `\n(${result.note})`;
if (result.commit_url) reply += `\n🔗 ${result.commit_url}`;
else if (result.repo_url) reply += `\n🔗 ${result.repo_url}`;
await sendMessage(chatId, reply, env);
}

async function handlePrCommand(chatId, userId, args, env) {
const token = await getGithubToken(userId, env);
if (!token) {
await sendMessage(chatId, '🐙 اول گیت‌هاب رو وصل کن: /github <توکن>', env);
return;
}
const { files } = await wsFilesForPush(chatId, env);
if (!files.length) {
await sendMessage(chatId, 'فضای کار خالیه. اول یه فایل یا ZIP بفرست تا بعد پوشش کنم.', env);
return;
}
if (args.length < 2) {
await sendMessage(chatId, '📤 شکل استفاده:\n/pr <اسم ریپو> <اسم برنچ> [عنوان]\nمثلا: /pr my-app fix-login اصلاح فرم لاگین\nبرنچ اگه نباشه از برنچ اصلی ساخته می‌شه.', env);
return;
}
const repoArg = args[0], branch = args[1];
const title = args.slice(2).join(' ') || 'Update from Telegram bot';
const ctx = { env, chatId, userId, token, login: null };
const full = await resolveRepo(token, repoArg, ctx);
const { data: repoInfo } = await ghRequest(token, 'GET', `/repos/${full}`);
const base = repoInfo.default_branch || 'main';

await sendMessage(chatId, `⏳ در حال پوش ${files.length} فایل روی برنچ ${branch}...`, env);
const result = await githubPushFiles(token, full, { branch, baseBranch: base, message: title, files });
await env.STATS.put(lastRepoKey(chatId), full, { expirationTtl: 30 * 24 * 3600 });

if (branch === base) {
await sendMessage(chatId, `✅ فایل‌ها مستقیم روی برنچ اصلی (${base}) پوش شد؛ چون روی خود برنچ اصلیه، PR لازم نیست.\n🔗 ${result.commit_url || result.repo_url}`, env);
return;
}
let pr = null, prErr = '';
try {
const r = await ghRequest(token, 'POST', `/repos/${full}/pulls`, { title, head: branch, base, body: 'ساخته‌شده با ربات تلگرام' });
pr = r.data;
} catch (e) {
prErr = e.message;
}
if (pr) {
await sendMessage(chatId, `✅ برنچ ${branch} پوش شد و Pull Request ساخته شد.\n🔗 ${pr.html_url}`, env);
} else {
await sendMessage(chatId, `✅ برنچ ${branch} پوش شد، ولی ساخت PR انجام نشد: ${prErr}`, env);
}
}

// =============== نمایش حالت پروژه (/project) ===============
async function sendProjectList(chatId, env) {
const info = await projectListInfo(chatId, env);
const ws = await getWorkspace(chatId, env);
let msg = '📁 <b>حالت پروژه</b>\n\n';
if (info.active) {
const total = ws.files.reduce((a, f) => a + (f.size || 0), 0);
msg += `پروژه فعال: <b>${escapeHtml(info.active)}</b> — ${ws.files.length} فایل (${formatSizeClient(total)})\n\n`;
} else {
msg += 'الان پروژه فعالی نداری. فایل‌ها و ZIPها تو فضای کار ذخیره می‌شن.\n\n';
}
if (info.list.length) {
msg += '<b>پروژه‌ها:</b>\n';
msg += info.list.map(p => `• ${p.active ? '✅ ' : ''}${escapeHtml(p.name)} — ${p.files} فایل`).join('\n') + '\n\n';
}
msg += '<b>دستورها:</b>\n' +
'/project new &lt;اسم&gt; — ساخت پروژه جدید و فعال کردنش\n' +
'/project use &lt;اسم&gt; — فعال کردن پروژه (فایل‌هاش برمی‌گرده)\n' +
'/project del &lt;اسم&gt; — حذف پروژه\n\n' +
'هر فایل و ویرایشی تو پروژه فعال خودکار ذخیره می‌شه.';
await sendMessage(chatId, msg, env, null, 'HTML');
}

// =============== مدیریت پیام‌های تلگرام ===============

async function handleUpdate(update, env) {
// دکمه‌های شیشه‌ای (inline) — منوی هوش مصنوعی شخصی
if (update.callback_query) {
const cbUser = update.callback_query.from?.id;
if (cbUser) {
const ownerId = await claimOwnerIfNeeded(cbUser, env);
if (String(cbUser) !== String(ownerId)) return;
}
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
// ربات خصوصی است: اولین پیام‌دهنده صاحب و ادمین ربات می‌شود و بقیه راه داده نمی‌شوند
const ownerId = await claimOwnerIfNeeded(userId, env);
if (String(userId) !== String(ownerId)) {
await sendMessage(chatId, '⛔️ این ربات خصوصی است.', env);
return;
}

await saveUser(userId, username, chatId, env);

await incrementStat('total_messages', env);

if (photo) {
await handlePhoto(chatId, userId, photo, caption, env);
await incrementStat('total_files', env);
} else if (document) {
await handleDocument(chatId, document, caption, env, userId);
await incrementStat('total_files', env);
} else if (/^\/run(@\S+)?(\s|$)/i.test(text)) {
await handleRunCommand(chatId, userId, text, update.message, env);
} else if (text.startsWith('/')) {
await handleCommand(chatId, userId, text, env, messageId, update.message);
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
async function handleCommand(chatId, userId, text, env, messageId, message = null) {
const parts = text.trim().split(/\s+/);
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

case '/admin': {
const ownerId = await getOwnerId(env);
let msg = '🛠 <b>پنل ادمین</b>\n\n';
if (String(userId) === String(ownerId)) msg += '👑 تو ادمین این رباتی.\n';
msg += `آیدی تلگرام تو: <code>${userId}</code>\n\n`;
if (env.ADMIN_SECRET) {
msg += 'برای ورود به پنل ادمین، به آدرس <code>/admin</code> ربات برو و <code>?key=&lt;ADMIN_SECRET&gt;</code> را آخر آدرس بگذار.';
} else {
msg += `برای ورود به پنل ادمین، به آدرس <code>/admin</code> ربات برو و <code>?key=${escapeHtml(ownerId || String(userId))}</code> را آخر آدرس بگذار.`;
}
await sendMessage(chatId, msg, env, null, 'HTML');
break;
}

case '/help': {
let help = '📋 راهنما:\n\n' +
'/start - شروع مجدد\n' +
'/help - نمایش این راهنما\n' +
'/ai - اتصال هر مدل هوش مصنوعی با کلید خودت (OpenAI، Claude، Gemini، Cloudflare، GitHub Models، OpenRouter، Groq و...)\n' +
'/admin - راهنمای ورود به پنل ادمین\n' +
'/lang <زبان> - تنظیم زبان پیش‌فرض\n' +
'/clear - پاک کردن حافظه گفتگو\n' +
'/run - اجرای کد (پایتون، جاوااسکریپت، جاوا، سی، گو، راست و...) و دیدن خروجی\n' +
'/project - حالت پروژه؛ هر پروژه فایل‌های خودش رو داره\n' +
'/push <ریپو> [پیام] - پوش فایل‌های فضای کار به گیت‌هاب (ریپوی جدید خودکار و خصوصی ساخته می‌شه)\n' +
'/pr <ریپو> <برنچ> [عنوان] - ساخت برنچ و Pull Request\n\n' +
'🤖 قابلیت‌ها:\n' +
'• ارسال کد (متنی) → دیباگ خودکار با هوش مصنوعی\n' +
'• ارسال سوال → پاسخ از هوش مصنوعی (با حافظه گفتگو)\n' +
'• search: عبارت → جستجوی وب\n' +
'• 📷 ارسال اسکرین‌شات خطا → خواندن خطا از تصویر و ارائه راه‌حل\n' +
'• 📄 ارسال فایل کد → تحلیل و دیباگ فایل\n' +
'• ▶️ دکمه‌های سریع زیر هر جواب: اجرای کد، توضیح بیشتر، نسخه بهتر، پیدا کردن باگ\n' +
'• 🗜️ ارسال ZIP مخزن → باز کردن و خواندن کامل کدها و پیدا کردن باگ‌ها\n' +
'• می‌توانید زیر عکس/فایل توضیح یا سوال خود را بنویسید (Caption)\n\n' +
'🧠 هوش مصنوعی:\n' +
'هیچ کلید پیش‌فرضی وجود ندارد. با /ai سرویس و مدل دلخواهت را با کلید خودت وصل کن تا همه قابلیت‌ها با همان کار کنند.\n\n' +
'🐙 گیت‌هاب:\n' +
'/github <توکن> - وصل کردن گیت‌هاب (پیام توکن خودکار پاک می‌شود)\n' +
'/github - وضعیت اتصال\n' +
'/github_off - حذف توکن\n' +
'/workspace - فایل‌های آماده برای پوش\n' +
'/workspace_clear - خالی کردن فضای کار\n' +
'بعد از وصل شدن، کافیه طبیعی بگی؛ مثلاً: «این ZIP رو تو یه ریپو خصوصی جدید به اسم my-app پوش کن»';
if (!(await hasAnyAI(userId, env, settings))) {
help += '\n\n⚠️ هوش مصنوعی هنوز وصل نشده! با /ai مدلت را وصل کن.';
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
const list = ws.files.slice(0, 40).map(f => '- ' + f.path).join('\n');
const pidx = await getProjectIndex(chatId, env);
const projLine = pidx.active ? `پروژه فعال: ${pidx.active}\n` : '';
await sendMessage(chatId, `${projLine}فضای کار: ${ws.name || 'بدون نام'} — ${ws.files.length} فایل (${formatSizeClient(total)})\n\n${list}${ws.files.length > 40 ? `\n... و ${ws.files.length - 40} فایل دیگر` : ''}`, env);
}
break;
}

case '/workspace_clear': {
await env.STATS.delete(wsKey(chatId));
await sendMessage(chatId, 'فضای کار خالی شد.', env);
break;
}

case '/project':
case '/projects': {
const sub = (args[0] || '').toLowerCase();
try {
if (['new', 'جدید', 'ساخت'].includes(sub)) {
if (args.length < 2) { await sendMessage(chatId, 'اسم پروژه رو هم بنویس. مثال:\n/project new my-app', env); break; }
const r = await createProject(chatId, args.slice(1).join(' '), env);
await sendMessage(chatId, r.existed ? `📁 پروژه «${r.name}» از قبل بود؛ فعالش کردم.` : `📁 پروژه «${r.name}» ساخته شد و فعال شد.\nاز الان فایل‌ها و کدهات مال همین پروژه‌ان.`, env);
} else if (['use', 'انتخاب', 'فعال'].includes(sub)) {
if (args.length < 2) { await sendMessage(chatId, 'اسم پروژه رو هم بنویس. مثال:\n/project use my-app', env); break; }
const r = await useProject(chatId, args.slice(1).join(' '), env);
await sendMessage(chatId, `📁 پروژه «${r.name}» فعال شد (${r.files} فایل).`, env);
} else if (['del', 'delete', 'حذف'].includes(sub)) {
if (args.length < 2) { await sendMessage(chatId, 'اسم پروژه رو هم بنویس. مثال:\n/project del my-app', env); break; }
const r = await deleteProject(chatId, args.slice(1).join(' '), env);
await sendMessage(chatId, `🗑 پروژه «${r.name}» حذف شد.${r.next ? ` پروژه فعال: «${r.next}»` : ''}`, env);
} else {
await sendProjectList(chatId, env);
}
} catch (e) {
await sendMessage(chatId, '❌ ' + e.message, env);
}
break;
}

case '/push': {
try {
await handlePushCommand(chatId, userId, args, env);
} catch (e) {
await sendMessage(chatId, '❌ پوش ناموفق بود: ' + e.message, env);
}
break;
}

case '/pr': {
try {
await handlePrCommand(chatId, userId, args, env);
} catch (e) {
await sendMessage(chatId, '❌ ساخت Pull Request ناموفق بود: ' + e.message, env);
}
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
const searchMatch = text.match(/^\s*(search|جستجو)\s*:\s*(.+)$/i);
if (searchMatch) {
if (!settings.search_enabled) {
await sendMessage(chatId, '⚠️ قابلیت جستجو در حال حاضر غیرفعال است.', env);
return;
}
const query = searchMatch[2].trim();
await sendChatAction(chatId, 'typing', env);
const result = await webSearch(query);
await incrementStat('total_search', env);
await sendLongMessage(chatId, `🌐 نتیجه جستجو برای «${query}»:\n\n${result}`, env);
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
await sendLongMessage(chatId, report + '\n\n💡 برای دیباگ واقعی با هوش مصنوعی، با /ai مدلت را وصل کن.', env);
}

// تشخیص دقیق‌تر: کد یا لاگ خطا؟ (سوال‌های معمولی وارد پرامپت دیباگ نمی‌شوند)
function isLikelyCode(text) {
if (text.includes('```')) return true;
const lineCount = text.split('\n').length;
if (lineCount >= 3 && /Traceback \(most recent call last\)|^\s*at\s+\S+.*:\d+:\d+|\b\w*(Error|Exception)\b\s*:/m.test(text)) return true;
return lineCount >= 3 && detectLanguage(text) !== null;
}

// تحلیل عکس با مدل بینایی (Vision)
async function handlePhoto(chatId, userId, photo, caption, env) {
const settings = await getSettingsData(env);
const largest = photo[photo.length - 1];

try {
await sendChatAction(chatId, 'typing', env);
const fileInfo = await getTelegramFile(largest.file_id, env);

// ذخیره متادیتا
const key = `photo_${Date.now()}_${largest.file_id}`;
await env.FILES.put(key, JSON.stringify({
key,
name: (fileInfo.file_path || `${largest.file_id}.jpg`).split('/').pop(),
size: largest.file_size || fileInfo.file_size || 0,
date: new Date().toISOString(),
file_id: largest.file_id,
type: 'photo'
}));

if (!(await hasAnyAI(userId, env, settings))) {
await sendMessage(chatId, '📸 عکس ذخیره شد.\n💡 برای تحلیل عکس با هوش مصنوعی، با /ai مدلت را وصل کن.', env);
return;
}

const buffer = await downloadTelegramFile(fileInfo.file_path, env);
const mime = (fileInfo.file_path || '').toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
await analyzeImage(chatId, userId, buffer, mime, caption, env, settings);
} catch (error) {
await sendLongMessage(chatId, `❌ خطا در پردازش عکس: ${error.message}`, env);
}
}

// خواندن اسکرین‌شات با مدل بینایی (هم برای عکس معمولی، هم عکسِ ارسال‌شده به‌صورت فایل)
async function analyzeImage(chatId, userId, buffer, mime, caption, env, settings) {
if (!(await hasAnyAI(userId, env, settings))) {
await sendMessage(chatId, '💡 برای تحلیل عکس با هوش مصنوعی، با /ai مدلت را وصل کن.', env);
return;
}
if (buffer.byteLength > 8 * 1024 * 1024) {
await sendMessage(chatId, '⚠️ حجم عکس برای تحلیل زیاد است (حداکثر ۸ مگابایت).', env);
return;
}

const base64 = arrayBufferToBase64(buffer);
const history = await getHistory(chatId, env, settings);
const userText = caption
? `درخواست کاربر درباره این تصویر: ${caption}`
: 'این اسکرین‌شات را بررسی کن و خطا را پیدا کن.';

const reply = await callAI([
{ role: 'system', content: PROMPTS.photo },
...history,
{ role: 'user', content: [
{ type: 'text', text: userText },
{ type: 'image_url', image_url: { url: `data:${mime};base64,${base64}` } }
] }
], env, {
userId,
model: settings.ai_vision_model || settings.ai_model,
max_tokens: 1500
});

await addHistory(chatId, [
{ role: 'user', content: `[اسکرین‌شات ارسال شد] ${caption || ''}`.trim() },
{ role: 'assistant', content: reply }
], env, settings);

await sendLongMessage(chatId, '📸 ' + reply, env);
}

// مدیریت فایل‌ها: فایل کد → تحلیل | ZIP → استخراج و تحلیل
async function handleDocument(chatId, document, caption, env, userId) {
const settings = await getSettingsData(env);
const fileName = document.file_name || 'file';
const ext = (fileName.split('.').pop() || '').toLowerCase();
const mimeType = document.mime_type || '';
const isZip = ext === 'zip' ||
mimeType === 'application/zip' ||
mimeType === 'application/x-zip-compressed';
const isImage = mimeType.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp'].includes(ext);

// محدودیت API تلگرام: ۲۰ مگابایت
if ((document.file_size || 0) > 20 * 1024 * 1024) {
await sendMessage(chatId, '⚠️ حجم فایل بیش از ۲۰ مگابایت است و قابل پردازش نیست.', env);
return;
}

await sendChatAction(chatId, 'typing', env);

try {
const fileInfo = await getTelegramFile(document.file_id, env);
const buffer = await downloadTelegramFile(fileInfo.file_path, env);

// ذخیره متادیتا
const key = `doc_${Date.now()}_${document.file_id}`;
await env.FILES.put(key, JSON.stringify({
key,
name: fileName,
size: document.file_size || buffer.byteLength,
date: new Date().toISOString(),
file_id: document.file_id,
mime_type: mimeType,
type: isZip ? 'zip' : (isImage ? 'photo' : 'document')
}));

if (isZip) {
await handleZipFile(chatId, buffer, fileName, env, settings, caption, userId);
} else if (isImage) {
// اسکرین‌شاتی که به‌صورت فایل (بدون فشرده‌سازی) فرستاده شده
const imgMime = mimeType.startsWith('image/') ? mimeType : (ext === 'png' ? 'image/png' : 'image/jpeg');
await analyzeImage(chatId, userId, buffer, imgMime, caption, env, settings);
} else if (isTextFile(ext, mimeType)) {
await handleTextFile(chatId, userId, buffer, fileName, env, settings, caption, userId);
} else {
await sendMessage(chatId, `📦 فایل «${fileName}» (${formatSizeClient(buffer.byteLength)}) ذخیره شد.\n💡 فقط فایل‌های متنی/کد، تصویر و ZIP تحلیل می‌شوند.`, env);
}
} catch (error) {
await sendMessage(chatId, `❌ خطا در پردازش فایل: ${error.message}`, env);
}
}

// خواندن و تحلیل فایل متنی/کد
async function handleTextFile(chatId, userId, buffer, fileName, env, settings, caption = '') {
const text = new TextDecoder().decode(buffer);

// فایل به فضای کار اضافه می‌شود تا بشود بعداً آن را ویرایش یا پوش کرد
let wsNote = '';
if (!ZIP_SECRET_FILES.test(fileName)) {
try {
await addFilesToWorkspace(chatId, [{ path: fileName, size: buffer.byteLength, text }], env, null);
wsNote = fileName;
} catch (e) { console.error('workspace add error', e); }
}

// اگر کاربر زیر فایل درخواست نوشته (مثلاً «اینو تو ریپوی X پوش کن»)، ایجنت انجامش می‌دهد
if (caption && (await hasAnyAI(userId, env, settings))) {
const preview = text.length > 30000 ? text.substring(0, 30000) + '\n... [ادامه فایل در فضای کار موجود است]' : text;
await runAgent(chatId, userId, `[کاربر فایل «${fileName}» را فرستاد${wsNote ? ' و این فایل در فضای کار (workspace) ذخیره شد' : ''}]\nدرخواست کاربر: ${caption}\n\nمحتوای فایل:\n\`\`\`\n${preview}\n\`\`\``, env, settings, { historyText: `[فایل «${fileName}» ارسال شد] ${caption}` });
return;
}

if (!(await hasAnyAI(userId, env, settings))) {
const report = analyzeCode(text, null);
await sendLongMessage(chatId, `📄 فایل «${fileName}»:\n\n${report}\n\n💡 برای تحلیل کامل، با /ai مدلت را وصل کن.`, env);
return;
}

// محدود کردن حجم متن ارسالی به AI
const truncated = text.length > 150000
? text.substring(0, 150000) + '\n\n... [بخشی از فایل به دلیل حجم حذف شد]'
: text;

await sendChatAction(chatId, 'typing', env);
const numbered = addLineNumbers(truncated);
const reply = await callAI([
{ role: 'system', content: PROMPTS.file + '\nشماره خطوط (مثل «12|») فقط برای ارجاع است و در کد اصلاح‌شده نباید بیاید.' },
{ role: 'user', content: `نام فایل: ${fileName}\n${caption ? 'درخواست کاربر: ' + caption + '\n' : ''}محتوا:\n${numbered}` }
], env, { userId, max_tokens: 2500 });

await addHistory(chatId, [
{ role: 'user', content: `[فایل «${fileName}» ارسال شد] ${caption || ''}`.trim() },
{ role: 'assistant', content: reply }
], env, settings);

await sendAnswerWithQuickButtons(chatId, `📄 «${fileName}»:\n\n${reply}`, env);
}

function addLineNumbers(text) {
return text.split('\n').map((l, i) => `${i + 1}| ${l}`).join('\n');
}

// استخراج و تحلیل فایل ZIP
async function handleZipFile(chatId, buffer, fileName, env, settings, caption = '', userId = null) {
let files;
try {
files = await extractZip(buffer);
} catch (e) {
await sendMessage(chatId, `باز کردن ZIP ناموفق بود: ${e.message}`, env);
return;
}

// کل پروژه (با فایل‌های باینری) در فضای کار ذخیره می‌شود تا قابل پوش به گیت‌هاب باشد
let wsInfo = null;
try {
wsInfo = await saveZipToWorkspace(chatId, buffer, fileName, env);
} catch (e) {
console.error('workspace save error', e);
}

// اگر کاربر زیر ZIP درخواستی نوشته (مثلاً پوش به گیت‌هاب)، ایجنت انجامش می‌دهد
if (caption && (await hasAnyAI(userId, env, settings))) {
const note = wsInfo
? `[کاربر فایل ZIP «${fileName}» را فرستاد. ${wsInfo.count} فایل (${formatSizeClient(wsInfo.bytes)}) در فضای کار (workspace) ذخیره شد${wsInfo.skipped ? `؛ ${wsInfo.skipped} فایل (node_modules، .git، .env و...) کنار گذاشته شد` : ''}. برای دیدن فایل‌ها از workspace_list_files استفاده کن.]`
: `[کاربر فایل ZIP «${fileName}» را فرستاد اما ذخیره در فضای کار ناموفق بود.]`;
await runAgent(chatId, userId, `${note}\nدرخواست کاربر: ${caption}`, env, settings, { historyText: `[پروژه ZIP «${fileName}» ارسال شد] ${caption}` });
return;
}

// حذف پوشه ریشه مشترک (مثلاً repo-main/) برای خوانایی
const rootMatch = files.length && files.every(f => f.name.includes('/') && f.name.split('/')[0] === files[0].name.split('/')[0])
? files[0].name.split('/')[0] + '/' : '';
const cleanName = n => (rootMatch && n.startsWith(rootMatch)) ? n.slice(rootMatch.length) : n;

// فایل‌های قابل خواندن
const readable = [];
let secretsSkipped = 0;
for (const f of files) {
const name = cleanName(f.name);
if (ZIP_SECRET_FILES.test(name)) { secretsSkipped++; continue; }
if (!f.content) continue;
let content = new TextDecoder().decode(f.content);
if (content.includes('\u0000')) continue; // فایل باینری
let note = '';
if (content.length > 60000) { content = content.substring(0, 60000); note = ' (بخش اول فایل)'; }
const ext = (name.split('.').pop() || '').toLowerCase();
const rank = CODE_EXTENSIONS.has(ext) ? 0 : (['md', 'markdown', 'txt', 'csv', 'tsv', 'log'].includes(ext) ? 2 : 1);
readable.push({ name, content, note, rank });
}

if (readable.length === 0) {
await sendMessage(chatId, `🗜️ «${fileName}» شامل ${files.length} فایل است، اما فایل متنی/کدی قابل خواندن پیدا نشد.`, env);
return;
}

// اولویت: کد اصلی → تنظیمات → مستندات؛ سپس ترتیب مسیر
readable.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));

// تقسیم به بخش‌ها (هر بخش حداکثر ~۱۰۰ هزار کاراکتر، حداکثر ۳ بخش)
const BATCH_CHARS = 100000;
const MAX_BATCHES = 3;
const batches = [];
let cur = [], curChars = 0;
const skippedForSize = [];
for (const f of readable) {
const block = `\n\n===== فایل: ${f.name}${f.note} =====\n${addLineNumbers(f.content)}`;
if (curChars + block.length > BATCH_CHARS && cur.length > 0) {
if (batches.length + 1 >= MAX_BATCHES) { skippedForSize.push(f.name); continue; }
batches.push(cur); cur = []; curChars = 0;
}
cur.push(block); curChars += block.length;
}
if (cur.length) batches.push(cur);

const tree = readable.map(f => '- ' + f.name).join('\n');

let msg = `🗜️ «${fileName}»: ${files.length} فایل، ${readable.length} فایل کد/متن خوانده می‌شود.`;
if (wsInfo) msg += `\n📦 پروژه تو فضای کار ذخیره شد؛ اگه خواستی بگو تا تو گیت‌هاب پوشش کنم.`;
if (secretsSkipped) msg += `\n🔒 ${secretsSkipped} فایل .env به‌دلیل امنیت نادیده گرفته شد.`;
if (skippedForSize.length) msg += `\n⚠️ به‌دلیل حجم زیاد ${skippedForSize.length} فایل کم‌اهمیت‌تر خوانده نشد.`;
if (batches.length > 1) msg += `\n⏳ پروژه بزرگ است؛ در ${batches.length} بخش بررسی می‌شود.`;
await sendMessage(chatId, msg, env);

if (!(await hasAnyAI(userId, env, settings))) {
await sendMessage(chatId, '💡 برای تحلیل محتوای پروژه، با /ai مدلت را وصل کن.', env);
return;
}

const replies = [];
for (let i = 0; i < batches.length; i++) {
await sendChatAction(chatId, 'typing', env);
let userContent = `پروژه: «${fileName}»\nساختار کل فایل‌ها:\n${tree}\n`;
if (caption) userContent += `\nدرخواست کاربر: ${caption}\n`;
if (batches.length > 1) userContent += `\nاین «بخش ${i + 1} از ${batches.length}» کد است. فقط فایل‌های همین بخش را بررسی کن.\n`;
userContent += `\nکدها:${batches[i].join('')}`;

const reply = await callAI([
{ role: 'system', content: PROMPTS.zip },
{ role: 'user', content: userContent }
], env, { userId, max_tokens: 3500 });
replies.push(reply);

const title = batches.length > 1 ? `🔍 تحلیل پروژه (بخش ${i + 1}/${batches.length}):` : '🔍 تحلیل پروژه:';
await sendAnswerWithQuickButtons(chatId, `${title}\n\n${reply}`, env);
}

await incrementStat('total_code', env);
await addHistory(chatId, [
{ role: 'user', content: `[پروژه ZIP «${fileName}» ارسال شد. فایل‌ها:\n${readable.slice(0, 40).map(f => f.name).join('\n')}]` },
{ role: 'assistant', content: replies.join('\n\n') }
], env, settings);
}

// استخراج ZIP با DecompressionStream داخلی Workers (بدون کتابخانه خارجی)
async function extractZip(buffer, opts = {}) {
const view = new DataView(buffer);
const decoder = new TextDecoder();

// جستجوی امضای End of Central Directory
let eocd = -1;
const minPos = Math.max(0, buffer.byteLength - 22 - 65536);
for (let i = buffer.byteLength - 22; i >= minPos; i--) {
if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
}
if (eocd < 0) throw new Error('ساختار فایل ZIP معتبر نیست');

let count = view.getUint16(eocd + 10, true);
let offset = view.getUint32(eocd + 16, true);
if (count > 5000) count = 5000; // محدودیت امنیتی

const MAX_FILE_BYTES = opts.all ? 5 * 1024 * 1024 : 300 * 1024;        // فایل بزرگ‌تر از این خوانده نمی‌شود
const MAX_TOTAL_BYTES = 20 * 1024 * 1024; // سقف مجموع حجم باز‌شده (ضد ZIP bomb)
let totalExtracted = 0;
const files = [];

for (let i = 0; i < count; i++) {
if (view.getUint32(offset, true) !== 0x02014b50) break;

const method = view.getUint16(offset + 10, true);
const compressedSize = view.getUint32(offset + 20, true);
const uncompressedSize = view.getUint32(offset + 24, true);
const nameLen = view.getUint16(offset + 28, true);
const extraLen = view.getUint16(offset + 30, true);
const commentLen = view.getUint16(offset + 32, true);
const localOffset = view.getUint32(offset + 42, true);

const name = decoder.decode(new Uint8Array(buffer, offset + 46, nameLen));

if (!name.endsWith('/')) { // پوشه‌ها را رد کن
const ext = (name.split('.').pop() || '').toLowerCase();
// فقط فایل‌های متنی/کد و غیرِ پوشه‌های بی‌ارزش (node_modules و ...) باز می‌شوند
const wanted = opts.all
// حالت فضای کار: همه فایل‌ها (حتی باینری) جز پوشه‌های ساختنی/وابستگی و فایل‌های رمز
? (!WS_SKIP_DIRS.test(name) && !ZIP_SECRET_FILES.test(name) &&
uncompressedSize <= MAX_FILE_BYTES &&
totalExtracted + uncompressedSize <= MAX_TOTAL_BYTES)
: (!ZIP_SKIP_DIRS.test(name) && !ZIP_SKIP_FILES.test(name) && !ZIP_SECRET_FILES.test(name) &&
isTextFile(ext, '') &&
uncompressedSize <= MAX_FILE_BYTES &&
totalExtracted + uncompressedSize <= MAX_TOTAL_BYTES);

let content = null;
if (wanted) {
const lNameLen = view.getUint16(localOffset + 26, true);
const lExtraLen = view.getUint16(localOffset + 28, true);
const dataStart = localOffset + 30 + lNameLen + lExtraLen;
const rawData = new Uint8Array(buffer, dataStart, compressedSize);

if (method === 0) {
content = rawData; // بدون فشرده‌سازی
} else if (method === 8) {
const stream = new Blob([rawData]).stream()
.pipeThrough(new DecompressionStream('deflate-raw'));
content = new Uint8Array(await new Response(stream).arrayBuffer());
}
if (content) totalExtracted += content.byteLength;
}

files.push({ name, size: uncompressedSize, content });
}

offset += 46 + nameLen + extraLen + commentLen;
}

return files;
}

async function webSearch(query) {
try {
const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
const res = await fetch(url);
const data = await res.json();

let result = data.AbstractText || data.Answer || data.Definition || '';
if (data.AbstractURL) result += `\n🔗 ${data.AbstractURL}`;

if (data.RelatedTopics && data.RelatedTopics.length > 0) {
const related = data.RelatedTopics.filter(t => t.Text).slice(0, 5);
if (related.length > 0) {
result += '\n\n📌 موضوعات مرتبط:\n' +
related.map(t => `• ${t.Text}${t.FirstURL ? '\n ' + t.FirstURL : ''}`).join('\n');
}
}

return result || 'نتیجه مشخصی برای این عبارت پیدا نشد. عبارت دیگری را امتحان کنید.';
} catch (error) {
return `خطا در جستجو: ${error.message}`;
}
}

// =============== حالت ایجنت: ابزارها، فضای کار و گیت‌هاب ===============
// ربات می‌تواند مثل یک دستیار واقعی با ابزارها کار انجام دهد:
// بررسی وضعیت → انجام کار → بررسی نتیجه → گزارش کوتاه

const AGENT_MAX_STEPS = 14;          // حداکثر دور فراخوانی ابزار در یک درخواست
const TOOL_RESULT_MAX_CHARS = 12000; // سقف خروجی هر ابزار که به مدل برمی‌گردد
const WS_MAX_TOTAL_BYTES = 15 * 1024 * 1024; // سقف حجم فضای کار (محدودیت KV = ۲۵ مگابایت)
const GH_TOKEN_TTL_SECONDS = 30 * 24 * 3600; // توکن حداکثر ۳۰ روز نگه داشته می‌شود
let agentToolsUnsupported = false;    // اگر مدل/سرویس از tool calling پشتیبانی نکند

// ---------- توکن گیت‌هاب (هر کاربر جدا؛ هرگز به مدل داده نمی‌شود) ----------
function ghTokenKey(userId) { return `gh_token:${userId}`; }

function looksLikeGithubToken(text) {
const t = (text || '').trim();
return /^(ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|gho_[A-Za-z0-9]{30,}|ghu_[A-Za-z0-9]{30,})$/.test(t);
}

async function getGithubToken(userId, env) {
if (!userId) return null;
return await env.STATS.get(ghTokenKey(userId));
}

async function deleteTelegramMessage(chatId, messageId, env) {
if (!messageId) return false;
try {
const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/deleteMessage`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ chat_id: chatId, message_id: messageId })
});
return r.ok;
} catch (e) { return false; }
}

async function saveGithubTokenFromChat(chatId, userId, token, env, messageId) {
// پیام حاوی توکن بلافاصله از چت پاک می‌شود
const deleted = await deleteTelegramMessage(chatId, messageId, env);
token = (token || '').trim();
if (!token || token.length < 20) {
await sendMessage(chatId, 'این توکن معتبر به نظر نمی‌یاد. این‌جوری بفرست:\n/github ghp_xxxxxxxx', env);
return;
}
try {
const info = await githubWhoAmI(token);
await env.STATS.put(ghTokenKey(userId), token, { expirationTtl: GH_TOKEN_TTL_SECONDS });
let msg = `گیت‌هاب وصل شد، با حساب @${info.login}.`;
if (info.scopes) msg += `\nدسترسی‌ها: ${info.scopes}`;
if (info.scopes !== null && info.scopes !== undefined && info.scopes !== '' && !/\brepo\b|public_repo/.test(info.scopes)) {
msg += '\n⚠️ این توکن دسترسی repo نداره؛ برای ساخت مخزن و پوش، یه توکن با دسترسی repo بساز.';
}
msg += deleted ? '\nپیام توکن رو هم از چت پاک کردم.' : '\n⚠️ نتونستم پیام توکن رو پاک کنم؛ خودت پاکش کن.';
msg += '\nحالا هر وقت خواستی بگو چی رو کجا پوش کنم.';
await sendMessage(chatId, msg, env);
} catch (e) {
await sendMessage(chatId, `توکن کار نکرد: ${e.message}\n${deleted ? 'پیام توکن رو از چت پاک کردم.' : ''}`, env);
}
}

async function sendGithubStatus(chatId, userId, env) {
const token = await getGithubToken(userId, env);
if (!token) {
await sendMessage(chatId, 'گیت‌هاب هنوز وصل نیست. توکن رو این‌جوری بفرست (پیامش خودکار پاک میشه):\n/github ghp_xxxxxxxx\n\nتوکن رو از github.com/settings/tokens بساز؛ برای Classic دسترسی repo، برای Fine-grained دسترسی Contents و Administration (Read & write) لازمه.', env);
return;
}
try {
const info = await githubWhoAmI(token);
await sendMessage(chatId, `گیت‌هاب وصله: @${info.login}${info.scopes ? `\nدسترسی‌ها: ${info.scopes}` : ''}\nبرای قطع: /github_off`, env);
} catch (e) {
await sendMessage(chatId, `توکن ذخیره‌شده دیگه کار نمی‌کنه (${e.message}). یه توکن جدید بفرست: /github <توکن>`, env);
}
}

// ---------- فراخوانی API گیت‌هاب ----------
async function ghRequest(token, method, path, body) {
const res = await fetch(path.startsWith('http') ? path : `https://api.github.com${path}`, {
method,
headers: {
'Authorization': `Bearer ${token}`,
'Accept': 'application/vnd.github+json',
'X-GitHub-Api-Version': '2022-11-28',
'User-Agent': 'telegram-code-assistant-bot',
...(body ? { 'Content-Type': 'application/json' } : {})
},
body: body ? JSON.stringify(body) : undefined
});
const raw = await res.text();
let data;
try { data = raw ? JSON.parse(raw) : {}; } catch (e) { data = { message: raw.substring(0, 300) }; }
if (!res.ok) {
let msg = data.message || `HTTP ${res.status}`;
if (Array.isArray(data.errors) && data.errors.length) {
msg += ' — ' + data.errors.map(x => x.message || x.code || JSON.stringify(x)).join('; ');
}
const err = new Error(`GitHub ${res.status}: ${msg}`);
err.status = res.status;
throw err;
}
return { data, headers: res.headers };
}

async function githubWhoAmI(token) {
const { data, headers } = await ghRequest(token, 'GET', '/user');
return { login: data.login, name: data.name, scopes: headers.get('x-oauth-scopes'), html_url: data.html_url };
}

// «name» یا «owner/name» → owner/name
async function resolveRepo(token, repo, ctx) {
repo = String(repo || '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/+$/, '');
if (!repo) throw new Error('اسم مخزن مشخص نشده');
if (repo.includes('/')) return repo;
if (!ctx.login) ctx.login = (await githubWhoAmI(token)).login;
return `${ctx.login}/${repo}`;
}

function encodePath(p) {
return String(p).split('/').map(encodeURIComponent).join('/');
}

function cleanRepoPath(p) {
return String(p || '').replace(/\\/g, '/').replace(/^\.?\/+/, '').replace(/\/{2,}/g, '/');
}

function utf8ToBase64(str) {
return arrayBufferToBase64(new TextEncoder().encode(str).buffer);
}

function base64ToUtf8(b64) {
const bin = atob(String(b64).replace(/\s/g, ''));
const bytes = new Uint8Array(bin.length);
for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
return new TextDecoder().decode(bytes);
}

// پوش چند فایل در یک کامیت (Git Data API) — مخزن خالی و برنچ جدید هم پشتیبانی می‌شود
async function githubPushFiles(token, fullRepo, { branch, message, files, deletePaths = [], baseBranch }) {
const { data: repoInfo } = await ghRequest(token, 'GET', `/repos/${fullRepo}`);
const defaultBranch = repoInfo.default_branch || 'main';
branch = branch || defaultBranch;
files = (files || []).map(f => ({ ...f, path: cleanRepoPath(f.path) })).filter(f => f.path);
deletePaths = (deletePaths || []).map(cleanRepoPath).filter(Boolean);
if (!files.length && !deletePaths.length) throw new Error('هیچ فایلی برای پوش نیست');

// پیدا کردن آخرین کامیت برنچ
let headSha = null;
let repoEmpty = false;
try {
const { data } = await ghRequest(token, 'GET', `/repos/${fullRepo}/git/ref/heads/${encodePath(branch)}`);
headSha = data.object.sha;
} catch (e) {
if (e.status === 409) {
repoEmpty = true; // مخزن کاملاً خالی است
} else if (e.status === 404) {
// برنچ وجود ندارد → از برنچ پایه ساخته می‌شود
const from = baseBranch || defaultBranch;
try {
const { data } = await ghRequest(token, 'GET', `/repos/${fullRepo}/git/ref/heads/${encodePath(from)}`);
await ghRequest(token, 'POST', `/repos/${fullRepo}/git/refs`, { ref: `refs/heads/${branch}`, sha: data.object.sha });
headSha = data.object.sha;
} catch (e2) {
if (e2.status === 409 || e2.status === 404) repoEmpty = true;
else throw e2;
}
} else {
throw e;
}
}

// مخزن خالی: اولین فایل با Contents API ساخته می‌شود تا کامیت اولیه ایجاد شود
let bootstrapped = null;
if (repoEmpty) {
const first = files.find(f => f.text !== undefined) || files[0];
if (!first) throw new Error('مخزن خالی است و فایلی برای ساخت کامیت اولیه وجود ندارد');
const content = first.text !== undefined ? utf8ToBase64(first.text) : first.b64;
const { data } = await ghRequest(token, 'PUT', `/repos/${fullRepo}/contents/${encodePath(first.path)}`, {
message, content, branch
});
headSha = data.commit.sha;
bootstrapped = first.path;
files = files.filter(f => f !== first);
if (!files.length && !deletePaths.length) {
return {
ok: true, repo: fullRepo, branch, commit_sha: headSha,
commit_url: data.commit.html_url || `https://github.com/${fullRepo}/commit/${headSha}`,
files_pushed: 1, repo_url: `https://github.com/${fullRepo}`
};
}
}

const { data: headCommit } = await ghRequest(token, 'GET', `/repos/${fullRepo}/git/commits/${headSha}`);
let baseTree = headCommit.tree.sha;

// ساخت درخت (Tree) — فایل‌های متنی inline، باینری‌ها به‌صورت blob؛ در بخش‌های چندمگابایتی
const entries = [];
let binaryCount = 0;
for (const f of files) {
if (f.text !== undefined) {
entries.push({ path: f.path, mode: f.mode || '100644', type: 'blob', content: f.text });
} else if (f.b64 !== undefined) {
binaryCount++;
if (binaryCount > 300) throw new Error('تعداد فایل‌های باینری بیش از حد است (حداکثر ۳۰۰)');
const { data: blob } = await ghRequest(token, 'POST', `/repos/${fullRepo}/git/blobs`, { content: f.b64, encoding: 'base64' });
entries.push({ path: f.path, mode: f.mode || '100644', type: 'blob', sha: blob.sha });
}
}
for (const p of deletePaths) entries.push({ path: p, mode: '100644', type: 'blob', sha: null });

const CHUNK_CHARS = 4 * 1024 * 1024;
let chunk = [], chunkChars = 0;
const flush = async () => {
if (!chunk.length) return;
const { data: tree } = await ghRequest(token, 'POST', `/repos/${fullRepo}/git/trees`, { base_tree: baseTree, tree: chunk });
baseTree = tree.sha;
chunk = []; chunkChars = 0;
};
for (const e of entries) {
const size = (e.content ? e.content.length : 0) + e.path.length + 100;
if (chunkChars + size > CHUNK_CHARS && chunk.length) await flush();
chunk.push(e); chunkChars += size;
}
await flush();

if (baseTree === headCommit.tree.sha) {
return { ok: true, repo: fullRepo, branch, note: 'هیچ تغییری نسبت به نسخه فعلی نبود؛ کامیتی ساخته نشد.', commit_sha: headSha };
}

const { data: commit } = await ghRequest(token, 'POST', `/repos/${fullRepo}/git/commits`, {
message, tree: baseTree, parents: [headSha]
});
await ghRequest(token, 'PATCH', `/repos/${fullRepo}/git/refs/heads/${encodePath(branch)}`, { sha: commit.sha, force: false });

return {
ok: true,
repo: fullRepo,
branch,
commit_sha: commit.sha,
commit_url: `https://github.com/${fullRepo}/commit/${commit.sha}`,
repo_url: `https://github.com/${fullRepo}/tree/${encodeURIComponent(branch)}`,
files_pushed: files.length + (bootstrapped ? 1 : 0),
files_deleted: deletePaths.length,
note: bootstrapped ? `مخزن خالی بود؛ «${bootstrapped}» کامیت اولیه را ساخت و بقیه در کامیت دوم پوش شد.` : undefined
};
}

// ---------- فضای کار (Workspace): فایل‌های ارسالی کاربر برای ویرایش و پوش ----------
function wsKey(chatId) { return `ws:${chatId}`; }

async function getWorkspace(chatId, env) {
const raw = await env.STATS.get(wsKey(chatId));
if (!raw) return { name: '', files: [] };
try { return JSON.parse(raw); } catch (e) { return { name: '', files: [] }; }
}

async function putWorkspace(chatId, ws, env) {
const total = ws.files.reduce((a, f) => a + (f.size || 0), 0);
if (total > WS_MAX_TOTAL_BYTES) throw new Error(`حجم فضای کار بیش از ${formatSizeClient(WS_MAX_TOTAL_BYTES)} است`);
ws.updated_at = new Date().toISOString();
// فضای کار ۷ روز نگه داشته می‌شود
await env.STATS.put(wsKey(chatId), JSON.stringify(ws), { expirationTtl: 7 * 24 * 3600 });
// اگر پروژه فعالی هست، فایل‌ها همان‌جا هم ذخیره می‌شوند
await syncActiveProject(chatId, ws, env);
}

// ---------- حالت پروژه: چند پروژه نام‌دار برای هر چت، هر کدام با فایل‌های خودش ----------
const PROJECT_TTL = 60 * 24 * 3600;
function projIndexKey(chatId) { return `proj_index:${chatId}`; }
function projKey(chatId, name) { return `proj:${chatId}:${name}`; }
function cleanProjectName(name) {
return String(name || '').trim().replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}

async function getProjectIndex(chatId, env) {
const raw = await env.STATS.get(projIndexKey(chatId));
if (!raw) return { active: null, names: [] };
try {
const d = JSON.parse(raw);
return { active: d.active || null, names: Array.isArray(d.names) ? d.names : [] };
} catch (e) { return { active: null, names: [] }; }
}

async function saveProjectIndex(chatId, idx, env) {
await env.STATS.put(projIndexKey(chatId), JSON.stringify(idx), { expirationTtl: PROJECT_TTL });
}

async function syncActiveProject(chatId, ws, env) {
const idx = await getProjectIndex(chatId, env);
if (!idx.active) return;
await env.STATS.put(projKey(chatId, idx.active), JSON.stringify({ name: idx.active, files: ws.files || [], updated_at: new Date().toISOString() }), { expirationTtl: PROJECT_TTL });
}

async function saveActiveProjectNow(chatId, env) {
const idx = await getProjectIndex(chatId, env);
if (!idx.active) return;
const ws = await getWorkspace(chatId, env);
await env.STATS.put(projKey(chatId, idx.active), JSON.stringify({ name: idx.active, files: ws.files || [], updated_at: new Date().toISOString() }), { expirationTtl: PROJECT_TTL });
}

async function createProject(chatId, name, env) {
name = cleanProjectName(name);
if (!name) throw new Error('اسم پروژه معتبر نیست');
const idx = await getProjectIndex(chatId, env);
if (idx.names.includes(name)) {
await useProject(chatId, name, env);
return { name, existed: true };
}
await saveActiveProjectNow(chatId, env);
idx.names.push(name);
idx.active = name;
await saveProjectIndex(chatId, idx, env);
await putWorkspace(chatId, { name, files: [] }, env);
return { name, existed: false };
}

async function useProject(chatId, name, env) {
name = cleanProjectName(name);
const idx = await getProjectIndex(chatId, env);
if (!idx.names.includes(name)) throw new Error(`پروژه «${name}» وجود ندارد.`);
await saveActiveProjectNow(chatId, env);
idx.active = name;
await saveProjectIndex(chatId, idx, env);
let proj = { name, files: [] };
try {
const raw = await env.STATS.get(projKey(chatId, name));
if (raw) proj = JSON.parse(raw);
} catch (e) {}
await putWorkspace(chatId, { name, files: proj.files || [] }, env);
return { name, files: (proj.files || []).length };
}

async function deleteProject(chatId, name, env) {
name = cleanProjectName(name);
const idx = await getProjectIndex(chatId, env);
if (!idx.names.includes(name)) throw new Error(`پروژه «${name}» وجود ندارد.`);
idx.names = idx.names.filter(n => n !== name);
await env.STATS.delete(projKey(chatId, name));
if (idx.active === name) {
idx.active = idx.names[0] || null;
await saveProjectIndex(chatId, idx, env);
if (idx.active) {
const r = await useProject(chatId, idx.active, env);
return { name, next: idx.active, files: r.files };
}
await putWorkspace(chatId, { name: '', files: [] }, env);
return { name, next: null };
}
await saveProjectIndex(chatId, idx, env);
return { name, next: idx.active };
}

async function projectListInfo(chatId, env) {
const idx = await getProjectIndex(chatId, env);
const out = [];
for (const n of idx.names) {
let files = 0, bytes = 0;
try {
const raw = await env.STATS.get(projKey(chatId, n));
if (raw) {
const p = JSON.parse(raw);
files = (p.files || []).length;
bytes = (p.files || []).reduce((a, f) => a + (f.size || 0), 0);
}
} catch (e) {}
out.push({ name: n, active: n === idx.active, files, bytes });
}
return { active: idx.active, list: out };
}

function bytesToWsFile(path, bytes) {
let text;
try {
text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
if (text.includes('\u0000')) text = undefined;
} catch (e) { text = undefined; }
return text !== undefined
? { path, size: bytes.byteLength, text }
: { path, size: bytes.byteLength, b64: arrayBufferToBase64(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) };
}

async function saveZipToWorkspace(chatId, buffer, fileName, env) {
const all = await extractZip(buffer, { all: true });
const realFiles = all.filter(f => !f.name.endsWith('/'));
const root = realFiles.length && realFiles.every(f => f.name.includes('/') && f.name.split('/')[0] === realFiles[0].name.split('/')[0])
? realFiles[0].name.split('/')[0] + '/' : '';
const files = [];
let skipped = 0, bytes = 0;
for (const f of realFiles) {
if (!f.content) { skipped++; continue; }
const path = cleanRepoPath(root && f.name.startsWith(root) ? f.name.slice(root.length) : f.name);
if (!path) continue;
files.push(bytesToWsFile(path, f.content));
bytes += f.content.byteLength;
}
const pname = cleanProjectName(fileName.replace(/\.zip$/i, '')) || 'project';
await putWorkspace(chatId, { name: pname, files }, env);
// اگر هنوز پروژه فعالی نبود، یک پروژه هم‌نام با ZIP بساز و فعالش کن
try {
const idx = await getProjectIndex(chatId, env);
if (!idx.active) {
if (!idx.names.includes(pname)) idx.names.push(pname);
idx.active = pname;
await saveProjectIndex(chatId, idx, env);
await syncActiveProject(chatId, { files }, env);
}
} catch (e) { console.error('project auto', e); }
return { count: files.length, skipped, bytes };
}

async function addFilesToWorkspace(chatId, newFiles, env, name) {
const ws = await getWorkspace(chatId, env);
if (name) ws.name = name;
for (const nf of newFiles) {
nf.path = cleanRepoPath(nf.path);
const i = ws.files.findIndex(f => f.path === nf.path);
if (i >= 0) ws.files[i] = nf; else ws.files.push(nf);
}
await putWorkspace(chatId, ws, env);
return ws;
}

// ---------- تعریف ابزارها برای مدل ----------
const AGENT_TOOLS = [
{ type: 'function', function: {
name: 'github_whoami',
description: 'نام کاربری گیت‌هاب متصل و دسترسی‌های توکن را برمی‌گرداند. برای بررسی اتصال استفاده کن.',
parameters: { type: 'object', properties: {} } } },
{ type: 'function', function: {
name: 'github_list_repos',
description: 'فهرست مخزن‌های کاربر (به ترتیب آخرین به‌روزرسانی). با query می‌شود بر اساس اسم فیلتر کرد.',
parameters: { type: 'object', properties: { query: { type: 'string', description: 'بخشی از اسم مخزن (اختیاری)' } } } } },
{ type: 'function', function: {
name: 'github_get_repo',
description: 'اطلاعات یک مخزن: وجود دارد یا نه، خصوصی/عمومی، برنچ پیش‌فرض، خالی بودن، فهرست برنچ‌ها.',
parameters: { type: 'object', properties: { repo: { type: 'string', description: 'name یا owner/name' } }, required: ['repo'] } } },
{ type: 'function', function: {
name: 'github_create_repo',
description: 'ساخت مخزن جدید. پیش‌فرض خصوصی. اگر org داده شود در آن سازمان ساخته می‌شود.',
parameters: { type: 'object', properties: {
name: { type: 'string' },
private: { type: 'boolean', description: 'پیش‌فرض true' },
description: { type: 'string' },
org: { type: 'string', description: 'نام سازمان (اختیاری)' }
}, required: ['name'] } } },
{ type: 'function', function: {
name: 'github_list_files',
description: 'فهرست کامل فایل‌های یک مخزن در یک برنچ (درخت بازگشتی).',
parameters: { type: 'object', properties: {
repo: { type: 'string' }, branch: { type: 'string', description: 'پیش‌فرض: برنچ پیش‌فرض مخزن' },
path_prefix: { type: 'string', description: 'فقط فایل‌های زیر این مسیر (اختیاری)' }
}, required: ['repo'] } } },
{ type: 'function', function: {
name: 'github_read_file',
description: 'خواندن محتوای یک فایل از مخزن.',
parameters: { type: 'object', properties: {
repo: { type: 'string' }, path: { type: 'string' }, branch: { type: 'string' }
}, required: ['repo', 'path'] } } },
{ type: 'function', function: {
name: 'github_push',
description: 'ساخت یک کامیت و پوش آن به یک برنچ. می‌تواند فایل‌های فضای کار (from_workspace) و/یا فایل‌های مشخص (files) را بفرستد و فایل‌هایی را حذف کند. اگر برنچ وجود نداشته باشد از base_branch ساخته می‌شود. مخزن خالی هم پشتیبانی می‌شود. مخزن باید از قبل وجود داشته باشد.',
parameters: { type: 'object', properties: {
repo: { type: 'string' },
message: { type: 'string', description: 'پیام کامیت' },
branch: { type: 'string', description: 'پیش‌فرض: برنچ پیش‌فرض مخزن' },
base_branch: { type: 'string', description: 'اگر branch وجود ندارد، از این ساخته شود' },
from_workspace: { type: 'boolean', description: 'همه فایل‌های فضای کار پوش شوند' },
workspace_paths: { type: 'array', items: { type: 'string' }, description: 'فقط این فایل‌های فضای کار (اختیاری)' },
target_dir: { type: 'string', description: 'فایل‌های فضای کار داخل این پوشه مخزن قرار بگیرند (اختیاری)' },
files: { type: 'array', description: 'فایل‌هایی که مستقیم نوشته/جایگزین می‌شوند', items: { type: 'object', properties: {
path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } },
delete_paths: { type: 'array', items: { type: 'string' }, description: 'مسیر فایل‌هایی که حذف شوند' }
}, required: ['repo', 'message'] } } },
{ type: 'function', function: {
name: 'github_create_branch',
description: 'ساخت برنچ جدید از یک برنچ دیگر.',
parameters: { type: 'object', properties: {
repo: { type: 'string' }, branch: { type: 'string' }, from: { type: 'string', description: 'پیش‌فرض: برنچ پیش‌فرض' }
}, required: ['repo', 'branch'] } } },
{ type: 'function', function: {
name: 'github_create_pull_request',
description: 'ساخت Pull Request.',
parameters: { type: 'object', properties: {
repo: { type: 'string' }, head: { type: 'string', description: 'برنچ تغییرات' },
base: { type: 'string', description: 'پیش‌فرض: برنچ پیش‌فرض' }, title: { type: 'string' }, body: { type: 'string' }
}, required: ['repo', 'head', 'title'] } } },
{ type: 'function', function: {
name: 'workspace_list_files',
description: 'فهرست فایل‌های فضای کار (فایل‌ها/ZIPهایی که کاربر در چت فرستاده).',
parameters: { type: 'object', properties: {} } } },
{ type: 'function', function: {
name: 'workspace_read_file',
description: 'خواندن یک فایل متنی از فضای کار.',
parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } } },
{ type: 'function', function: {
name: 'workspace_write_file',
description: 'ساخت یا بازنویسی کامل یک فایل متنی در فضای کار (مثلاً اصلاح باگ، ساخت README یا .gitignore قبل از پوش).',
parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } } },
{ type: 'function', function: {
name: 'workspace_edit_file',
description: 'ویرایش بخشی از یک فایل متنی فضای کار با جایگزینی دقیق متن (old_text باید دقیقاً و فقط یک بار در فایل باشد).',
parameters: { type: 'object', properties: {
path: { type: 'string' }, old_text: { type: 'string' }, new_text: { type: 'string' }
}, required: ['path', 'old_text', 'new_text'] } } },
{ type: 'function', function: {
name: 'workspace_delete_file',
description: 'حذف یک فایل از فضای کار.',
parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } } },
{ type: 'function', function: {
name: 'web_search',
description: 'جستجوی ساده وب (DuckDuckGo) برای اطلاعات عمومی.',
parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } } },
{ type: 'function', function: {
name: 'run_code',
description: 'اجرای کد در سندباکس آنلاین و برگرداندن خروجی و خطا. برای تست کدهای نوشته‌شده یا جواب دادن به سوال «این کد چی چاپ می‌کنه؟». زبان‌ها: python، javascript، typescript، java (کلاس اصلی باید Main باشد)، c، cpp، csharp، go، rust، php، ruby، bash، kotlin، swift، r، sql، lua.',
parameters: { type: 'object', properties: {
language: { type: 'string', description: 'زبان کد، مثل python یا javascript' },
code: { type: 'string', description: 'کد کامل و قابل اجرا' },
stdin: { type: 'string', description: 'ورودی استاندارد (اختیاری)' }
}, required: ['language', 'code'] } } },
{ type: 'function', function: {
name: 'project_list',
description: 'فهرست پروژه‌های کاربر و پروژه فعال (در حالت پروژه هر پروژه فایل‌های خودش را دارد).',
parameters: { type: 'object', properties: {} } } },
{ type: 'function', function: {
name: 'project_create',
description: 'ساخت پروژه جدید و فعال کردن آن. فضای کار خالی می‌شود تا فایل‌های پروژه جدید پیاده شوند.',
parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } } },
{ type: 'function', function: {
name: 'project_switch',
description: 'فعال کردن یک پروژه موجود تا فایل‌های آن در فضای کار بارگذاری شود.',
parameters: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } } }
];

// متن کوتاه پیشرفت کار برای هر ابزار
function toolLabel(name, a) {
switch (name) {
case 'github_whoami': return 'بررسی اتصال گیت‌هاب';
case 'github_list_repos': return 'گرفتن فهرست مخزن‌ها';
case 'github_get_repo': return `بررسی مخزن ${a.repo || ''}`;
case 'github_create_repo': return `ساخت مخزن ${a.name || ''} (${a.private === false ? 'عمومی' : 'خصوصی'})`;
case 'github_list_files': return `دیدن فایل‌های ${a.repo || ''}`;
case 'github_read_file': return `خواندن ${a.path || ''}`;
case 'github_push': return `کامیت و پوش به ${a.repo || ''}${a.branch ? ` (${a.branch})` : ''}`;
case 'github_create_branch': return `ساخت برنچ ${a.branch || ''}`;
case 'github_create_pull_request': return `ساخت Pull Request`;
case 'workspace_list_files': return 'دیدن فایل‌های فضای کار';
case 'workspace_read_file': return `خواندن ${a.path || ''}`;
case 'workspace_write_file': return `نوشتن ${a.path || ''}`;
case 'workspace_edit_file': return `ویرایش ${a.path || ''}`;
case 'workspace_delete_file': return `حذف ${a.path || ''} از فضای کار`;
case 'web_search': return `جستجو: ${a.query || ''}`;
case 'run_code': return `اجرای کد ${a.language || ''}`;
case 'project_list': return 'دیدن پروژه‌ها';
case 'project_create': return `ساخت پروژه ${a.name || ''}`;
case 'project_switch': return `فعال کردن پروژه ${a.name || ''}`;
default: return name;
}
}

// ---------- اجرای ابزارها ----------
async function executeTool(name, args, ctx) {
const { env, chatId, userId } = ctx;
const needToken = async () => {
if (ctx.token === undefined) ctx.token = await getGithubToken(userId, env);
if (!ctx.token) {
const e = new Error('گیت‌هاب وصل نیست. به کاربر بگو توکن را با دستور /github <توکن> بفرستد (پیامش خودکار پاک می‌شود).');
e.noRetry = true;
throw e;
}
return ctx.token;
};

switch (name) {
case 'github_whoami': {
const t = await needToken();
return await githubWhoAmI(t);
}
case 'github_list_repos': {
const t = await needToken();
const { data } = await ghRequest(t, 'GET', '/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member');
const q = (args.query || '').toLowerCase();
return data
.filter(r => !q || r.full_name.toLowerCase().includes(q))
.slice(0, 60)
.map(r => ({ full_name: r.full_name, private: r.private, default_branch: r.default_branch, updated_at: r.updated_at, empty: r.size === 0 }));
}
case 'github_get_repo': {
const t = await needToken();
const full = await resolveRepo(t, args.repo, ctx);
try {
const { data } = await ghRequest(t, 'GET', `/repos/${full}`);
let branches = [];
try {
const b = await ghRequest(t, 'GET', `/repos/${full}/branches?per_page=50`);
branches = b.data.map(x => x.name);
} catch (e) { /* مخزن خالی */ }
return {
exists: true, full_name: data.full_name, private: data.private, default_branch: data.default_branch,
empty: branches.length === 0, branches, html_url: data.html_url,
can_push: data.permissions ? !!data.permissions.push : undefined
};
} catch (e) {
if (e.status === 404) return { exists: false, full_name: full, note: 'مخزن وجود ندارد یا توکن به آن دسترسی ندارد' };
throw e;
}
}
case 'github_create_repo': {
const t = await needToken();
const body = { name: args.name, private: args.private !== false, description: args.description || undefined, auto_init: false };
const path = args.org ? `/orgs/${encodeURIComponent(args.org)}/repos` : '/user/repos';
const { data } = await ghRequest(t, 'POST', path, body);
return { ok: true, full_name: data.full_name, private: data.private, html_url: data.html_url, default_branch: data.default_branch || 'main' };
}
case 'github_list_files': {
const t = await needToken();
const full = await resolveRepo(t, args.repo, ctx);
let branch = args.branch;
if (!branch) branch = (await ghRequest(t, 'GET', `/repos/${full}`)).data.default_branch;
try {
const { data } = await ghRequest(t, 'GET', `/repos/${full}/git/trees/${encodePath(branch)}?recursive=1`);
const prefix = cleanRepoPath(args.path_prefix || '');
const files = data.tree.filter(x => x.type === 'blob' && (!prefix || x.path.startsWith(prefix)));
return { repo: full, branch, total_files: files.length, truncated: !!data.truncated, files: files.slice(0, 400).map(x => x.path) };
} catch (e) {
if (e.status === 409) return { repo: full, branch, total_files: 0, note: 'مخزن خالی است' };
throw e;
}
}
case 'github_read_file': {
const t = await needToken();
const full = await resolveRepo(t, args.repo, ctx);
const ref = args.branch ? `?ref=${encodeURIComponent(args.branch)}` : '';
const { data } = await ghRequest(t, 'GET', `/repos/${full}/contents/${encodePath(cleanRepoPath(args.path))}${ref}`);
if (Array.isArray(data)) return { is_directory: true, entries: data.map(x => `${x.type}: ${x.path}`) };
let content = data.encoding === 'base64' ? base64ToUtf8(data.content) : (data.content || '');
if (!content && data.download_url) content = await (await fetch(data.download_url)).text();
return { path: data.path, size: data.size, content };
}
case 'github_push': {
const t = await needToken();
const full = await resolveRepo(t, args.repo, ctx);
let files = [];
if (args.from_workspace || (args.workspace_paths && args.workspace_paths.length)) {
const ws = await getWorkspace(chatId, env);
let wsFiles = ws.files;
if (args.workspace_paths && args.workspace_paths.length) {
const want = new Set(args.workspace_paths.map(cleanRepoPath));
wsFiles = wsFiles.filter(f => want.has(f.path));
}
if (!wsFiles.length) throw new Error('فضای کار خالی است یا فایل‌های خواسته‌شده در آن نیست');
const dir = cleanRepoPath(args.target_dir || '').replace(/\/$/, '');
files = wsFiles
.filter(f => !ZIP_SECRET_FILES.test(f.path))
.map(f => ({ path: dir ? `${dir}/${f.path}` : f.path, text: f.text, b64: f.b64 }));
}
for (const f of (args.files || [])) {
const p = cleanRepoPath(f.path);
files = files.filter(x => x.path !== p);
files.push({ path: p, text: String(f.content ?? '') });
}
return await githubPushFiles(t, full, {
branch: args.branch, baseBranch: args.base_branch, message: args.message || 'Update files',
files, deletePaths: args.delete_paths || []
});
}
case 'github_create_branch': {
const t = await needToken();
const full = await resolveRepo(t, args.repo, ctx);
const from = args.from || (await ghRequest(t, 'GET', `/repos/${full}`)).data.default_branch;
const { data: ref } = await ghRequest(t, 'GET', `/repos/${full}/git/ref/heads/${encodePath(from)}`);
await ghRequest(t, 'POST', `/repos/${full}/git/refs`, { ref: `refs/heads/${args.branch}`, sha: ref.object.sha });
return { ok: true, branch: args.branch, from, url: `https://github.com/${full}/tree/${encodeURIComponent(args.branch)}` };
}
case 'github_create_pull_request': {
const t = await needToken();
const full = await resolveRepo(t, args.repo, ctx);
const base = args.base || (await ghRequest(t, 'GET', `/repos/${full}`)).data.default_branch;
const { data } = await ghRequest(t, 'POST', `/repos/${full}/pulls`, { title: args.title, head: args.head, base, body: args.body || '' });
return { ok: true, number: data.number, html_url: data.html_url };
}
case 'workspace_list_files': {
const ws = await getWorkspace(chatId, env);
return {
name: ws.name, total_files: ws.files.length,
total_size: formatSizeClient(ws.files.reduce((a, f) => a + (f.size || 0), 0)),
files: ws.files.slice(0, 400).map(f => `${f.path} (${formatSizeClient(f.size || 0)}${f.b64 !== undefined ? ', باینری' : ''})`)
};
}
case 'workspace_read_file': {
const ws = await getWorkspace(chatId, env);
const f = ws.files.find(x => x.path === cleanRepoPath(args.path));
if (!f) throw new Error('این فایل در فضای کار نیست');
if (f.text === undefined) return { path: f.path, binary: true, size: f.size };
return { path: f.path, content: f.text };
}
case 'workspace_write_file': {
const ws = await addFilesToWorkspace(chatId, [{ path: args.path, size: new TextEncoder().encode(String(args.content ?? '')).length, text: String(args.content ?? '') }], env, null);
return { ok: true, path: cleanRepoPath(args.path), total_files: ws.files.length };
}
case 'workspace_edit_file': {
const ws = await getWorkspace(chatId, env);
const f = ws.files.find(x => x.path === cleanRepoPath(args.path));
if (!f || f.text === undefined) throw new Error('فایل متنی در فضای کار پیدا نشد');
const count = f.text.split(args.old_text).length - 1;
if (count === 0) throw new Error('old_text در فایل پیدا نشد؛ اول فایل را بخوان و متن دقیق را بده');
if (count > 1) throw new Error(`old_text ${count} بار در فایل هست؛ متن طولانی‌تر و یکتا بده`);
f.text = f.text.replace(args.old_text, () => args.new_text);
f.size = new TextEncoder().encode(f.text).length;
await putWorkspace(chatId, ws, env);
return { ok: true, path: f.path };
}
case 'workspace_delete_file': {
const ws = await getWorkspace(chatId, env);
const before = ws.files.length;
ws.files = ws.files.filter(x => x.path !== cleanRepoPath(args.path));
await putWorkspace(chatId, ws, env);
return { ok: before !== ws.files.length };
}
case 'web_search': {
await incrementStat('total_search', env);
return { result: await webSearch(args.query || '') };
}
case 'run_code': {
const lang = normalizeRunLanguage(args.language) || guessLanguage(args.code || '') || 'python';
const r = await runCodeInSandbox({ language: lang, code: args.code || '', stdin: args.stdin || '' });
await incrementStat('total_runs', env);
return { ok: r.ok, language: lang, status: r.status, stdout: trimRunOutput(r.stdout), stderr: trimRunOutput(r.stderr), compile_output: trimRunOutput(r.compile), time: r.time };
}
case 'project_list': {
return await projectListInfo(chatId, env);
}
case 'project_create': {
const r = await createProject(chatId, args.name, env);
return { ok: true, ...r, active: r.name };
}
case 'project_switch': {
const r = await useProject(chatId, args.name, env);
return { ok: true, ...r, active: r.name };
}
default:
throw new Error('ابزار ناشناخته: ' + name);
}
}

// ---------- پیام وضعیت (پیشرفت کار، مثل گزارش قدم‌به‌قدم) ----------
function createStatus(chatId, env) {
const lines = [];
let messageId = null;
const render = () => lines.map(l => `${l.state === 'run' ? '⏳' : l.state === 'ok' ? '✅' : '⚠️'} ${l.text}`).join('\n');
const push = async () => {
const text = render().substring(0, 3900);
try {
if (!messageId) {
const r = await sendMessage(chatId, text, env);
const d = await r.json().catch(() => ({}));
messageId = d.result?.message_id || null;
} else {
await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/editMessageText`, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ chat_id: chatId, message_id: messageId, text })
});
}
} catch (e) { /* پیام وضعیت مهم نیست */ }
};
return {
async start(text) { lines.push({ text, state: 'run' }); await push(); return lines.length - 1; },
async finish(i, ok, extra) {
if (!lines[i]) return;
lines[i].state = ok ? 'ok' : 'err';
if (extra) lines[i].text += ` — ${extra}`;
await push();
},
get used() { return lines.length > 0; }
};
}

function stringifyToolResult(result) {
let s = typeof result === 'string' ? result : JSON.stringify(result);
if (s.length > TOOL_RESULT_MAX_CHARS) s = s.substring(0, TOOL_RESULT_MAX_CHARS) + '... [خروجی کوتاه شد]';
return s;
}

// ---------- حلقه اصلی ایجنت ----------
async function runAgent(chatId, userId, userContent, env, settings, opts = {}) {
await sendChatAction(chatId, 'typing', env);
const history = await getHistory(chatId, env, settings);

// زمینه: وضعیت اتصال گیت‌هاب و فضای کار (بدون افشای توکن)
const token = await getGithubToken(userId, env);
const ws = await getWorkspace(chatId, env);
let context = `\n\nوضعیت فعلی:\n- گیت‌هاب: ${token ? 'وصل است (توکن ذخیره شده)' : 'وصل نیست — اگر کاربر کار گیت‌هابی خواست، بگو توکن را با /github <توکن> بفرستد'}`;
const pidx = await getProjectIndex(chatId, env);
context += `\n- پروژه فعال: ${pidx.active ? `«${pidx.active}»${pidx.names.length > 1 ? ` (پروژه‌های دیگر: ${pidx.names.filter(n => n !== pidx.active).join('، ')})` : ''}` : 'ندارد (می‌شود با project_create ساخت)'}`;
context += `\n- فضای کار: ${ws.files.length ? `«${ws.name || 'بدون نام'}» با ${ws.files.length} فایل` : 'خالی'}`;
context += `\n- تاریخ: ${new Date().toISOString().slice(0, 10)}`;
if (opts.isCode) context += '\n- پیام کاربر احتمالاً کد یا لاگ خطاست؛ مشکل واقعی را پیدا کن و راه‌حل بده.';

const messages = [
{ role: 'system', content: AGENT_PROMPT + context },
...history,
{ role: 'user', content: userContent }
];

const ctx = { env, chatId, userId, token: token || null, login: null };
const status = createStatus(chatId, env);
let finalText = '';
// با مدل شخصی کاربر، پرچم سراسری نادیده گرفته می‌شود (ممکن است مدل او ابزارها را پشتیبانی کند)
const userConn = await getUserAIConn(userId, env);
let useTools = userConn ? true : !agentToolsUnsupported;
const failures = {};

for (let step = 0; step < AGENT_MAX_STEPS; step++) {
let msg;
try {
msg = await callAI(messages, env, { userId, raw: true, tools: useTools ? AGENT_TOOLS : undefined, max_tokens: 4000, temperature: 0.5 });
} catch (e) {
// اگر سرویس از ابزارها پشتیبانی نکند، بدون ابزار ادامه بده
if (useTools && step === 0 && (e.status === 400 || e.status === 422) && /tool|function/i.test(e.message)) {
if (!userConn) agentToolsUnsupported = true;
useTools = false;
step--;
continue;
}
throw e;
}

const calls = msg.tool_calls || [];
if (!calls.length) {
finalText = msg.content || '';
break;
}

messages.push({ role: 'assistant', content: msg.content || null, tool_calls: calls });
for (const call of calls) {
const name = call.function?.name;
let args = {};
try { args = JSON.parse(call.function?.arguments || '{}'); } catch (e) { args = {}; }
const idx = await status.start(toolLabel(name, args));
await sendChatAction(chatId, 'typing', env);
let result;
try {
result = await executeTool(name, args, ctx);
await status.finish(idx, true);
} catch (e) {
const key = name + ':' + (call.function?.arguments || '');
failures[key] = (failures[key] || 0) + 1;
result = { error: e.message, hint: failures[key] > 1 ? 'این کار دوبار با همین ورودی شکست خورده؛ تکرارش نکن، راه دیگری امتحان کن یا مشکل را به کاربر بگو.' : undefined };
await status.finish(idx, false, e.message.substring(0, 120));
}
messages.push({ role: 'tool', tool_call_id: call.id, content: stringifyToolResult(result) });
}
}

// اگر به سقف قدم‌ها رسید، یک جمع‌بندی بدون ابزار بگیر
if (!finalText) {
messages.push({ role: 'user', content: 'به سقف تعداد قدم‌ها رسیدی. بدون ابزار، کوتاه بگو تا اینجا چه کار شد، چه چیزی مانده و کاربر چه کند.' });
try {
finalText = await callAI(messages, env, { userId, max_tokens: 1500 });
} catch (e) {
finalText = 'کار طولانی شد و نیمه‌کاره ماند. بگو ادامه بدم.';
}
}

await addHistory(chatId, [
{ role: 'user', content: opts.historyText || userContent },
{ role: 'assistant', content: finalText }
], env, settings);

await sendAnswerWithQuickButtons(chatId, finalText, env);
return finalText;
}

// =============== توابع کمکی ===============

function jsonResponse(data, status = 200) {
return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

function isTextFile(ext, mime) {
if (ext && TEXT_EXTENSIONS.has(ext)) return true;
if (mime && (mime.startsWith('text/') || mime.includes('json') ||
mime.includes('javascript') || mime.includes('xml') || mime.includes('yaml'))) return true;
return false;
}

function formatSizeClient(bytes) {
if (bytes < 1024) return bytes + ' B';
if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function arrayBufferToBase64(buffer) {
const bytes = new Uint8Array(buffer);
let binary = '';
const CHUNK = 0x8000;
for (let i = 0; i < bytes.length; i += CHUNK) {
binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
}
return btoa(binary);
}

function detectLanguage(code) {
if (/^\s*#include\s*<.+>/m.test(code)) return 'C/C++';
if (/<\?php/.test(code)) return 'PHP';
if (/public\s+(class|static\s+void\s+main)/.test(code)) return 'Java';
if (/def\s+\w+\s*\(.*\)\s*:/.test(code) || /^\s*import\s+\w+/m.test(code)) return 'Python';
if (/<html[\s>]|<div[\s>]|<!DOCTYPE/i.test(code)) return 'HTML';
if (/function\s+\w+\s*\(|=>|const\s+\w+\s*=|let\s+\w+\s*=/.test(code)) return 'JavaScript';
return null;
}

// تحلیل محلی ساده (fallback وقتی AI تنظیم نیست)
function analyzeCode(code, defaultLanguage) {
const language = detectLanguage(code) || defaultLanguage || 'نامشخص';
const lines = code.split('\n');
const issues = [];

const closers = { '(': ')', '[': ']', '{': '}' };
const openers = Object.keys(closers);
const closerSet = new Set(Object.values(closers));
const stack = [];
let unbalanced = false;

for (const ch of code) {
if (openers.includes(ch)) stack.push(closers[ch]);
else if (closerSet.has(ch)) {
if (stack.pop() !== ch) { unbalanced = true; break; }
}
}
if (unbalanced || stack.length > 0) {
issues.push('پرانتز / آکولاد / براکت نامتعادل یا بسته‌نشده پیدا شد.');
}

const todoCount = (code.match(/TODO|FIXME/gi) || []).length;
if (todoCount > 0) issues.push(`${todoCount} مورد TODO/FIXME در کد یافت شد.`);

const longLines = lines.filter(l => l.length > 120).length;
if (longLines > 0) issues.push(`${longLines} خط طولانی‌تر از ۱۲۰ کاراکتر وجود دارد.`);

let report = `🔍 نتیجه تحلیل کد:\n\n`;
report += `زبان تشخیص داده‌شده: ${language}\n`;
report += `تعداد خطوط: ${lines.length}\n`;
report += `تعداد کاراکتر: ${code.length}\n\n`;
report += issues.length > 0
? 'مشکلات یافت‌شده:\n' + issues.map(i => '• ' + i).join('\n')
: '✅ مشکل ساختاری مشخصی پیدا نشد.';

return report;
}

async function saveUser(userId, username, chatId, env) {
await env.DB.prepare(
`INSERT OR IGNORE INTO users (id, username, chat_id) VALUES (?, ?, ?)`
).bind(userId, username, chatId).run();
}

async function incrementStat(statName, env) {
const current = await env.STATS.get(statName);
const newValue = (parseInt(current) || 0) + 1;
await env.STATS.put(statName, newValue.toString());
}

async function sendMessage(chatId, text, env, markup = null, parseMode = null) {
const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
// markup: آرایه ردیف‌ها = دکمه شیشه‌ای | شیء = reply_markup کامل (مثلاً کیبورد ثابت)
const reply_markup = !markup ? null : (Array.isArray(markup) ? { inline_keyboard: markup } : markup);
return await fetch(url, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({
chat_id: chatId,
text: text,
...(parseMode ? { parse_mode: parseMode } : {}),
...(reply_markup ? { reply_markup } : {})
})
});
}

// ارسال پیام‌های طولانی با فرمت زیبا (کد داخل بلوک) — تلگرام: حداکثر ۴۰۹۶ کاراکتر
async function sendLongMessage(chatId, text, env) {
if (!text) return;
for (const chunk of splitMessage(String(text), 3500)) {
await sendFormatted(chatId, chunk, env);
}
}

// تقسیم متن روی مرز خط؛ بلوک کد نیمه‌کاره بسته و در پیام بعدی دوباره باز می‌شود
function splitMessage(text, max = 3500) {
if (text.length <= max) return [text];
const lines = text.split('\n').flatMap(l => l.length > max ? (l.match(new RegExp(`.{1,${max}}`, 'g')) || [l]) : [l]);
const chunks = [];
let cur = '';
let inFence = false;
let header = '```';
const flush = () => { if (cur.trim()) chunks.push(inFence ? cur + '\n```' : cur); };

for (const line of lines) {
if (cur.length + line.length + 1 > max) {
flush();
cur = inFence ? header : '';
}
cur = cur ? cur + '\n' + line : line;
const t = line.trim();
if (t.startsWith('```') && ((t.match(/```/g) || []).length % 2 === 1)) {
if (inFence) inFence = false;
else { inFence = true; header = t; }
}
}
if (cur.trim()) chunks.push(cur);
return chunks;
}

function escapeTg(s) {
return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// تبدیل Markdown ساده به HTML تلگرام
function mdToTelegramHtml(text) {
const blocks = [];
const inline = [];
let t = text.replace(/```[\w+#.-]*[ \t]*\n?([\s\S]*?)```/g, (_, code) => {
blocks.push(code.replace(/\n$/, ''));
return `\u0000B${blocks.length - 1}\u0000`;
});
t = t.replace(/`([^`\n]+)`/g, (_, c) => {
inline.push(c);
return `\u0000I${inline.length - 1}\u0000`;
});
t = escapeTg(t);
t = t.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
t = t.replace(/^#{1,6}\s+(.+)$/gm, '<b>$1</b>');
t = t.replace(/\u0000I(\d+)\u0000/g, (_, i) => `<code>${escapeTg(inline[i])}</code>`);
t = t.replace(/\u0000B(\d+)\u0000/g, (_, i) => `<pre><code>${escapeTg(blocks[i])}</code></pre>`);
return t;
}

// ارسال با HTML؛ اگر تلگرام نپذیرفت، متن ساده ارسال می‌شود
async function sendFormatted(chatId, text, env, markup = null) {
const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
const reply_markup = !markup ? null : (Array.isArray(markup) ? { inline_keyboard: markup } : markup);
try {
const res = await fetch(url, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ chat_id: chatId, text: mdToTelegramHtml(text), parse_mode: 'HTML', ...(reply_markup ? { reply_markup } : {}) })
});
if (res.ok) return res;
} catch (e) { /* fallback */ }
return sendMessage(chatId, text, env, markup);
}

async function sendChatAction(chatId, action, env) {
const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendChatAction`;
await fetch(url, {
method: 'POST',
headers: { 'Content-Type': 'application/json' },
body: JSON.stringify({ chat_id: chatId, action: action })
}).catch(() => {});
}

async function getTelegramFile(fileId, env) {
const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getFile?file_id=${fileId}`;
const res = await fetch(url);
const data = await res.json();
return data.result || {};
}

async function downloadTelegramFile(filePath, env) {
const url = `https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${filePath}`;
const res = await fetch(url);
if (!res.ok) throw new Error('دانلود فایل از تلگرام ناموفق بود');
return await res.arrayBuffer();
}

// =============== توابع API پنل ===============

async function getStats(env) {
return jsonResponse(await getStatsData(env));
}

async function getStatsData(env) {
const totalMessages = await env.STATS.get('total_messages') || '0';
const totalCode = await env.STATS.get('total_code') || '0';
const totalSearch = await env.STATS.get('total_search') || '0';
const totalFiles = await env.STATS.get('total_files') || '0';
const totalUsersRow = await env.DB.prepare('SELECT COUNT(*) as total FROM users').first();
return {
total_users: totalUsersRow?.total || 0,
total_messages: totalMessages,
total_code: totalCode,
total_search: totalSearch,
total_files: totalFiles
};
}

async function getUsers(env) {
return jsonResponse({ users: await getUsersData(env) });
}

async function getUsersData(env) {
const { results } = await env.DB.prepare(
'SELECT * FROM users ORDER BY created_at DESC LIMIT 100'
).all();
return results;
}

async function getUserDetail(userId, env) {
const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
return jsonResponse({
user: user || { id: userId, username: 'کاربر' }
});
}

async function deleteUser(userId, env) {
await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
return jsonResponse({ message: 'کاربر حذف شد' });
}

async function broadcastMessage(message, type, env) {
if (!message) return jsonResponse({ message: 'متن پیام خالی است' }, 400);

const stmt = (type && type !== 'all')
? env.DB.prepare('SELECT chat_id FROM users WHERE preferred_language = ?').bind(type)
: env.DB.prepare('SELECT chat_id FROM users');
const { results: users } = await stmt.all();

let sent = 0, failed = 0;
for (const user of users) {
try {
const r = await sendMessage(user.chat_id, message, env);
if (r.ok) sent++; else failed++;
} catch (error) {
failed++;
}
}
return jsonResponse({ message: `ارسال شد: ${sent}، ناموفق: ${failed}`, sent, failed });
}

async function getSettings(env) {
const s = await getSettingsData(env);
return jsonResponse({ ...s, ai_api_key: maskApiKey(s.ai_api_key) });
}

async function getSettingsData(env) {
const settings = await env.STATS.get('settings');
if (!settings) return { ...DEFAULT_SETTINGS };
return { ...DEFAULT_SETTINGS, ...JSON.parse(settings) };
}

// ذخیره تنظیمات با merge — کلید API ماسک‌شده یا خالی یعنی «تغییر نکن»
async function saveSettings(newSettings, env) {
const current = await getSettingsData(env);
if (!newSettings.ai_api_key || newSettings.ai_api_key.includes('••••')) {
newSettings.ai_api_key = current.ai_api_key || '';
}
const merged = { ...current, ...newSettings };
await env.STATS.put('settings', JSON.stringify(merged));
return jsonResponse({ message: 'تنظیمات ذخیره شد' });
}

async function getFilesList(env) {
const files = [];
const list = await env.FILES.list();
for (const key of list.keys) {
const metadata = await env.FILES.get(key.name);
if (metadata) files.push(JSON.parse(metadata));
}
return jsonResponse({ files });
}

async function deleteFile(fileKey, env) {
await env.FILES.delete(fileKey);
return jsonResponse({ message: 'فایل حذف شد' });
}

async function getSystemStatus(env) {
return jsonResponse({
status: 'healthy',
providers: AI_PROVIDER_ORDER,
timestamp: new Date().toISOString()
});
}

async function setupWebhook(url, env) {
const workerUrl = `${url.origin}/webhook`;
let apiUrl = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook?url=${encodeURIComponent(workerUrl)}`;
if (env.WEBHOOK_SECRET) apiUrl += `&secret_token=${encodeURIComponent(env.WEBHOOK_SECRET)}`;
const response = await fetch(apiUrl);
const data = await response.json();
return new Response(JSON.stringify(data, null, 2), {
headers: { 'Content-Type': 'application/json' }
});
}
