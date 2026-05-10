import { useCallback, useEffect, useState } from 'react';
import ContentEditor from './ContentEditor.jsx';

const tabs = [
  { id: 'compose', label: 'Tulis & kirim' },
  { id: 'sites', label: 'Site & kredensial' },
  { id: 'logs', label: 'Laporan / log' },
];

async function api(path, options = {}) {
  const r = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || r.statusText || 'Request gagal');
  return data;
}

export default function App() {
  const [tab, setTab] = useState('compose');
  const [sites, setSites] = useState([]);
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);

  const [selectedIds, setSelectedIds] = useState([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [metaDescriptionKey, setMetaDescriptionKey] = useState('_yoast_wpseo_metadesc');
  const [imageUrl, setImageUrl] = useState('');
  const [imageMetaKey, setImageMetaKey] = useState('featured_image_url');
  const [postStatus, setPostStatus] = useState('draft');

  const [newSite, setNewSite] = useState({
    name: '',
    baseUrl: '',
    username: '',
    appPassword: '',
  });

  const loadSites = useCallback(async () => {
    const data = await api('/api/sites');
    setSites(data);
  }, []);

  const loadLogs = useCallback(async () => {
    const data = await api('/api/logs?limit=300');
    setLogs(data.entries || []);
  }, []);

  useEffect(() => {
    loadSites().catch(() => setMessage({ type: 'err', text: 'Tidak bisa hubungi API. Jalankan npm run dev.' }));
  }, [loadSites]);

  useEffect(() => {
    if (tab === 'logs') loadLogs().catch(() => {});
  }, [tab, loadLogs]);

  const toggleSite = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const selectAllSites = () => {
    if (selectedIds.length === sites.length) setSelectedIds([]);
    else setSelectedIds(sites.map((s) => s.id));
  };

  const handleAddSite = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      await api('/api/sites', {
        method: 'POST',
        body: JSON.stringify(newSite),
      });
      setNewSite({ name: '', baseUrl: '', username: '', appPassword: '' });
      await loadSites();
      setMessage({ type: 'ok', text: 'Site tersimpan.' });
    } catch (err) {
      setMessage({ type: 'err', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteSite = async (id) => {
    if (!confirm('Hapus site ini?')) return;
    setLoading(true);
    try {
      await api(`/api/sites/${id}`, { method: 'DELETE' });
      setSelectedIds((p) => p.filter((x) => x !== id));
      await loadSites();
    } catch (err) {
      setMessage({ type: 'err', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  const handlePublish = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const data = await api('/api/publish', {
        method: 'POST',
        body: JSON.stringify({
          siteIds: selectedIds,
          title,
          content,
          excerpt,
          metaDescription,
          metaDescriptionKey,
          imageUrl,
          imageMetaKey,
          status: postStatus,
        }),
      });
      const failed = data.results.filter((r) => !r.ok);
      const ok = data.results.filter((r) => r.ok);
      setMessage({
        type: failed.length ? 'warn' : 'ok',
        text:
          failed.length === 0
            ? `Berhasil ke ${ok.length} site.`
            : `Sukses ${ok.length}, gagal ${failed.length}. Cek tab Log.`,
        results: data.results,
      });
      await loadLogs();
    } catch (err) {
      setMessage({ type: 'err', text: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex">
      <aside className="w-56 shrink-0 border-r border-surface-border bg-surface-raised flex flex-col">
        <div className="p-5 border-b border-surface-border">
          <h1 className="font-display font-semibold text-lg text-white tracking-tight">WP Multi Post</h1>
          <p className="text-xs text-slate-500 mt-1">App Password · REST</p>
        </div>
        <nav className="p-3 flex flex-col gap-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                tab === t.id
                  ? 'bg-accent/15 text-accent'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="mt-auto p-4 text-[11px] text-slate-600 leading-relaxed">
          Kredensial disimpan lokal di folder <code className="text-slate-500">data/</code>. Jangan commit.
        </div>
      </aside>

      <main className="flex-1 overflow-auto">
        <div className="max-w-3xl mx-auto px-8 py-10">
          {message && (
            <div
              className={`mb-6 rounded-xl px-4 py-3 text-sm border ${
                message.type === 'ok'
                  ? 'bg-emerald-950/40 border-emerald-800 text-emerald-200'
                  : message.type === 'warn'
                    ? 'bg-amber-950/40 border-amber-800 text-amber-200'
                    : 'bg-red-950/40 border-red-900 text-red-200'
              }`}
            >
              {message.text}
            </div>
          )}

          {tab === 'compose' && (
            <section className="space-y-8">
              <header>
                <h2 className="font-display text-2xl font-semibold text-white">Tulis & kirim</h2>
                <p className="text-slate-500 text-sm mt-1">
                  Pilih site, tulis di editor, lalu kirim. URL gambar tetap lewat custom field di bawah.
                </p>
              </header>

              <div className="rounded-2xl border border-surface-border bg-surface-raised p-5">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <span className="text-sm font-medium text-slate-300">Target site</span>
                  <button
                    type="button"
                    onClick={selectAllSites}
                    className="text-xs text-accent hover:underline"
                  >
                    {selectedIds.length === sites.length ? 'Reset pilihan' : 'Pilih semua'}
                  </button>
                </div>
                {sites.length === 0 ? (
                  <p className="text-sm text-slate-500">Belum ada site. Tambah di tab &quot;Site & kredensial&quot;.</p>
                ) : (
                  <ul className="space-y-2 max-h-40 overflow-y-auto scrollbar-thin pr-1">
                    {sites.map((s) => (
                      <li key={s.id}>
                        <label className="flex items-center gap-3 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(s.id)}
                            onChange={() => toggleSite(s.id)}
                            className="rounded border-surface-border bg-surface text-accent focus:ring-accent"
                          />
                          <span className="text-sm text-slate-300 group-hover:text-white">{s.name}</span>
                          <span className="text-xs text-slate-600 truncate">{s.baseUrl}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <form onSubmit={handlePublish} className="space-y-6">
                <div className="rounded-2xl border border-surface-border bg-surface-raised p-6 space-y-5">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
                      Judul
                    </label>
                    <input
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      className="w-full rounded-xl bg-surface border border-surface-border px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:border-accent focus:ring-1 focus:ring-accent outline-none"
                      placeholder="Judul artikel"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
                      Konten
                    </label>
                    <p className="text-[11px] text-slate-600 mb-2">
                      Editor sederhana (tebal, list, link, heading). Output tetap HTML untuk WordPress.
                    </p>
                    <ContentEditor
                      value={content}
                      onChange={setContent}
                      placeholder="Tulis isi artikel di sini…"
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
                        Excerpt (ringkasan WP)
                      </label>
                      <textarea
                        value={excerpt}
                        onChange={(e) => setExcerpt(e.target.value)}
                        rows={3}
                        className="w-full rounded-xl bg-surface border border-surface-border px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:border-accent outline-none"
                        placeholder="Tampil di tema sebagai excerpt"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
                        Meta description (SEO)
                      </label>
                      <textarea
                        value={metaDescription}
                        onChange={(e) => setMetaDescription(e.target.value)}
                        rows={3}
                        className="w-full rounded-xl bg-surface border border-surface-border px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:border-accent outline-none"
                        placeholder="Opsional — perlu meta key di WP"
                      />
                      <input
                        value={metaDescriptionKey}
                        onChange={(e) => setMetaDescriptionKey(e.target.value)}
                        className="mt-2 w-full rounded-lg bg-surface border border-surface-border px-3 py-2 text-xs text-slate-300"
                        placeholder="Meta key (default Yoast)"
                      />
                    </div>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
                        URL gambar
                      </label>
                      <input
                        value={imageUrl}
                        onChange={(e) => setImageUrl(e.target.value)}
                        className="w-full rounded-xl bg-surface border border-surface-border px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:border-accent outline-none"
                        placeholder="https://..."
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
                        Custom field (meta key) untuk gambar
                      </label>
                      <input
                        value={imageMetaKey}
                        onChange={(e) => setImageMetaKey(e.target.value)}
                        className="w-full rounded-xl bg-surface border border-surface-border px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:border-accent outline-none"
                        placeholder="featured_image_url"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 pt-2">
                    <label className="text-sm text-slate-400">Status</label>
                    <select
                      value={postStatus}
                      onChange={(e) => setPostStatus(e.target.value)}
                      className="rounded-lg bg-surface border border-surface-border px-3 py-2 text-sm text-white"
                    >
                      <option value="draft">Draft</option>
                      <option value="publish">Publish</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || selectedIds.length === 0}
                  className="w-full sm:w-auto rounded-xl bg-accent hover:bg-sky-500 disabled:opacity-40 disabled:pointer-events-none text-surface font-semibold px-8 py-3.5 text-sm transition-colors"
                >
                  {loading ? 'Mengirim…' : 'Kirim ke WordPress'}
                </button>
              </form>

              <p className="text-xs text-slate-600 leading-relaxed">
                Meta gambar & SEO hanya tersimpan jika key tersebut didaftarkan di WP dengan{' '}
                <code className="text-slate-500">show_in_rest =&gt; true</code> (snippet PHP atau plugin). Kalau
                gagal 400, cek key atau pakai plugin ACF/Yoast dengan REST.
              </p>
            </section>
          )}

          {tab === 'sites' && (
            <section className="space-y-8">
              <header>
                <h2 className="font-display text-2xl font-semibold text-white">Site & kredensial</h2>
                <p className="text-slate-500 text-sm mt-1">Application Password dari WP: Users → profil → Application Passwords.</p>
              </header>

              <form
                onSubmit={handleAddSite}
                className="rounded-2xl border border-surface-border bg-surface-raised p-6 grid sm:grid-cols-2 gap-4"
              >
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-400 mb-2">Nama (opsional)</label>
                  <input
                    value={newSite.name}
                    onChange={(e) => setNewSite((p) => ({ ...p, name: e.target.value }))}
                    className="w-full rounded-xl bg-surface border border-surface-border px-4 py-3 text-sm text-white outline-none focus:border-accent"
                    placeholder="Blog utama"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-400 mb-2">URL site</label>
                  <input
                    value={newSite.baseUrl}
                    onChange={(e) => setNewSite((p) => ({ ...p, baseUrl: e.target.value }))}
                    className="w-full rounded-xl bg-surface border border-surface-border px-4 py-3 text-sm text-white outline-none focus:border-accent"
                    placeholder="https://blogkamu.com"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-2">Username WP</label>
                  <input
                    value={newSite.username}
                    onChange={(e) => setNewSite((p) => ({ ...p, username: e.target.value }))}
                    className="w-full rounded-xl bg-surface border border-surface-border px-4 py-3 text-sm text-white outline-none focus:border-accent"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-2">Application password</label>
                  <input
                    type="password"
                    value={newSite.appPassword}
                    onChange={(e) => setNewSite((p) => ({ ...p, appPassword: e.target.value }))}
                    className="w-full rounded-xl bg-surface border border-surface-border px-4 py-3 text-sm text-white outline-none focus:border-accent"
                    autoComplete="new-password"
                    required
                  />
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={loading}
                    className="rounded-xl bg-white/10 hover:bg-white/15 border border-surface-border px-6 py-2.5 text-sm font-medium text-white disabled:opacity-40"
                  >
                    Simpan site
                  </button>
                </div>
              </form>

              <ul className="space-y-3">
                {sites.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center justify-between gap-4 rounded-xl border border-surface-border bg-surface-raised px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-200 truncate">{s.name}</p>
                      <p className="text-xs text-slate-500 truncate">{s.baseUrl}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSite(s.id)}
                      className="shrink-0 text-xs text-red-400 hover:text-red-300"
                    >
                      Hapus
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {tab === 'logs' && (
            <section className="space-y-6">
              <header className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-white">Laporan / log</h2>
                  <p className="text-slate-500 text-sm mt-1">Riwayat publish ke semua site.</p>
                </div>
                <button
                  type="button"
                  onClick={() => loadLogs()}
                  className="text-sm text-accent hover:underline"
                >
                  Refresh
                </button>
              </header>

              <div className="rounded-2xl border border-surface-border overflow-hidden">
                <div className="overflow-x-auto max-h-[70vh] overflow-y-auto scrollbar-thin">
                  <table className="w-full text-sm">
                    <thead className="bg-surface-raised sticky top-0 z-10">
                      <tr className="text-left text-xs text-slate-500 uppercase tracking-wide">
                        <th className="px-4 py-3 font-medium">Waktu</th>
                        <th className="px-4 py-3 font-medium">Site</th>
                        <th className="px-4 py-3 font-medium">Judul</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Link</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-border">
                      {logs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                            Belum ada log.
                          </td>
                        </tr>
                      ) : (
                        logs.map((row, i) => (
                          <tr key={i} className="bg-surface/50 hover:bg-surface-raised/80">
                            <td className="px-4 py-3 text-slate-500 whitespace-nowrap text-xs">
                              {row.at ? new Date(row.at).toLocaleString('id-ID') : '—'}
                            </td>
                            <td className="px-4 py-3 text-slate-300">{row.siteName}</td>
                            <td className="px-4 py-3 text-slate-400 max-w-[200px] truncate">{row.title}</td>
                            <td className="px-4 py-3">
                              {row.ok ? (
                                <span className="text-emerald-400 text-xs">OK {row.postId ? `#${row.postId}` : ''}</span>
                              ) : (
                                <span className="text-red-400 text-xs" title={row.error}>
                                  Gagal {row.status ? `(${row.status})` : ''}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {row.link ? (
                                <a
                                  href={row.link}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-accent text-xs hover:underline truncate max-w-[140px] inline-block align-bottom"
                                >
                                  buka
                                </a>
                              ) : (
                                <span className="text-slate-600">—</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
