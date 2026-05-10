function stripJsonFence(text) {
  let t = text.trim();
  if (t.startsWith('```')) {
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
  }
  return t.trim();
}

export async function rewriteWithOpenAI({ apiKey, model, title, html, siteName }) {
  const prompt = `Kamu menulis ulang artikel untuk sindikasi multi-site. Buat variasi UNIK untuk site ini.
Label site: ${siteName}

Aturan:
- Makna dan fakta sama; ubah kalimat, pilihan kata, urutan informasi bila memungkinkan.
- PERTAHANKAN struktur HTML: tag, nesting, atribut. Hanya ubah teks di dalam elemen.
- Jangan tambah penjelasan di luar JSON.

Output HANYA JSON valid dengan keys:
- "title" (string)
- "html" (string)

Judul asli: ${JSON.stringify(title)}
HTML asli: ${JSON.stringify(html)}`;

  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: model || 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.9,
      response_format: { type: 'json_object' },
    }),
  });

  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new Error(data.error?.message || data.message || `OpenAI HTTP ${r.status}`);
  }
  const raw = data.choices?.[0]?.message?.content;
  if (!raw) throw new Error('OpenAI: respons kosong');
  let parsed;
  try {
    parsed = JSON.parse(stripJsonFence(raw));
  } catch {
    throw new Error('OpenAI: JSON tidak valid');
  }
  if (!parsed.title || !parsed.html) throw new Error('OpenAI: perlu title dan html');
  return { title: String(parsed.title).trim(), html: String(parsed.html) };
}

export async function rewriteWithGemini({ apiKey, model, title, html, siteName }) {
  const m = model || 'gemini-2.0-flash';
  const prompt = `Kamu menulis ulang artikel untuk sindikasi multi-site. Buat variasi UNIK untuk site ini.
Label site: ${siteName}

Aturan:
- Makna dan fakta sama; ubah kalimat dan pilihan kata.
- PERTAHANKAN struktur HTML: tag, nesting, atribut. Hanya ubah teks di dalam elemen.
- Output HANYA JSON valid (tanpa markdown) dengan keys "title" dan "html".

Judul asli: ${JSON.stringify(title)}
HTML asli: ${JSON.stringify(html)}`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.9,
        responseMimeType: 'application/json',
      },
    }),
  });

  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = data.error?.message || JSON.stringify(data).slice(0, 200);
    throw new Error(msg || `Gemini HTTP ${r.status}`);
  }
  const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!raw) throw new Error('Gemini: respons kosong');
  let parsed;
  try {
    parsed = JSON.parse(stripJsonFence(raw));
  } catch {
    throw new Error('Gemini: JSON tidak valid');
  }
  if (!parsed.title || !parsed.html) throw new Error('Gemini: perlu title dan html');
  return { title: String(parsed.title).trim(), html: String(parsed.html) };
}
