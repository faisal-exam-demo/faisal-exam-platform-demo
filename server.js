'use strict';
/**
 * منصة الفيصل في الفيزياء — سيرفر الامتحانات (نسخة متعددة المدرسين)
 * سيرفر Node بدون أي مكتبات خارجية + قاعدة بيانات ملف JSON
 * التشغيل:  node server.js   ثم افتح http://localhost:3000
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ai = require('./ai.js');

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DB_PATH = path.join(ROOT, 'data', 'db.json');
const UPLOAD_DIR = path.join(ROOT, 'data', 'uploads');
const SESSION_MS = 30 * 24 * 3600 * 1000;
const MAX_PAGES_PER_IMPORT = 10;
const MAX_IMAGE_BYTES = 9 * 1024 * 1024;
const IMAGE_EXT = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };

const GRADE_LABELS = { '1': 'أولى ثانوي', '2': 'تانية ثانوي', '3': 'تالتة ثانوي' };
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

if (!fs.existsSync(DB_PATH)) {
  // على الاستضافة الملفات بترجع لأصلها مع كل إعادة تشغيل — فبنبني بيانات البداية تلقائيًا
  console.log('مفيش قاعدة بيانات، هبني بيانات البداية (seed)...');
  require('./seed.js');
}
let db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
db.imports = db.imports || [];
const save = () => fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));

// سر الجلسات: أي تغيير فيه بيبطّل كل الجلسات القديمة فورًا مع أول إعادة تشغيل
const SESSION_SECRET = String(process.env.SESSION_SECRET || '').trim();
if (SESSION_SECRET) {
  const sessionTag = crypto.createHash('sha256').update('sessions|' + SESSION_SECRET).digest('hex').slice(0, 16);
  if (db.sessionTag !== sessionTag) {
    const old = (db.sessions || []).length;
    db.sessions = [];
    db.sessionTag = sessionTag;
    save();
    console.log('SESSION_SECRET اتغير — اتبطلت ' + old + ' جلسة قديمة');
  }
}

const nowISO = () => new Date().toISOString();
const uid = (p) => p + '-' + crypto.randomBytes(5).toString('hex');
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 64).toString('hex');
const normPhone = (v) => {
  let d = String(v || '').replace(/\D/g, '');
  if (d.startsWith('0020')) d = d.slice(4);
  else if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2);
  return d;
};
const gradeLabel = (g) => GRADE_LABELS[g] || '';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (message, status = 400) => { throw new HttpError(status, message); };

// ---------------- إعدادات المدرس الافتراضية ----------------
function defaultSettings(name) {
  const n = name || 'مستر يوسف فيصل';
  return {
    platformName: 'منصة الفيصل في الفيزياء',
    brandSub: n,
    tagline: 'امتحانات الفيزياء أونلاين — تصحيح فوري وشهادة بعد كل امتحان',
    heroText: 'امتحن فيزياء أونلاين، شوف درجتك فورًا، وخد شهادتك.',
    logo: null,
    headerImage: null,
    about: { enabled: true, title: 'عن المدرس', text: '', image: null, items: [] },
    testimonials: { enabled: true, title: 'تجارب الطلاب', items: [] },
    tips: { enabled: true, title: 'نصايح', items: [] },
    honorBoard: { enabled: true, showToStudents: true },
    certificate: {
      title: 'شهادة تقدير',
      kicker: 'منصة الفيصل في الفيزياء',
      body: 'لاجتيازه بنجاح امتحان',
      signature: n,
      signatureRole: 'مدرس الفيزياء',
      background: null,
    },
  };
}

// ---------------- الترقية لنسخة المدرسين المتعددين ----------------
const DEFAULT_SLUG = 'faisal';
function migrate() {
  if (Array.isArray(db.teachers) && db.teachers.length) return;
  const t = db.teacher || {};
  const owner = {
    id: 'tch-owner',
    slug: DEFAULT_SLUG,
    name: t.name || 'مستر يوسف فيصل',
    phone: t.phone || '01148513882',
    salt: t.salt,
    passwordHash: t.passwordHash,
    isOwner: true,
    active: true,
    createdAt: nowISO(),
    settings: defaultSettings(t.name),
  };
  db.teachers = [owner];
  ['students', 'questions', 'exams', 'attempts', 'notifications', 'imports'].forEach((k) => {
    (db[k] || []).forEach((x) => { if (!x.teacherId) x.teacherId = owner.id; });
  });
  delete db.teacher;
}
migrate();
db.teachers.forEach((t) => { t.settings = Object.assign(defaultSettings(t.name), t.settings || {}); });
save();

// ---------------- الجلسات ----------------
function parseCookies(header) {
  const out = {};
  String(header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
function createSession(role, id, teacherId) {
  const token = crypto.randomBytes(24).toString('hex');
  db.sessions = (db.sessions || []).filter((s) => s.expiresAt > Date.now());
  db.sessions.push({ token, role, id, teacherId, expiresAt: Date.now() + SESSION_MS });
  save();
  return token;
}
function readSession(cookies, authHeader) {
  let token = cookies.sid;
  if (!token && authHeader && authHeader.startsWith('Bearer ')) token = authHeader.slice(7);
  if (!token) return null;
  const s = (db.sessions || []).find((x) => x.token === token && x.expiresAt > Date.now());
  if (!s) return null;
  if (s.role === 'student') {
    const student = db.students.find((x) => x.id === s.id);
    if (!student) return null;
    const teacher = db.teachers.find((t) => t.id === student.teacherId);
    if (!teacher || teacher.active === false) return null;
    return { role: 'student', token, student, teacher };
  }
  const teacher = db.teachers.find((t) => t.id === s.teacherId);
  if (!teacher || teacher.active === false) return null;
  return { role: 'teacher', token, teacher };
}
function needStudent(ctx) {
  if (!ctx.session || ctx.session.role !== 'student') fail('لازم تدخل بحساب الطالب الأول', 401);
  return ctx.session.student;
}
function needTeacher(ctx) {
  if (!ctx.session || ctx.session.role !== 'teacher') fail('لازم تدخل بحساب المدرس الأول', 401);
  return ctx.session.teacher;
}
function needOwner(ctx) {
  const t = needTeacher(ctx);
  if (!t.isOwner) fail('الصفحة دي للمالك بس', 403);
  return t;
}

// ---------------- المدرس (tenant) ----------------
const slugOf = (v) => String(v || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
function teacherBySlug(slug) {
  const s = slugOf(slug);
  if (!s) return db.teachers.find((t) => t.isOwner) || db.teachers[0] || null;
  return db.teachers.find((t) => t.slug === s) || null;
}
function tenantFrom(ctx) {
  const raw = ctx.headers['x-tenant'] || (ctx.body && ctx.body.tenant) || ctx.query.t || '';
  return teacherBySlug(raw);
}
function tenantOrFail(ctx) {
  const t = tenantFrom(ctx);
  if (!t || t.active === false) fail('المنصة دي مش موجودة', 404);
  return t;
}

// ---------------- أدوات بيانات ----------------
const studentPublic = (s) => ({ id: s.id, name: s.name, phone: s.phone, grade: s.grade, gradeLabel: gradeLabel(s.grade) });
const examQuestions = (exam) => exam.questionIds.map((id) => db.questions.find((q) => q.id === id)).filter(Boolean);
const myStudents = (t) => db.students.filter((s) => s.teacherId === t.id);
const myQuestions = (t) => db.questions.filter((q) => q.teacherId === t.id);
const myExams = (t) => db.exams.filter((e) => e.teacherId === t.id);
const myAttempts = (t) => db.attempts.filter((a) => a.teacherId === t.id);
const myNotifications = (t) => db.notifications.filter((n) => n.teacherId === t.id);

// ---------- صور (رفع / قص) ----------
const DATA_URL_RE = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=\s]+)$/;
function decodeImage(data, fallbackMime) {
  const raw = String(data || '');
  let mime = String(fallbackMime || '').toLowerCase();
  let b64 = raw;
  const m = DATA_URL_RE.exec(raw.trim());
  if (m) { mime = m[1].toLowerCase(); b64 = m[2]; }
  if (!IMAGE_EXT[mime]) return null;
  const buf = Buffer.from(b64.replace(/\s+/g, ''), 'base64');
  if (!buf.length) return null;
  if (buf.length > MAX_IMAGE_BYTES) fail('حجم الصورة كبير (الحد 9 ميجا) — جرّب صورة أصغر');
  return { mime, buf };
}
function writeImage(prefix, img) {
  const file = uid(prefix) + IMAGE_EXT[img.mime];
  fs.writeFileSync(path.join(UPLOAD_DIR, file), img.buf);
  return file;
}
const imageUrl = (image) => (image && image.file ? '/uploads/' + image.file : null);

function questionPublic(q) {
  return {
    id: q.id, grade: q.grade, gradeLabel: gradeLabel(q.grade), lesson: q.lesson,
    text: q.text, choices: q.choices, correct: q.correct, explanation: q.explanation || '',
    imageUrl: imageUrl(q.image),
  };
}

function publicSite(t) {
  const s = t.settings;
  const shown = (arr) => (arr || []).filter((x) => x.hidden !== true);
  const about = s.about || {};
  return {
    slug: t.slug,
    platformName: s.platformName,
    brandSub: s.brandSub,
    tagline: s.tagline,
    heroText: s.heroText,
    logoUrl: imageUrl(s.logo),
    headerUrl: imageUrl(s.headerImage),
    about: {
      enabled: !!about.enabled && (!!about.text || !!about.image || (about.items || []).length > 0),
      title: about.title || 'عن المدرس',
      text: about.text || '',
      imageUrl: imageUrl(about.image),
      items: about.items || [],
    },
    testimonials: {
      enabled: !!(s.testimonials && s.testimonials.enabled) && shown(s.testimonials.items).length > 0,
      title: (s.testimonials && s.testimonials.title) || 'تجارب الطلاب',
      items: shown(s.testimonials && s.testimonials.items).map((x) => ({
        id: x.id, name: x.name, grade: x.grade, text: x.text, result: x.result || '', imageUrl: imageUrl(x.image),
      })),
    },
    tips: {
      enabled: !!(s.tips && s.tips.enabled) && shown(s.tips.items).length > 0,
      title: (s.tips && s.tips.title) || 'نصايح',
      items: shown(s.tips && s.tips.items).map((x) => ({ id: x.id, title: x.title, text: x.text })),
    },
    honorBoard: { enabled: !!(s.honorBoard && s.honorBoard.enabled), showToStudents: !!(s.honorBoard && s.honorBoard.showToStudents) },
    certificate: { title: (s.certificate && s.certificate.title) || 'شهادة تقدير' },
    grades: GRADE_LABELS,
  };
}

function examCard(exam, student) {
  const mine = db.attempts.filter((a) => a.examId === exam.id && a.studentId === student.id);
  const done = mine.filter((a) => a.submittedAt);
  const best = done.slice().sort((a, b) => b.percent - a.percent)[0] || null;
  return {
    id: exam.id, title: exam.title, grade: exam.grade, gradeLabel: gradeLabel(exam.grade),
    durationMin: exam.durationMin, passPercent: exam.passPercent,
    questionsCount: exam.questionIds.length, publishedAt: exam.publishedAt,
    attemptsCount: done.length, inProgress: mine.some((a) => !a.submittedAt),
    best: best && {
      attemptId: best.id, score: best.score, total: best.total, percent: best.percent,
      passed: best.percent >= exam.passPercent, submittedAt: best.submittedAt,
    },
  };
}

function attemptResult(attempt, viewer) {
  const exam = db.exams.find((e) => e.id === attempt.examId);
  const student = db.students.find((s) => s.id === attempt.studentId);
  if (!exam || !student) fail('المحاولة دي مش موجودة', 404);
  const teacher = db.teachers.find((t) => t.id === attempt.teacherId) || { settings: defaultSettings() };
  const review = examQuestions(exam).map((q) => {
    const chosen = attempt.answers ? attempt.answers[q.id] : undefined;
    const chosenIdx = Number.isInteger(chosen) ? chosen : -1;
    return {
      id: q.id, lesson: q.lesson, text: q.text, choices: q.choices,
      correct: q.correct, chosen: chosenIdx, isCorrect: chosenIdx === q.correct,
      explanation: q.explanation || '', imageUrl: imageUrl(q.image),
    };
  });
  return {
    attemptId: attempt.id,
    exam: {
      id: exam.id, title: exam.title, grade: exam.grade, gradeLabel: gradeLabel(exam.grade),
      passPercent: exam.passPercent, durationMin: exam.durationMin, questionsCount: exam.questionIds.length,
    },
    student: { name: student.name, grade: student.grade, gradeLabel: gradeLabel(student.grade) },
    score: attempt.score, total: attempt.total, percent: attempt.percent,
    passed: attempt.percent >= exam.passPercent,
    submittedAt: attempt.submittedAt, durationSec: attempt.durationSec,
    viewer: viewer || 'student',
    certificate: teacher.settings.certificate,
    certificateBg: imageUrl(teacher.settings.certificate.background),
    platformName: teacher.settings.platformName,
    logoUrl: imageUrl(teacher.settings.logo),
    review,
  };
}

// ---------------- حدود استخدام الذكاء الاصطناعي ----------------
const AI_LIMIT_PER_HOUR = Math.max(1, Number(process.env.AI_LIMIT_PER_HOUR) || 20);
const AI_DAILY_LIMIT = Math.max(1, Number(process.env.AI_DAILY_LIMIT) || 200);
const AI_OWNER_ONLY = process.env.AI_OWNER_ONLY === '1';
const AI_IP_LIMIT = Math.max(1, Number(process.env.AI_IP_LIMIT) || 6);
const AI_GLOBAL_LIMIT = Math.max(1, Number(process.env.AI_GLOBAL_LIMIT) || 60);
const aiUsage = new Map();
const aiIpUsage = new Map();
let aiGlobal = [];
let aiDaily = { day: '', count: 0 };

function aiQuota(teacher) {
  const hourAgo = Date.now() - 3600e3;
  const used = (aiUsage.get(teacher.id) || []).filter((t) => t > hourAgo).length;
  const day = new Date().toISOString().slice(0, 10);
  const dailyUsed = aiDaily.day === day ? aiDaily.count : 0;
  return {
    perHour: AI_LIMIT_PER_HOUR, usedThisHour: used, dailyLimit: AI_DAILY_LIMIT, usedToday: dailyUsed,
    ownerOnly: AI_OWNER_ONLY, perIp: AI_IP_LIMIT, globalPerHour: AI_GLOBAL_LIMIT,
  };
}

/** بيستهلك صفحة واحدة من الحصة، وبيرمي 429 برسالة واضحة لو الحد اتخطى */
function aiCharge(teacher, ip) {
  if (AI_OWNER_ONLY && !teacher.isOwner) {
    fail('قراءة الأسئلة بالذكاء الاصطناعي متاحة للمالك بس دلوقتي.', 403);
  }
  const now = Date.now();
  const hourAgo = now - 3600e3;
  const list = (aiUsage.get(teacher.id) || []).filter((t) => t > hourAgo);
  const day = new Date().toISOString().slice(0, 10);
  if (aiDaily.day !== day) aiDaily = { day, count: 0 };
  aiGlobal = aiGlobal.filter((t) => t > hourAgo);
  const ipKey = String(ip || 'unknown');
  const ipList = (aiIpUsage.get(ipKey) || []).filter((t) => t > hourAgo);
  if (ipList.length >= AI_IP_LIMIT) {
    fail('وصلت لحد قراءة الأسئلة بالذكاء الاصطناعي من الشبكة دي (' + AI_IP_LIMIT + ' صفحة في الساعة). استنى شوية أو كمّل الأسئلة يدوي.', 429);
  }
  if (aiGlobal.length >= AI_GLOBAL_LIMIT) {
    fail('خدمة الذكاء الاصطناعي مشغولة دلوقتي (وصلنا للحد العام). جرّب بعد شوية أو ضيف الأسئلة يدوي.', 429);
  }
  if (list.length >= AI_LIMIT_PER_HOUR) {
    fail('وصلت لحد استخدام قراءة الأسئلة بالذكاء الاصطناعي (' + AI_LIMIT_PER_HOUR + ' صفحة في الساعة). استنى شوية أو كمّل الأسئلة يدوي.', 429);
  }
  if (aiDaily.count >= AI_DAILY_LIMIT) {
    fail('خدمة الذكاء الاصطناعي وصلت لحدها اليومي. جرّب بكرة أو ضيف الأسئلة يدوي.', 429);
  }
  list.push(now);
  aiUsage.set(teacher.id, list);
  ipList.push(now);
  aiIpUsage.set(ipKey, ipList);
  aiGlobal.push(now);
  aiDaily.count += 1;
}

// ---------------- المعالجات ----------------
const handlers = {
  // ---------- عام ----------
  'GET /api/public/site': (ctx) => {
    const t = tenantOrFail(ctx);
    return { site: publicSite(t), aiMock: ai.isMock() };
  },

  'POST /api/register': (ctx) => {
    const t = tenantOrFail(ctx);
    const { name, phone, password, grade } = ctx.body || {};
    if (!name || String(name).trim().length < 3) fail('اكتب الاسم بالكامل (3 حروف على الأقل)');
    const p = normPhone(phone);
    if (!/^01[0125]\d{8}$/.test(p)) fail('رقم الموبايل لازم 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    if (!password || String(password).length < 6) fail('كلمة السر لازم 6 حروف أو أرقام على الأقل');
    if (!GRADE_LABELS[grade]) fail('اختر الصف');
    if (db.students.some((s) => s.teacherId === t.id && s.phone === p)) fail('الرقم ده متسجل قبل كده، جرّب تدخل بيه');
    const salt = crypto.randomBytes(16).toString('hex');
    const student = {
      id: uid('st'), teacherId: t.id, name: String(name).trim(), phone: p, grade,
      salt, passwordHash: hashPw(String(password), salt), createdAt: nowISO(), lastSeenAt: null,
    };
    db.students.push(student);
    const token = createSession('student', student.id, t.id);
    return { token, role: 'student', student: studentPublic(student), site: publicSite(t) };
  },

  'POST /api/login': (ctx) => {
    const t = tenantOrFail(ctx);
    const { phone, password, role } = ctx.body || {};
    const p = normPhone(phone);
    if (!p || !password) fail('اكتب رقم الموبايل وكلمة السر');
    if (role === 'teacher') {
      const teacher = db.teachers.find((x) => x.id === t.id);
      if (!teacher || teacher.phone !== p || hashPw(String(password), teacher.salt) !== teacher.passwordHash) {
        fail('رقم الموبايل أو كلمة السر غلط', 401);
      }
      const token = createSession('teacher', teacher.id, teacher.id);
      return { token, role: 'teacher', teacher: teacherPublic(teacher), site: publicSite(teacher) };
    }
    const student = db.students.find((s) => s.teacherId === t.id && s.phone === p);
    if (!student || hashPw(String(password), student.salt) !== student.passwordHash) fail('رقم الموبايل أو كلمة السر غلط', 401);
    const token = createSession('student', student.id, t.id);
    return { token, role: 'student', student: studentPublic(student), site: publicSite(t) };
  },

  'POST /api/logout': (ctx) => {
    if (ctx.session) {
      db.sessions = (db.sessions || []).filter((s) => s.token !== ctx.session.token);
      save();
    }
    return { ok: true };
  },

  'GET /api/me': (ctx) => {
    if (!ctx.session) return { role: null };
    const site = publicSite(ctx.session.teacher);
    if (ctx.session.role === 'teacher') return { role: 'teacher', teacher: teacherPublic(ctx.session.teacher), site };
    return { role: 'student', student: studentPublic(ctx.session.student), site };
  },

  // ---------- الطالب ----------
  'GET /api/student/exams': (ctx) => {
    const st = needStudent(ctx);
    const exams = db.exams
      .filter((e) => e.teacherId === st.teacherId && e.grade === st.grade && e.publishedAt)
      .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
    return { exams: exams.map((e) => examCard(e, st)) };
  },

  'GET /api/student/notifications': (ctx) => {
    const st = needStudent(ctx);
    const items = myNotifications({ id: st.teacherId })
      .filter((n) => n.grade === st.grade)
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .slice(0, 8)
      .map((n) => ({ ...n, unread: !st.lastSeenAt || String(n.createdAt) > String(st.lastSeenAt) }));
    return { notifications: items, unreadCount: items.filter((n) => n.unread).length };
  },

  'POST /api/student/notifications/seen': (ctx) => {
    const st = needStudent(ctx);
    st.lastSeenAt = nowISO();
    save();
    return { ok: true };
  },

  'POST /api/exams/:id/start': (ctx) => {
    const st = needStudent(ctx);
    const exam = db.exams.find((e) => e.id === ctx.params.id && e.teacherId === st.teacherId && e.publishedAt);
    if (!exam) fail('الامتحان مش موجود', 404);
    if (exam.grade !== st.grade) fail('الامتحان ده مش لصفك', 403);
    let attempt = db.attempts.find((a) => a.examId === exam.id && a.studentId === st.id && !a.submittedAt);
    if (!attempt) {
      attempt = {
        id: uid('att'), teacherId: st.teacherId, examId: exam.id, studentId: st.id, answers: {},
        startedAt: nowISO(),
        deadlineAt: new Date(Date.now() + exam.durationMin * 60000).toISOString(),
        submittedAt: null, score: null, total: null, percent: null, durationSec: null,
      };
      db.attempts.push(attempt);
      save();
    }
    return {
      attemptId: attempt.id,
      deadlineAt: attempt.deadlineAt,
      exam: {
        id: exam.id, title: exam.title, gradeLabel: gradeLabel(exam.grade),
        durationMin: exam.durationMin, passPercent: exam.passPercent,
        questions: examQuestions(exam).map((q) => ({
          id: q.id, text: q.text, choices: q.choices, lesson: q.lesson, imageUrl: imageUrl(q.image),
        })),
      },
    };
  },

  'POST /api/attempts/:id/submit': (ctx) => {
    const st = needStudent(ctx);
    const attempt = db.attempts.find((a) => a.id === ctx.params.id && a.teacherId === st.teacherId);
    if (!attempt || attempt.studentId !== st.id) fail('المحاولة مش موجودة', 404);
    if (attempt.submittedAt) fail('الامتحان ده اتسلم قبل كده');
    const exam = db.exams.find((e) => e.id === attempt.examId);
    if (!exam) fail('الامتحان مش موجود', 404);
    const answers = (ctx.body && ctx.body.answers) || {};
    let score = 0;
    examQuestions(exam).forEach((q) => {
      const chosen = answers[q.id];
      if (Number.isInteger(chosen) && chosen === q.correct) score += 1;
    });
    const total = exam.questionIds.length;
    attempt.answers = answers;
    attempt.score = score;
    attempt.total = total;
    attempt.percent = Math.round((score / total) * 100);
    attempt.submittedAt = nowISO();
    attempt.durationSec = Math.max(1, Math.round((Date.parse(attempt.submittedAt) - Date.parse(attempt.startedAt)) / 1000));
    save();
    return { attemptId: attempt.id, score, total, percent: attempt.percent, passed: attempt.percent >= exam.passPercent };
  },

  'GET /api/attempts/:id': (ctx) => {
    const attempt = db.attempts.find((a) => a.id === ctx.params.id);
    if (!attempt || !attempt.submittedAt) fail('النتيجة مش موجودة', 404);
    if (ctx.session && ctx.session.role === 'teacher') {
      if (attempt.teacherId !== ctx.session.teacher.id) fail('النتيجة دي مش بتاعتك', 403);
      return attemptResult(attempt, 'teacher');
    }
    const st = needStudent(ctx);
    if (attempt.studentId !== st.id) fail('النتيجة دي مش بتاعتك', 403);
    return attemptResult(attempt, 'student');
  },

  'GET /api/leaderboard/:examId': (ctx) => {
    const exam = db.exams.find((e) => e.id === ctx.params.examId && e.publishedAt);
    if (!exam) fail('الامتحان مش موجود', 404);
    const teacher = db.teachers.find((t) => t.id === exam.teacherId);
    const isTeacherOfExam = ctx.session && ctx.session.role === 'teacher' && ctx.session.teacher.id === exam.teacherId;
    if (!isTeacherOfExam && !(teacher.settings.honorBoard && teacher.settings.honorBoard.enabled && teacher.settings.honorBoard.showToStudents)) {
      fail('لوحة الشرف متقفلة دلوقتي', 403);
    }
    const bestByStudent = new Map();
    db.attempts
      .filter((a) => a.examId === exam.id && a.submittedAt)
      .forEach((a) => {
        const prev = bestByStudent.get(a.studentId);
        if (!prev || a.percent > prev.percent || (a.percent === prev.percent && a.durationSec < prev.durationSec)) {
          bestByStudent.set(a.studentId, a);
        }
      });
    const rows = [...bestByStudent.values()]
      .sort((a, b) => b.percent - a.percent || a.durationSec - b.durationSec)
      .slice(0, 10)
      .map((a, i) => {
        const s = db.students.find((x) => x.id === a.studentId) || { name: 'طالب' };
        return {
          rank: i + 1, name: s.name, score: a.score, total: a.total, percent: a.percent,
          durationSec: a.durationSec, submittedAt: a.submittedAt,
        };
      });
    return {
      exam: { id: exam.id, title: exam.title, gradeLabel: gradeLabel(exam.grade), passPercent: exam.passPercent },
      rows, updatedAt: nowISO(),
    };
  },

  'GET /api/student/leaderboard-exams': (ctx) => {
    const st = needStudent(ctx);
    return {
      exams: db.exams.filter((e) => e.teacherId === st.teacherId && e.grade === st.grade && e.publishedAt)
        .map((e) => ({ id: e.id, title: e.title })),
    };
  },
};

const teacherPublic = (t) => ({
  id: t.id, slug: t.slug, name: t.name, phone: t.phone,
  isOwner: !!t.isOwner, active: t.active !== false,
  platformName: t.settings.platformName,
});

function cleanStr(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max || 400);
}
function mergeSettings(target, patch) {
  const out = Object.assign({}, target);
  ['platformName', 'brandSub', 'tagline', 'heroText'].forEach((k) => {
    if (typeof patch[k] === 'string') out[k] = cleanStr(patch[k], 160);
  });
  if (patch.logo !== undefined) out.logo = patch.logo;
  if (patch.headerImage !== undefined) out.headerImage = patch.headerImage;
  ['about', 'testimonials', 'tips', 'honorBoard', 'certificate'].forEach((k) => {
    if (patch[k] && typeof patch[k] === 'object') out[k] = Object.assign({}, out[k], patch[k]);
  });
  return out;
}

Object.assign(handlers, {
  // ---------- المدرس ----------
  'GET /api/teacher/summary': (ctx) => {
    const t = needTeacher(ctx);
    const students = myStudents(t);
    const attempts = myAttempts(t).filter((a) => a.submittedAt);
    const exams = myExams(t);
    const questions = myQuestions(t);
    return {
      teacher: teacherPublic(t),
      settings: t.settings,
      counts: { students: students.length, questions: questions.length, exams: exams.length, attempts: attempts.length },
      students: students.map((s) => {
        const mine = attempts.filter((a) => a.studentId === s.id)
          .sort((a, b) => String(b.submittedAt).localeCompare(String(a.submittedAt)));
        return {
          ...studentPublic(s),
          subscription: s.subscription || null,
          attemptsCount: mine.length,
          lastAt: mine[0] ? mine[0].submittedAt : null,
          attempts: mine.map((a) => {
            const exam = db.exams.find((e) => e.id === a.examId) || {};
            return {
              attemptId: a.id, examId: a.examId, examTitle: exam.title || '—',
              score: a.score, total: a.total, percent: a.percent,
              passed: a.percent >= (exam.passPercent || 90), submittedAt: a.submittedAt, durationSec: a.durationSec,
            };
          }),
        };
      }),
      exams: exams.map((e) => {
        const list = attempts.filter((a) => a.examId === e.id);
        return {
          id: e.id, title: e.title, grade: e.grade, gradeLabel: gradeLabel(e.grade),
          questionsCount: e.questionIds.length, durationMin: e.durationMin, passPercent: e.passPercent,
          published: !!e.publishedAt, publishedAt: e.publishedAt || null, questionIds: e.questionIds,
          attemptsCount: list.length,
          avgPercent: list.length ? Math.round(list.reduce((s, a) => s + a.percent, 0) / list.length) : null,
        };
      }),
      questions: questions.map(questionPublic),
      plans: t.plans,
      lessons: [...new Set(questions.map((q) => q.lesson))],
    };
  },

  'POST /api/teacher/questions': (ctx) => {
    const t = needTeacher(ctx);
    const b = ctx.body || {};
    if (!GRADE_LABELS[b.grade]) fail('اختر الصف');
    if (!b.lesson || !String(b.lesson).trim()) fail('اكتب اسم الدرس');
    if (!b.text || String(b.text).trim().length < 5) fail('اكتب نص السؤال');
    const choices = Array.isArray(b.choices) ? b.choices.map((c) => String(c || '').trim()) : [];
    if (choices.length !== 4 || choices.some((c) => !c)) fail('لازم 4 اختيارات مكتوبة');
    if (!Number.isInteger(b.correct) || b.correct < 0 || b.correct > 3) fail('حدد الإجابة الصحيحة');
    let image = null;
    if (b.image) {
      const img = decodeImage(b.image, 'image/jpeg');
      if (!img) fail('صورة السؤال مش مقروءة');
      image = { file: writeImage('q', img), width: Number(b.imageWidth) || null, height: Number(b.imageHeight) || null };
    }
    const q = {
      id: uid('q'), teacherId: t.id, grade: b.grade, lesson: String(b.lesson).trim(), text: String(b.text).trim(),
      choices, correct: b.correct, explanation: String(b.explanation || '').trim(), createdAt: nowISO(), image,
    };
    db.questions.push(q);
    save();
    return { question: questionPublic(q) };
  },

  'PATCH /api/teacher/questions/:id': (ctx) => {
    const t = needTeacher(ctx);
    const q = myQuestions(t).find((x) => x.id === ctx.params.id);
    if (!q) fail('السؤال مش موجود', 404);
    const b = ctx.body || {};
    if (b.grade !== undefined) {
      if (!GRADE_LABELS[b.grade]) fail('الصف غلط');
      q.grade = b.grade;
    }
    if (b.lesson !== undefined) {
      if (!String(b.lesson).trim()) fail('اكتب اسم الدرس');
      q.lesson = String(b.lesson).trim();
    }
    if (b.text !== undefined) {
      if (String(b.text).trim().length < 5) fail('نص السؤال قصير');
      q.text = String(b.text).trim();
    }
    if (b.choices !== undefined) {
      const choices = Array.isArray(b.choices) ? b.choices.map((c) => String(c || '').trim()) : [];
      if (choices.length !== 4 || choices.some((c) => !c)) fail('لازم 4 اختيارات مكتوبة');
      q.choices = choices;
    }
    if (b.correct !== undefined) {
      if (!Number.isInteger(b.correct) || b.correct < 0 || b.correct > 3) fail('حدد الإجابة الصحيحة');
      q.correct = b.correct;
    }
    if (b.explanation !== undefined) q.explanation = String(b.explanation || '').trim();
    save();
    return { question: questionPublic(q) };
  },

  'DELETE /api/teacher/questions/:id': (ctx) => {
    const t = needTeacher(ctx);
    const used = myExams(t).some((e) => e.questionIds.includes(ctx.params.id));
    if (used) fail('السؤال ده مستخدم في امتحان، مش هينفع يتمسح');
    const before = db.questions.length;
    db.questions = db.questions.filter((q) => !(q.id === ctx.params.id && q.teacherId === t.id));
    if (db.questions.length === before) fail('السؤال مش موجود', 404);
    save();
    return { ok: true };
  },

  'POST /api/teacher/exams': (ctx) => {
    const t = needTeacher(ctx);
    const b = ctx.body || {};
    if (!b.title || String(b.title).trim().length < 3) fail('اكتب اسم الامتحان');
    if (!GRADE_LABELS[b.grade]) fail('اختر الصف');
    const ids = Array.isArray(b.questionIds)
      ? b.questionIds.filter((id) => myQuestions(t).some((q) => q.id === id)) : [];
    if (!ids.length) fail('اختار سؤال واحد على الأقل من البنك');
    const durationMin = Math.min(180, Math.max(1, Number(b.durationMin) || 15));
    const passPercent = Math.min(100, Math.max(1, Number(b.passPercent) || 90));
    const exam = {
      id: uid('ex'), teacherId: t.id, title: String(b.title).trim(), grade: b.grade, questionIds: ids,
      durationMin, passPercent, createdAt: nowISO(), publishedAt: null,
    };
    if (b.publish) {
      exam.publishedAt = nowISO();
      db.notifications.push({
        id: uid('ntf'), teacherId: t.id, grade: exam.grade, examId: exam.id,
        title: 'امتحان جديد نزل لصفك',
        body: exam.title + ' — ' + ids.length + ' أسئلة، مدته ' + durationMin + ' دقيقة. ابدأ دلوقتي.',
        createdAt: nowISO(),
      });
    }
    db.exams.push(exam);
    save();
    return { exam: { ...exam, gradeLabel: gradeLabel(exam.grade), questionsCount: ids.length } };
  },

  'PATCH /api/teacher/exams/:id': (ctx) => {
    const t = needTeacher(ctx);
    const exam = myExams(t).find((e) => e.id === ctx.params.id);
    if (!exam) fail('الامتحان مش موجود', 404);
    const b = ctx.body || {};
    if (b.title !== undefined) {
      if (String(b.title).trim().length < 3) fail('اكتب اسم الامتحان');
      exam.title = String(b.title).trim();
    }
    if (b.grade !== undefined) {
      if (!GRADE_LABELS[b.grade]) fail('الصف غلط');
      exam.grade = b.grade;
    }
    if (b.questionIds !== undefined) {
      const ids = Array.isArray(b.questionIds)
        ? b.questionIds.filter((id) => myQuestions(t).some((q) => q.id === id)) : [];
      if (!ids.length) fail('اختار سؤال واحد على الأقل');
      exam.questionIds = ids;
    }
    if (b.durationMin !== undefined) exam.durationMin = Math.min(180, Math.max(1, Number(b.durationMin) || 15));
    if (b.passPercent !== undefined) exam.passPercent = Math.min(100, Math.max(1, Number(b.passPercent) || 90));
    save();
    return { exam: { ...exam, gradeLabel: gradeLabel(exam.grade), questionsCount: exam.questionIds.length } };
  },

  'POST /api/teacher/exams/:id/publish': (ctx) => {
    const t = needTeacher(ctx);
    const exam = myExams(t).find((e) => e.id === ctx.params.id);
    if (!exam) fail('الامتحان مش موجود', 404);
    if (exam.publishedAt) return { exam: { ...exam, alreadyPublished: true } };
    exam.publishedAt = nowISO();
    db.notifications.push({
      id: uid('ntf'), teacherId: t.id, grade: exam.grade, examId: exam.id,
      title: 'امتحان جديد نزل لصفك',
      body: exam.title + ' — ' + exam.questionIds.length + ' أسئلة، مدته ' + exam.durationMin + ' دقيقة. ابدأ دلوقتي.',
      createdAt: nowISO(),
    });
    save();
    return { exam: { ...exam, gradeLabel: gradeLabel(exam.grade) } };
  },

  'DELETE /api/teacher/exams/:id': (ctx) => {
    const t = needTeacher(ctx);
    if (db.attempts.some((a) => a.examId === ctx.params.id)) fail('فيه طلبة امتحنوه، مش هينفع يتمسح');
    const before = db.exams.length;
    db.exams = db.exams.filter((e) => !(e.id === ctx.params.id && e.teacherId === t.id));
    if (db.exams.length === before) fail('الامتحان مش موجود', 404);
    save();
    return { ok: true };
  },

  // ---------- الطلبة ----------
  'POST /api/teacher/students': (ctx) => {
    const t = needTeacher(ctx);
    const b = ctx.body || {};
    if (!b.name || String(b.name).trim().length < 3) fail('اكتب اسم الطالب');
    const p = normPhone(b.phone);
    if (!/^01[0125]\d{8}$/.test(p)) fail('رقم الموبايل لازم 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    if (!GRADE_LABELS[b.grade]) fail('اختر الصف');
    const password = String(b.password || '').trim();
    if (password.length < 6) fail('كلمة السر لازم 6 حروف أو أرقام على الأقل');
    if (db.students.some((s) => s.teacherId === t.id && s.phone === p)) fail('فيه طالب بنفس الرقم عندك');
    const salt = crypto.randomBytes(16).toString('hex');
    const student = {
      id: uid('st'), teacherId: t.id, name: String(b.name).trim(), phone: p, grade: b.grade,
      salt, passwordHash: hashPw(password, salt), createdAt: nowISO(), lastSeenAt: null,
    };
    db.students.push(student);
    save();
    return { student: studentPublic(student) };
  },

  'PATCH /api/teacher/students/:id': (ctx) => {
    const t = needTeacher(ctx);
    const s = myStudents(t).find((x) => x.id === ctx.params.id);
    if (!s) fail('الطالب مش موجود', 404);
    const b = ctx.body || {};
    if (b.name !== undefined) {
      if (String(b.name).trim().length < 3) fail('اكتب اسم الطالب');
      s.name = String(b.name).trim();
    }
    if (b.phone !== undefined) {
      const p = normPhone(b.phone);
      if (!/^01[0125]\d{8}$/.test(p)) fail('رقم الموبايل غلط');
      if (db.students.some((x) => x.teacherId === t.id && x.phone === p && x.id !== s.id)) fail('فيه طالب تاني بنفس الرقم');
      s.phone = p;
    }
    if (b.grade !== undefined) {
      if (!GRADE_LABELS[b.grade]) fail('الصف غلط');
      s.grade = b.grade;
    }
    if (b.password !== undefined && String(b.password).trim()) {
      const password = String(b.password).trim();
      if (password.length < 6) fail('كلمة السر لازم 6 حروف أو أرقام على الأقل');
      s.salt = crypto.randomBytes(16).toString('hex');
      s.passwordHash = hashPw(password, s.salt);
    }
    save();
    return { student: studentPublic(s) };
  },

  'DELETE /api/teacher/students/:id': (ctx) => {
    const t = needTeacher(ctx);
    const s = myStudents(t).find((x) => x.id === ctx.params.id);
    if (!s) fail('الطالب مش موجود', 404);
    db.students = db.students.filter((x) => x.id !== s.id);
    db.attempts = db.attempts.filter((a) => a.studentId !== s.id);
    save();
    return { ok: true };
  },

  'POST /api/teacher/students/:id/reset': (ctx) => {
    const t = needTeacher(ctx);
    const s = myStudents(t).find((x) => x.id === ctx.params.id);
    if (!s) fail('الطالب مش موجود', 404);
    const b = ctx.body || {};
    const before = db.attempts.length;
    if (b.attemptId) db.attempts = db.attempts.filter((a) => !(a.id === b.attemptId && a.studentId === s.id));
    else db.attempts = db.attempts.filter((a) => a.studentId !== s.id);
    save();
    return { ok: true, removed: before - db.attempts.length };
  },

  // ---------- الإعدادات ----------
  'GET /api/teacher/settings': (ctx) => {
    const t = needTeacher(ctx);
    return { settings: t.settings, teacher: teacherPublic(t), site: publicSite(t) };
  },

  'PATCH /api/teacher/settings': (ctx) => {
    const t = needTeacher(ctx);
    t.settings = mergeSettings(t.settings, ctx.body || {});
    save();
    return { settings: t.settings, site: publicSite(t) };
  },

  'POST /api/teacher/media': (ctx) => {
    const t = needTeacher(ctx);
    const b = ctx.body || {};
    const target = String(b.target || '');
    const img = decodeImage(b.data, b.mime);
    if (!img) fail('الصورة مش مقروءة — جرّب PNG أو JPG');
    const file = writeImage(target || 'img', img);
    if (target === 'logo') t.settings.logo = { file };
    else if (target === 'header') t.settings.headerImage = { file };
    else if (target === 'about') t.settings.about.image = { file };
    else if (target === 'certificate') t.settings.certificate.background = { file };
    else fail('نوع الصورة غير معروف');
    save();
    return { file, url: '/uploads/' + file, settings: t.settings };
  },

  // ---------- تجارب الطلاب والنصايح ----------
  'POST /api/teacher/testimonials': (ctx) => {
    const t = needTeacher(ctx);
    const b = ctx.body || {};
    if (!cleanStr(b.name, 60)) fail('اكتب اسم الطالب');
    if (!cleanStr(b.text, 400)) fail('اكتب نص التجربة');
    let image = null;
    if (b.image) {
      const img = decodeImage(b.image, 'image/jpeg');
      if (!img) fail('الصورة مش مقروءة');
      image = { file: writeImage('ts', img) };
    }
    const item = {
      id: uid('ts'), name: cleanStr(b.name, 60), grade: cleanStr(b.grade, 40),
      text: cleanStr(b.text, 400), result: cleanStr(b.result, 60), image, hidden: false,
    };
    t.settings.testimonials.items = (t.settings.testimonials.items || []).concat([item]);
    save();
    return { item };
  },

  'PATCH /api/teacher/testimonials/:id': (ctx) => {
    const t = needTeacher(ctx);
    const item = (t.settings.testimonials.items || []).find((x) => x.id === ctx.params.id);
    if (!item) fail('التجربة مش موجودة', 404);
    const b = ctx.body || {};
    ['name', 'grade', 'text', 'result'].forEach((k) => { if (b[k] !== undefined) item[k] = cleanStr(b[k], k === 'text' ? 400 : 60); });
    if (b.hidden !== undefined) item.hidden = !!b.hidden;
    save();
    return { item };
  },

  'DELETE /api/teacher/testimonials/:id': (ctx) => {
    const t = needTeacher(ctx);
    const before = (t.settings.testimonials.items || []).length;
    t.settings.testimonials.items = (t.settings.testimonials.items || []).filter((x) => x.id !== ctx.params.id);
    if (t.settings.testimonials.items.length === before) fail('التجربة مش موجودة', 404);
    save();
    return { ok: true };
  },

  'POST /api/teacher/tips': (ctx) => {
    const t = needTeacher(ctx);
    const b = ctx.body || {};
    if (!cleanStr(b.text, 400)) fail('اكتب النصيحة');
    const item = { id: uid('tip'), title: cleanStr(b.title, 80), text: cleanStr(b.text, 400), hidden: false };
    t.settings.tips.items = (t.settings.tips.items || []).concat([item]);
    save();
    return { item };
  },

  'PATCH /api/teacher/tips/:id': (ctx) => {
    const t = needTeacher(ctx);
    const item = (t.settings.tips.items || []).find((x) => x.id === ctx.params.id);
    if (!item) fail('النصيحة مش موجودة', 404);
    const b = ctx.body || {};
    if (b.title !== undefined) item.title = cleanStr(b.title, 80);
    if (b.text !== undefined) item.text = cleanStr(b.text, 400);
    if (b.hidden !== undefined) item.hidden = !!b.hidden;
    save();
    return { item };
  },

  'DELETE /api/teacher/tips/:id': (ctx) => {
    const t = needTeacher(ctx);
    const before = (t.settings.tips.items || []).length;
    t.settings.tips.items = (t.settings.tips.items || []).filter((x) => x.id !== ctx.params.id);
    if (t.settings.tips.items.length === before) fail('النصيحة مش موجودة', 404);
    save();
    return { ok: true };
  },
});

// ---------- إضافة أسئلة من صورة/PDF ----------
const importPublic = (imp) => {
  const counts = { total: imp.questions.length, pending: 0, approved: 0, rejected: 0 };
  imp.questions.forEach((q) => { counts[q.status] = (counts[q.status] || 0) + 1; });
  return {
    id: imp.id, grade: imp.grade, gradeLabel: gradeLabel(imp.grade), lesson: imp.lesson,
    createdAt: imp.createdAt, status: imp.status, mode: imp.mode || null, error: imp.error || null,
    pages: imp.pages.map((p) => ({ id: p.id, url: '/uploads/' + p.file, width: p.width, height: p.height })),
    counts,
    questions: imp.questions.map((q) => ({
      id: q.id, pageId: q.pageId, number: q.number, text: q.text, choices: q.choices,
      correct: q.correct, explanation: q.explanation || '', confidence: q.confidence,
      box: q.box, status: q.status, questionId: q.questionId || null, source: q.source || null,
    })),
  };
};
const myImports = (t) => db.imports.filter((i) => i.teacherId === t.id);
function findImport(t, id) {
  const imp = myImports(t).find((x) => x.id === id);
  if (!imp) fail('العملية دي مش موجودة', 404);
  return imp;
}
function findDraft(imp, qid) {
  const q = imp.questions.find((x) => x.id === qid);
  if (!q) fail('السؤال ده مش موجود في العملية دي', 404);
  return q;
}

Object.assign(handlers, {
  'POST /api/teacher/imports': (ctx) => {
    const t = needTeacher(ctx);
    const b = ctx.body || {};
    if (!GRADE_LABELS[b.grade]) fail('اختر الصف');
    const lesson = String(b.lesson || '').trim();
    if (!lesson) fail('اكتب اسم الدرس');
    const pagesIn = Array.isArray(b.pages) ? b.pages : [];
    if (!pagesIn.length) fail('ارفع صفحة واحدة على الأقل');
    if (pagesIn.length > MAX_PAGES_PER_IMPORT) fail('الحد الأقصى ' + MAX_PAGES_PER_IMPORT + ' صفحات في المرة الواحدة');
    const pages = pagesIn.map((p) => {
      const img = decodeImage(p && p.data, p && p.mime);
      if (!img) fail('صورة مش مقروءة — ارفع صورة PNG أو JPG');
      return {
        id: uid('pg'), file: writeImage('pg', img), mime: img.mime,
        width: Number(p.width) || null, height: Number(p.height) || null,
      };
    });
    const imp = {
      id: uid('imp'), teacherId: t.id, grade: b.grade, lesson, pages, questions: [],
      createdAt: nowISO(), status: 'ready', mode: null, error: null,
    };
    db.imports.push(imp);
    const mine = myImports(t);
    while (mine.length > 20) {
      const old = mine.shift();
      (old.pages || []).forEach((p) => { try { fs.unlinkSync(path.join(UPLOAD_DIR, p.file)); } catch (e) {} });
      db.imports = db.imports.filter((x) => x.id !== old.id);
    }
    save();
    return { import: importPublic(imp) };
  },

  'GET /api/teacher/imports': (ctx) => {
    const t = needTeacher(ctx);
    const list = myImports(t).slice(-12).reverse().map((imp) => ({
      id: imp.id, grade: imp.grade, gradeLabel: gradeLabel(imp.grade), lesson: imp.lesson,
      createdAt: imp.createdAt, status: imp.status, mode: imp.mode || null,
      pagesCount: imp.pages.length, counts: importPublic(imp).counts,
    }));
    return { imports: list, aiMock: ai.isMock(), aiQuota: aiQuota(t) };
  },

  'GET /api/teacher/imports/:id': (ctx) => {
    const t = needTeacher(ctx);
    return { import: importPublic(findImport(t, ctx.params.id)), aiMock: ai.isMock() };
  },

  'POST /api/teacher/imports/:id/split': async (ctx) => {
    const t = needTeacher(ctx);
    const imp = findImport(t, ctx.params.id);
    imp.questions = [];
    imp.error = null;
    imp.mode = ai.isMock() ? 'mock' : 'ai';
    imp.status = 'reading';
    save();
    let skipped = 0;
    const errors = [];
    for (const page of imp.pages) {
      try {
        aiCharge(t, ctx.ip);
        const dataBase64 = fs.readFileSync(path.join(UPLOAD_DIR, page.file)).toString('base64');
        const out = await ai.extractQuestions({ dataBase64, mimeType: page.mime, width: page.width, height: page.height });
        imp.mode = out.mode;
        out.questions.forEach((q) => {
          if (!q.choices || q.choices.length < 4) { skipped += 1; return; }
          imp.questions.push({
            id: uid('dq'), pageId: page.id, order: imp.questions.length + 1,
            number: q.number, text: q.text, choices: q.choices.slice(0, 4), correct: q.correct,
            explanation: q.explanation || '', confidence: q.confidence, box: q.box,
            status: 'pending', source: out.mode, questionId: null, updatedAt: nowISO(),
          });
        });
      } catch (err) {
        // أخطاء الحصة والصلاحيات لازم توصل للعميل، مش تتحول لخطأ صفحة
        if (err instanceof HttpError) throw err;
        errors.push({ pageId: page.id, message: err.message || 'حصل خطأ' });
      }
    }
    imp.status = imp.questions.length ? 'reviewing' : 'empty';
    if (errors.length && !imp.questions.length) imp.error = errors[0].message;
    save();
    return { import: importPublic(imp), skipped, errors, aiMock: ai.isMock(), aiQuota: aiQuota(t) };
  },

  'PATCH /api/teacher/imports/:id/questions/:qid': (ctx) => {
    const t = needTeacher(ctx);
    const imp = findImport(t, ctx.params.id);
    const q = findDraft(imp, ctx.params.qid);
    if (q.status === 'approved') fail('السؤال ده معتمد ومتحفظش في البنك خلاص');
    const b = ctx.body || {};
    if (typeof b.text === 'string') q.text = b.text.trim();
    if (Array.isArray(b.choices)) q.choices = b.choices.map((c) => String(c == null ? '' : c).trim()).slice(0, 4);
    if (Number.isInteger(b.correct) && b.correct >= -1 && b.correct <= 3) q.correct = b.correct;
    if (typeof b.explanation === 'string') q.explanation = b.explanation.trim();
    if (b.status === 'pending' || b.status === 'rejected') q.status = b.status;
    if (b.box) {
      const box = {
        x: Math.min(1, Math.max(0, Number(b.box.x) || 0)), y: Math.min(1, Math.max(0, Number(b.box.y) || 0)),
        w: Math.min(1, Math.max(0.02, Number(b.box.w) || 0)), h: Math.min(1, Math.max(0.02, Number(b.box.h) || 0)),
      };
      box.w = Math.min(box.w, 1 - box.x);
      box.h = Math.min(box.h, 1 - box.y);
      q.box = box;
    }
    q.updatedAt = nowISO();
    save();
    return { question: importPublic(imp).questions.find((x) => x.id === q.id) };
  },

  'POST /api/teacher/imports/:id/questions/:qid/approve': (ctx) => {
    const t = needTeacher(ctx);
    const imp = findImport(t, ctx.params.id);
    const draft = findDraft(imp, ctx.params.qid);
    if (draft.status === 'approved') {
      return { question: questionPublic(db.questions.find((x) => x.id === draft.questionId) || {}) };
    }
    const b = ctx.body || {};
    const text = String(typeof b.text === 'string' ? b.text : draft.text).trim();
    const choices = (Array.isArray(b.choices) ? b.choices : draft.choices).map((c) => String(c == null ? '' : c).trim());
    const correct = Number.isInteger(b.correct) ? b.correct : draft.correct;
    const explanation = String(typeof b.explanation === 'string' ? b.explanation : draft.explanation || '').trim();
    if (text.length < 5) fail('نص السؤال قصير — كمّل السؤال الأول');
    if (choices.length !== 4 || choices.some((c) => !c)) fail('لازم 4 اختيارات مكتوبة');
    if (!(correct >= 0 && correct <= 3)) fail('حدد الإجابة الصحيحة الأول (أ / ب / ج / د)');
    let image = null;
    if (b.image) {
      const img = decodeImage(b.image, 'image/jpeg');
      if (!img) fail('صورة السؤال مش مقروءة');
      image = { file: writeImage('q', img), width: Number(b.imageWidth) || null, height: Number(b.imageHeight) || null };
    }
    const question = {
      id: uid('q'), teacherId: t.id, grade: imp.grade, lesson: imp.lesson, text, choices, correct, explanation,
      createdAt: nowISO(), image,
    };
    db.questions.push(question);
    draft.status = 'approved';
    draft.questionId = question.id;
    draft.text = text;
    draft.choices = choices;
    draft.correct = correct;
    draft.explanation = explanation;
    draft.updatedAt = nowISO();
    save();
    return { question: questionPublic(question) };
  },

  'POST /api/teacher/imports/:id/questions/:qid/reject': (ctx) => {
    const t = needTeacher(ctx);
    const imp = findImport(t, ctx.params.id);
    const q = findDraft(imp, ctx.params.qid);
    if (q.status === 'approved') fail('السؤال ده معتمد في البنك — امسحه من البنك لو مش عايزه');
    q.status = 'rejected';
    q.updatedAt = nowISO();
    save();
    return { question: importPublic(imp).questions.find((x) => x.id === q.id) };
  },

  'DELETE /api/teacher/imports/:id': (ctx) => {
    const t = needTeacher(ctx);
    const imp = findImport(t, ctx.params.id);
    imp.pages.forEach((p) => { try { fs.unlinkSync(path.join(UPLOAD_DIR, p.file)); } catch (e) {} });
    db.imports = db.imports.filter((x) => x.id !== imp.id);
    save();
    return { ok: true };
  },

  // ---------- نسخة احتياطية ----------
  'GET /api/teacher/backup': (ctx) => {
    const t = needTeacher(ctx);
    const files = {};
    const addFile = (f) => {
      if (!f || !f.file || files[f.file]) return;
      try { files[f.file] = fs.readFileSync(path.join(UPLOAD_DIR, f.file)).toString('base64'); } catch (e) {}
    };
    addFile(t.settings.logo);
    addFile(t.settings.headerImage);
    addFile(t.settings.about && t.settings.about.image);
    addFile(t.settings.certificate && t.settings.certificate.background);
    ((t.settings.testimonials && t.settings.testimonials.items) || []).forEach((x) => addFile(x.image));
    myQuestions(t).forEach((q) => addFile(q.image));
    const data = {
      app: 'faisal-exam-platform',
      version: 2,
      exportedAt: nowISO(),
      teacher: { name: t.name, phone: t.phone, slug: t.slug, settings: t.settings },
      students: myStudents(t).map((s) => ({ ...s })),
      questions: myQuestions(t).map((q) => ({ ...q })),
      exams: myExams(t).map((e) => ({ ...e })),
      attempts: myAttempts(t).map((a) => ({ ...a })),
      notifications: myNotifications(t).map((n) => ({ ...n })),
      files,
    };
    return { backup: data, size: JSON.stringify(data).length };
  },

  'POST /api/teacher/restore': (ctx) => {
    const t = needTeacher(ctx);
    const b = ctx.body || {};
    const data = b.backup || b;
    if (!data || data.app !== 'faisal-exam-platform') fail('الملف ده مش نسخة احتياطية من المنصة');
    const files = data.files || {};
    Object.keys(files).forEach((name) => {
      if (!/^[a-z0-9-]+\.(png|jpg|jpeg|webp)$/i.test(name)) return;
      try { fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(files[name], 'base64')); } catch (e) {}
    });
    if (data.teacher && data.teacher.settings) {
      const d = defaultSettings(t.name);
      const s = data.teacher.settings;
      t.settings = mergeSettings(d, s);
      t.settings.certificate = Object.assign(d.certificate, s.certificate || {});
      t.settings.about = Object.assign(d.about, s.about || {});
      t.settings.testimonials = Object.assign(d.testimonials, s.testimonials || {});
      t.settings.tips = Object.assign(d.tips, s.tips || {});
      t.settings.honorBoard = Object.assign(d.honorBoard, s.honorBoard || {});
      t.settings.logo = s.logo || null;
      t.settings.headerImage = s.headerImage || null;
    }
    // بنستبدل بيانات المدرس ده بس — باقي المدرسين ما بيتلمسوش
    db.students = db.students.filter((s) => s.teacherId !== t.id).concat((data.students || []).map((s) => ({ ...s, teacherId: t.id })));
    db.questions = db.questions.filter((q) => q.teacherId !== t.id).concat((data.questions || []).map((q) => ({ ...q, teacherId: t.id })));
    db.exams = db.exams.filter((e) => e.teacherId !== t.id).concat((data.exams || []).map((e) => ({ ...e, teacherId: t.id })));
    db.attempts = db.attempts.filter((a) => a.teacherId !== t.id).concat((data.attempts || []).map((a) => ({ ...a, teacherId: t.id })));
    db.notifications = db.notifications.filter((n) => n.teacherId !== t.id).concat((data.notifications || []).map((n) => ({ ...n, teacherId: t.id })));
    save();
    return { ok: true, counts: { students: myStudents(t).length, questions: myQuestions(t).length, exams: myExams(t).length } };
  },

  // ---------- المالك (super admin) ----------
  'GET /api/owner/teachers': (ctx) => {
    needOwner(ctx);
    return {
      teachers: db.teachers.map((t) => ({
        ...teacherPublic(t),
        createdAt: t.createdAt,
        counts: {
          students: myStudents(t).length, questions: myQuestions(t).length,
          exams: myExams(t).length, attempts: myAttempts(t).length,
        },
      })),
    };
  },

  'POST /api/owner/teachers': (ctx) => {
    needOwner(ctx);
    const b = ctx.body || {};
    const name = cleanStr(b.name, 80);
    if (name.length < 3) fail('اكتب اسم المدرس');
    const phone = normPhone(b.phone);
    if (!/^01[0125]\d{8}$/.test(phone)) fail('رقم الموبايل لازم 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015');
    const slug = slugOf(b.slug);
    if (!/^[a-z0-9-]{3,30}$/.test(slug)) fail('الرابط لازم 3 حروف إنجليزي على الأقل (a-z و 0-9 و -)');
    if (db.teachers.some((t) => t.slug === slug)) fail('الرابط ده مستخدم');
    const password = String(b.password || '').trim();
    if (password.length < 6) fail('كلمة السر لازم 6 حروف أو أرقام على الأقل');
    const salt = crypto.randomBytes(16).toString('hex');
    const settings = defaultSettings(name);
    settings.platformName = cleanStr(b.platformName, 80) || ('منصة ' + name);
    settings.brandSub = name;
    settings.certificate.kicker = settings.platformName;
    settings.certificate.signature = name;
    const teacher = {
      id: uid('tch'), slug, name, phone, salt, passwordHash: hashPw(password, salt),
      isOwner: false, active: true, createdAt: nowISO(), settings,
    };
    db.teachers.push(teacher);
    save();
    return { teacher: teacherPublic(teacher), loginUrl: '/t/' + slug };
  },

  'PATCH /api/owner/teachers/:id': (ctx) => {
    needOwner(ctx);
    const t = db.teachers.find((x) => x.id === ctx.params.id);
    if (!t) fail('المدرس مش موجود', 404);
    const b = ctx.body || {};
    if (b.name !== undefined) {
      if (cleanStr(b.name, 80).length < 3) fail('اكتب اسم المدرس');
      t.name = cleanStr(b.name, 80);
    }
    if (b.phone !== undefined) {
      const phone = normPhone(b.phone);
      if (!/^01[0125]\d{8}$/.test(phone)) fail('رقم الموبايل غلط');
      t.phone = phone;
    }
    if (b.slug !== undefined && !t.isOwner) {
      const slug = slugOf(b.slug);
      if (!/^[a-z0-9-]{3,30}$/.test(slug)) fail('الرابط غلط');
      if (db.teachers.some((x) => x.slug === slug && x.id !== t.id)) fail('الرابط ده مستخدم');
      t.slug = slug;
    }
    if (b.active !== undefined) {
      if (t.isOwner && b.active === false) fail('مش هينفع تقفل حساب المالك');
      t.active = !!b.active;
    }
    if (b.password !== undefined && String(b.password).trim()) {
      const password = String(b.password).trim();
      if (password.length < 6) fail('كلمة السر لازم 6 حروف أو أرقام على الأقل');
      t.salt = crypto.randomBytes(16).toString('hex');
      t.passwordHash = hashPw(password, t.salt);
    }
    save();
    return { teacher: teacherPublic(t) };
  },

  'DELETE /api/owner/teachers/:id': (ctx) => {
    needOwner(ctx);
    const t = db.teachers.find((x) => x.id === ctx.params.id);
    if (!t) fail('المدرس مش موجود', 404);
    if (t.isOwner) fail('مش هينفع تمسح حساب المالك');
    const b = ctx.body || {};
    if (!b.confirm) fail('لازم تأكد إنك عايز تمسح المدرس وكل بياناته');
    db.teachers = db.teachers.filter((x) => x.id !== t.id);
    db.students = db.students.filter((s) => s.teacherId !== t.id);
    db.questions = db.questions.filter((q) => q.teacherId !== t.id);
    db.exams = db.exams.filter((e) => e.teacherId !== t.id);
    db.attempts = db.attempts.filter((a) => a.teacherId !== t.id);
    db.notifications = db.notifications.filter((n) => n.teacherId !== t.id);
    db.imports = db.imports.filter((i) => i.teacherId !== t.id);
    save();
    return { ok: true };
  },
});

// ---------------- الفيديوهات (يوتيوب غير مُدرج) ----------------
// مفتاح توقيع روابط الفيديو: من البيئة لو موجود (وبيتغير من غير ما نلمس الكود)، وإلا مفتاح عشوائي
db.secret = String(process.env.VIDEO_SECRET || '').trim() || db.secret || crypto.randomBytes(32).toString('hex');
db.teachers.forEach((t) => {
  t.chapters = Array.isArray(t.chapters) ? t.chapters : [];
  t.plans = Array.isArray(t.plans) && t.plans.length
    ? t.plans
    : [{ id: 'plan-basic', name: 'اشتراك المنصة', price: '', days: 30, note: '' }];
  t.settings.payment = Object.assign({ note: '', link: '' }, t.settings.payment || {});
});
db.students.forEach((s) => { if (s.subscription === undefined) s.subscription = null; });

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
function youtubeId(input) {
  const raw = String(input || '').trim();
  if (YT_ID_RE.test(raw)) return raw;
  let m = raw.match(/[?&]v=([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  m = raw.match(/(?:youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/|youtube-nocookie\.com\/embed\/)([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  return null;
}

const videoSig = (videoId, userId, exp) =>
  crypto.createHmac('sha256', db.secret).update(videoId + '|' + userId + '|' + exp).digest('hex').slice(0, 32);

function makeVideoToken(videoId, userId, minutes) {
  const exp = Date.now() + (minutes || 120) * 60000;
  const payload = Buffer.from(JSON.stringify({ v: videoId, u: userId, e: exp })).toString('base64url');
  return payload + '.' + videoSig(videoId, userId, exp);
}
function readVideoToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  let data;
  try { data = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); } catch (e) { return null; }
  if (!data || !data.v || !data.u || !data.e) return null;
  if (Date.now() > Number(data.e)) return null;
  if (videoSig(data.v, data.u, data.e) !== parts[1]) return null;
  return data;
}

function subActive(student) {
  const s = student.subscription;
  if (!s || !s.endsAt) return false;
  return Date.parse(s.endsAt) > Date.now();
}

function videoAccess(t, student, video) {
  if (video.access === 'free') return { ok: true };
  if (!student) return { ok: false, reason: 'sub' };
  if (!subActive(student)) return { ok: false, reason: 'sub' };
  if (video.planId && student.subscription.planId !== video.planId) {
    const plan = (t.plans || []).find((p) => p.id === video.planId);
    return { ok: false, reason: 'plan', planName: plan ? plan.name : '' };
  }
  return { ok: true };
}

function teacherVideos(t) {
  return t.chapters
    .slice()
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((c) => ({
      id: c.id, title: c.title, published: c.published !== false, order: c.order || 0,
      videos: (c.videos || []).map((v) => ({
        id: v.id, title: v.title, description: v.description || '', access: v.access || 'free',
        planId: v.planId || null, youtubeId: v.youtubeId, addedAt: v.addedAt,
        previewUrl: '/v/' + makeVideoToken(v.id, 'teacher:' + t.id, 60),
      })),
    }));
}

Object.assign(handlers, {
  'GET /api/teacher/videos': (ctx) => {
    const t = needTeacher(ctx);
    return { chapters: teacherVideos(t), plans: t.plans, payment: t.settings.payment };
  },

  'POST /api/teacher/chapters': (ctx) => {
    const t = needTeacher(ctx);
    const title = cleanStr((ctx.body || {}).title, 80);
    if (!title) fail('اكتب اسم الفصل');
    const chapter = { id: uid('ch'), title, published: true, order: t.chapters.length + 1, videos: [] };
    t.chapters.push(chapter);
    save();
    return { chapters: teacherVideos(t) };
  },

  'PATCH /api/teacher/chapters/:id': (ctx) => {
    const t = needTeacher(ctx);
    const c = t.chapters.find((x) => x.id === ctx.params.id);
    if (!c) fail('الفصل مش موجود', 404);
    const b = ctx.body || {};
    if (b.title !== undefined) {
      const title = cleanStr(b.title, 80);
      if (!title) fail('اكتب اسم الفصل');
      c.title = title;
    }
    if (b.published !== undefined) c.published = !!b.published;
    if (b.order !== undefined) c.order = Number(b.order) || 0;
    save();
    return { chapters: teacherVideos(t) };
  },

  'DELETE /api/teacher/chapters/:id': (ctx) => {
    const t = needTeacher(ctx);
    const before = t.chapters.length;
    t.chapters = t.chapters.filter((x) => x.id !== ctx.params.id);
    if (t.chapters.length === before) fail('الفصل مش موجود', 404);
    save();
    return { chapters: teacherVideos(t) };
  },

  'POST /api/teacher/chapters/:id/videos': (ctx) => {
    const t = needTeacher(ctx);
    const c = t.chapters.find((x) => x.id === ctx.params.id);
    if (!c) fail('الفصل مش موجود', 404);
    const b = ctx.body || {};
    const yt = youtubeId(b.url);
    if (!yt) fail('اللينك مش لينك يوتيوب صالح');
    const title = cleanStr(b.title, 100) || 'فيديو';
    const access = b.access === 'sub' ? 'sub' : 'free';
    const planId = access === 'sub' && b.planId && t.plans.some((p) => p.id === b.planId) ? b.planId : null;
    c.videos.push({
      id: uid('vid'), title, youtubeId: yt, description: cleanStr(b.description, 300),
      access, planId, addedAt: nowISO(),
    });
    save();
    return { chapters: teacherVideos(t) };
  },

  'PATCH /api/teacher/videos/:id': (ctx) => {
    const t = needTeacher(ctx);
    let found = null;
    t.chapters.forEach((c) => { const v = c.videos.find((x) => x.id === ctx.params.id); if (v) found = v; });
    if (!found) fail('الفيديو مش موجود', 404);
    const b = ctx.body || {};
    if (b.title !== undefined) found.title = cleanStr(b.title, 100) || 'فيديو';
    if (b.description !== undefined) found.description = cleanStr(b.description, 300);
    if (b.url !== undefined) {
      const yt = youtubeId(b.url);
      if (!yt) fail('اللينك مش لينك يوتيوب صالح');
      found.youtubeId = yt;
    }
    if (b.access !== undefined) found.access = b.access === 'sub' ? 'sub' : 'free';
    if (b.planId !== undefined) found.planId = b.planId && t.plans.some((p) => p.id === b.planId) ? b.planId : null;
    save();
    return { chapters: teacherVideos(t) };
  },

  'DELETE /api/teacher/videos/:id': (ctx) => {
    const t = needTeacher(ctx);
    let removed = false;
    t.chapters.forEach((c) => {
      const before = c.videos.length;
      c.videos = c.videos.filter((v) => v.id !== ctx.params.id);
      if (c.videos.length !== before) removed = true;
    });
    if (!removed) fail('الفيديو مش موجود', 404);
    save();
    return { chapters: teacherVideos(t) };
  },

  'POST /api/teacher/students/:id/subscription': (ctx) => {
    const t = needTeacher(ctx);
    const s = myStudents(t).find((x) => x.id === ctx.params.id);
    if (!s) fail('الطالب مش موجود', 404);
    const b = ctx.body || {};
    const days = Math.min(3650, Math.max(1, Number(b.days) || 30));
    const planId = b.planId && t.plans.some((p) => p.id === b.planId) ? b.planId : (t.plans[0] && t.plans[0].id);
    s.subscription = { planId, startsAt: nowISO(), endsAt: new Date(Date.now() + days * 864e5).toISOString() };
    save();
    return { student: studentPublic(s), subscription: s.subscription };
  },

  'DELETE /api/teacher/students/:id/subscription': (ctx) => {
    const t = needTeacher(ctx);
    const s = myStudents(t).find((x) => x.id === ctx.params.id);
    if (!s) fail('الطالب مش موجود', 404);
    s.subscription = null;
    save();
    return { student: studentPublic(s) };
  },

  'GET /api/student/videos': (ctx) => {
    const st = needStudent(ctx);
    const t = db.teachers.find((x) => x.id === st.teacherId);
    const chapters = (t.chapters || [])
      .filter((c) => c.published !== false)
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((c) => ({
        id: c.id, title: c.title,
        videos: (c.videos || []).map((v) => {
          const access = videoAccess(t, st, v);
          const base = {
            id: v.id, title: v.title, description: v.description || '',
            access: v.access || 'free', locked: !access.ok, reason: access.reason || null,
            planName: access.planName || null,
          };
          if (access.ok) {
            const token = makeVideoToken(v.id, st.id, 180);
            base.playUrl = '/v/' + token;
            base.thumbUrl = '/vt/' + token;
          }
          return base;
        }),
      }));
    return {
      chapters,
      subscription: st.subscription && subActive(st) ? st.subscription : null,
      plans: (t.plans || []).map((p) => ({ id: p.id, name: p.name, price: p.price, days: p.days, note: p.note })),
      payment: t.settings.payment,
    };
  },
});

Object.assign(handlers, {
  'POST /api/teacher/plans': (ctx) => {
    const t = needTeacher(ctx);
    const b = ctx.body || {};
    const name = cleanStr(b.name, 60);
    if (!name) fail('اكتب اسم الخطة');
    const plan = {
      id: uid('plan'), name,
      price: cleanStr(b.price, 40),
      days: Math.min(3650, Math.max(1, Number(b.days) || 30)),
      note: cleanStr(b.note, 120),
    };
    t.plans.push(plan);
    save();
    return { plans: t.plans };
  },

  'PATCH /api/teacher/plans/:id': (ctx) => {
    const t = needTeacher(ctx);
    const p = t.plans.find((x) => x.id === ctx.params.id);
    if (!p) fail('الخطة مش موجودة', 404);
    const b = ctx.body || {};
    if (b.name !== undefined) { const n = cleanStr(b.name, 60); if (!n) fail('اكتب اسم الخطة'); p.name = n; }
    if (b.price !== undefined) p.price = cleanStr(b.price, 40);
    if (b.days !== undefined) p.days = Math.min(3650, Math.max(1, Number(b.days) || 30));
    if (b.note !== undefined) p.note = cleanStr(b.note, 120);
    save();
    return { plans: t.plans };
  },

  'DELETE /api/teacher/plans/:id': (ctx) => {
    const t = needTeacher(ctx);
    if (t.plans.length <= 1) fail('لازم تفضل خطة واحدة على الأقل');
    const before = t.plans.length;
    t.plans = t.plans.filter((x) => x.id !== ctx.params.id);
    if (t.plans.length === before) fail('الخطة مش موجودة', 404);
    save();
    return { plans: t.plans };
  },
});

// ---------------- روابط الفيديو المحمية ----------------
function handleVideoRoute(req, res, pathname) {
  const isThumb = pathname.startsWith('/vt/');
  const token = decodeURIComponent(pathname.replace(isThumb ? '/vt/' : '/v/', ''));
  const data = readVideoToken(token);
  if (!data) {
    res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<html dir="rtl"><body style="font-family:sans-serif;padding:40px">الرابط ده انتهت صلاحيته. افتح الفيديو من المنصة تاني.</body></html>');
  }
  let video = null;
  let teacher = null;
  db.teachers.forEach((t) => {
    (t.chapters || []).forEach((c) => {
      (c.videos || []).forEach((v) => { if (v.id === data.v) { video = v; teacher = t; } });
    });
  });
  if (!video) { res.writeHead(404); return res.end('Not found'); }
  const userId = String(data.u || '');
  if (!userId.startsWith('teacher:')) {
    const st = db.students.find((s) => s.id === userId && s.teacherId === teacher.id);
    if (!st) { res.writeHead(403); return res.end('Forbidden'); }
    const access = videoAccess(teacher, st, video);
    if (!access.ok) {
      res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<html dir="rtl"><body style="font-family:sans-serif;padding:40px">الفيديو ده متاح مع الاشتراك بس.</body></html>');
    }
  }
  if (isThumb) {
    const url = 'https://i.ytimg.com/vi/' + video.youtubeId + '/hqdefault.jpg';
    fetch(url, { signal: AbortSignal.timeout(15000) })
      .then((r) => { if (!r.ok) throw new Error('thumb ' + r.status); return r.arrayBuffer(); })
      .then((buf) => {
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' });
        res.end(Buffer.from(buf));
      })
      .catch(() => { res.writeHead(302, { Location: '/assets/logo.svg' }); res.end(); });
    return;
  }
  const embed = 'https://www.youtube-nocookie.com/embed/' + video.youtubeId +
    '?rel=0&playsinline=1&iv_load_policy=3';
  // يوتيوب بيرفض التضمين من غير Referer (خطأ 153) — بنبعت الأصل بس، من غير المسار ولا التوكن
  res.writeHead(302, { Location: embed, 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Cache-Control': 'no-store' });
  res.end();
}

// ---------------- الراوتر ----------------
const routeTable = Object.keys(handlers).map((key) => {
  const [method, pattern] = key.split(' ');
  const keys = [];
  const regex = new RegExp('^' + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  return { method, regex, keys, handler: handlers[key] };
});

function sendJson(res, status, data, extraHeaders) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(extraHeaders || {}) });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 30e6) { reject(new HttpError(413, 'الطلب كبير أوي')); req.destroy(); }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new HttpError(400, 'بيانات غير صحيحة')); }
    });
    req.on('error', reject);
  });
}

function serveUpload(req, res, pathname) {
  const name = decodeURIComponent(pathname.replace(/^\/uploads\//, ''));
  if (!/^[a-z0-9-]+\.(png|jpg|jpeg|webp)$/i.test(name)) { res.writeHead(404); return res.end('Not found'); }
  const filePath = path.join(UPLOAD_DIR, name);
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) { res.writeHead(404); return res.end('Not found'); }
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' });
    fs.createReadStream(filePath).pipe(res);
  });
}

function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  const filePath = path.join(PUBLIC_DIR, path.normalize(rel).replace(/^(\.\.[\/\\])+/, ''));
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      // صفحة التطبيق بتشتغل بالـ hash، فأي مسار تاني (زي /t/slug) بيرجع للصفحة الرئيسية
      const fallback = path.join(PUBLIC_DIR, 'index.html');
      return fs.readFile(fallback, (e2, buf) => {
        if (e2) { res.writeHead(404); return res.end('Not found'); }
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
        res.end(buf);
      });
    }
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const cache = /\.(woff2|png|jpg|webp|svg|mjs)$/.test(filePath) ? 'public, max-age=86400' : 'no-cache';
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cache });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/uploads/')) return serveUpload(req, res, u.pathname);
  if (u.pathname.startsWith('/v/') || u.pathname.startsWith('/vt/')) return handleVideoRoute(req, res, u.pathname);
  if (!u.pathname.startsWith('/api/')) return serveStatic(req, res, u.pathname);

  const cookies = parseCookies(req.headers.cookie);
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const ctx = {
    req, res, cookies, params: {}, headers: req.headers,
    ip: fwd || req.socket.remoteAddress || '',
    query: Object.fromEntries(u.searchParams.entries()),
    session: readSession(cookies, req.headers.authorization),
    body: {},
  };

  try {
    if (req.method !== 'GET' && req.method !== 'DELETE') ctx.body = await readBody(req);
    const route = routeTable.find((r) => r.method === req.method && r.regex.test(u.pathname));
    if (!route) fail('المسار غير موجود', 404);
    const m = u.pathname.match(route.regex);
    route.keys.forEach((k, i) => { ctx.params[k] = decodeURIComponent(m[i + 1]); });
    const data = await route.handler(ctx);
    const headers = {};
    if (data && data.token) {
      headers['Set-Cookie'] = `sid=${data.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(SESSION_MS / 1000)}`;
      delete data.token;
    }
    if (req.url.includes('logout')) headers['Set-Cookie'] = 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0';
    sendJson(res, 200, data, headers);
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error(err);
    sendJson(res, status, { error: err.message || 'حصل خطأ في السيرفر' });
  }
});

server.listen(PORT, () => {
  console.log('منصة الفيصل في الفيزياء شغالة على:  http://localhost:' + PORT);
});
