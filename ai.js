'use strict';
/**
 * قراءة صفحة أسئلة (صورة) وتحويلها لأسئلة اختيار من متعدد — Gemini API.
 * من غير مفتاح (GEMINI_API_KEY) بيرجع رد تجريبي (mock) عشان الواجهة تتجرب كاملة.
 */

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite';
const API_KEY = String(process.env.GEMINI_API_KEY || '').trim();
const FORCE_MOCK = process.env.AI_MOCK === '1';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/' + MODEL + ':generateContent';

const isMock = () => FORCE_MOCK || !API_KEY;

const PROMPT = `أنت بتساعد مدرس فيزياء مصري (مستر يوسف فيصل) يفرّغ صفحة أسئلة إلى بنك أسئلة.
الصورة دي صفحة من ملزمة أو امتحان فيزياء. استخرج منها كل أسئلة الاختيار من متعدد.

لكل سؤال:
- number: رقم السؤال زي ما هو مكتوب (لو مش مكتوب سيب "").
- text: نص السؤال كامل زي ما هو مكتوب، مع كل المعطيات والوحدات. اكتب الرموز الرياضية بصيغة مقروءة (مثال: v = 20 m/s، ٤ م/ث).
- choices: الاختيارات الأربعة بالترتيب زي ما هي في الصفحة.
- correct: رقم الإجابة الصحيحة من 0 إلى 3 حسب معرفتك بالفيزياء. لو مش متأكد خالص حط -1. متخمّنش عشوائي.
- explanation: شرح قصير (سطر أو اتنين) ليه دي الإجابة الصح.
- confidence: رقم من 0 لـ 1، مدى ثقتك في قراءة السؤال وتحديد الإجابة.
- box: إطار بيغطي السؤال واختياراته كلها، بإحداثيات نسبة من أبعاد الصورة: x و y من أعلى الشمال، و w و h العرض والارتفاع — كلها من 0 لـ 1 (كسر، مش بكسل).

قواعد:
- متخترعش أسئلة مش موجودة في الصورة.
- سيب أي عنوان أو تعليق أو رقم صفحة أو علامة مائية بره النتيجة.
- رتّب الأسئلة من فوق لتحت.
- لو الصورة مش واضحة أو مفيش أسئلة، رجّع questions فاضية.`;

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    questions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          number: { type: 'STRING' },
          text: { type: 'STRING' },
          choices: { type: 'ARRAY', items: { type: 'STRING' } },
          correct: { type: 'INTEGER' },
          explanation: { type: 'STRING' },
          confidence: { type: 'NUMBER' },
          box: {
            type: 'OBJECT',
            properties: {
              x: { type: 'NUMBER' }, y: { type: 'NUMBER' },
              w: { type: 'NUMBER' }, h: { type: 'NUMBER' },
            },
            required: ['x', 'y', 'w', 'h'],
          },
        },
        required: ['text', 'choices', 'box'],
      },
    },
    pageNote: { type: 'STRING' },
  },
  required: ['questions'],
};

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));

function normBox(b, dims) {
  if (!b) return null;
  let x = Number(b.x) || 0, y = Number(b.y) || 0, w = Number(b.w) || 0, h = Number(b.h) || 0;
  // الموديل بيرجع ساعات إحداثيات على شبكة 0-1000، وساعات بكسل حقيقي — بنحوّل الحالتين لنسب
  const W = dims && dims.width, H = dims && dims.height;
  const norm = (v, dim) => {
    if (v <= 1) return v;
    if (v <= 1000) return v / 1000;
    return dim ? v / dim : v / 1000;
  };
  x = norm(x, W); y = norm(y, H); w = norm(w, W); h = norm(h, H);
  x = clamp01(x); y = clamp01(y); w = clamp01(w); h = clamp01(h);
  if (w < 0.02 || h < 0.02) return null;
  return {
    x: Math.min(x, 1 - w), y: Math.min(y, 1 - h),
    w: Math.min(w, 1), h: Math.min(h, 1),
  };
}

function normQuestion(raw, dims) {
  if (!raw || typeof raw !== 'object') return null;
  const text = String(raw.text || '').replace(/\s+/g, ' ').trim();
  if (text.length < 3) return null;
  const choices = Array.isArray(raw.choices)
    ? raw.choices.map((c) => String(c == null ? '' : c).replace(/\s+/g, ' ').trim()).filter((c) => c !== '')
    : [];
  const box = normBox(raw.box, dims);
  if (!box) return null;
  const c = Number(raw.correct);
  const correct = Number.isInteger(c) && c >= 0 && c < choices.length ? c : -1;
  const conf = Number(raw.confidence);
  return {
    number: String(raw.number == null ? '' : raw.number).trim(),
    text,
    choices: choices.slice(0, 4),
    correct,
    explanation: String(raw.explanation || '').trim(),
    confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : null,
    box,
  };
}

/** أسئلة تجريبية (بدون مفتاح) — مربعاتها بتقسم الصفحة لثلاثة أجزاء */
const MOCK_FIXTURE = [
  {
    text: 'سيارة بتمشي بسرعة منتظمة ٢٠ م/ث لمدة ٥ ثواني. المسافة اللي قطعتها تساوي كام؟',
    choices: ['١٠٠ متر', '٤ متر', '٢٥ متر', '٤٠٠ متر'],
    correct: 0,
    explanation: 'المسافة = السرعة × الزمن = ٢٠ × ٥ = ١٠٠ متر.',
  },
  {
    text: 'جسم بيتحرك في خط مستقيم بعجلة ثابتة ٢ م/ث² وبدأ من السكون. سرعته بعد ٦ ثواني تساوي كام؟',
    choices: ['٣ م/ث', '٨ م/ث', '١٢ م/ث', '١٨ م/ث'],
    correct: 2,
    explanation: 'من معادلة الحركة: v = v₀ + a t = ٠ + ٢ × ٦ = ١٢ م/ث.',
  },
  {
    text: 'قوة محصلة مقدارها ١٠ نيوتن بتأثر على جسم كتلته ٢ كجم. عجلة الجسم تساوي كام؟',
    choices: ['٢٠ م/ث²', '٥ م/ث²', '٠٫٢ م/ث²', '١٢ م/ث²'],
    correct: 1,
    explanation: 'من قانون نيوتن التاني: a = F / m = ١٠ ÷ ٢ = ٥ م/ث².',
  },
];

function mockQuestions() {
  const bands = [
    { y: 0.08, h: 0.26 },
    { y: 0.37, h: 0.26 },
    { y: 0.66, h: 0.26 },
  ];
  return MOCK_FIXTURE.map((q, i) => ({
    number: String(i + 1),
    text: q.text,
    choices: q.choices,
    correct: q.correct,
    explanation: q.explanation,
    confidence: null,
    box: { x: 0.05, y: bands[i].y, w: 0.9, h: bands[i].h },
  }));
}

function geminiError(status, payload) {
  const msg = (payload && payload.error && payload.error.message) || '';
  if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(msg)) {
    return new Error('مفتاح الذكاء الاصطناعي غير صالح — راجع GEMINI_API_KEY');
  }
  if (status === 403) return new Error('المفتاح مش مسموح له يستخدم الموديل ' + MODEL + ' (' + (msg || '403') + ')');
  if (status === 429) return new Error('خدمة الذكاء الاصطناعي مشغولة دلوقتي (حد الاستخدام). جرّب تاني بعد دقيقة');
  if (status === 404) return new Error('الموديل ' + MODEL + ' مش موجود للمفتاح ده');
  return new Error('خدمة الذكاء الاصطناعي ردت بخطأ ' + status + (msg ? ': ' + msg.slice(0, 200) : ''));
}

async function callGemini(mimeType, dataBase64) {
  const body = {
    contents: [{
      role: 'user',
      parts: [
        { inlineData: { mimeType, data: dataBase64 } },
        { text: PROMPT },
      ],
    }],
    generationConfig: {
      temperature: 0.15,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseSchema: SCHEMA,
    },
  };
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': API_KEY },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(120000),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = geminiError(res.status, payload);
        if ((res.status === 429 || res.status >= 500) && attempt === 0) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 2500));
          continue;
        }
        throw err;
      }
      const cand = payload.candidates && payload.candidates[0];
      if (!cand) throw new Error('رد فاضي من خدمة الذكاء الاصطناعي');
      if (cand.finishReason && cand.finishReason !== 'STOP' && cand.finishReason !== 'MAX_TOKENS') {
        throw new Error('الذكاء الاصطناعي وقف قبل ما يخلص (' + cand.finishReason + ')');
      }
      const text = ((cand.content && cand.content.parts) || [])
        .map((p) => p.text || '').join('').trim();
      if (!text) throw new Error('رد فاضي من خدمة الذكاء الاصطناعي');
      const clean = text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
      let parsed;
      try { parsed = JSON.parse(clean); } catch (e) {
        throw new Error('رد الذكاء الاصطناعي مش JSON صالح');
      }
      if (process.env.AI_DEBUG) { try { require('fs').writeFileSync('/tmp/ai-raw.json', JSON.stringify(parsed, null, 1)); } catch (e) {} }
      return parsed;
    } catch (err) {
      if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        lastErr = new Error('الذكاء الاصطناعي خد وقت أطول من المسموح — جرّب تاني');
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error('الذكاء الاصطناعي مش متاح دلوقتي');
}

/**
 * @param {{ dataBase64:string, mimeType:string }} page
 * @returns {Promise<{ mode:'ai'|'mock', questions:object[], note:string }>}
 */
async function extractQuestions(page) {
  if (isMock()) {
    return { mode: 'mock', questions: mockQuestions(), note: 'رد تجريبي (مفيش مفتاح ذكاء اصطناعي)' };
  }
  const parsed = await callGemini(page.mimeType, page.dataBase64);
  const list = Array.isArray(parsed.questions) ? parsed.questions : [];
  const questions = list.map((q) => normQuestion(q, page)).filter(Boolean).slice(0, 40);
  return { mode: 'ai', questions, note: String(parsed.pageNote || '') };
}

module.exports = { extractQuestions, isMock, MODEL };
