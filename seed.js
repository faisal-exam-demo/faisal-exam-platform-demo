'use strict';
// يبني ملف قاعدة البيانات data/db.json من الصفر (بيانات تجريبية جاهزة)
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DB_PATH = path.join(__dirname, 'data', 'db.json');
const now = Date.now();
const iso = (msAgo = 0) => new Date(now - msAgo).toISOString();
const uid = (p) => p + '-' + crypto.randomBytes(5).toString('hex');

function hash(pw, salt) { return crypto.scryptSync(pw, salt, 64).toString('hex'); }

// كلمات سر البيانات التجريبية بتيجي من متغيرات بيئة — مفيش أي باسورد مكتوب في الكود
const TEACHER_PASSWORD = String(process.env.SEED_TEACHER_PASSWORD || '').trim() || crypto.randomBytes(12).toString('base64url');
const STUDENT_PASSWORD = String(process.env.SEED_STUDENT_PASSWORD || '').trim() || crypto.randomBytes(9).toString('base64url');
function account(name, phone, password, grade) {
  const salt = crypto.randomBytes(16).toString('hex');
  return { id: uid('st'), name, phone, grade, salt, passwordHash: hash(password, salt), createdAt: iso(9 * 864e5) };
}

// ---------- بنك الأسئلة ----------
const L1 = 'الحركة في اتجاه واحد';
const L2 = 'القوى وقوانين نيوتن';
const L3 = 'الشغل والطاقة';
const L4 = 'الحركة الاهتزازية والموجات';

const questions = [
  // أولى ثانوي — الحركة والقوى
  { grade: '1', lesson: L1, text: 'سيارة تتحرك بسرعة ثابتة 20 م/ث. ما المسافة التي تقطعها في 5 ثوانٍ؟',
    choices: ['4 م', '25 م', '100 م', '400 م'], correct: 2,
    explanation: 'المسافة = السرعة × الزمن = 20 × 5 = 100 متر.' },
  { grade: '1', lesson: L1, text: 'جسم يتحرك في خط مستقيم بسرعة ثابتة. عجلته تساوي:',
    choices: ['صفر', '9.8 م/ث²', 'نفس سرعته', 'تزيد باستمرار'], correct: 0,
    explanation: 'السرعة الثابتة معناها إن سرعة الجسم مش بتتغير، فعجلته = صفر.' },
  { grade: '1', lesson: L1, text: 'وحدة قياس العجلة في النظام الدولي هي:',
    choices: ['م/ث', 'م/ث²', 'نيوتن', 'جول'], correct: 1,
    explanation: 'العجلة = التغير في السرعة ÷ الزمن، فوحدتها م/ث ÷ ث = م/ث².' },
  { grade: '1', lesson: L2, text: 'جسم كتلته 4 كجم يتحرك بعجلة 3 م/ث². ما القوة المحصلة المؤثرة عليه؟',
    choices: ['7 نيوتن', '0.75 نيوتن', '144 نيوتن', '12 نيوتن'], correct: 3,
    explanation: 'من قانون نيوتن الثاني: القوة = الكتلة × العجلة = 4 × 3 = 12 نيوتن.' },
  { grade: '1', lesson: L2, text: 'قانون نيوتن الأول ينص على أن الجسم الساكن يبقى ساكنًا ما لم:',
    choices: ['تؤثر عليه قوة محصلة', 'تزيد كتلته', 'تقل سرعته', 'تؤثر عليه قوة احتكاك فقط'], correct: 0,
    explanation: 'الجسم يحافظ على حالته من السكون أو الحركة المنتظمة ما لم تؤثر عليه قوة محصلة تغيرها.' },
  { grade: '1', lesson: L3, text: 'إذا تضاعفت سرعة جسم، فإن طاقة حركته:',
    choices: ['تتضاعف مرتين', 'تزيد أربع مرات', 'تقل للنصف', 'لا تتغير'], correct: 1,
    explanation: 'طاقة الحركة = ½ × الكتلة × مربع السرعة، فلو السرعة بقت الضعف، الطاقة بتبقى 4 أمثال.' },
  { grade: '1', lesson: L3, text: 'قوة 10 نيوتن تؤثر على جسم في اتجاه إزاحته 3 متر. الشغل المبذول يساوي:',
    choices: ['3.3 جول', '13 جول', '30 جول', '30 وات'], correct: 2,
    explanation: 'الشغل = القوة × الإزاحة = 10 × 3 = 30 جول.' },
  { grade: '1', lesson: L2, text: 'قوتا الفعل ورد الفعل:',
    choices: ['متساويتان في المقدار ومؤثرتان على نفس الجسم', 'متساويتان في المقدار ومتعاكستان وتؤثران على جسمين مختلفين',
      'مختلفتان في المقدار', 'تؤثران في نفس الاتجاه'], correct: 1,
    explanation: 'قانون نيوتن الثالث: لكل فعل رد فعل مساوٍ له في المقدار ومضاد له في الاتجاه، ويؤثران على جسمين مختلفين.' },
  { grade: '1', lesson: L1, text: 'جسم يسقط سقوطًا حرًا من السكون (g = 10 م/ث²). سرعته بعد ثانيتين تساوي:',
    choices: ['5 م/ث', '10 م/ث', '20 م/ث', '40 م/ث'], correct: 2,
    explanation: 'السرعة = العجلة × الزمن = 10 × 2 = 20 م/ث.' },
  { grade: '1', lesson: L2, text: 'القصور الذاتي لجسم:',
    choices: ['يقل بزيادة الكتلة', 'يزيد بزيادة الكتلة', 'لا علاقة له بالكتلة', 'يعتمد على سرعة الجسم فقط'], correct: 1,
    explanation: 'القصور الذاتي هو مقاومة الجسم لتغيير حالته الحركية، ويزيد بزيادة كتلته.' },

  // تانية ثانوي — الحركة الاهتزازية والموجات
  { grade: '2', lesson: L4, text: 'الزمن الدوري في الحركة الاهتزازية هو زمن:',
    choices: ['نصف اهتزازة', 'اهتزازة كاملة واحدة', 'عشر اهتزازات', 'الحركة كلها'], correct: 1,
    explanation: 'الزمن الدوري هو الزمن اللازم لعمل اهتزازة كاملة واحدة.' },
  { grade: '2', lesson: L4, text: 'جسم يهتز 20 اهتزازة كاملة في 4 ثوانٍ. تردده يساوي:',
    choices: ['5 هرتز', '20 هرتز', '4 هرتز', '80 هرتز'], correct: 0,
    explanation: 'التردد = عدد الاهتزازات ÷ الزمن = 20 ÷ 4 = 5 هرتز.' },
  { grade: '2', lesson: L4, text: 'وحدة قياس الطول الموجي هي:',
    choices: ['الهرتز', 'الثانية', 'المتر', 'م/ث'], correct: 2,
    explanation: 'الطول الموجي مسافة، فوحدته المتر.' },
  { grade: '2', lesson: L4, text: 'سرعة انتشار الموجة تساوي:',
    choices: ['التردد ÷ الطول الموجي', 'التردد × الطول الموجي', 'الطول الموجي ÷ الزمن الدوري للجسم المهتز', 'التردد + الطول الموجي'], correct: 1,
    explanation: 'سرعة الموجة = التردد × الطول الموجي (ع = ت × λ).' },
  { grade: '2', lesson: L4, text: 'في الموجات المستعرضة، اتجاه اهتزاز جزيئات الوسط يكون:',
    choices: ['في نفس اتجاه انتشار الموجة', 'عموديًا على اتجاه انتشار الموجة', 'بزاوية 45 درجة', 'عشوائيًا'], correct: 1,
    explanation: 'في الموجة المستعرضة اهتزاز الجزيئات عمودي على اتجاه انتشار الموجة.' },
].map((q, i) => ({ id: 'q-' + (i + 1), createdAt: iso(10 * 864e5), ...q }));

const byGrade = (g) => questions.filter((q) => q.grade === g).map((q) => q.id);

const exams = [
  {
    id: 'ex-1',
    title: 'امتحان الحركة والقوى',
    grade: '1',
    questionIds: byGrade('1'),
    durationMin: 15,
    passPercent: 90,
    createdAt: iso(3 * 864e5),
    publishedAt: iso(3 * 864e5),
  },
  {
    id: 'ex-2',
    title: 'امتحان الحركة الاهتزازية والموجات',
    grade: '2',
    questionIds: byGrade('2'),
    durationMin: 10,
    passPercent: 80,
    createdAt: iso(2 * 864e5),
    publishedAt: iso(2 * 864e5),
  },
];

// ---------- الطلبة ----------
const students = [
  account('مريم أحمد', '01012345678', STUDENT_PASSWORD, '1'),
  account('عمر خالد', '01123456789', STUDENT_PASSWORD, '1'),
  account('سلمى محمود', '01234567890', STUDENT_PASSWORD, '1'),
  account('أحمد سيد', '01555667788', STUDENT_PASSWORD, '2'),
];

// ---------- محاولات جاهزة (عشان لوحة الشرف ولوحة المدرس) ----------
function makeAttempt(studentId, examId, correctCount, durationSec, msAgo) {
  const exam = exams.find((e) => e.id === examId);
  const answers = {};
  exam.questionIds.forEach((qid, i) => {
    const q = questions.find((x) => x.id === qid);
    answers[qid] = i < correctCount ? q.correct : (q.correct + 1) % q.choices.length;
  });
  const total = exam.questionIds.length;
  const submittedAt = iso(msAgo);
  return {
    id: uid('att'),
    examId,
    studentId,
    answers,
    score: correctCount,
    total,
    percent: Math.round((correctCount / total) * 100),
    startedAt: iso(msAgo + durationSec * 1000),
    deadlineAt: iso(msAgo + durationSec * 1000 - exam.durationMin * 60000),
    submittedAt,
    durationSec,
  };
}

const attempts = [
  makeAttempt(students[0].id, 'ex-1', 9, 7 * 60 + 20, 26 * 3600e3),
  makeAttempt(students[1].id, 'ex-1', 7, 11 * 60 + 5, 22 * 3600e3),
  makeAttempt(students[2].id, 'ex-1', 5, 13 * 60 + 40, 20 * 3600e3),
];

// ---------- المدرس ----------
const teacherSalt = crypto.randomBytes(16).toString('hex');
const teacher = {
  id: 'teacher',
  name: 'مستر يوسف فيصل',
  phone: '01148513882',
  salt: teacherSalt,
  passwordHash: hash(TEACHER_PASSWORD, teacherSalt),
};

const notifications = [
  {
    id: uid('ntf'),
    grade: '1',
    examId: 'ex-1',
    title: 'امتحان جديد نزل لصفك',
    body: 'امتحان الحركة والقوى — 10 أسئلة، مدته 15 دقيقة. ابدأ دلوقتي.',
    createdAt: iso(3 * 864e5),
  },
  {
    id: uid('ntf'),
    grade: '2',
    examId: 'ex-2',
    title: 'امتحان جديد نزل لصفك',
    body: 'امتحان الحركة الاهتزازية والموجات — 5 أسئلة، مدته 10 دقايق.',
    createdAt: iso(2 * 864e5),
  },
];

const db = { students, teacher, questions, exams, attempts, notifications, sessions: [] };

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
console.log('تم بناء قاعدة البيانات:', DB_PATH);
console.log('طلبة:', students.length, '| أسئلة:', questions.length, '| امتحانات:', exams.length, '| محاولات:', attempts.length);
if (!process.env.SEED_TEACHER_PASSWORD || !process.env.SEED_STUDENT_PASSWORD) {
  console.log('تنبيه: مفيش SEED_TEACHER_PASSWORD أو SEED_STUDENT_PASSWORD — اتولدت كلمات سر مؤقتة:');
  if (!process.env.SEED_TEACHER_PASSWORD) console.log('  باسورد المدرس المؤقت:', TEACHER_PASSWORD);
  if (!process.env.SEED_STUDENT_PASSWORD) console.log('  باسورد الطلبة المؤقت:', STUDENT_PASSWORD);
}
