'use strict';
/* منصة الفيصل في الفيزياء — واجهة الاستخدام */

const appEl = document.getElementById('app');
const toastEl = document.getElementById('toast');
const GRADES = { '1': 'أولى ثانوي', '2': 'تانية ثانوي', '3': 'تالتة ثانوي' };
const LETTERS = ['أ', 'ب', 'ج', 'د'];
const TENANT = (location.pathname.match(/^\/t\/([a-z0-9-]+)/i) || [])[1] || '';
const tenantHref = (hash) => (TENANT ? '/t/' + TENANT : '/') + (hash || '');

const S = {
  me: null,
  site: null,
  loginRole: 'student',
  registerGrade: '1',
  home: { exams: [], notifications: [], unreadCount: 0 },
  exam: null,
  timer: null,
  result: null,
  cert: null,
  lb: { exams: [], examId: null, data: null },
  teacher: { tab: 'students', grade: 'all', lesson: 'all', data: null, formGrade: '1', selected: new Set(), openQuestion: null },
  busy: false,
};

/* ---------------- أدوات ---------------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
}
function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
}
function toast(msg, isErr) {
  toastEl.textContent = msg;
  toastEl.className = 'toast' + (isErr ? ' err' : '');
  toastEl.hidden = false;
  clearTimeout(toastEl._t);
  toastEl._t = setTimeout(() => { toastEl.hidden = true; }, 3200);
}
async function api(path, opts) {
  const options = Object.assign({ method: 'GET', headers: {} }, opts || {});
  options.headers['X-Tenant'] = TENANT;
  if (options.body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }
  const res = await fetch('/api' + path, options);
  let data = {};
  try { data = await res.json(); } catch (e) { data = {}; }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/login') && !path.startsWith('/register')) {
      S.me = null;
    }
    const err = new Error(data.error || 'حصل خطأ، جرّب تاني');
    err.status = res.status;
    throw err;
  }
  return data;
}
function go(route, param) {
  const hash = '#/' + route + (param ? '/' + param : '');
  if (location.hash === hash) handleRoute(); else location.hash = hash;
}
function clearTimer() {
  if (S.timer) { clearInterval(S.timer); S.timer = null; }
}
function brandName() { return (S.site && S.site.platformName) || 'منصة الفيصل في الفيزياء'; }
function brandSub() { return (S.site && S.site.brandSub) || 'مستر يوسف فيصل'; }
function brandMarkup(big) {
  const url = S.site && S.site.logoUrl;
  if (url) return `<img class="${big ? 'logo-img' : 'brand-logo'}" src="${esc(url)}" alt="${esc(brandName())}">`;
  return big ? '<div class="logo">في</div>' : '<div class="brand-mark">في</div>';
}
function topbar(rightHtml) {
  return '<header class="topbar"><div class="wrap">' +
    '<a class="brandline" href="' + tenantHref('#/') + '" data-act="go" data-route="" style="color:inherit;text-decoration:none">' +
    brandMarkup() +
    '<div><div class="brand-name">' + esc(brandName()) + '</div>' +
    '<div class="brand-sub">' + esc(brandSub()) + '</div></div></a>' +
    (rightHtml || '') + '</div></header>';
}

/* ---------------- الشاشات ---------------- */
function renderLogin() {
  clearTimer();
  appEl.innerHTML = topbar() + `
  <div class="wrap">
    <div class="auth-hero">
      ${brandMarkup(true)}
      <h1>${esc(brandName())}</h1>
      <p>${esc((S.site && S.site.tagline) || 'امتحانات الفيزياء أونلاين — تصحيح فوري وشهادة بعد كل امتحان')}</p>
    </div>
    <div class="card">
      <div class="seg">
        <button data-act="login-role" data-role="student" class="${S.loginRole === 'student' ? 'active' : ''}">طالب</button>
        <button data-act="login-role" data-role="teacher" class="${S.loginRole === 'teacher' ? 'active' : ''}">مدرس</button>
      </div>
      <form data-act="login" novalidate>
        <label class="field">رقم الموبايل
          <input name="phone" inputmode="numeric" autocomplete="username" placeholder="01xxxxxxxxx" required>
        </label>
        <label class="field">كلمة السر
          <input name="password" type="password" autocomplete="current-password" placeholder="••••••" required>
        </label>
        <div id="login-error" class="alert error hide" style="margin-bottom:12px"></div>
        <button class="btn primary" type="submit">دخول</button>
      </form>
      ${S.loginRole === 'student' ? `
      <p class="center small muted" style="margin:16px 0 0">لسه معندكش حساب؟
        <a href="#/register" data-act="go" data-route="register" style="color:var(--primary);font-weight:800">اعمل حساب جديد</a>
      </p>` : `<p class="center tiny muted" style="margin:16px 0 0">حساب المدرس بيتعمل من إعدادات السيرفر (seed.js)</p>`}
    </div>
    <p class="center tiny muted" style="margin-top:18px">نسخة تجريبية — بياناتك محفوظة على جهازك</p>
  </div>`;
}

function renderRegister() {
  clearTimer();
  appEl.innerHTML = topbar() + `
  <div class="wrap">
    <div class="auth-hero" style="padding-bottom:8px">
      <h1>حساب طالب جديد</h1>
      <p>سجّل مرة واحدة، وبعد كده تدخل برقمك وكلمة السر</p>
    </div>
    <div class="card">
      <form data-act="register" novalidate>
        <label class="field">الاسم بالكامل
          <input name="name" placeholder="مثال: مريم أحمد" required>
        </label>
        <label class="field">رقم الموبايل
          <input name="phone" inputmode="numeric" placeholder="01xxxxxxxxx" required>
        </label>
        <label class="field">كلمة السر
          <input name="password" type="password" placeholder="6 حروف أو أرقام على الأقل" required>
        </label>
        <div class="field" style="font-size:14px;font-weight:700;color:var(--ink-soft)">الصف
          <div class="grade-grid">
            ${Object.keys(GRADES).map((g) => `
              <label class="grade-opt ${S.registerGrade === g ? 'selected' : ''}">
                <input type="radio" name="grade" value="${g}" data-act="grade" ${S.registerGrade === g ? 'checked' : ''}>
                <span>${GRADES[g]}</span>
              </label>`).join('')}
          </div>
        </div>
        <div id="reg-error" class="alert error hide" style="margin:14px 0 0"></div>
        <button class="btn primary" type="submit" style="margin-top:16px">إنشاء الحساب</button>
      </form>
      <p class="center small muted" style="margin:14px 0 0">عندك حساب؟
        <a href="#/login" data-act="go" data-route="login" style="color:var(--primary);font-weight:800">ادخل من هنا</a>
      </p>
    </div>
  </div>`;
}

function examCardHtml(e) {
  const status = e.best
    ? `<span class="chip ${e.best.passed ? 'green' : 'grey'}">أفضل درجة ${e.best.score}/${e.best.total}</span>`
    : (e.inProgress ? '<span class="chip gold">جاري</span>' : '<span class="chip grey">لم تمتحن</span>');
  return `<div class="card exam-card">
    <div class="head">
      <div>
        <h3>${esc(e.title)}</h3>
        <div class="chips" style="margin-top:8px">
          <span class="chip">${e.questionsCount} أسئلة</span>
          <span class="chip">${e.durationMin} دقيقة</span>
          <span class="chip gold">الشهادة من ${e.passPercent}%</span>
        </div>
      </div>
      ${status}
    </div>
    <div class="foot">
      <span class="tiny muted">${e.attemptsCount ? 'امتحنت قبل كده ' + e.attemptsCount + ' مرة' : 'متاح دلوقتي'}</span>
      <button class="btn primary small" data-act="start-exam" data-id="${e.id}">${e.best || e.inProgress ? 'ادخل الامتحان' : 'ابدأ الامتحان'}</button>
    </div>
  </div>`;
}

async function renderHome() {
  clearTimer();
  const st = S.me.student;
  appEl.innerHTML = topbar(`<button class="icon-btn" data-act="logout">خروج</button>`) + `
  <div class="wrap">
    <div class="greet">
      <h1>أهلاً ${esc(st.name.split(' ')[0])}</h1>
      <p class="muted">${st.gradeLabel} · رقمك ${esc(st.phone)}</p>
    </div>
    <div id="home-body"><div class="card center muted">جاري التحميل...</div></div>
  </div>`;

  try {
    const [exams, notifs] = await Promise.all([
      api('/student/exams'),
      api('/student/notifications'),
    ]);
    S.home.exams = exams.exams;
    S.home.notifications = notifs.notifications;
    S.home.unreadCount = notifs.unreadCount;
  } catch (e) {
    toast(e.message, true);
    if (e.status === 401) return go('login');
    return;
  }

  const unread = S.home.notifications.filter((n) => n.unread);
  const bestPercent = S.home.exams.reduce((m, e) => Math.max(m, e.best ? e.best.percent : 0), 0);
  const body = document.getElementById('home-body');
  body.innerHTML = `
    ${unread.length ? `<div class="notif-banner" id="notif">
      <div class="dot"></div>
      <div style="flex:1">
        <strong>${esc(unread[0].title)}</strong>
        <span>${esc(unread[0].body)}</span>
      </div>
      <button class="btn small ghost" data-act="dismiss-notif" style="border:0;color:#8a6d1f">تم</button>
    </div>` : ''}
    <div class="stat-row">
      <div class="stat"><b>${S.home.exams.length}</b><span>امتحانات صفك</span></div>
      <div class="stat"><b>${S.home.exams.filter((e) => e.best).length}</b><span>خلصتها</span></div>
      <div class="stat"><b>${bestPercent}%</b><span>أعلى درجة</span></div>
    </div>
    <div class="pill-tabs" style="margin:6px 0 12px">
      <button class="pill active">الامتحانات</button>
      <button class="pill" data-act="go" data-route="videos">الفيديوهات</button>
    </div>
    <div class="row-between" style="margin:4px 2px 10px">
      <h2 style="margin:0">امتحاناتك</h2>
      ${(!S.site || !S.site.honorBoard || S.site.honorBoard.showToStudents) ? '<button class="btn small ghost" data-act="go" data-route="leaderboard" style="border:0;color:var(--primary)">لوحة الشرف ←</button>' : ''}
    </div>
    ${S.home.exams.length ? S.home.exams.map(examCardHtml).join('') : '<div class="card empty">مفيش امتحانات نزلت لصفك لسه. استنى الإشعار.</div>'}`;
}

function renderExam() {
  const ex = S.exam;
  if (!ex) return;
  const q = ex.exam.questions[ex.index];
  const total = ex.exam.questions.length;
  const answered = Object.keys(ex.answers).length;
  appEl.innerHTML = `
  <div class="exam-top">
    <div class="wrap">
      <div class="row-between">
        <div>
          <div class="title">${esc(ex.exam.title)}</div>
          <div class="tiny" style="opacity:.8">${esc(ex.exam.gradeLabel)}</div>
        </div>
        <div class="timer" id="timer">--:--</div>
      </div>
      <div class="progress"><i id="prog" style="width:${((ex.index + 1) / total) * 100}%"></i></div>
      <div class="exam-meta"><span>سؤال ${ex.index + 1} من ${total}</span><span>جاوبت ${answered} سؤال</span></div>
    </div>
  </div>
  <div class="wrap">
    <div class="card q-card">
      <div class="q-num">سؤال ${ex.index + 1} · ${esc(q.lesson || '')}</div>
      ${q.imageUrl ? `<img class="q-img" src="${esc(q.imageUrl)}" alt="صورة السؤال" loading="lazy">` : ''}
      <div class="q-text">${esc(q.text)}</div>
      <div id="choices">
        ${q.choices.map((c, i) => `
          <button class="choice ${ex.answers[q.id] === i ? 'selected' : ''}" data-act="choice" data-i="${i}">
            <span class="key">${LETTERS[i]}</span><span>${esc(c)}</span>
          </button>`).join('')}
      </div>
      <div class="nav-row">
        <button class="btn" data-act="prev" ${ex.index === 0 ? 'disabled' : ''}>السابق</button>
        ${ex.index === total - 1
          ? '<button class="btn primary" data-act="submit-exam">تسليم الامتحان</button>'
          : '<button class="btn primary" data-act="next">التالي</button>'}
      </div>
      ${ex.index === total - 1 ? '' : '<button class="btn ghost small" data-act="submit-exam" style="margin-top:10px;width:100%;border:0;color:var(--muted)">إنهاء وتسليم بدري</button>'}
    </div>
    <p class="center tiny muted" style="margin-top:14px">لو الوقت خلص، الامتحان بيتسلم لوحده باللي جاوبته</p>
  </div>`;
  startTimer();
}

function startTimer() {
  clearTimer();
  const tick = () => {
    const left = (Date.parse(S.exam.deadlineAt) - Date.now()) / 1000;
    const el = document.getElementById('timer');
    if (el) {
      el.textContent = fmtTime(left);
      el.classList.toggle('danger', left < 120);
    }
    if (left <= 0) { clearTimer(); submitExam(true); }
  };
  tick();
  S.timer = setInterval(tick, 1000);
}

async function submitExam(auto) {
  if (!S.exam || S.busy) return;
  if (!auto) {
    const answered = Object.keys(S.exam.answers).length;
    const total = S.exam.exam.questions.length;
    if (answered < total && !confirm(`جاوبت ${answered} من ${total} سؤال. تحب تسلّم كده؟`)) return;
  }
  S.busy = true;
  clearTimer();
  try {
    const res = await api('/attempts/' + S.exam.attemptId + '/submit', { method: 'POST', body: { answers: S.exam.answers } });
    sessionStorage.removeItem('answers-' + S.exam.attemptId);
    S.exam = null;
    go('result', res.attemptId);
  } catch (e) {
    toast(e.message, true);
  } finally {
    S.busy = false;
  }
}

async function renderResult(param) {
  clearTimer();
  appEl.innerHTML = topbar() + '<div class="wrap"><div class="card center muted">جاري التحميل...</div></div>';
  try {
    S.result = await api('/attempts/' + param);
  } catch (e) {
    appEl.innerHTML = topbar() + `<div class="wrap"><div class="card"><div class="alert error">${esc(e.message)}</div>
      <button class="btn primary" data-act="go" data-route="home" style="margin-top:14px">رجوع للرئيسية</button></div></div>`;
    return;
  }
  const r = S.result;
  appEl.innerHTML = topbar(`<button class="icon-btn" data-act="logout">خروج</button>`) + `
  <div class="wrap">
    <div class="card">
      <div class="result-hero">
        <div class="score-ring ${r.passed ? '' : 'fail'}" style="--p:${r.percent}%">
          <div class="inner"><div class="pct">${r.percent}%</div><div class="frac">${r.score} من ${r.total}</div></div>
        </div>
        <h2 style="margin:0">${r.passed ? 'مبروك، عدّيت' : 'قريب أوي، كمّل'}</h2>
        <p class="muted small">${esc(r.exam.title)} · ${esc(r.exam.gradeLabel)}</p>
        <div class="chips center" style="justify-content:center">
          <span class="chip">الوقت ${fmtTime(r.durationSec)}</span>
          <span class="chip ${r.passed ? 'green' : 'red'}">${r.passed ? 'شهادة جاهزة' : 'نسبة الشهادة ' + r.exam.passPercent + '%'}</span>
        </div>
      </div>
      <div class="stack" style="margin-top:18px">
        ${r.passed ? '<button class="btn gold" data-act="go" data-route="cert" data-param="' + r.attemptId + '">استلم شهادتك</button>' : ''}
        <button class="btn" data-act="go" data-route="leaderboard" data-param="${r.exam.id}">شوف لوحة الشرف</button>
        <button class="btn ghost" data-act="go" data-route="home">رجوع للرئيسية</button>
      </div>
    </div>
    <h3 style="margin:22px 4px 10px">مراجعة الإجابات</h3>
    ${r.review.map((q, i) => `
      <div class="review-item ${q.isCorrect ? 'correct' : 'wrong'}">
        <div class="row-between">
          <div class="q">${i + 1}. ${esc(q.text)}</div>
          <span class="chip ${q.isCorrect ? 'green' : 'red'}">${q.isCorrect ? 'صح' : 'غلط'}</span>
        </div>
        ${q.imageUrl ? `<img class="q-img small-img" src="${esc(q.imageUrl)}" alt="صورة السؤال" loading="lazy">` : ''}
        ${q.choices.map((c, ci) => {
          const cls = ci === q.correct ? 'correct' : (ci === q.chosen ? 'chosen-wrong' : '');
          const mark = ci === q.correct ? '✓' : (ci === q.chosen ? '✗' : '');
          return `<div class="opt ${cls}"><span>${LETTERS[ci]})</span><span>${esc(c)}</span><span style="margin-inline-start:auto">${mark}</span></div>`;
        }).join('')}
        ${q.explanation ? `<div class="explain">${esc(q.explanation)}</div>` : ''}
      </div>`).join('')}
  </div>`;
}

async function renderCert(param) {
  clearTimer();
  appEl.innerHTML = topbar() + '<div class="wrap"><div class="card center muted">جاري التحميل...</div></div>';
  try {
    S.cert = await api('/attempts/' + param);
  } catch (e) {
    toast(e.message, true);
    return go('home');
  }
  const r = S.cert;
  if (!r.passed) {
    appEl.innerHTML = topbar() + `<div class="wrap"><div class="card center">
      <h2>الشهادة لسه مش متاحة</h2>
      <p class="muted">الشهادة بتطلع لمن يجيب ${r.exam.passPercent}% أو أكتر، ودرجتك ${r.percent}%.</p>
      <button class="btn primary" data-act="go" data-route="home">رجوع للرئيسية</button></div></div>`;
    return;
  }
  const c = r.certificate || {};
  const bgStyle = r.certificateBg ? ` style="background-image:url('${esc(r.certificateBg)}');background-size:cover;background-position:center"` : '';
  appEl.innerHTML = topbar(`<button class="icon-btn" data-act="logout">خروج</button>`) + `
  <div class="wrap cert-wrap">
    <div class="cert ${r.certificateBg ? 'has-bg' : ''}" id="cert-card"${bgStyle}>
      ${r.certificateBg ? '' : `<div class="crest">${r.logoUrl ? `<img src="${esc(r.logoUrl)}" alt="">` : 'في'}</div>`}
      <div class="kicker">${esc(c.kicker || r.platformName || '')}</div>
      <h2>${esc(c.title || 'شهادة تقدير')}</h2>
      <div class="line"></div>
      <div class="tiny muted">تُمنح هذه الشهادة إلى</div>
      <div class="name">${esc(r.student.name)}</div>
      <div class="body">${esc(c.body || 'لاجتيازه بنجاح امتحان')}<br><b>${esc(r.exam.title)}</b><br>${esc(r.exam.gradeLabel)}</div>
      <div class="score-badge">الدرجة ${r.score} من ${r.total} — ${r.percent}%</div>
      <div class="foot">
        <div class="sign"><i></i><b>${esc(c.signature || '')}</b><span>${esc(c.signatureRole || '')}</span></div>
        <div class="sign"><i></i><b>${fmtDate(r.submittedAt)}</b><span>تاريخ الامتحان</span></div>
      </div>
    </div>
    <div class="stack no-print" style="margin-top:16px">
      <button class="btn primary" data-act="download-cert">تحميل الشهادة كصورة PNG</button>
      <button class="btn" data-act="print-cert">طباعة / حفظ PDF</button>
      <button class="btn ghost" data-act="go" data-route="home">رجوع للرئيسية</button>
    </div>
  </div>`;
}

async function renderLeaderboard(param) {
  clearTimer();
  appEl.innerHTML = topbar(`<button class="icon-btn" data-act="logout">خروج</button>`) + '<div class="wrap"><div class="card center muted">جاري التحميل...</div></div>';
  try {
    if (!S.lb.exams.length) S.lb.exams = (await api('/student/leaderboard-exams')).exams;
  } catch (e) { toast(e.message, true); }
  const examId = param || S.lb.examId || (S.lb.exams[0] && S.lb.exams[0].id);
  if (!examId) {
    appEl.innerHTML = topbar() + '<div class="wrap"><div class="card empty">مفيش امتحانات لسه.</div></div>';
    return;
  }
  S.lb.examId = examId;
  try {
    S.lb.data = await api('/leaderboard/' + examId);
  } catch (e) { toast(e.message, true); return go('home'); }
  const d = S.lb.data;
  appEl.innerHTML = topbar(`<button class="icon-btn" data-act="logout">خروج</button>`) + `
  <div class="wrap">
    <div class="greet" style="padding-bottom:6px">
      <h1>لوحة الشرف</h1>
      <p class="muted">أعلى الدرجات في كل امتحان — بتتجدد مع كل امتحان جديد</p>
    </div>
    ${S.lb.exams.length > 1 ? `<div class="pill-tabs">
      ${S.lb.exams.map((e) => `<button class="pill ${e.id === examId ? 'active' : ''}" data-act="lb-exam" data-id="${e.id}">${esc(e.title)}</button>`).join('')}
    </div>` : ''}
    <div class="card" style="padding:14px 14px 6px">
      <div class="row-between" style="margin-bottom:10px">
        <b style="font-size:15px">${esc(d.exam.title)}</b>
        <span class="chip grey">${esc(d.exam.gradeLabel)}</span>
      </div>
      ${d.rows.length ? d.rows.map((row) => `
        <div class="lb-row ${row.rank === 1 ? 'top1' : ''}">
          <div class="rank r${row.rank <= 3 ? row.rank : ''}">${row.rank}</div>
          <div class="who"><b>${esc(row.name)}</b><span>${row.score} من ${row.total} · ${fmtTime(row.durationSec)}</span></div>
          <div class="score">${row.percent}%</div>
        </div>`).join('') : '<div class="empty">محدش امتحن لسه. كن أول واحد</div>'}
    </div>
    <button class="btn ghost" data-act="go" data-route="home" style="margin-top:14px">رجوع للرئيسية</button>
  </div>`;
}

/* ---------------- لوحة المدرس ---------------- */
function teacherStudentsHtml() {
  const d = S.teacher.data;
  const list = d.students.filter((s) => S.teacher.grade === 'all' || s.grade === S.teacher.grade);
  return `
  <div class="pill-tabs">
    <button class="pill ${S.teacher.grade === 'all' ? 'active' : ''}" data-act="t-grade" data-grade="all">كل الصفوف</button>
    ${Object.keys(GRADES).map((g) => `<button class="pill ${S.teacher.grade === g ? 'active' : ''}" data-act="t-grade" data-grade="${g}">${GRADES[g]}</button>`).join('')}
  </div>
  <div class="card" style="padding:8px 6px">
    ${list.length ? `<table class="table">
      <thead><tr><th>الطالب</th><th>الصف</th><th>عدد الامتحانات</th><th>درجاته في كل امتحان</th><th>آخر نشاط</th></tr></thead>
      <tbody>
      ${list.map((s) => `<tr>
        <td data-label="الطالب"><span class="name">${esc(s.name)}</span><div class="tiny muted">${esc(s.phone)}</div></td>
        <td data-label="الصف"><span class="chip grey">${esc(s.gradeLabel)}</span></td>
        <td data-label="عدد الامتحانات"><b>${s.attemptsCount}</b>${s.attemptsCount === 0 ? ' <span class="chip red">لم يمتحن</span>' : ''}</td>
        <td data-label="الدرجات"><div class="scores">
          ${s.attempts.length ? s.attempts.map((a) => `<span class="chip ${a.passed ? 'green' : 'red'}" title="${esc(a.examTitle)}">${esc(a.examTitle)}: ${a.score}/${a.total}</span>`).join('') : '<span class="tiny muted">—</span>'}
        </div></td>
        <td data-label="آخر نشاط"><span class="tiny muted">${a2d(s.lastAt)}</span></td>
      </tr>`).join('')}
      </tbody></table>` : '<div class="empty">مفيش طلبة في الصف ده.</div>'}
  </div>`;
}
function a2d(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }) + ' · ' +
    new Date(iso).toLocaleTimeString('ar-EG-u-nu-latn', { hour: '2-digit', minute: '2-digit' });
}

function teacherBankHtml() {
  const d = S.teacher.data;
  const qs = d.questions.filter((q) =>
    (S.teacher.grade === 'all' || q.grade === S.teacher.grade) &&
    (S.teacher.lesson === 'all' || q.lesson === S.teacher.lesson));
  const lessons = [...new Set(d.questions.filter((q) => S.teacher.grade === 'all' || q.grade === S.teacher.grade).map((q) => q.lesson))];
  return `
  <div class="card ai-entry">
    <div class="row" style="gap:10px;align-items:flex-start">
      <div class="ai-badge">AI</div>
      <div style="flex:1">
        <h3 style="margin:0">إضافة أسئلة من صورة أو PDF</h3>
        <p class="small muted" style="margin:4px 0 0">ارفع صفحة أسئلة، والمنصة تقطّعها سؤال سؤال والذكاء الاصطناعي يقترح الإجابة — وانت تراجع وتعتمد.</p>
      </div>
    </div>
    <button class="btn primary" data-act="go" data-route="teacher-import" style="margin-top:12px">افتح شاشة الأسئلة من صورة</button>
  </div>
  <details class="add-box">
    <summary>ضيف سؤال جديد للبنك</summary>
    <div class="body">
      <form data-act="add-question">
        <div class="row" style="gap:10px">
          <label class="field" style="flex:1">الصف
            <select name="grade">${Object.keys(GRADES).map((g) => `<option value="${g}">${GRADES[g]}</option>`).join('')}</select>
          </label>
          <label class="field" style="flex:1">الدرس
            <input name="lesson" list="lessons-list" placeholder="اسم الدرس">
            <datalist id="lessons-list">${d.lessons.map((l) => `<option value="${esc(l)}"></option>`).join('')}</datalist>
          </label>
        </div>
        <label class="field">نص السؤال
          <textarea name="text" placeholder="اكتب السؤال هنا"></textarea>
        </label>
        <div class="choices-grid">
          ${LETTERS.map((L, i) => `<label class="field" style="margin-bottom:0">الاختيار ${L}
            <input name="choice${i}" placeholder="نص الاختيار"></label>`).join('')}
        </div>
        <label class="field" style="margin-top:12px">الإجابة الصحيحة
          <select name="correct">${LETTERS.map((L, i) => `<option value="${i}">${L}</option>`).join('')}</select>
        </label>
        <label class="field">شرح الإجابة (اختياري)
          <textarea name="explanation" placeholder="ليه دي الإجابة الصح؟"></textarea>
        </label>
        <button class="btn primary" type="submit">حفظ السؤال</button>
      </form>
    </div>
  </details>
  <div class="pill-tabs">
    <button class="pill ${S.teacher.grade === 'all' ? 'active' : ''}" data-act="t-grade" data-grade="all">كل الصفوف</button>
    ${Object.keys(GRADES).map((g) => `<button class="pill ${S.teacher.grade === g ? 'active' : ''}" data-act="t-grade" data-grade="${g}">${GRADES[g]}</button>`).join('')}
  </div>
  ${lessons.length ? `<div class="pill-tabs">
    <button class="pill ${S.teacher.lesson === 'all' ? 'active' : ''}" data-act="t-lesson" data-lesson="all">كل الدروس</button>
    ${lessons.map((l) => `<button class="pill ${S.teacher.lesson === l ? 'active' : ''}" data-act="t-lesson" data-lesson="${esc(l)}">${esc(l)}</button>`).join('')}
  </div>` : ''}
  <p class="small muted" style="margin:0 4px 10px">${qs.length} سؤال في البنك</p>
  ${qs.map((q) => `
    <div class="q-item">
      <div class="q-head">
        <div><span class="chip grey">${esc(q.gradeLabel)}</span> <span class="chip">${esc(q.lesson)}</span></div>
        <div class="row" style="gap:6px">
          <button class="btn small ghost" data-act="q-edit" data-id="${q.id}">تعديل</button>
          <button class="btn small ghost" data-act="del-question" data-id="${q.id}" style="border:0;color:var(--red)">مسح</button>
        </div>
      </div>
      ${q.imageUrl ? `<img class="q-thumb" src="${esc(q.imageUrl)}" alt="" loading="lazy">` : ''}
      <div class="q-body">${esc(q.text)}</div>
      <div class="opts">${q.choices.map((c, i) => `<div class="opt ${i === q.correct ? 'right' : ''}">${LETTERS[i]}) ${esc(c)}</div>`).join('')}</div>
      ${q.explanation ? `<div class="tiny muted" style="margin-top:8px">الشرح: ${esc(q.explanation)}</div>` : ''}
    </div>`).join('') || '<div class="card empty">مفيش أسئلة بالفلتر ده.</div>'}`;
}

function teacherExamsHtml() {
  const d = S.teacher.data;
  const formGrade = S.teacher.formGrade;
  const bank = d.questions.filter((q) => q.grade === formGrade);
  return `
  <details class="add-box">
    <summary>اعمل امتحان جديد من البنك</summary>
    <div class="body">
      <form data-act="create-exam">
        <label class="field">اسم الامتحان
          <input name="title" placeholder="مثال: امتحان الحركة والقوى">
        </label>
        <div class="row" style="gap:10px">
          <label class="field" style="flex:1">الصف
            <select name="grade" data-act="form-grade">
              ${Object.keys(GRADES).map((g) => `<option value="${g}" ${formGrade === g ? 'selected' : ''}>${GRADES[g]}</option>`).join('')}
            </select>
          </label>
          <label class="field" style="width:110px">المدة (دقيقة)
            <input name="durationMin" type="number" value="15" min="1" max="180">
          </label>
          <label class="field" style="width:120px">نسبة الشهادة %
            <input name="passPercent" type="number" value="90" min="1" max="100">
          </label>
        </div>
        <div class="field" style="font-size:14px;font-weight:700;color:var(--ink-soft)">اختار الأسئلة من البنك
          <div id="exam-q-list">${examQuestionPicker(bank)}</div>
        </div>
        <label class="grade-opt" style="margin-bottom:12px"><input type="checkbox" name="publish" checked> انشر الامتحان فورًا (يتبعت إشعار لطلبة الصف)</label>
        <button class="btn primary" type="submit">إنشاء الامتحان</button>
      </form>
    </div>
  </details>
  ${d.exams.map((e) => `
    <div class="card exam-card">
      <div class="head">
        <div>
          <h3>${esc(e.title)}</h3>
          <div class="chips" style="margin-top:8px">
            <span class="chip grey">${esc(e.gradeLabel)}</span>
            <span class="chip">${e.questionsCount} أسئلة</span>
            <span class="chip">${e.durationMin} دقيقة</span>
            <span class="chip gold">شهادة من ${e.passPercent}%</span>
            <span class="chip ${e.published ? 'green' : 'grey'}">${e.published ? 'منشور' : 'مسودة'}</span>
          </div>
        </div>
        <div class="center"><b style="font-size:20px;color:var(--primary-dark)">${e.attemptsCount}</b><div class="tiny muted">امتحنوه</div></div>
      </div>
      <div class="foot">
        <span class="tiny muted">${e.avgPercent == null ? 'مفيش نتائج لسه' : 'متوسط الدرجات ' + e.avgPercent + '%'}</span>
        <div class="row" style="gap:8px">
          <button class="btn small ghost" data-act="exam-edit" data-id="${e.id}">تعديل</button>
          ${e.published ? '' : `<button class="btn primary small" data-act="publish-exam" data-id="${e.id}">انشر</button>`}
          <button class="btn small ghost" data-act="del-exam" data-id="${e.id}" style="color:var(--red)">مسح</button>
        </div>
      </div>
    </div>`).join('') || '<div class="card empty">مفيش امتحانات لسه.</div>'}`;
}

function examQuestionPicker(bank) {
  if (!bank.length) return '<div class="empty">مفيش أسئلة في البنك للصف ده. ضيف أسئلة الأول.</div>';
  const lessons = [...new Set(bank.map((q) => q.lesson))];
  return lessons.map((l) => `
    <div style="margin-bottom:10px">
      <div class="tiny" style="font-weight:800;color:var(--primary);margin-bottom:6px">${esc(l)}</div>
      ${bank.filter((q) => q.lesson === l).map((q) => `
        <label class="grade-opt" style="margin-bottom:6px;font-weight:600;font-size:13.5px">
          <input type="checkbox" name="q" value="${q.id}" ${S.teacher.selected.has(q.id) ? 'checked' : ''}>
          <span>${esc(q.text)}</span>
        </label>`).join('')}
    </div>`).join('');
}

async function renderTeacher() {
  clearTimer();
  if (!S.site) {
    try { S.site = (await api('/public/site')).site; } catch (e) {}
  }
  if (!S.teacher.data) {
    appEl.innerHTML = topbar() + '<div class="wrap-wide"><div class="card center muted">جاري التحميل...</div></div>';
    try {
      S.teacher.data = await api('/teacher/summary');
    } catch (e) {
      toast(e.message, true);
      if (e.status === 401) return go('login');
      return;
    }
  }
  const d = S.teacher.data;
  const tabs = [
    { id: 'students', label: 'الطلاب والدرجات' },
    { id: 'bank', label: 'بنك الأسئلة' },
    { id: 'exams', label: 'الامتحانات' },
    { id: 'videos', label: 'الفيديوهات' },
    { id: 'settings', label: 'الإعدادات' },
  ];
  if (d.teacher && d.teacher.isOwner) tabs.push({ id: 'teachers', label: 'المدرسين' });
  if (!tabs.some((t) => t.id === S.teacher.tab)) S.teacher.tab = 'students';
  const panels = { students: studentsPanel, bank: teacherBankHtml, exams: teacherExamsHtml, videos: videosPanel, settings: settingsPanel, teachers: teachersPanel };
  const body = (panels[S.teacher.tab] || teacherStudentsHtml)();
  appEl.innerHTML = topbar(`<button class="icon-btn" data-act="logout">خروج</button>`) + `
  <div class="wrap-wide">
    <div class="greet" style="padding-bottom:10px">
      <h1>لوحة المدرس</h1>
      <p class="muted">${esc(d.counts.students)} طالب · ${esc(d.counts.questions)} سؤال في البنك · ${esc(d.counts.exams)} امتحان</p>
    </div>
    <div class="t-grid">
      <div class="t-card"><b>${d.counts.students}</b><span>طالب مسجل</span></div>
      <div class="t-card"><b>${d.counts.attempts}</b><span>امتحان متسلم</span></div>
      <div class="t-card"><b>${d.counts.questions}</b><span>سؤال في البنك</span></div>
      <div class="t-card"><b>${d.counts.exams}</b><span>امتحان</span></div>
    </div>
    <div class="pill-tabs wrap" style="margin-bottom:14px">
      ${tabs.map((t) => `<button class="pill ${S.teacher.tab === t.id ? 'active' : ''}" data-act="t-tab" data-tab="${t.id}">${t.label}</button>`).join('')}
    </div>
    <div id="teacher-body">${body}</div>
  </div>`;
  if (S.teacher.tab === 'videos') cfgLoadVideos();
  if (S.teacher.tab === 'teachers') cfgLoadTeachers();
  if (S.teacher.tab === 'settings') cfgAutoMirror();
}

/* ---------------- إضافة أسئلة من صورة أو PDF ---------------- */
const AI = { grade: '1', lesson: '', pages: [], data: null, crop: null, aiMock: true };

function aiSetStatus(html) {
  const el = document.getElementById('imp-status');
  if (el) el.innerHTML = html;
}
function aiLoading(text) {
  return `<div class="ai-loading"><span class="spinner"></span><span>${esc(text)}</span></div>`;
}
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('مش قادر أفتح الصورة'));
    img.src = src;
  });
}
function pageFromImage(img, name) {
  const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { name, dataUrl: c.toDataURL('image/jpeg', 0.92), width: w, height: h };
}
async function fileToPage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    return pageFromImage(img, file.name);
  } finally { URL.revokeObjectURL(url); }
}

let pdfjsPromise = null;
function getPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('/vendor/pdf.min.mjs').then((ns) => {
      const lib = ns && ns.getDocument ? ns : (ns && ns.default) || ns;
      lib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.mjs';
      return lib;
    }).catch(() => {
      pdfjsPromise = null;
      throw new Error('قراءة PDF مش شغالة دلوقتي — صوّر الصفحة وارفعها كصورة');
    });
  }
  return pdfjsPromise;
}
async function pdfToPages(file) {
  const lib = await getPdfjs();
  const buf = await file.arrayBuffer();
  const doc = await lib.getDocument({ data: new Uint8Array(buf) }).promise;
  const total = Math.min(doc.numPages, 10);
  const out = [];
  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(3, 1800 / base.width) });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvas: c, canvasContext: ctx, viewport: vp }).promise;
    out.push({ name: file.name + ' — صفحة ' + i, dataUrl: c.toDataURL('image/jpeg', 0.92), width: c.width, height: c.height });
  }
  return out;
}

function cropHtml(page, box) {
  if (!page) return '';
  const b = box || { x: 0, y: 0, w: 1, h: 1 };
  const w = Math.max(0.05, b.w), h = Math.max(0.05, b.h);
  return `<div class="crop" style="padding-top:${((h / w) * 100).toFixed(2)}%">
    <img src="${esc(page.url)}" alt="صورة السؤال" loading="lazy"
      style="width:${(100 / w).toFixed(3)}%;left:${((-b.x / w) * 100).toFixed(3)}%;top:${((-b.y / h) * 100).toFixed(3)}%">
  </div>`;
}

function renderImportUpload() {
  clearTimer();
  AI.data = null;
  const lessons = (S.teacher.data && S.teacher.data.lessons) || [];
  appEl.innerHTML = topbar(`<button class="icon-btn" data-act="go" data-route="teacher">رجوع للوحة</button>`) + `
  <div class="wrap">
    <div class="greet" style="padding-bottom:10px">
      <h1>أسئلة من صورة أو PDF</h1>
      <p class="muted">ارفع صفحة الأسئلة — المنصة تقطّعها سؤال سؤال، والذكاء الاصطناعي يقترح الإجابة، وانت تراجع وتعتمد.</p>
    </div>
    <div class="card">
      <div class="row" style="gap:10px">
        <label class="field" style="flex:1;margin-bottom:10px">الصف
          <select id="imp-grade">${Object.keys(GRADES).map((g) => `<option value="${g}" ${AI.grade === g ? 'selected' : ''}>${GRADES[g]}</option>`).join('')}</select>
        </label>
        <label class="field" style="flex:1;margin-bottom:10px">الدرس
          <input id="imp-lesson" list="imp-lessons" value="${esc(AI.lesson)}" placeholder="مثال: الحركة في خط مستقيم">
          <datalist id="imp-lessons">${lessons.map((l) => `<option value="${esc(l)}"></option>`).join('')}</datalist>
        </label>
      </div>
      <label class="dropzone" for="imp-files">
        <input type="file" id="imp-files" accept="image/*,application/pdf" multiple hidden>
        <span class="dz-icon">＋</span>
        <b>اختار صورة صفحة أو ملف PDF</b>
        <span class="small muted">PNG أو JPG أو PDF — لحد 10 صفحات في المرة</span>
      </label>
      <div id="imp-pages"></div>
      <div id="imp-status"></div>
      <button class="btn primary" data-act="imp-split" id="imp-split" style="margin-top:12px">قطّع الأسئلة بالذكاء الاصطناعي</button>
    </div>
    <div id="imp-recent"></div>
    <div class="card">
      <h3>الخطوات</h3>
      <ol class="small muted" style="padding-inline-start:20px;margin:6px 0 0">
        <li>ترفع صورة الصفحة أو الـ PDF.</li>
        <li>المنصة تقرأ الصفحة وتطلع كل سؤال لوحده: صورة مقصوصة + نص السؤال + الاختيارات.</li>
        <li>الذكاء الاصطناعي يقترح الإجابة الصح والشرح — وانت تعدّل أو توافق أو ترفض.</li>
        <li>مفيش سؤال بيدخل بنك الأسئلة غير لما تدوس «اعتمد وضيفه للبنك».</li>
      </ol>
    </div>
  </div>`;
  aiRenderPages();
  aiRenderRecent();
}

function aiRenderPages() {
  const box = document.getElementById('imp-pages');
  if (!box) return;
  box.innerHTML = AI.pages.length ? `<div class="page-strip">
    ${AI.pages.map((p, i) => `<div class="page-thumb">
      <img src="${p.dataUrl}" alt="صفحة ${i + 1}">
      <button class="page-x" data-act="imp-drop-page" data-i="${i}" aria-label="امسح الصفحة">×</button>
      <span class="page-no">${i + 1}</span>
    </div>`).join('')}
  </div>` : '';
  const btn = document.getElementById('imp-split');
  if (btn) btn.disabled = !AI.pages.length;
}

async function aiRenderRecent() {
  const box = document.getElementById('imp-recent');
  if (!box) return;
  try {
    const res = await api('/teacher/imports');
    if (res.aiQuota) {
      const q = res.aiQuota;
      box.innerHTML = `<p class="tiny muted" style="margin:0 4px 10px">استخدام الذكاء الاصطناعي: ${q.usedThisHour} من ${q.perHour} صفحة في الساعة.</p>`;
    }
    if (!res.imports.length) return;
    box.innerHTML += `<div class="card">
      <h3 style="margin-bottom:8px">آخر العمليات</h3>
      ${res.imports.map((im) => `<button class="recent-row" data-act="go" data-route="teacher-import" data-param="${im.id}">
        <span style="flex:1;text-align:start"><b>${esc(im.lesson)}</b><span class="tiny muted" style="display:block">${esc(im.gradeLabel)} · ${a2d(im.createdAt)} · ${im.pagesCount} صفحة</span></span>
        <span class="chip grey">${im.counts.total} سؤال</span>
        <span class="chip ${im.counts.approved ? 'green' : 'gold'}">${im.counts.approved} معتمد</span>
      </button>`).join('')}
    </div>`;
  } catch (e) {}
}

async function addImportFiles(files) {
  if (!files || !files.length) return;
  for (const f of files) {
    if (AI.pages.length >= 10) { toast('الحد الأقصى 10 صفحات في المرة', true); break; }
    try {
      if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) {
        aiSetStatus(aiLoading('بجهّز صفحات الـ PDF...'));
        const pages = await pdfToPages(f);
        AI.pages.push(...pages.slice(0, 10 - AI.pages.length));
      } else if (/^image\//.test(f.type)) {
        aiSetStatus(aiLoading('بجهّز الصورة...'));
        AI.pages.push(await fileToPage(f));
      } else {
        toast('الملف "' + f.name + '" مش صورة ولا PDF', true);
      }
    } catch (e) {
      toast(e.message || 'مش قادر أقرا الملف', true);
    }
  }
  aiSetStatus('');
  aiRenderPages();
}

function draftCardHtml(imp, q, idx) {
  const page = imp.pages.find((p) => p.id === q.pageId) || imp.pages[0];
  const pageNo = imp.pages.findIndex((p) => p.id === q.pageId) + 1;
  const done = q.status === 'approved';
  const rejected = q.status === 'rejected';
  const conf = q.confidence;
  const confChip = conf == null
    ? '<span class="chip grey">اقتراح تجريبي</span>'
    : conf >= 0.8 ? '<span class="chip green">ثقة عالية</span>'
    : conf >= 0.5 ? '<span class="chip gold">ثقة متوسطة</span>'
    : '<span class="chip red">ثقة ضعيفة — راجعها</span>';
  const stateChip = done ? '<span class="chip green">اتضاف للبنك ✓</span>'
    : rejected ? '<span class="chip red">مرفوض</span>' : '';
  const noAnswer = !done && !rejected && !(q.correct >= 0)
    ? '<span class="chip red">اختار الإجابة الصح</span>' : '';
  return `<div class="draft ${done ? 'done' : ''} ${rejected ? 'rejected' : ''}" data-qid="${q.id}">
    <div class="row-between draft-head">
      <div class="row" style="gap:6px;flex-wrap:wrap">
        <span class="draft-num">${idx + 1}</span>
        <span class="chip grey">صفحة ${pageNo}</span>
        ${confChip}${noAnswer}
      </div>
      ${stateChip}
    </div>
    <div class="draft-grid">
      <div class="draft-media">
        <div class="crop-wrap">${cropHtml(page, q.box)}</div>
        <button class="btn small ghost" data-act="imp-crop" data-qid="${q.id}" style="margin-top:8px;width:100%">تعديل حدود القص</button>
      </div>
      <div class="draft-fields">
        <label class="field">نص السؤال
          <textarea data-f="text" rows="3">${esc(q.text)}</textarea>
        </label>
        <div class="field" style="font-size:14px;font-weight:700;color:var(--ink-soft)">الاختيارات — دوس على الدايرة اللي جنب الإجابة الصح
          <div class="choices-edit">
            ${[0, 1, 2, 3].map((i) => `<label class="choice-edit ${q.correct === i ? 'right' : ''}">
              <input type="radio" name="correct-${q.id}" value="${i}" ${q.correct === i ? 'checked' : ''}>
              <span class="key">${LETTERS[i]}</span>
              <input type="text" data-f="choice-${i}" value="${esc(q.choices[i] || '')}" placeholder="الاختيار ${LETTERS[i]}">
            </label>`).join('')}
          </div>
        </div>
        <label class="field">الشرح (اختياري)
          <textarea data-f="explanation" rows="2">${esc(q.explanation || '')}</textarea>
        </label>
      </div>
    </div>
    ${done ? '' : `<div class="draft-actions">
      ${rejected
        ? '<button class="btn" data-act="imp-restore" data-qid="' + q.id + '">رجّعه للمراجعة</button>'
        : `<button class="btn primary" data-act="imp-approve" data-qid="${q.id}">اعتمد وضيفه للبنك</button>
           <button class="btn ghost" data-act="imp-reject" data-qid="${q.id}">ارفض</button>`}
    </div>`}
  </div>`;
}

function renderImportReview(imp) {
  clearTimer();
  const pending = imp.questions.filter((q) => q.status === 'pending').length;
  const approved = imp.questions.filter((q) => q.status === 'approved').length;
  const rejected = imp.questions.filter((q) => q.status === 'rejected').length;
  const banner = imp.mode === 'mock'
    ? `<div class="alert warn"><b>وضع تجريبي:</b> مفيش مفتاح ذكاء اصطناعي متسجل على السيرفر، فالنصوص والإجابات اللي تحت دي <b>أسئلة تجريبية جاهزة</b> مش من صفحتك. كل الخطوات شغالة — أول ما المفتاح يتحط، الأسئلة هتتقرا من الصفحة فعلًا.</div>`
    : `<div class="alert ok">الذكاء الاصطناعي قرأ ${imp.pages.length} صفحة وطلع ${imp.questions.length} سؤال. راجع كل واحد قبل ما تعتمده.</div>`;
  appEl.innerHTML = topbar(`<button class="icon-btn" data-act="go" data-route="teacher">رجوع للوحة</button>`) + `
  <div class="wrap">
    <div class="greet" style="padding-bottom:8px">
      <h1>مراجعة الأسئلة</h1>
      <p class="muted">${esc(imp.gradeLabel)} · ${esc(imp.lesson)}</p>
    </div>
    <div class="chips" style="margin-bottom:12px">
      <span class="chip">${imp.questions.length} سؤال</span>
      <span class="chip green">${approved} معتمد</span>
      <span class="chip gold">${pending} مستني مراجعة</span>
      ${rejected ? `<span class="chip red">${rejected} مرفوض</span>` : ''}
    </div>
    ${banner}
    ${imp.error ? `<div class="alert error" style="margin-bottom:12px">${esc(imp.error)}</div>` : ''}
    ${imp.questions.length
      ? imp.questions.map((q, i) => draftCardHtml(imp, q, i)).join('')
      : `<div class="card empty">مفيش أسئلة اتقرت من الصفحة دي.<br>
          <button class="btn primary small" data-act="imp-retry" style="margin-top:12px">جرّب تقراها تاني</button>
          <button class="btn small ghost" data-act="go" data-route="teacher-import" style="margin-top:12px">ارفع صفحة تانية</button>
        </div>`}
    ${pending ? `<div class="bulk-bar">
      <button class="btn primary" data-act="imp-approve-all">اعتمد الـ ${pending} الباقيين</button>
      <span class="tiny muted">هيتحفظوا بالبيانات المكتوبة فوق — راجع إن كل إجابة صح محددة الأول.</span>
    </div>` : ''}
    <div style="height:16px"></div>
  </div>`;
}

async function renderTeacherImport(param) {
  clearTimer();
  if (!param) return renderImportUpload();
  if (AI.data && AI.data.id === param) return renderImportReview(AI.data);
  appEl.innerHTML = topbar() + '<div class="wrap"><div class="card center muted">جاري التحميل...</div></div>';
  try {
    const res = await api('/teacher/imports/' + param);
    AI.data = res.import;
    AI.aiMock = res.aiMock;
    return renderImportReview(res.import);
  } catch (e) {
    toast(e.message, true);
    return go('teacher-import');
  }
}

function aiRenderReview() {
  if (!AI.data) return;
  const y = window.scrollY;
  renderImportReview(AI.data);
  window.scrollTo(0, y);
}

async function aiSplit(existingId) {
  const gradeEl = document.getElementById('imp-grade');
  const lessonEl = document.getElementById('imp-lesson');
  const grade = gradeEl ? gradeEl.value : AI.grade;
  const lesson = (lessonEl ? lessonEl.value : AI.lesson).trim();
  if (!lesson) return toast('اكتب اسم الدرس الأول', true);
  if (!existingId && !AI.pages.length) return toast('ارفع صفحة الأول', true);
  AI.grade = grade; AI.lesson = lesson;
  const btn = document.getElementById('imp-split');
  if (btn) btn.disabled = true;
  try {
    let id = existingId;
    if (!id) {
      aiSetStatus(aiLoading('بترفع الصفحات على السيرفر...'));
      const created = await api('/teacher/imports', {
        method: 'POST',
        body: { grade, lesson, pages: AI.pages.map((p) => ({ data: p.dataUrl, mime: 'image/jpeg', width: p.width, height: p.height })) },
      });
      id = created.import.id;
    }
    const started = Date.now();
    const tick = setInterval(() => {
      aiSetStatus(aiLoading('الذكاء الاصطناعي بيقرا الصفحات... ' + Math.round((Date.now() - started) / 1000) + ' ثانية'));
    }, 1000);
    aiSetStatus(aiLoading('الذكاء الاصطناعي بيقرا الصفحات... الصفحة بتاخد من 15 لـ 40 ثانية'));
    let res;
    try {
      res = await api('/teacher/imports/' + id + '/split', { method: 'POST' });
    } finally { clearInterval(tick); }
    AI.data = res.import;
    S.teacher.data = null;
    aiSetStatus('');
    if (res.import.questions.length) toast('اتقروا ' + res.import.questions.length + ' سؤال — راجعهم دلوقتي');
    else toast(res.import.error || 'مفيش أسئلة اتقرت من الصفحة', true);
    return go('teacher-import', id);
  } catch (e) {
    aiSetStatus('');
    if (btn) btn.disabled = false;
    return toast(e.message, true);
  }
}

async function aiCropImage(imp, q) {
  const page = imp.pages.find((p) => p.id === q.pageId) || imp.pages[0];
  if (!page) return null;
  const img = await loadImage(page.url);
  const b = q.box || { x: 0, y: 0, w: 1, h: 1 };
  const sw = Math.max(1, b.w * img.naturalWidth);
  const sh = Math.max(1, b.h * img.naturalHeight);
  const scale = Math.min(1, 1200 / sw);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(sw * scale));
  c.height = Math.max(1, Math.round(sh * scale));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, b.x * img.naturalWidth, b.y * img.naturalHeight, sw, sh, 0, 0, c.width, c.height);
  return { dataUrl: c.toDataURL('image/jpeg', 0.88), width: c.width, height: c.height };
}

function aiDraftValues(qid) {
  const card = document.querySelector('.draft[data-qid="' + qid + '"]');
  const imp = AI.data;
  const q = imp.questions.find((x) => x.id === qid);
  const val = (f) => {
    const el = card && card.querySelector('[data-f="' + f + '"]');
    return el ? el.value : '';
  };
  const radio = card && card.querySelector('input[type="radio"]:checked');
  return {
    text: (card ? val('text') : q.text).trim(),
    choices: card ? [0, 1, 2, 3].map((i) => val('choice-' + i).trim()) : q.choices,
    correct: radio ? Number(radio.value) : (q.correct == null ? -1 : q.correct),
    explanation: card ? val('explanation').trim() : q.explanation,
  };
}

async function aiApproveOne(qid) {
  const imp = AI.data;
  const q = imp.questions.find((x) => x.id === qid);
  const v = aiDraftValues(qid);
  const label = 'سؤال ' + (imp.questions.indexOf(q) + 1) + ': ';
  if (v.text.length < 5) throw new Error(label + 'النص قصير جدًا');
  if (v.choices.some((c) => !c)) throw new Error(label + 'كمّل الاختيارات الأربعة');
  if (!(v.correct >= 0)) throw new Error(label + 'حدد الإجابة الصحيحة');
  let image = null;
  try { image = await aiCropImage(imp, q); } catch (e) { image = null; }
  const res = await api('/teacher/imports/' + imp.id + '/questions/' + qid + '/approve', {
    method: 'POST',
    body: {
      text: v.text, choices: v.choices, correct: v.correct, explanation: v.explanation,
      image: image ? image.dataUrl : null, imageWidth: image && image.width, imageHeight: image && image.height,
    },
  });
  q.status = 'approved';
  q.questionId = res.question.id;
  q.text = v.text; q.choices = v.choices; q.correct = v.correct; q.explanation = v.explanation;
  S.teacher.data = null;
  return res.question;
}

async function aiApproveAll(btn) {
  const imp = AI.data;
  const pending = imp.questions.filter((q) => q.status === 'pending');
  if (!pending.length) return;
  if (!confirm('تعتمد ' + pending.length + ' سؤال وتضيفهم لبنك الأسئلة؟ راجع إن كل إجابة صح محددة.')) return;
  btn.disabled = true;
  let ok = 0;
  let firstErr = null;
  for (const q of pending) {
    try { await aiApproveOne(q.id); ok += 1; } catch (e) { if (!firstErr) firstErr = e.message; }
  }
  aiRenderReview();
  if (ok) toast('اتعمد ' + ok + ' سؤال واتضافوا للبنك');
  if (firstErr) toast(firstErr, true);
}

/* ---- مودال تعديل حدود القص ---- */
function aiOpenCrop(qid) {
  const imp = AI.data;
  const q = imp.questions.find((x) => x.id === qid);
  const page = imp.pages.find((p) => p.id === q.pageId) || imp.pages[0];
  AI.crop = { qid, box: Object.assign({}, q.box) };
  let el = document.getElementById('crop-modal');
  if (!el) {
    el = document.createElement('div');
    el.id = 'crop-modal';
    el.className = 'modal';
    document.body.appendChild(el);
  }
  el.innerHTML = `<div class="modal-card">
    <div class="row-between" style="margin-bottom:8px">
      <h3 style="margin:0">حدود القص</h3>
      <button class="btn small ghost" data-act="imp-crop-cancel">إلغاء</button>
    </div>
    <p class="small muted" style="margin:0 0 10px">اسحب على الصفحة تحدد حدود السؤال. لو سبتها زي ما هي، هتتحفظ زي ما الذكاء الاصطناعي حطها.</p>
    <div class="crop-stage" id="crop-stage">
      <img src="${esc(page.url)}" alt="" draggable="false">
      <div class="crop-rect" id="crop-rect"></div>
    </div>
    <button class="btn primary" data-act="imp-crop-save" style="margin-top:12px">استخدم الحدود دي</button>
  </div>`;
  el.hidden = false;
  aiDrawCropRect();
  aiBindCropDrag();
}
function aiDrawCropRect() {
  const rect = document.getElementById('crop-rect');
  if (!rect || !AI.crop) return;
  const b = AI.crop.box;
  rect.style.left = (b.x * 100) + '%';
  rect.style.top = (b.y * 100) + '%';
  rect.style.width = (b.w * 100) + '%';
  rect.style.height = (b.h * 100) + '%';
}
function aiBindCropDrag() {
  const stage = document.getElementById('crop-stage');
  if (!stage) return;
  let start = null;
  const pos = (ev) => {
    const r = stage.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)),
    };
  };
  stage.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    start = pos(ev);
    stage.setPointerCapture(ev.pointerId);
  });
  stage.addEventListener('pointermove', (ev) => {
    if (!start) return;
    const p = pos(ev);
    const box = {
      x: Math.min(start.x, p.x), y: Math.min(start.y, p.y),
      w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y),
    };
    if (box.w > 0.02 && box.h > 0.02) { AI.crop.box = box; aiDrawCropRect(); }
  });
  const end = () => { start = null; };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
}
function aiCloseCrop() {
  const el = document.getElementById('crop-modal');
  if (el) { el.hidden = true; el.innerHTML = ''; }
  AI.crop = null;
}
async function aiSaveCrop() {
  if (!AI.crop) return;
  const { qid, box } = AI.crop;
  try {
    await api('/teacher/imports/' + AI.data.id + '/questions/' + qid, { method: 'PATCH', body: { box } });
    const q = AI.data.questions.find((x) => x.id === qid);
    q.box = box;
    aiCloseCrop();
    aiRenderReview();
    toast('اتعدلت حدود القص');
  } catch (e) { toast(e.message, true); }
}

/* ---------------- الشهادة كصورة ---------------- */
async function drawCertificate(r) {
  const W = 1400, H = 990;
  const c = r.certificate || {};
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';

  let drewBg = false;
  if (r.certificateBg) {
    try {
      const img = await loadImage(r.certificateBg);
      const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
      const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
      drewBg = true;
    } catch (e) { drewBg = false; }
  }
  if (!drewBg) {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#fffdf6');
    bg.addColorStop(1, '#fdf7e6');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#c9a227';
    ctx.lineWidth = 8;
    ctx.strokeRect(38, 38, W - 76, H - 76);
    ctx.strokeStyle = 'rgba(201,162,39,.45)';
    ctx.lineWidth = 2;
    ctx.strokeRect(58, 58, W - 116, H - 116);

    // الشعار
    ctx.fillStyle = '#0f5e6e';
    ctx.beginPath();
    ctx.arc(W / 2, 170, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '900 40px Cairo, sans-serif';
    ctx.fillText('في', W / 2, 186);
  }

  ctx.fillStyle = '#c9a227';
  ctx.font = '800 24px Cairo, sans-serif';
  ctx.fillText(c.kicker || r.platformName || '', W / 2, 268);

  ctx.fillStyle = '#0a4653';
  ctx.font = '900 66px Cairo, sans-serif';
  ctx.fillText(c.title || 'شهادة تقدير', W / 2, 350);

  ctx.strokeStyle = '#c9a227';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 90, 380);
  ctx.lineTo(W / 2 + 90, 380);
  ctx.stroke();

  ctx.fillStyle = '#7c8f98';
  ctx.font = '600 22px Cairo, sans-serif';
  ctx.fillText('تُمنح هذه الشهادة إلى', W / 2, 430);

  ctx.fillStyle = '#16303a';
  ctx.font = '900 58px Cairo, sans-serif';
  ctx.fillText(r.student.name, W / 2, 502);

  ctx.fillStyle = '#4a626d';
  ctx.font = '600 27px Cairo, sans-serif';
  ctx.fillText('لاجتيازه بنجاح امتحان', W / 2, 566);
  ctx.fillStyle = '#0f5e6e';
  ctx.font = '800 34px Cairo, sans-serif';
  ctx.fillText(r.exam.title + ' — ' + r.exam.gradeLabel, W / 2, 616);

  // شارة الدرجة
  const badge = 'الدرجة ' + r.score + ' من ' + r.total + '  —  ' + r.percent + '%';
  ctx.font = '800 26px Cairo, sans-serif';
  const bw = ctx.measureText(badge).width + 80;
  ctx.fillStyle = '#0f5e6e';
  const bx = W / 2 - bw / 2, by = 660;
  const rr = 32;
  ctx.beginPath();
  ctx.moveTo(bx + rr, by);
  ctx.lineTo(bx + bw - rr, by);
  ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + rr);
  ctx.lineTo(bx + bw, by + 64 - rr);
  ctx.quadraticCurveTo(bx + bw, by + 64, bx + bw - rr, by + 64);
  ctx.lineTo(bx + rr, by + 64);
  ctx.quadraticCurveTo(bx, by + 64, bx, by + 64 - rr);
  ctx.lineTo(bx, by + rr);
  ctx.quadraticCurveTo(bx, by, bx + rr, by);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(badge, W / 2, by + 44);

  // التذييل
  ctx.strokeStyle = '#c9d3d8';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(250, 800); ctx.lineTo(450, 800); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(950, 800); ctx.lineTo(1150, 800); ctx.stroke();

  ctx.fillStyle = '#16303a';
  ctx.font = '800 26px Cairo, sans-serif';
  ctx.fillText(c.signature || '', 350, 840);
  ctx.fillText(fmtDate(r.submittedAt), 1050, 840);
  ctx.fillStyle = '#7c8f98';
  ctx.font = '600 21px Cairo, sans-serif';
  ctx.fillText(c.signatureRole || '', 350, 874);
  ctx.fillText('تاريخ الامتحان', 1050, 874);

  return canvas;
}

/* ---------------- الأحداث ---------------- */
document.addEventListener('click', async (ev) => {
  const t = ev.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;

  if (act === 'go') { ev.preventDefault(); return go(t.dataset.route, t.dataset.param); }
  if (act === 'login-role') { S.loginRole = t.dataset.role; return renderLogin(); }
  if (act === 'grade') {
    S.registerGrade = t.value;
    document.querySelectorAll('.grade-opt').forEach((l) => l.classList.toggle('selected', l.contains(t)));
    return;
  }
  if (act === 'logout') {
    try { await api('/logout', { method: 'POST' }); } catch (e) {}
    S.me = null; S.teacher.data = null; S.lb = { exams: [], examId: null, data: null };
    return go('login');
  }
  if (act === 'dismiss-notif') {
    try { await api('/student/notifications/seen', { method: 'POST' }); } catch (e) {}
    return renderHome();
  }
  if (act === 'start-exam') {
    t.disabled = true;
    try {
      const data = await api('/exams/' + t.dataset.id + '/start', { method: 'POST' });
      const saved = sessionStorage.getItem('answers-' + data.attemptId);
      S.exam = Object.assign({}, data, { index: 0, answers: saved ? JSON.parse(saved) : {} });
      return go('exam', data.exam.id);
    } catch (e) {
      t.disabled = false;
      return toast(e.message, true);
    }
  }
  if (act === 'choice') {
    const q = S.exam.exam.questions[S.exam.index];
    S.exam.answers[q.id] = Number(t.dataset.i);
    sessionStorage.setItem('answers-' + S.exam.attemptId, JSON.stringify(S.exam.answers));
    document.querySelectorAll('#choices .choice').forEach((b) => b.classList.toggle('selected', b === t));
    const meta = document.querySelector('.exam-meta span:last-child');
    if (meta) meta.textContent = 'جاوبت ' + Object.keys(S.exam.answers).length + ' سؤال';
    return;
  }
  if (act === 'next') { S.exam.index = Math.min(S.exam.exam.questions.length - 1, S.exam.index + 1); return renderExam(); }
  if (act === 'prev') { S.exam.index = Math.max(0, S.exam.index - 1); return renderExam(); }
  if (act === 'submit-exam') return submitExam(false);
  if (act === 'lb-exam') { S.lb.examId = t.dataset.id; return renderLeaderboard(t.dataset.id); }
  if (act === 'download-cert') {
    const canvas = await drawCertificate(S.cert);
    const a = document.createElement('a');
    a.download = 'شهادة-' + S.cert.student.name + '.png';
    a.href = canvas.toDataURL('image/png');
    a.click();
    return toast('تم تحميل الشهادة');
  }
  if (act === 'print-cert') return window.print();
  if (act === 'video-close') {
    const el = document.getElementById('video-modal');
    if (el) el.remove();
    return;
  }
  if (act === 'play-video') {
    const data = S.videos;
    let found = null;
    (data.chapters || []).forEach((c) => c.videos.forEach((v) => { if (v.id === t.dataset.id) found = v; }));
    if (found && found.playUrl) playVideo(found);
    return;
  }

  // لوحة المدرس
  if (act === 't-tab') { S.teacher.tab = t.dataset.tab; return renderTeacher(); }
  if (act === 't-grade') { S.teacher.grade = t.dataset.grade; S.teacher.lesson = 'all'; return renderTeacher(); }
  if (act === 't-lesson') { S.teacher.lesson = t.dataset.lesson; return renderTeacher(); }
  if (act === 'imp-split') return aiSplit();
  if (act === 'imp-retry') return aiSplit(AI.data && AI.data.id);
  if (act === 'imp-drop-page') { AI.pages.splice(Number(t.dataset.i), 1); return aiRenderPages(); }
  if (act === 'imp-approve') {
    t.disabled = true;
    try {
      await aiApproveOne(t.dataset.qid);
      aiRenderReview();
      toast('اتضاف للبنك ✓');
    } catch (e) {
      t.disabled = false;
      toast(e.message, true);
    }
    return;
  }
  if (act === 'imp-reject') {
    try {
      await api('/teacher/imports/' + AI.data.id + '/questions/' + t.dataset.qid + '/reject', { method: 'POST' });
      const q = AI.data.questions.find((x) => x.id === t.dataset.qid);
      q.status = 'rejected';
      aiRenderReview();
    } catch (e) { toast(e.message, true); }
    return;
  }
  if (act === 'imp-restore') {
    try {
      await api('/teacher/imports/' + AI.data.id + '/questions/' + t.dataset.qid, { method: 'PATCH', body: { status: 'pending' } });
      const q = AI.data.questions.find((x) => x.id === t.dataset.qid);
      q.status = 'pending';
      aiRenderReview();
    } catch (e) { toast(e.message, true); }
    return;
  }
  if (act === 'imp-approve-all') return aiApproveAll(t);
  if (act === 'imp-crop') return aiOpenCrop(t.dataset.qid);
  if (act === 'imp-crop-cancel') return aiCloseCrop();
  if (act === 'imp-crop-save') return aiSaveCrop();
  if (act === 'publish-exam') {
    try {
      await api('/teacher/exams/' + t.dataset.id + '/publish', { method: 'POST' });
      S.teacher.data = null;
      toast('تم النشر واتبعت إشعار لطلبة الصف');
      return renderTeacher();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'del-exam') {
    if (!confirm('تمسح الامتحان ده؟')) return;
    try {
      await api('/teacher/exams/' + t.dataset.id, { method: 'DELETE' });
      S.teacher.data = null;
      return renderTeacher();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'del-question') {
    if (!confirm('تمسح السؤال ده من البنك؟')) return;
    try {
      await api('/teacher/questions/' + t.dataset.id, { method: 'DELETE' });
      S.teacher.data = null;
      return renderTeacher();
    } catch (e) { return toast(e.message, true); }
  }
});

document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (t.id === 'imp-files') {
    const files = Array.from(t.files || []);
    t.value = '';
    return addImportFiles(files);
  }
  if (t.id === 'imp-grade') { AI.grade = t.value; return; }
  if (t.id === 'imp-lesson') { AI.lesson = t.value.trim(); return; }
  if (t.matches('input[type="radio"][name^="correct-"]')) {
    const card = t.closest('.draft');
    if (card) {
      card.querySelectorAll('.choice-edit').forEach((l) => l.classList.toggle('right', l.contains(t)));
      card.querySelectorAll('.chip.red').forEach((c) => { if (c.textContent.includes('اختار الإجابة')) c.remove(); });
    }
    return;
  }
  if (t.matches('[data-act="form-grade"]')) {
    S.teacher.formGrade = t.value;
    S.teacher.selected = new Set();
    const box = document.getElementById('exam-q-list');
    const bank = S.teacher.data.questions.filter((q) => q.grade === t.value);
    if (box) box.innerHTML = examQuestionPicker(bank);
    return;
  }
  if (t.matches('input[name="q"]')) {
    if (t.checked) S.teacher.selected.add(t.value); else S.teacher.selected.delete(t.value);
  }
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target.closest('form[data-act]');
  if (!form) return;
  ev.preventDefault();
  const act = form.dataset.act;
  const fd = new FormData(form);

  if (act === 'login') {
    const box = document.getElementById('login-error');
    box.classList.add('hide');
    try {
      const data = await api('/login', { method: 'POST', body: { phone: fd.get('phone'), password: fd.get('password'), role: S.loginRole } });
      S.me = data.role === 'teacher' ? { role: 'teacher', teacher: data.teacher } : { role: 'student', student: data.student };
      S.teacher.data = null;
      return go(data.role === 'teacher' ? 'teacher' : 'home');
    } catch (e) {
      box.textContent = e.message;
      box.classList.remove('hide');
      return;
    }
  }

  if (act === 'register') {
    const box = document.getElementById('reg-error');
    box.classList.add('hide');
    try {
      const data = await api('/register', { method: 'POST', body: { name: fd.get('name'), phone: fd.get('phone'), password: fd.get('password'), grade: S.registerGrade } });
      S.me = { role: 'student', student: data.student };
      toast('تم إنشاء الحساب، أهلاً بيك');
      return go('home');
    } catch (e) {
      box.textContent = e.message;
      box.classList.remove('hide');
      return;
    }
  }

  if (act === 'add-question') {
    const choices = [0, 1, 2, 3].map((i) => fd.get('choice' + i));
    try {
      await api('/teacher/questions', { method: 'POST', body: {
        grade: fd.get('grade'), lesson: fd.get('lesson'), text: fd.get('text'),
        choices, correct: Number(fd.get('correct')), explanation: fd.get('explanation'),
      } });
      S.teacher.data = null;
      toast('تم حفظ السؤال في البنك');
      return renderTeacher();
    } catch (e) { return toast(e.message, true); }
  }

  if (act === 'create-exam') {
    const ids = [...form.querySelectorAll('input[name="q"]:checked')].map((i) => i.value);
    try {
      await api('/teacher/exams', { method: 'POST', body: {
        title: fd.get('title'), grade: fd.get('grade'), questionIds: ids,
        durationMin: Number(fd.get('durationMin')), passPercent: Number(fd.get('passPercent')),
        publish: fd.get('publish') === 'on',
      } });
      S.teacher.selected = new Set();
      S.teacher.data = null;
      S.teacher.tab = 'exams';
      toast('تم إنشاء الامتحان');
      return renderTeacher();
    } catch (e) { return toast(e.message, true); }
  }
});

/* ---------------- التوجيه ---------------- */
async function handleRoute() {
  clearTimer();
  const raw = location.hash.replace(/^#\/?/, '');
  const [name, param] = raw.split('/');

  if (!S.site) {
    try { S.site = (await api('/public/site')).site; } catch (e) { S.site = null; }
  }
  if (!S.me) {
    try {
      const me = await api('/me');
      if (me.role) { S.me = me; if (me.site) S.site = me.site; }
    } catch (e) {}
  }

  if (!S.me && name === 'register') return renderRegister();
  if (!S.me && name === 'login') return renderLogin();
  if (!S.me) return renderLanding();
  if (S.me && (name === '' || name === 'login' || name === 'register')) return go(S.me.role === 'teacher' ? 'teacher' : 'home');

  switch (name) {
    case 'register': return renderRegister();
    case 'landing': return renderLanding();
    case 'home': return renderHome();
    case 'exam': {
      if (!S.exam || S.exam.exam.id !== param) {
        try {
          const data = await api('/exams/' + param + '/start', { method: 'POST' });
          const saved = sessionStorage.getItem('answers-' + data.attemptId);
          S.exam = Object.assign({}, data, { index: 0, answers: saved ? JSON.parse(saved) : {} });
        } catch (e) { toast(e.message, true); return go('home'); }
      }
      return renderExam();
    }
    case 'result': return renderResult(param);
    case 'cert': return renderCert(param);
    case 'leaderboard': return renderLeaderboard(param);
    case 'videos': return renderStudentVideos();
    case 'teacher': return renderTeacher();
    case 'teacher-import': return renderTeacherImport(param);
    default: return renderLogin();
  }
}

window.addEventListener('hashchange', handleRoute);

(function boot() {
  if (!location.hash) {
    api('/me').then((me) => {
      if (me.role) S.me = me;
      if (me.site) S.site = me.site;
      if (me.role === 'teacher') location.hash = '#/teacher';
      else if (me.role === 'student') location.hash = '#/home';
      handleRoute();
    }).catch(() => handleRoute());
  } else {
    handleRoute();
  }
})();

/* ---------------- فيديوهات الطالب ---------------- */
async function renderStudentVideos() {
  clearTimer();
  appEl.innerHTML = topbar(`<button class="icon-btn" data-act="logout">خروج</button>`) + `
  <div class="wrap"><div class="greet" style="padding-bottom:8px"><h1>الفيديوهات</h1>
    <p class="muted">شرح الفصول — المشاهدة للطلبة المشتركين.</p></div>
    <div class="pill-tabs" style="margin-bottom:12px">
      <button class="pill" data-act="go" data-route="home">الامتحانات</button>
      <button class="pill active">الفيديوهات</button>
    </div>
    <div id="videos-list"><div class="card center muted">جاري التحميل...</div></div></div>`;
  try {
    S.videos = await api('/student/videos');
  } catch (e) {
    document.getElementById('videos-list').innerHTML = `<div class="card"><div class="alert error">${esc(e.message)}</div></div>`;
    return;
  }
  const d = S.videos;
  const sub = d.subscription;
  const payment = d.payment || {};
  const box = document.getElementById('videos-list');
  if (!d.chapters.length) {
    box.innerHTML = '<div class="card empty">مفيش فيديوهات نزلت لسه.</div>';
    return;
  }
  box.innerHTML = `
    <div class="card" style="margin-bottom:12px">
      <div class="row-between">
        <div><b>${sub ? 'اشتراكك شغال' : 'مشتركش لسه'}</b>
          <div class="tiny muted">${sub ? 'بينتهي ' + a2d(sub.endsAt) : 'الفيديوهات المعلّمة باشتراك محتاجة تفعيل'}</div>
        </div>
        <span class="chip ${sub ? 'green' : 'gold'}">${sub ? 'مشترك' : 'بدون اشتراك'}</span>
      </div>
      ${!sub && payment.note ? `<div class="tiny" style="margin-top:8px;background:var(--gold-soft);border-radius:10px;padding:8px">${esc(payment.note)}</div>` : ''}
      ${!sub && payment.link ? `<a class="btn small primary" href="${esc(payment.link)}" target="_blank" rel="noopener" style="margin-top:8px">ادفع / اشترك</a>` : ''}
    </div>
    ${d.chapters.map((c) => `<div class="card" style="margin-bottom:12px">
      <h3 style="margin-bottom:10px">${esc(c.title)}</h3>
      ${c.videos.length ? c.videos.map((v) => `
        <div class="video-item ${v.locked ? 'locked' : ''}">
          ${v.locked
            ? `<div class="video-thumb lock">🔒</div>`
            : `<button class="video-thumb" data-act="play-video" data-id="${v.id}" style="border:0;padding:0;cursor:pointer">
                 ${v.thumbUrl ? `<img src="${esc(v.thumbUrl)}" alt="">` : ''}<span class="play">▶</span>
               </button>`}
          <div style="flex:1;min-width:0">
            <b class="small">${esc(v.title)}</b>
            ${v.description ? `<div class="tiny muted">${esc(v.description)}</div>` : ''}
            ${v.locked
              ? `<div class="tiny" style="color:#7a5c06;margin-top:4px">متاح مع الاشتراك${v.planName ? ' — ' + esc(v.planName) : ''}</div>`
              : '<div class="tiny" style="color:var(--green);margin-top:4px">متاح ليك</div>'}
          </div>
        </div>`).join('') : '<div class="tiny muted">مفيش فيديوهات في الفصل ده.</div>'}
    </div>`).join('')}`;
}

function playVideo(v) {
  const old = document.getElementById('video-modal');
  if (old) old.remove();
  const el = document.createElement('div');
  el.id = 'video-modal';
  el.className = 'modal';
  el.innerHTML = `<div class="modal-card video-card">
    <div class="row-between" style="margin-bottom:8px">
      <h3 style="margin:0">${esc(v.title)}</h3>
      <button class="btn small ghost" data-act="video-close">إغلاق</button>
    </div>
    <div class="video-frame" oncontextmenu="return false">
      <iframe src="${esc(v.playUrl)}" title="${esc(v.title)}" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
    </div>
    <p class="tiny muted" style="margin:8px 0 0">الفيديو محمي داخل المنصة — ممنوع النسخ أو إعادة النشر.</p>
  </div>`;
  document.body.appendChild(el);
}
