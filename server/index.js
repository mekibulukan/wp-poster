import express from 'express';
import cors from 'cors';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { nanoid } from 'nanoid';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIST_DIR = path.join(ROOT, 'dist');
const DATA_DIR = path.join(ROOT, 'data');
const SITES_FILE = path.join(DATA_DIR, 'sites.json');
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
app.use(express.json({ limit: '2mb' }));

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

  const imgKey = (imageMetaKey || '_image_url').trim() || '_image_url';
  const metaDescKey = (metaDescriptionKey || '_yoast_wpseo_metadesc').trim();

  const results = [];

  for (const site of selected) {
    const base = normalizeBaseUrl(site.baseUrl);
    const url = `${base}/wp-json/wp/v2/posts`;
    const body = {
      title: title.trim(),
      content: content || '',
      status: status === 'publish' ? 'publish' : 'draft',
    };
    if (excerpt?.trim()) body.excerpt = excerpt.trim();

    const meta = {};
    if (imageUrl?.trim()) meta[imgKey] = imageUrl.trim();
    if (metaDescription?.trim() && metaDescKey) meta[metaDescKey] = metaDescription.trim();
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
      };
      results.push(result);
      await appendLog({ type: 'publish', ...result, title: title.trim() });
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
      };
      results.push(result);
      await appendLog({ type: 'publish', ...result, title: title.trim() });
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
