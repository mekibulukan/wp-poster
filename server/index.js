import express from 'express';
import cors from 'cors';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { nanoid } from 'nanoid';
import { expandSpintax } from './spintax.js';
import { rewriteWithGemini, rewriteWithOpenAI } from './llm.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const DATA_DIR = path.join(ROOT, 'data');
const SITES_FILE = path.join(DATA_DIR, 'sites.json');
const LLM_FILE = path.join(DATA_DIR, 'llm-settings.json');
const LOG_FILE = path.join(DATA_DIR, 'publish-log.jsonl');

const PORT = Number(process.env.PORT) || 3847;

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readSites() {
  try {
    const raw = await fs.readFile(SITES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeSites(sites) {
  await ensureDataDir();
  await fs.writeFile(SITES_FILE, JSON.stringify(sites, null, 2), 'utf8');
}

const defaultLlmSettings = () => ({
  openaiKey: '',
  geminiKey: '',
  openaiModel: 'gpt-4o-mini',
  geminiModel: 'gemini-2.0-flash',
});

async function readLlmSettings() {
  try {
    const raw = await fs.readFile(LLM_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...defaultLlmSettings(), ...parsed };
  } catch {
    return defaultLlmSettings();
  }
}

async function writeLlmSettings(s) {
  await ensureDataDir();
  await fs.writeFile(LLM_FILE, JSON.stringify(s, null, 2), 'utf8');
}

function effectiveLlmKeys(stored) {
  return {
    openai: (process.env.OPENAI_API_KEY || stored.openaiKey || '').trim(),
    gemini: (process.env.GEMINI_API_KEY || stored.geminiKey || '').trim(),
    openaiModel: stored.openaiModel || 'gpt-4o-mini',
    geminiModel: stored.geminiModel || 'gemini-2.0-flash',
  };
}

function maskSite(site) {
  const { appPassword: _, ...rest } = site;
  return { ...rest, hasCredentials: Boolean(site.appPassword?.length) };
}

function normalizeBaseUrl(url) {
  let u = (url || '').trim();
  if (!u) return '';
  u = u.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u;
}

function wpAuthHeader(username, appPassword) {
  const token = Buffer.from(`${username}:${appPassword}`, 'utf8').toString('base64');
  return `Basic ${token}`;
}

async function appendLog(entry) {
  await ensureDataDir();
  const line = JSON.stringify({ ...entry, at: new Date().toISOString() }) + '\n';
  await fs.appendFile(LOG_FILE, line, 'utf8');
}

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: '4mb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.get('/api/sites', async (_req, res) => {
  try {
    const sites = await readSites();
    res.json(sites.map(maskSite));
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

app.post('/api/sites', async (req, res) => {
  try {
    const { name, baseUrl, username, appPassword } = req.body || {};
    if (!baseUrl?.trim() || !username?.trim() || !appPassword?.trim()) {
      return res.status(400).json({ error: 'baseUrl, username, dan appPassword wajib diisi.' });
    }
    const sites = await readSites();
    const site = {
      id: nanoid(),
      name: (name || new URL(normalizeBaseUrl(baseUrl)).hostname).trim(),
      baseUrl: normalizeBaseUrl(baseUrl),
      username: username.trim(),
      appPassword: appPassword.trim(),
      createdAt: new Date().toISOString(),
    };
    sites.push(site);
    await writeSites(sites);
    res.status(201).json(maskSite(site));
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

app.get('/api/llm-settings', async (_req, res) => {
  try {
    const stored = await readLlmSettings();
    const eff = effectiveLlmKeys(stored);
    res.json({
      openaiConfigured: Boolean(eff.openai),
      geminiConfigured: Boolean(eff.gemini),
      openaiModel: stored.openaiModel || 'gpt-4o-mini',
      geminiModel: stored.geminiModel || 'gemini-2.0-flash',
    });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

app.post('/api/llm-settings', async (req, res) => {
  try {
    const prev = await readLlmSettings();
    const {
      openaiKey,
      geminiKey,
      openaiModel,
      geminiModel,
      clearOpenaiKey,
      clearGeminiKey,
    } = req.body || {};
    const next = { ...prev };
    if (clearOpenaiKey === true) next.openaiKey = '';
    else if (typeof openaiKey === 'string' && openaiKey.trim()) next.openaiKey = openaiKey.trim();
    if (clearGeminiKey === true) next.geminiKey = '';
    else if (typeof geminiKey === 'string' && geminiKey.trim()) next.geminiKey = geminiKey.trim();
    if (typeof openaiModel === 'string' && openaiModel.trim()) next.openaiModel = openaiModel.trim();
    if (typeof geminiModel === 'string' && geminiModel.trim()) next.geminiModel = geminiModel.trim();
    await writeLlmSettings(next);
    const eff = effectiveLlmKeys(next);
    res.json({
      ok: true,
      openaiConfigured: Boolean(eff.openai),
      geminiConfigured: Boolean(eff.gemini),
      openaiModel: next.openaiModel,
      geminiModel: next.geminiModel,
    });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

app.delete('/api/sites/:id', async (req, res) => {
  try {
    const sites = await readSites();
    const next = sites.filter((s) => s.id !== req.params.id);
    if (next.length === sites.length) return res.status(404).json({ error: 'Site tidak ditemukan.' });
    await writeSites(next);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

app.post('/api/publish', async (req, res) => {
  const {
    siteIds,
    title,
    content,
    excerpt,
    metaDescription,
    metaDescriptionKey,
    imageUrl,
    imageMetaKey,
    status = 'draft',
    useSpintax = true,
    llmProvider = 'none',
    openaiModel: reqOpenaiModel,
    geminiModel: reqGeminiModel,
  } = req.body || {};

  if (!Array.isArray(siteIds) || siteIds.length === 0) {
    return res.status(400).json({ error: 'Pilih minimal satu site.' });
  }
  if (!title?.trim()) {
    return res.status(400).json({ error: 'Judul wajib diisi.' });
  }

  const sites = await readSites();
  const selected = sites.filter((s) => siteIds.includes(s.id));
  if (selected.length !== siteIds.length) {
    return res.status(400).json({ error: 'Beberapa site ID tidak valid.' });
  }

  const llmStored = await readLlmSettings();
  const llmEff = effectiveLlmKeys(llmStored);
  const openaiModel = reqOpenaiModel?.trim() || llmEff.openaiModel;
  const geminiModel = reqGeminiModel?.trim() || llmEff.geminiModel;

  const spin = useSpintax !== false;
  const imgKey = (imageMetaKey || '_image_url').trim() || '_image_url';
  const metaDescKey = (metaDescriptionKey || '_yoast_wpseo_metadesc').trim();

  const results = [];

  for (const site of selected) {
    let finalTitle = title.trim();
    let finalContent = content || '';
    let finalExcerpt = excerpt?.trim() || '';
    let finalMetaDesc = metaDescription?.trim() || '';

    if (spin) {
      finalTitle = expandSpintax(finalTitle);
      finalContent = expandSpintax(finalContent);
      if (finalExcerpt) finalExcerpt = expandSpintax(finalExcerpt);
      if (finalMetaDesc) finalMetaDesc = expandSpintax(finalMetaDesc);
    }

    let variation = spin ? 'spintax' : 'none';

    if (llmProvider === 'openai') {
      if (!llmEff.openai) {
        const err = 'OpenAI: belum ada API key (tab Variasi & AI atau env OPENAI_API_KEY).';
        results.push({
          siteId: site.id,
          siteName: site.name,
          baseUrl: normalizeBaseUrl(site.baseUrl),
          ok: false,
          status: 0,
          postId: null,
          link: null,
          error: err,
          ms: 0,
          variation,
        });
        await appendLog({ type: 'publish', siteId: site.id, siteName: site.name, ok: false, error: err, title: finalTitle });
        continue;
      }
      try {
        const out = await rewriteWithOpenAI({
          apiKey: llmEff.openai,
          model: openaiModel,
          title: finalTitle,
          html: finalContent,
          siteName: site.name,
        });
        finalTitle = out.title;
        finalContent = out.html;
        variation = `${variation}+openai`;
      } catch (e) {
        const err = e.message || String(e);
        results.push({
          siteId: site.id,
          siteName: site.name,
          baseUrl: normalizeBaseUrl(site.baseUrl),
          ok: false,
          status: 0,
          postId: null,
          link: null,
          error: err,
          ms: 0,
          variation,
        });
        await appendLog({
          type: 'publish',
          siteId: site.id,
          siteName: site.name,
          ok: false,
          error: err,
          title: finalTitle,
          variation,
        });
        continue;
      }
    } else if (llmProvider === 'gemini') {
      if (!llmEff.gemini) {
        const err = 'Gemini: belum ada API key (tab Variasi & AI atau env GEMINI_API_KEY).';
        results.push({
          siteId: site.id,
          siteName: site.name,
          baseUrl: normalizeBaseUrl(site.baseUrl),
          ok: false,
          status: 0,
          postId: null,
          link: null,
          error: err,
          ms: 0,
          variation,
        });
        await appendLog({ type: 'publish', siteId: site.id, siteName: site.name, ok: false, error: err, title: finalTitle });
        continue;
      }
      try {
        const out = await rewriteWithGemini({
          apiKey: llmEff.gemini,
          model: geminiModel,
          title: finalTitle,
          html: finalContent,
          siteName: site.name,
        });
        finalTitle = out.title;
        finalContent = out.html;
        variation = `${variation}+gemini`;
      } catch (e) {
        const err = e.message || String(e);
        results.push({
          siteId: site.id,
          siteName: site.name,
          baseUrl: normalizeBaseUrl(site.baseUrl),
          ok: false,
          status: 0,
          postId: null,
          link: null,
          error: err,
          ms: 0,
          variation,
        });
        await appendLog({
          type: 'publish',
          siteId: site.id,
          siteName: site.name,
          ok: false,
          error: err,
          title: finalTitle,
          variation,
        });
        continue;
      }
    }

    const base = normalizeBaseUrl(site.baseUrl);
    const url = `${base}/wp-json/wp/v2/posts`;
    const body = {
      title: finalTitle,
      content: finalContent,
      status: status === 'publish' ? 'publish' : 'draft',
    };
    if (finalExcerpt) body.excerpt = finalExcerpt;

    const meta = {};
    if (imageUrl?.trim()) meta[imgKey] = imageUrl.trim();
    if (finalMetaDesc && metaDescKey) meta[metaDescKey] = finalMetaDesc;
    if (Object.keys(meta).length) body.meta = meta;

    const started = Date.now();
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: wpAuthHeader(site.username, site.appPassword),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });

      const text = await r.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        /* not json */
      }

      const ok = r.ok;
      const result = {
        siteId: site.id,
        siteName: site.name,
        baseUrl: base,
        ok,
        status: r.status,
        postId: json?.id ?? null,
        link: json?.link ?? null,
        error: ok ? null : json?.message || text.slice(0, 500),
        ms: Date.now() - started,
        variation,
      };
      results.push(result);
      await appendLog({ type: 'publish', ...result, title: finalTitle });
    } catch (e) {
      const result = {
        siteId: site.id,
        siteName: site.name,
        baseUrl: base,
        ok: false,
        status: 0,
        postId: null,
        link: null,
        error: e.message || String(e),
        ms: Date.now() - started,
        variation,
      };
      results.push(result);
      await appendLog({ type: 'publish', ...result, title: finalTitle });
    }
  }

  res.json({ results });
});

app.get('/api/logs', async (req, res) => {
  try {
    await ensureDataDir();
    let raw = '';
    try {
      raw = await fs.readFile(LOG_FILE, 'utf8');
    } catch {
      return res.json({ entries: [] });
    }
    const limit = Math.min(Number(req.query.limit) || 200, 1000);
    const lines = raw
      .trim()
      .split('\n')
      .filter(Boolean)
      .slice(-limit)
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .reverse();
    res.json({ entries: lines });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

async function attachProductionFrontend() {
  const indexHtml = path.join(DIST_DIR, 'index.html');
  try {
    await fs.access(indexHtml);
  } catch {
    console.log('Production UI: folder dist/ belum ada — jalankan npm run build, atau pakai npm run dev untuk lokal.');
    return;
  }
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(indexHtml, (err) => (err ? next(err) : undefined));
  });
  console.log('Production UI: melayani statis dari dist/');
}

await ensureDataDir();
await attachProductionFrontend();
app.listen(PORT, '0.0.0.0', () => {
  console.log(`WP dashboard http://0.0.0.0:${PORT}`);
});
