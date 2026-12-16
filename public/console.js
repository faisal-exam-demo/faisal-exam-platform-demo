'use strict';
/* لوحة التحكم والصفحة الرئيسية — إعدادات، مدرسين، طلبة، تجارب ونصايح */

/* ---------------- أدوات مشتركة ---------------- */
function cfgImage(file, maxSide, quality) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, (maxSide || 1200) / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve({ dataUrl: c.toDataURL('image/jpeg', quality || 0.9), width: w, height: h });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('الصورة مش مقروءة')); };
    img.src = url;
  });
}

async function cfgUpload(target, file) {
  const img = await cfgImage(file, target === 'certificate' ? 1800 : 1200, 0.9);
  const res = await api('/teacher/media', { method: 'POST', body: { target, data: img.dataUrl, mime: 'image/jpeg' } });
  S.teacher.data = null;
  S.site = null;
  toast('اتحفظت الصورة');
  return res;
}

/* ---------------- الصفحة الرئيسية (landing) ---------------- */
function renderLanding() {
  clearTimer();
  const s = S.site || {};
  const about = s.about || {};
  const tst = s.testimonials || { items: [] };
  const tips = s.tips || { items: [] };
  const loggedIn = !!S.me;
  const cta = loggedIn
    ? `<button class="btn primary" data-act="go" data-route="${S.me.role === 'teacher' ? 'teacher' : 'home'}">ادخل المنصة</button>`
    : `<div class="stack" style="margin-top:14px">
        <button class="btn primary" data-act="go" data-route="login">دخول</button>
        <button class="btn" data-act="go" data-route="register">اعمل حساب طالب جديد</button>
      </div>`;
  appEl.innerHTML = topbar(loggedIn ? '' : `<button class="icon-btn" data-act="go" data-route="login">دخول</button>`) + `
  <div class="wrap">
    <div class="landing-hero">
      ${s.headerUrl ? `<img class="landing-header" src="${esc(s.headerUrl)}" alt="">` : ''}
      ${s.logoUrl ? `<img class="landing-logo" src="${esc(s.logoUrl)}" alt="">` : '<div class="logo">في</div>'}
      <h1>${esc(s.platformName || 'منصة الفيزياء')}</h1>
      <div class="landing-sub">${esc(s.brandSub || '')}</div>
      <p class="landing-text">${esc(s.heroText || s.tagline || '')}</p>
      ${cta}
    </div>

    ${about.enabled ? `<div class="card section">
      <h2>${esc(about.title || 'عن المدرس')}</h2>
      ${about.imageUrl ? `<img class="section-img" src="${esc(about.imageUrl)}" alt="">` : ''}
      ${about.text ? `<p class="small" style="white-space:pre-line">${esc(about.text)}</p>` : ''}
      ${(about.items || []).length ? `<div class="about-grid">
        ${about.items.map((it) => `<div class="about-item"><b>${esc(it.value || '')}</b><span>${esc(it.label || '')}</span></div>`).join('')}
      </div>` : ''}
    </div>` : ''}

    ${tst.enabled ? `<div class="section-head"><h2>${esc(tst.title || 'تجارب الطلاب')}</h2></div>
      ${tst.items.map((it) => `<div class="card testimonial">
        <div class="row" style="gap:10px;align-items:flex-start">
          ${it.imageUrl ? `<img class="ts-img" src="${esc(it.imageUrl)}" alt="">` : `<div class="ts-avatar">${esc((it.name || 'ط').slice(0, 1))}</div>`}
          <div style="flex:1">
            <div class="row-between" style="gap:8px"><b>${esc(it.name)}</b>${it.result ? `<span class="chip green">${esc(it.result)}</span>` : ''}</div>
            ${it.grade ? `<div class="tiny muted">${esc(it.grade)}</div>` : ''}
            <p class="small" style="margin:8px 0 0;white-space:pre-line">${esc(it.text)}</p>
          </div>
        </div>
      </div>`).join('')}` : ''}

    ${tips.enabled ? `<div class="section-head"><h2>${esc(tips.title || 'نصايح')}</h2></div>
      ${tips.items.map((it) => `<div class="card tip">
        ${it.title ? `<b>${esc(it.title)}</b>` : ''}
        <p class="small" style="margin:4px 0 0;white-space:pre-line">${esc(it.text)}</p>
      </div>`).join('')}` : ''}

    <p class="center tiny muted" style="margin:22px 0 0">${esc(s.platformName || '')}${s.brandSub ? ' · ' + esc(s.brandSub) : ''}</p>
  </div>`;
}

/* ---------------- لوحة الإعدادات ---------------- */
function settingsPanel() {
  const d = S.teacher.data;
  const s = d.settings;
  const about = s.about || { items: [] };
  const cert = s.certificate || {};
  const ts = (s.testimonials && s.testimonials.items) || [];
  const tips = (s.tips && s.tips.items) || [];
  const aboutItems = about.items || [];
  const imgRow = (label, url, target) => `
    <div class="media-row">
      ${url ? `<img src="${esc(url)}" alt="">` : '<div class="media-empty">مفيش صورة</div>'}
      <div style="flex:1">
        <div class="tiny" style="font-weight:800">${label}</div>
        <label class="btn small" style="margin-top:6px">${url ? 'غيّر الصورة' : 'ارفع صورة'}
          <input type="file" accept="image/*" data-act="cfg-upload" data-target="${target}" hidden>
        </label>
      </div>
    </div>`;
  return `
  <details class="add-box" open>
    <summary>هوية المنصة</summary>
    <div class="body">
      <form data-act="cfg-identity">
        <label class="field">اسم المنصة <input name="platformName" value="${esc(s.platformName || '')}"></label>
        <label class="field">السطر التحتي (اسم المدرس) <input name="brandSub" value="${esc(s.brandSub || '')}"></label>
        <label class="field">الوصف المختصر <input name="tagline" value="${esc(s.tagline || '')}"></label>
        <label class="field">نص الترحيب في الصفحة الرئيسية <textarea name="heroText" rows="2">${esc(s.heroText || '')}</textarea></label>
        <button class="btn primary" type="submit">حفظ</button>
      </form>
      ${imgRow('لوجو المنصة', s.logo && s.logo.file ? '/uploads/' + s.logo.file : null, 'logo')}
      ${imgRow('صورة الهيدر', s.headerImage && s.headerImage.file ? '/uploads/' + s.headerImage.file : null, 'header')}
    </div>
  </details>

  <details class="add-box">
    <summary>الشهادة</summary>
    <div class="body">
      <form data-act="cfg-cert">
        <label class="field">عنوان الشهادة <input name="title" value="${esc(cert.title || '')}"></label>
        <label class="field">السطر الصغير فوق <input name="kicker" value="${esc(cert.kicker || '')}"></label>
        <label class="field">نص الشهادة <input name="body" value="${esc(cert.body || '')}"></label>
        <div class="row" style="gap:10px">
          <label class="field" style="flex:1">اسم التوقيع <input name="signature" value="${esc(cert.signature || '')}"></label>
          <label class="field" style="flex:1">تحت الاسم <input name="signatureRole" value="${esc(cert.signatureRole || '')}"></label>
        </div>
        <button class="btn primary" type="submit">حفظ</button>
      </form>
      ${imgRow('خلفية الشهادة (اختياري)', cert.background && cert.background.file ? '/uploads/' + cert.background.file : null, 'certificate')}
    </div>
  </details>

  <details class="add-box">
    <summary>لوحة الشرف</summary>
    <div class="body">
      <form data-act="cfg-honor">
        <label class="grade-opt" style="margin-bottom:8px"><input type="checkbox" name="enabled" ${s.honorBoard && s.honorBoard.enabled ? 'checked' : ''}> لوحة الشرف شغالة</label>
        <label class="grade-opt" style="margin-bottom:12px"><input type="checkbox" name="showToStudents" ${s.honorBoard && s.honorBoard.showToStudents ? 'checked' : ''}> تظهر للطلبة</label>
        <button class="btn primary" type="submit">حفظ</button>
      </form>
    </div>
  </details>

  <details class="add-box">
    <summary>عنّي</summary>
    <div class="body">
      <form data-act="cfg-about">
        <label class="grade-opt" style="margin-bottom:8px"><input type="checkbox" name="enabled" ${about.enabled ? 'checked' : ''}> يظهر في الصفحة الرئيسية</label>
        <label class="field">العنوان <input name="title" value="${esc(about.title || '')}"></label>
        <label class="field">النص <textarea name="text" rows="4">${esc(about.text || '')}</textarea></label>
        <div class="field" style="font-size:14px;font-weight:700;color:var(--ink-soft)">خبرة / مؤهلات / إنجازات
          ${[0, 1, 2, 3].map((i) => {
            const it = aboutItems[i] || {};
            return `<div class="row" style="gap:8px;margin-bottom:6px">
              <input name="aboutLabel${i}" placeholder="مثال: خبرة" value="${esc(it.label || '')}" style="flex:1">
              <input name="aboutValue${i}" placeholder="مثال: 12 سنة" value="${esc(it.value || '')}" style="flex:1">
            </div>`;
          }).join('')}
        </div>
        <button class="btn primary" type="submit">حفظ</button>
      </form>
      ${imgRow('صورتك', about.image && about.image.file ? '/uploads/' + about.image.file : null, 'about')}
    </div>
  </details>

  <details class="add-box">
    <summary>تجارب الطلاب (${ts.length})</summary>
    <div class="body">
      ${ts.map((it) => `<div class="mini-row">
        <div style="flex:1;min-width:0">
          <b class="small">${esc(it.name)}</b>${it.grade ? ` <span class="tiny muted">· ${esc(it.grade)}</span>` : ''}
          ${it.hidden ? ' <span class="chip grey">مخفية</span>' : ''}
          <div class="tiny muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.text)}</div>
        </div>
        <button class="btn small ghost" data-act="cfg-ts-toggle" data-id="${it.id}" data-hidden="${it.hidden ? '1' : '0'}">${it.hidden ? 'إظهار' : 'إخفاء'}</button>
        <button class="btn small ghost" data-act="cfg-ts-del" data-id="${it.id}" style="color:var(--red)">مسح</button>
      </div>`).join('') || '<div class="tiny muted" style="margin-bottom:10px">مفيش تجارب لسه.</div>'}
      <form data-act="cfg-ts-add" style="margin-top:10px">
        <div class="row" style="gap:8px">
          <label class="field" style="flex:1">اسم الطالب <input name="name" placeholder="مريم أحمد"></label>
          <label class="field" style="flex:1">الصف <input name="grade" placeholder="أولى ثانوي"></label>
        </div>
        <div class="row" style="gap:8px">
          <label class="field" style="flex:1">النتيجة (اختياري) <input name="result" placeholder="95%"></label>
          <label class="field" style="flex:1">صورة (اختياري) <input type="file" name="photo" accept="image/*"></label>
        </div>
        <label class="field">النص <textarea name="text" rows="2" placeholder="الطالب بيقول إيه عن المنصة؟"></textarea></label>
        <button class="btn primary" type="submit">ضيف التجربة</button>
      </form>
    </div>
  </details>

  <details class="add-box">
    <summary>نصايح (${tips.length})</summary>
    <div class="body">
      ${tips.map((it) => `<div class="mini-row">
        <div style="flex:1;min-width:0">
          ${it.title ? `<b class="small">${esc(it.title)}</b> ` : ''}
          ${it.hidden ? '<span class="chip grey">مخفية</span>' : ''}
          <div class="tiny muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.text)}</div>
        </div>
        <button class="btn small ghost" data-act="cfg-tip-toggle" data-id="${it.id}" data-hidden="${it.hidden ? '1' : '0'}">${it.hidden ? 'إظهار' : 'إخفاء'}</button>
        <button class="btn small ghost" data-act="cfg-tip-del" data-id="${it.id}" style="color:var(--red)">مسح</button>
      </div>`).join('') || '<div class="tiny muted" style="margin-bottom:10px">مفيش نصايح لسه.</div>'}
      <form data-act="cfg-tip-add" style="margin-top:10px">
        <label class="field">العنوان (اختياري) <input name="title" placeholder="قبل الامتحان"></label>
        <label class="field">النصيحة <textarea name="text" rows="2" placeholder="اقرا السؤال مرتين..."></textarea></label>
        <button class="btn primary" type="submit">ضيف النصيحة</button>
      </form>
    </div>
  </details>

  <details class="add-box">
    <summary>نسخة احتياطية</summary>
    <div class="body">
      <div class="alert warn" style="margin-bottom:10px">الاستضافة المجانية بتمسح البيانات مع كل إعادة تشغيل. نزّل نسخة احتياطية بعد أي شغل مهم، وارجعها بعد إعادة التشغيل.</div>
      <div class="row" style="gap:8px">
        <button class="btn primary small" data-act="cfg-backup">نزّل نسخة احتياطية</button>
        <label class="btn small">استرجع من ملف
          <input type="file" accept="application/json,.json" data-act="cfg-restore" hidden>
        </label>
      </div>
      <div class="tiny muted" style="margin-top:8px" id="cfg-local-note">${cfgLocalNote()}</div>
      <button class="btn small ghost" data-act="cfg-restore-local" style="margin-top:6px">استرجع من النسخة المحلية</button>
    </div>
  </details>

  ${plansAndPayment(s)}`;
}

function plansAndPayment(s) {
  const plans = S.teacher.data.plans || [];
  const pay = s.payment || {};
  return `<details class="add-box">
    <summary>خطط الاشتراك والدفع</summary>
    <div class="body">
      ${plans.map((p) => `<div class="mini-row">
        <div style="flex:1;min-width:0"><b class="small">${esc(p.name)}</b>
          <div class="tiny muted">${esc(p.price || 'بدون سعر')} · ${p.days} يوم${p.note ? ' · ' + esc(p.note) : ''}</div></div>
        <button class="btn small ghost" data-act="cfg-del-plan" data-id="${p.id}" style="color:var(--red)">مسح</button>
      </div>`).join('')}
      <form data-act="cfg-add-plan" style="margin-top:10px">
        <div class="row" style="gap:8px">
          <label class="field" style="flex:1">اسم الخطة <input name="name" placeholder="اشتراك شهري"></label>
          <label class="field" style="width:110px">السعر (اختياري) <input name="price" placeholder="150 جنيه"></label>
          <label class="field" style="width:90px">المدة <input name="days" type="number" value="30" min="1"></label>
        </div>
        <button class="btn primary small" type="submit">ضيف خطة</button>
      </form>
      <form data-act="cfg-payment" style="margin-top:14px">
        <label class="field">طريقة الدفع / تعليمات للطالب <textarea name="note" rows="2" placeholder="مثال: فودافون كاش على 01148513882 وبعدها كلمني لتفعيل الاشتراك">${esc(pay.note || '')}</textarea></label>
        <label class="field">لينك دفع (اختياري) <input name="link" dir="ltr" value="${esc(pay.link || '')}" placeholder="https://" style="text-align:left"></label>
        <button class="btn primary small" type="submit">حفظ</button>
      </form>
      <div class="tiny muted" style="margin-top:8px">مفيش مزوّد دفع مربوط. التفعيل يدوي من تاب الطلاب (اشتراك). أي مزوّد (Paymob / Stripe / فوري) يتربط بعدين من غير ما نعيد بناء المنصة.</div>
    </div>
  </details>`;
}

/* ---------------- مودال عام ---------------- */
function cfgModal(html) {
  let el = document.getElementById('cfg-modal');
  if (!el) { el = document.createElement('div'); el.id = 'cfg-modal'; el.className = 'modal'; document.body.appendChild(el); }
  el.innerHTML = `<div class="modal-card">${html}</div>`;
  el.hidden = false;
  return el;
}
function cfgCloseModal() {
  const el = document.getElementById('cfg-modal');
  if (el) { el.hidden = true; el.innerHTML = ''; }
}

/* ---------------- الطلبة ---------------- */
function studentsPanel() {
  const d = S.teacher.data;
  const list = d.students.filter((s) => S.teacher.grade === 'all' || s.grade === S.teacher.grade);
  return `
  <details class="add-box">
    <summary>ضيف طالب</summary>
    <div class="body">
      <form data-act="cfg-add-student">
        <div class="row" style="gap:10px">
          <label class="field" style="flex:1">الاسم <input name="name" placeholder="مريم أحمد"></label>
          <label class="field" style="flex:1">الموبايل <input name="phone" inputmode="numeric" placeholder="01xxxxxxxxx"></label>
        </div>
        <div class="row" style="gap:10px">
          <label class="field" style="flex:1">كلمة السر <input name="password" placeholder="6 حروف على الأقل"></label>
          <label class="field" style="flex:1">الصف <select name="grade">${Object.keys(GRADES).map((g) => `<option value="${g}">${GRADES[g]}</option>`).join('')}</select></label>
        </div>
        <button class="btn primary" type="submit">ضيف الطالب</button>
      </form>
    </div>
  </details>
  <div class="pill-tabs">
    <button class="pill ${S.teacher.grade === 'all' ? 'active' : ''}" data-act="t-grade" data-grade="all">كل الصفوف</button>
    ${Object.keys(GRADES).map((g) => `<button class="pill ${S.teacher.grade === g ? 'active' : ''}" data-act="t-grade" data-grade="${g}">${GRADES[g]}</button>`).join('')}
  </div>
  ${list.length ? list.map((s) => `<div class="card student-card">
    <div class="row-between" style="align-items:flex-start;gap:10px">
      <div style="min-width:0">
        <b>${esc(s.name)}</b>
        <div class="tiny muted">${esc(s.phone)} · ${esc(s.gradeLabel)}</div>
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">
        <button class="btn small ghost" data-act="cfg-edit-student" data-id="${s.id}">تعديل</button>
        <button class="btn small ghost" data-act="cfg-sub-student" data-id="${s.id}" style="color:var(--primary)">${s.subscription && Date.parse(s.subscription.endsAt) > Date.now() ? 'اشتراك ✓' : 'اشتراك'}</button>
        <button class="btn small ghost" data-act="cfg-reset-student" data-id="${s.id}" style="color:var(--gold)">تصفير</button>
        <button class="btn small ghost" data-act="cfg-del-student" data-id="${s.id}" style="color:var(--red)">مسح</button>
      </div>
    </div>
    <div class="scores" style="margin-top:10px">
      ${s.attempts.length ? s.attempts.map((a) => `<span class="chip ${a.passed ? 'green' : 'red'}">${esc(a.examTitle)}: ${a.score}/${a.total}</span>`).join('') : '<span class="chip grey">لم يمتحن</span>'}
    </div>
  </div>`).join('') : '<div class="card empty">مفيش طلبة في الصف ده.</div>'}`;
}

function cfgStudentModal(id) {
  const s = S.teacher.data.students.find((x) => x.id === id);
  if (!s) return;
  cfgModal(`<form data-act="cfg-save-student" data-id="${s.id}">
    <div class="row-between" style="margin-bottom:10px"><h3 style="margin:0">تعديل بيانات الطالب</h3>
      <button class="btn small ghost" type="button" data-act="cfg-close">إلغاء</button></div>
    <label class="field">الاسم <input name="name" value="${esc(s.name)}"></label>
    <label class="field">الموبايل <input name="phone" value="${esc(s.phone)}" inputmode="numeric"></label>
    <label class="field">الصف <select name="grade">${Object.keys(GRADES).map((g) => `<option value="${g}" ${s.grade === g ? 'selected' : ''}>${GRADES[g]}</option>`).join('')}</select></label>
    <label class="field">كلمة سر جديدة (سيبه فاضي لو مش عايز تغيّرها) <input name="password" placeholder="••••••"></label>
    <button class="btn primary" type="submit">حفظ</button>
  </form>`);
}

/* ---------------- المدرسين (للمالك) ---------------- */
function teachersPanel() {
  return `
  <details class="add-box">
    <summary>ضيف مدرس جديد</summary>
    <div class="body">
      <form data-act="cfg-add-teacher">
        <div class="row" style="gap:10px">
          <label class="field" style="flex:1">اسم المدرس <input name="name" placeholder="مستر أحمد سمير"></label>
          <label class="field" style="flex:1">الموبايل <input name="phone" inputmode="numeric" placeholder="01xxxxxxxxx"></label>
        </div>
        <div class="row" style="gap:10px">
          <label class="field" style="flex:1">رابط المنصة <input name="slug" placeholder="ahmed" dir="ltr" style="text-align:left"></label>
          <label class="field" style="flex:1">كلمة السر <input name="password" placeholder="6 حروف على الأقل"></label>
        </div>
        <label class="field">اسم المنصة <input name="platformName" placeholder="منصة أحمد سمير في الفيزياء"></label>
        <button class="btn primary" type="submit">ضيف المدرس</button>
      </form>
      <div class="tiny muted" style="margin-top:8px">كل مدرس بيبقى ليه رابط لوحده <span dir="ltr">/t/slug</span> وبياناته منفصلة تمامًا.</div>
    </div>
  </details>
  <div id="cfg-teachers"><div class="card center muted">جاري التحميل...</div></div>`;
}

async function cfgLoadTeachers() {
  const box = document.getElementById('cfg-teachers');
  if (!box) return;
  try {
    const res = await api('/owner/teachers');
    box.innerHTML = res.teachers.map((t) => `<div class="card student-card">
      <div class="row-between" style="align-items:flex-start;gap:10px">
        <div style="min-width:0">
          <b>${esc(t.name)}</b> ${t.isOwner ? '<span class="chip gold">المالك</span>' : ''} ${t.active ? '' : '<span class="chip red">موقوف</span>'}
          <div class="tiny muted">${esc(t.phone)} · <span dir="ltr">/t/${esc(t.slug)}</span> · ${esc(t.platformName || '')}</div>
          <div class="tiny muted">${t.counts.students} طالب · ${t.counts.questions} سؤال · ${t.counts.exams} امتحان</div>
        </div>
        <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">
          <a class="btn small ghost" href="/t/${esc(t.slug)}" target="_blank" rel="noopener">افتح</a>
          ${t.isOwner ? '' : `<button class="btn small ghost" data-act="cfg-toggle-teacher" data-id="${t.id}" data-active="${t.active ? '1' : '0'}" style="color:var(--gold)">${t.active ? 'إيقاف' : 'تشغيل'}</button>
          <button class="btn small ghost" data-act="cfg-del-teacher" data-id="${t.id}" style="color:var(--red)">مسح</button>`}
        </div>
      </div>
    </div>`).join('');
  } catch (e) {
    box.innerHTML = `<div class="card"><div class="alert error">${esc(e.message)}</div></div>`;
  }
}

/* ---------------- نسخة احتياطية ---------------- */
function localKey() { return 'faisal-backup-' + (TENANT || 'root'); }
function cfgLocalNote() {
  try {
    const raw = localStorage.getItem(localKey());
    if (!raw) return 'مفيش نسخة محلية محفوظة.';
    const data = JSON.parse(raw);
    return 'آخر نسخة محلية: ' + a2d(data.exportedAt) + ' — ' + Math.round(raw.length / 1024) + ' كيلو بايت';
  } catch (e) { return ''; }
}
async function cfgDownloadBackup() {
  const res = await api('/teacher/backup');
  try { if (res.size < 4.5e6) localStorage.setItem(localKey(), JSON.stringify(res.backup)); } catch (e) {}
  const blob = new Blob([JSON.stringify(res.backup, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'نسخة-احتياطية-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast('نزلت النسخة الاحتياطية');
}
async function cfgRestoreBackup(data) {
  const res = await api('/teacher/restore', { method: 'POST', body: { backup: data } });
  S.teacher.data = null;
  S.site = null;
  toast('اترجعت النسخة: ' + res.counts.students + ' طالب، ' + res.counts.questions + ' سؤال');
  return renderTeacher();
}
let cfgMirrored = false;
async function cfgAutoMirror() {
  if (cfgMirrored) return;
  cfgMirrored = true;
  try {
    const res = await api('/teacher/backup');
    if (res.size < 4.5e6) localStorage.setItem(localKey(), JSON.stringify(res.backup));
  } catch (e) {}
}

/* ---------------- تعديل سؤال / امتحان ---------------- */
function cfgQuestionModal(id) {
  const q = S.teacher.data.questions.find((x) => x.id === id);
  if (!q) return;
  cfgModal(`<form data-act="cfg-save-question" data-id="${q.id}">
    <div class="row-between" style="margin-bottom:10px"><h3 style="margin:0">تعديل السؤال</h3>
      <button class="btn small ghost" type="button" data-act="cfg-close">إلغاء</button></div>
    ${q.imageUrl ? `<img class="q-thumb" src="${esc(q.imageUrl)}" alt="">` : ''}
    <div class="row" style="gap:10px">
      <label class="field" style="flex:1">الصف <select name="grade">${Object.keys(GRADES).map((g) => `<option value="${g}" ${q.grade === g ? 'selected' : ''}>${GRADES[g]}</option>`).join('')}</select></label>
      <label class="field" style="flex:1">الدرس <input name="lesson" value="${esc(q.lesson)}"></label>
    </div>
    <label class="field">نص السؤال <textarea name="text" rows="3">${esc(q.text)}</textarea></label>
    ${[0, 1, 2, 3].map((i) => `<label class="field" style="margin-bottom:6px">الاختيار ${LETTERS[i]}
      <input name="choice${i}" value="${esc(q.choices[i] || '')}"></label>`).join('')}
    <label class="field">الإجابة الصحيحة <select name="correct">${LETTERS.map((L, i) => `<option value="${i}" ${q.correct === i ? 'selected' : ''}>${L}</option>`).join('')}</select></label>
    <label class="field">الشرح <textarea name="explanation" rows="2">${esc(q.explanation || '')}</textarea></label>
    <button class="btn primary" type="submit">حفظ التعديل</button>
  </form>`);
}

function cfgExamModal(id) {
  const e = S.teacher.data.exams.find((x) => x.id === id);
  if (!e) return;
  const bank = S.teacher.data.questions.filter((q) => q.grade === e.grade);
  const lessons = [...new Set(bank.map((q) => q.lesson))];
  cfgModal(`<form data-act="cfg-save-exam" data-id="${e.id}">
    <div class="row-between" style="margin-bottom:10px"><h3 style="margin:0">تعديل الامتحان</h3>
      <button class="btn small ghost" type="button" data-act="cfg-close">إلغاء</button></div>
    <label class="field">اسم الامتحان <input name="title" value="${esc(e.title)}"></label>
    <div class="row" style="gap:10px">
      <label class="field" style="width:110px">المدة (دقيقة) <input name="durationMin" type="number" min="1" max="180" value="${e.durationMin}"></label>
      <label class="field" style="width:120px">نسبة الشهادة % <input name="passPercent" type="number" min="1" max="100" value="${e.passPercent}"></label>
    </div>
    <div class="field" style="font-size:14px;font-weight:700;color:var(--ink-soft)">الأسئلة (${e.questionIds.length} مختار)
      ${lessons.map((l) => `<div style="margin:6px 0">
        <div class="tiny" style="font-weight:800;color:var(--primary)">${esc(l)}</div>
        ${bank.filter((q) => q.lesson === l).map((q) => `<label class="grade-opt" style="margin-bottom:4px;font-weight:600;font-size:13.5px">
          <input type="checkbox" name="q" value="${q.id}" ${e.questionIds.includes(q.id) ? 'checked' : ''}><span>${esc(q.text)}</span>
        </label>`).join('')}
      </div>`).join('') || '<div class="tiny muted">مفيش أسئلة للصف ده.</div>'}
    </div>
    <button class="btn primary" type="submit">حفظ التعديل</button>
  </form>`);
}

/* ---------------- الأحداث ---------------- */
document.addEventListener('click', async (ev) => {
  const t = ev.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;
  const done = () => { S.teacher.data = null; S.site = null; return renderTeacher(); };

  if (act === 'cfg-close') return cfgCloseModal();
  if (act === 'cfg-edit-student') return cfgStudentModal(t.dataset.id);
  if (act === 'cfg-save-question') return;
  if (act === 'cfg-save-exam') return;

  if (act === 'cfg-reset-student') {
    if (!confirm('تصفير كل محاولات الطالب ده؟ (درجاته هتتمسح)')) return;
    try {
      const res = await api('/teacher/students/' + t.dataset.id + '/reset', { method: 'POST', body: {} });
      toast('اتمسحت ' + res.removed + ' محاولة');
      return done();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'cfg-del-student') {
    if (!confirm('تمسح الطالب وكل درجاته؟')) return;
    try {
      await api('/teacher/students/' + t.dataset.id, { method: 'DELETE' });
      toast('اتمسح الطالب');
      return done();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'cfg-ts-toggle' || act === 'cfg-tip-toggle') {
    const isTs = act === 'cfg-ts-toggle';
    const hidden = t.dataset.hidden === '1';
    try {
      await api('/teacher/' + (isTs ? 'testimonials' : 'tips') + '/' + t.dataset.id, { method: 'PATCH', body: { hidden: !hidden } });
      return done();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'cfg-ts-del' || act === 'cfg-tip-del') {
    if (!confirm('تمسح العنصر ده؟')) return;
    const isTs = act === 'cfg-ts-del';
    try {
      await api('/teacher/' + (isTs ? 'testimonials' : 'tips') + '/' + t.dataset.id, { method: 'DELETE' });
      return done();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'cfg-backup') {
    try { return await cfgDownloadBackup(); } catch (e) { return toast(e.message, true); }
  }
  if (act === 'cfg-restore-local') {
    const raw = localStorage.getItem(localKey());
    if (!raw) return toast('مفيش نسخة محلية', true);
    if (!confirm('هيتم استبدال بيانات المنصة بالنسخة المحلية. متأكد؟')) return;
    try { return await cfgRestoreBackup(JSON.parse(raw)); } catch (e) { return toast(e.message, true); }
  }
  if (act === 'cfg-toggle-teacher') {
    const active = t.dataset.active !== '1';
    try {
      await api('/owner/teachers/' + t.dataset.id, { method: 'PATCH', body: { active } });
      toast(active ? 'اتشغّل' : 'اتوقف');
      return cfgLoadTeachers();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'cfg-del-teacher') {
    if (!confirm('تمسح المدرس ده وكل بياناته؟ (الطلبة والأسئلة والامتحانات)')) return;
    try {
      await api('/owner/teachers/' + t.dataset.id, { method: 'DELETE', body: { confirm: true } });
      toast('اتمسح المدرس');
      return cfgLoadTeachers();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'q-edit') return cfgQuestionModal(t.dataset.id);
  if (act === 'exam-edit') return cfgExamModal(t.dataset.id);
});

document.addEventListener('change', async (ev) => {
  const t = ev.target;
  if (t.dataset && t.dataset.act === 'cfg-upload') {
    const file = t.files && t.files[0];
    t.value = '';
    if (!file) return;
    try {
      await cfgUpload(t.dataset.target, file);
      S.teacher.data = null;
      return renderTeacher();
    } catch (e) { return toast(e.message, true); }
  }
  if (t.dataset && t.dataset.act === 'cfg-restore') {
    const file = t.files && t.files[0];
    t.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!confirm('هيتم استبدال بيانات المنصة بالنسخة دي. متأكد؟')) return;
      return await cfgRestoreBackup(data);
    } catch (e) { return toast(e.message || 'الملف مش صالح', true); }
  }
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target.closest('form[data-act]');
  if (!form) return;
  const act = form.dataset.act || '';
  if (!act.startsWith('cfg-')) return;
  ev.preventDefault();
  const fd = new FormData(form);
  const done = () => { S.teacher.data = null; S.site = null; return renderTeacher(); };

  try {
    if (act === 'cfg-identity') {
      await api('/teacher/settings', { method: 'PATCH', body: {
        platformName: fd.get('platformName'), brandSub: fd.get('brandSub'),
        tagline: fd.get('tagline'), heroText: fd.get('heroText'),
      } });
      toast('اتحفظت هوية المنصة');
      return done();
    }
    if (act === 'cfg-cert') {
      await api('/teacher/settings', { method: 'PATCH', body: { certificate: {
        title: fd.get('title'), kicker: fd.get('kicker'), body: fd.get('body'),
        signature: fd.get('signature'), signatureRole: fd.get('signatureRole'),
      } } });
      toast('اتحفظت الشهادة');
      return done();
    }
    if (act === 'cfg-honor') {
      await api('/teacher/settings', { method: 'PATCH', body: { honorBoard: {
        enabled: fd.get('enabled') === 'on', showToStudents: fd.get('showToStudents') === 'on',
      } } });
      toast('اتحفظت إعدادات لوحة الشرف');
      return done();
    }
    if (act === 'cfg-about') {
      const items = [];
      for (let i = 0; i < 4; i++) {
        const label = String(fd.get('aboutLabel' + i) || '').trim();
        const value = String(fd.get('aboutValue' + i) || '').trim();
        if (label || value) items.push({ label, value });
      }
      await api('/teacher/settings', { method: 'PATCH', body: { about: {
        enabled: fd.get('enabled') === 'on', title: fd.get('title'), text: fd.get('text'), items,
      } } });
      toast('اتحفظ قسم عنّي');
      return done();
    }
    if (act === 'cfg-ts-add') {
      const photo = fd.get('photo');
      let image = null;
      if (photo && photo.size) {
        const img = await cfgImage(photo, 600, 0.85);
        image = img.dataUrl;
      }
      await api('/teacher/testimonials', { method: 'POST', body: {
        name: fd.get('name'), grade: fd.get('grade'), text: fd.get('text'), result: fd.get('result'), image,
      } });
      toast('اتضافت التجربة');
      return done();
    }
    if (act === 'cfg-tip-add') {
      await api('/teacher/tips', { method: 'POST', body: { title: fd.get('title'), text: fd.get('text') } });
      toast('اتضافت النصيحة');
      return done();
    }
    if (act === 'cfg-add-student') {
      await api('/teacher/students', { method: 'POST', body: {
        name: fd.get('name'), phone: fd.get('phone'), password: fd.get('password'), grade: fd.get('grade'),
      } });
      toast('اتضاف الطالب');
      return done();
    }
    if (act === 'cfg-save-student') {
      const body = { name: fd.get('name'), phone: fd.get('phone'), grade: fd.get('grade') };
      if (String(fd.get('password') || '').trim()) body.password = fd.get('password');
      await api('/teacher/students/' + form.dataset.id, { method: 'PATCH', body });
      cfgCloseModal();
      toast('اتحفظت بيانات الطالب');
      return done();
    }
    if (act === 'cfg-add-teacher') {
      const res = await api('/owner/teachers', { method: 'POST', body: {
        name: fd.get('name'), phone: fd.get('phone'), slug: fd.get('slug'),
        password: fd.get('password'), platformName: fd.get('platformName'),
      } });
      toast('اتضاف المدرس — رابطه: ' + res.loginUrl);
      form.reset();
      return cfgLoadTeachers();
    }
    if (act === 'cfg-save-question') {
      const choices = [0, 1, 2, 3].map((i) => fd.get('choice' + i));
      await api('/teacher/questions/' + form.dataset.id, { method: 'PATCH', body: {
        grade: fd.get('grade'), lesson: fd.get('lesson'), text: fd.get('text'),
        choices, correct: Number(fd.get('correct')), explanation: fd.get('explanation'),
      } });
      cfgCloseModal();
      toast('اتحفظ السؤال');
      return done();
    }
    if (act === 'cfg-save-exam') {
      const ids = [...form.querySelectorAll('input[name="q"]:checked')].map((i) => i.value);
      await api('/teacher/exams/' + form.dataset.id, { method: 'PATCH', body: {
        title: fd.get('title'), durationMin: Number(fd.get('durationMin')),
        passPercent: Number(fd.get('passPercent')), questionIds: ids,
      } });
      cfgCloseModal();
      toast('اتحفظ الامتحان');
      return done();
    }
  } catch (e) {
    return toast(e.message, true);
  }
});

/* ---------------- الفيديوهات (للمدرس) ---------------- */
function videosPanel() {
  return '<div id="videos-body"><div class="card center muted">جاري التحميل...</div></div>';
}

async function cfgLoadVideos() {
  const box = document.getElementById('videos-body');
  if (!box) return;
  try {
    const res = await api('/teacher/videos');
    S.teacher.videos = res;
    box.innerHTML = videosBodyHtml(res);
  } catch (e) {
    box.innerHTML = `<div class="card"><div class="alert error">${esc(e.message)}</div></div>`;
  }
}

function videosBodyHtml(res) {
  const plans = res.plans || [];
  const planOptions = plans.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  return `
  <div class="alert ok" style="margin-bottom:12px">
    الفيديوهات بتتضاف كلينك يوتيوب «غير مُدرج». الطالب المشترك بس هو اللي بيوصله مشغّل الفيديو،
    ولينك الفيديو مش بيظهر في صفحته. الحماية مش مطلقة (تصوير الشاشة ممكن) — دي حماية للاستخدام العادي.
  </div>
  <details class="add-box">
    <summary>ضيف فصل جديد</summary>
    <div class="body">
      <form data-act="cfg-add-chapter">
        <label class="field">اسم الفصل <input name="title" placeholder="الفصل الأول: الحركة"></label>
        <button class="btn primary" type="submit">ضيف الفصل</button>
      </form>
    </div>
  </details>
  ${res.chapters.length ? res.chapters.map((c) => `<div class="card chapter-card">
    <div class="row-between" style="align-items:flex-start;gap:8px">
      <div style="min-width:0">
        <b>${esc(c.title)}</b>
        <div class="tiny muted">${c.videos.length} فيديو ${c.published ? '' : '· مخفي'}</div>
      </div>
      <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">
        <button class="btn small ghost" data-act="cfg-toggle-chapter" data-id="${c.id}" data-published="${c.published ? '1' : '0'}">${c.published ? 'إخفاء' : 'إظهار'}</button>
        <button class="btn small ghost" data-act="cfg-del-chapter" data-id="${c.id}" style="color:var(--red)">مسح</button>
      </div>
    </div>
    <div style="margin-top:10px">
      ${c.videos.length ? c.videos.map((v) => `<div class="video-row">
        <div style="flex:1;min-width:0">
          <b class="small">${esc(v.title)}</b>
          <div class="tiny muted" dir="ltr" style="text-align:start">${esc(v.youtubeId)}</div>
          <div class="tiny" style="margin-top:2px">${v.access === 'sub' ? '<span class="chip gold">باشتراك</span>' : '<span class="chip green">مجاني</span>'}</div>
        </div>
        <div class="row" style="gap:4px">
          <a class="btn small ghost" href="${esc(v.previewUrl)}" target="_blank" rel="noopener">معاينة</a>
          <button class="btn small ghost" data-act="cfg-del-video" data-id="${v.id}" style="color:var(--red)">مسح</button>
        </div>
      </div>`).join('') : '<div class="tiny muted">مفيش فيديوهات في الفصل ده.</div>'}
    </div>
    <details class="add-box" style="margin:10px 0 0">
      <summary>ضيف فيديو للفصل ده</summary>
      <div class="body">
        <form data-act="cfg-add-video" data-chapter="${c.id}">
          <label class="field">لينك الفيديو (يوتيوب) <input name="url" dir="ltr" placeholder="https://youtu.be/XXXXXXXXXXX" style="text-align:left"></label>
          <label class="field">عنوان الفيديو <input name="title" placeholder="شرح الحركة في خط مستقيم"></label>
          <label class="field">وصف مختصر (اختياري) <input name="description" placeholder=""></label>
          <div class="row" style="gap:10px">
            <label class="field" style="flex:1">الوصول
              <select name="access"><option value="free">مجاني للكل</option><option value="sub">باشتراك</option></select>
            </label>
            <label class="field" style="flex:1">الاشتراك المطلوب
              <select name="planId"><option value="">أي اشتراك شغال</option>${planOptions}</select>
            </label>
          </div>
          <button class="btn primary" type="submit">ضيف الفيديو</button>
        </form>
      </div>
    </details>
  </div>`).join('') : '<div class="card empty">مفيش فصول لسه. ابدأ بفصل جديد.</div>'}`;
}

function cfgSubscriptionModal(id) {
  const s = S.teacher.data.students.find((x) => x.id === id);
  if (!s) return;
  const plans = (S.teacher.videos && S.teacher.videos.plans) || [];
  const sub = s.subscription;
  cfgModal(`<form data-act="cfg-grant-sub" data-id="${s.id}">
    <div class="row-between" style="margin-bottom:10px"><h3 style="margin:0">اشتراك ${esc(s.name)}</h3>
      <button class="btn small ghost" type="button" data-act="cfg-close">إلغاء</button></div>
    <p class="small muted">${sub ? 'الاشتراك شغال لحد ' + a2d(sub.endsAt) : 'مفيش اشتراك شغال.'}</p>
    <label class="field">الخطة <select name="planId">${plans.map((p) => `<option value="${p.id}">${esc(p.name)}${p.price ? ' — ' + esc(p.price) : ''}</option>`).join('') || '<option value="">مفيش خطط</option>'}</select></label>
    <label class="field">المدة (يوم) <input name="days" type="number" value="30" min="1" max="3650"></label>
    <button class="btn primary" type="submit">فعّل الاشتراك</button>
    ${sub ? `<button class="btn ghost" type="button" data-act="cfg-revoke-sub" data-id="${s.id}" style="margin-top:8px;color:var(--red)">إلغاء الاشتراك</button>` : ''}
    <div class="tiny muted" style="margin-top:8px">الدفع مش مربوط بأي خدمة دلوقتي — بتفعّل الاشتراك يدويًا بعد ما الطالب يدفع.</div>
  </form>`);
}

/* ---------------- أحداث الفيديوهات والاشتراكات ---------------- */
document.addEventListener('click', async (ev) => {
  const t = ev.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;

  if (act === 'cfg-sub-student') {
    if (!S.teacher.videos) { try { S.teacher.videos = await api('/teacher/videos'); } catch (e) {} }
    return cfgSubscriptionModal(t.dataset.id);
  }
  if (act === 'cfg-revoke-sub') {
    if (!confirm('تلغي اشتراك الطالب؟')) return;
    try {
      await api('/teacher/students/' + t.dataset.id + '/subscription', { method: 'DELETE' });
      cfgCloseModal();
      toast('اتلغى الاشتراك');
      S.teacher.data = null;
      return renderTeacher();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'cfg-toggle-chapter') {
    try {
      await api('/teacher/chapters/' + t.dataset.id, { method: 'PATCH', body: { published: t.dataset.published !== '1' } });
      return cfgLoadVideos();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'cfg-del-chapter') {
    if (!confirm('تمسح الفصل وكل فيديوهاته؟')) return;
    try {
      await api('/teacher/chapters/' + t.dataset.id, { method: 'DELETE' });
      return cfgLoadVideos();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'cfg-del-video') {
    if (!confirm('تمسح الفيديو ده؟')) return;
    try {
      await api('/teacher/videos/' + t.dataset.id, { method: 'DELETE' });
      return cfgLoadVideos();
    } catch (e) { return toast(e.message, true); }
  }
  if (act === 'cfg-del-plan') {
    if (!confirm('تمسح الخطة دي؟')) return;
    try {
      await api('/teacher/plans/' + t.dataset.id, { method: 'DELETE' });
      S.teacher.data = null;
      return renderTeacher();
    } catch (e) { return toast(e.message, true); }
  }
});

document.addEventListener('submit', async (ev) => {
  const form = ev.target.closest('form[data-act]');
  if (!form) return;
  const act = form.dataset.act || '';
  if (!['cfg-add-chapter', 'cfg-add-video', 'cfg-grant-sub', 'cfg-add-plan', 'cfg-payment'].includes(act)) return;
  ev.preventDefault();
  const fd = new FormData(form);
  try {
    if (act === 'cfg-add-chapter') {
      await api('/teacher/chapters', { method: 'POST', body: { title: fd.get('title') } });
      toast('اتضاف الفصل');
      return cfgLoadVideos();
    }
    if (act === 'cfg-add-video') {
      await api('/teacher/chapters/' + form.dataset.chapter + '/videos', { method: 'POST', body: {
        url: fd.get('url'), title: fd.get('title'), description: fd.get('description'),
        access: fd.get('access'), planId: fd.get('planId') || null,
      } });
      toast('اتضاف الفيديو');
      return cfgLoadVideos();
    }
    if (act === 'cfg-grant-sub') {
      await api('/teacher/students/' + form.dataset.id + '/subscription', { method: 'POST', body: {
        planId: fd.get('planId'), days: Number(fd.get('days')) || 30,
      } });
      cfgCloseModal();
      toast('اتفعّل الاشتراك');
      S.teacher.data = null;
      return renderTeacher();
    }
    if (act === 'cfg-add-plan') {
      await api('/teacher/plans', { method: 'POST', body: {
        name: fd.get('name'), price: fd.get('price'), days: Number(fd.get('days')) || 30,
      } });
      toast('اتضافت الخطة');
      S.teacher.data = null;
      return renderTeacher();
    }
    if (act === 'cfg-payment') {
      await api('/teacher/settings', { method: 'PATCH', body: { payment: { note: fd.get('note'), link: fd.get('link') } } });
      toast('اتحفظت طريقة الدفع');
      S.teacher.data = null;
      return renderTeacher();
    }
  } catch (e) { return toast(e.message, true); }
});
