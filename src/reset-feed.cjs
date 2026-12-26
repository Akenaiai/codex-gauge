'use strict';
const { EventEmitter } = require('node:events');
const crypto = require('node:crypto');
const SOURCES = Object.freeze({
  codex: Object.freeze({ id: 'codex', label: 'Codex', url: 'https://aihot.news/api/v1/codex-resets/recent', page: 'https://aihot.news/codex-reset' }),
  antigravity: Object.freeze({ id: 'antigravity', label: 'Antigravity', url: 'https://aihot.news/api/v1/antigravity-resets/recent', page: 'https://aihot.news/antigravity-reset' }),
});
const DEFAULT_SOURCES = Object.freeze(['codex', 'antigravity']);
const PAGE = SOURCES.codex.page;
const POLL = 5 * 60000;
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
const short = (value, max = 160) => typeof value === 'string' ? value.replace(/[\u0000-\u001f]/g, ' ').slice(0, max) : '';
function normalizeSources(list) {
  if (!Array.isArray(list)) return [...DEFAULT_SOURCES];
  const valid = new Set(list.filter(id => typeof id === 'string' && Object.prototype.hasOwnProperty.call(SOURCES, id)));
  return DEFAULT_SOURCES.filter(id => valid.has(id));
}
function sourceLink(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && ['x.com', 'twitter.com'].includes(u.hostname) && /^\/[a-zA-Z0-9_]+\/status\/\d+$/.test(u.pathname) && !u.username && !u.password && !u.port ? u.origin + u.pathname : null; }
  catch { return null; }
}
function formatScope(presentation, fallback) {
  const audience = short(presentation.audienceZh || presentation.scopeLabel || fallback, 120);
  const products = short(presentation.productsZh, 60);
  if (audience && products && !audience.includes(products)) return short(`${audience} · ${products}`, 160);
  return audience || products;
}
function parseFeed(data, now = Date.now(), source = SOURCES.codex) {
  const meta = typeof source === 'string' ? (SOURCES[source] || SOURCES.codex) : (source || SOURCES.codex);
  const monitorHealthy = !data?.outage && data?.monitor?.status === 'healthy';
  if (data?.schemaVersion !== 1 || !Array.isArray(data.events) || data.events.length > 100 || !timestamp(data.checkedAt) ||
      timestamp(data.checkedAt) > now + 60000 || (data.events.length === 0 && !monitorHealthy)) throw new Error('invalid_feed');
  const events = data.events.flatMap(e => {
    if (!e || !['direct_reset', 'reset_credit'].includes(e.type) || !['announced', 'confirmed'].includes(e.status) || typeof e.id !== 'string') return [];
    const updatedAt = timestamp(e.updatedAt) || timestamp(e.createdAt);
    if (!updatedAt || updatedAt > now + 60000) return [];
    const presentation = e.presentation || {};
    const kindKnown = presentation.kindExplicit === true;
    const scopeKnown = presentation.scopeKnown === true;
    const precision = ['exact', 'deadline', 'window', 'date', 'approximate'].includes(e.schedule?.precision) ? e.schedule.precision : null;
    const from = timestamp(e.schedule?.from), until = timestamp(e.schedule?.through);
    const posts = (Array.isArray(e.posts) ? e.posts : []).slice(0, 10);
    const post = posts.find(p => sourceLink(p.url));
    const eventId = meta.id === 'codex' ? hash(e.id) : hash(`${meta.id}:${e.id}`);
    const event = { id: eventId, provider: meta.id, providerLabel: meta.label, type: e.type, status: e.status, kindKnown, scopeKnown,
      scope: formatScope(presentation, e.scope),
      precision, from: precision ? from : null, until: precision && until && (!from || until >= from) ? until : null,
      timeInferred: presentation.timeInferred === true || !precision || ['date', 'approximate'].includes(precision),
      updatedAt, confirmation: ['source_post', 'receipt_review'].includes(e.confirmationBasis) ? e.confirmationBasis : 'unknown',
      sourceUrl: post ? sourceLink(post.url) : null, pageUrl: meta.page };
    event.signature = hash(JSON.stringify([meta.id, e.type, e.status, event.kindKnown, event.scopeKnown, event.scope,
      event.precision, event.from, event.until, event.timeInferred, event.confirmation, posts.map(p => short(p.id))]));
    return [event];
  });
  if (data.events.length > 0 && !events.length) throw new Error('invalid_feed');
  return { events: events.slice(0, 20), checkedAt: timestamp(data.monitor?.lastVerifiedAt) || timestamp(data.checkedAt),
    fetchedAt: now, sourceHealthy: !data.outage && (!data.monitor || data.monitor.status === 'healthy') };
}
class ResetFeed extends EventEmitter {
  constructor({ request = fetch, clock = Date.now, sources = DEFAULT_SOURCES } = {}) {
    super();
    this.request = request; this.clock = clock; this.status = 'disabled'; this.active = false;
    this.entries = new Map();
    this.sourceIds = normalizeSources(sources);
    this._syncEntries();
  }
  get nextAt() {
    const times = [...this.entries.values()].map(e => e.nextAt).filter(n => n > 0);
    return times.length ? Math.min(...times) : 0;
  }
  _syncEntries() {
    for (const [id, entry] of this.entries) {
      if (!this.sourceIds.includes(id)) {
        clearTimeout(entry.timer); entry.controller?.abort(); this.entries.delete(id);
      }
    }
    for (const id of this.sourceIds) {
      if (!this.entries.has(id)) {
        this.entries.set(id, { source: SOURCES[id], status: 'disabled', snapshot: null, etag: null, nextAt: 0, busy: false, controller: null, timer: null });
      }
    }
  }
  setSources(sources) {
    const next = normalizeSources(sources);
    if (next.length === this.sourceIds.length && next.every((id, i) => id === this.sourceIds[i])) return;
    this.sourceIds = next;
    this._syncEntries();
    this._recomputeStatus();
    if (this.active) {
      if (this.sourceIds.length) this.refresh();
      else this.emit('state');
    } else this.emit('state');
  }
  _recomputeStatus() {
    if (!this.active || !this.entries.size) { this.status = 'disabled'; return; }
    const statuses = [...this.entries.values()].map(e => e.status);
    if (statuses.some(s => s === 'ready')) this.status = 'ready';
    else if (statuses.some(s => s === 'offline')) this.status = 'offline';
    else this.status = 'connecting';
  }
  state() {
    const list = [...this.entries.values()];
    const events = list.flatMap(e => e.snapshot?.events || [])
      .sort((a, b) => (a.status === 'announced' ? 0 : 1) - (b.status === 'announced' ? 0 : 1) || b.updatedAt - a.updatedAt)
      .slice(0, 20);
    const ready = list.filter(e => e.status === 'ready' && e.snapshot);
    const pool = ready.length ? ready : list.filter(e => e.snapshot);
    const checkedAt = pool.length ? Math.max(...pool.map(e => e.snapshot.checkedAt || 0)) || null : null;
    const fetchedAt = pool.length ? Math.max(...pool.map(e => e.snapshot.fetchedAt || 0)) || null : null;
    const sources = Object.fromEntries(list.map(e => [e.source.id, { status: e.status, checkedAt: e.snapshot?.checkedAt || null, fetchedAt: e.snapshot?.fetchedAt || null }]));
    return { status: this.status, events, checkedAt, fetchedAt, sources };
  }
  setActive(active) {
    if (this.active === active) return;
    this.active = active;
    if (active) {
      if (this.entries.size) this.refresh();
      else { this.status = 'disabled'; this.emit('state'); }
    } else {
      for (const entry of this.entries.values()) {
        clearTimeout(entry.timer); entry.controller?.abort(); entry.status = 'disabled';
      }
      this.status = 'disabled'; this.emit('state');
    }
  }
  async _refreshSource(entry) {
    if (!this.active || entry.busy || !this.entries.has(entry.source.id)) return;
    clearTimeout(entry.timer);
    if (this.clock() < entry.nextAt) {
      entry.timer = setTimeout(() => this._refreshSource(entry), entry.nextAt - this.clock());
      return;
    }
    entry.busy = true; entry.controller = new AbortController();
    const timeout = setTimeout(() => entry.controller.abort(), 12000);
    entry.nextAt = this.clock() + POLL;
    try {
      const headers = { Accept: 'application/json', 'User-Agent': 'Codex-Gauge/0.2.0 (+https://github.com/Akenaiai/codex-gauge)' };
      if (entry.etag) headers['If-None-Match'] = entry.etag;
      const response = await this.request(entry.source.url, { headers, signal: entry.controller.signal, redirect: 'error', credentials: 'omit' });
      const retry = response.headers.get('retry-after');
      if (retry) entry.nextAt = Math.max(entry.nextAt, /^\d+$/.test(retry) ? this.clock() + Number(retry) * 1000 : Date.parse(retry) || 0);
      const maxAge = /(?:^|,)\s*max-age=(\d+)/i.exec(response.headers.get('cache-control') || '');
      if (maxAge) entry.nextAt = Math.max(entry.nextAt, this.clock() + Number(maxAge[1]) * 1000);
      if (response.status === 304 && entry.snapshot) entry.snapshot.fetchedAt = this.clock();
      else {
        if (!response.ok) throw new Error('feed_unavailable');
        const raw = await response.text();
        if (raw.length > 500000) throw new Error('invalid_feed');
        const snapshot = parseFeed(JSON.parse(raw), this.clock(), entry.source);
        if (!this.active || !this.entries.has(entry.source.id)) return;
        entry.snapshot = snapshot; entry.etag = response.headers.get('etag');
      }
      entry.status = entry.snapshot?.sourceHealthy ? 'ready' : 'offline';
    } catch { if (this.active && this.entries.has(entry.source.id)) entry.status = 'offline'; }
    finally {
      clearTimeout(timeout); entry.busy = false;
      if (this.active && this.entries.has(entry.source.id)) {
        this._recomputeStatus();
        this.emit('state');
        entry.timer = setTimeout(() => this._refreshSource(entry), Math.max(1000, entry.nextAt - this.clock()));
      }
    }
  }
  async refresh() {
    if (!this.active || !this.entries.size) return;
    await Promise.allSettled([...this.entries.values()].map(entry => this._refreshSource(entry)));
  }
  stop() { this.setActive(false); }
}
module.exports = { ResetFeed, parseFeed, sourceLink, PAGE, SOURCES, DEFAULT_SOURCES, normalizeSources };
