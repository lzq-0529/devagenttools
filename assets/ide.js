/* QingJiao Dev — Full-Viewport IDE Split-Pane Workbench Engine (Zero Dependencies) */
(function () {
  'use strict';

  const DATA = window.__QINGJIAO_DEV__ || { tools: [], comparisons: [], affiliates: {}, pageType: 'workbench', initialTool: 'json-schema-and-csv-converter' };
  const TOOLS_BY_SLUG = new Map(DATA.tools.map((t) => [t.slug, t]));

  /* ==================== HELPERS ==================== */
  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(2) + ' MB';
  }

  function utf8Bytes(str) {
    return new TextEncoder().encode(str || '').length;
  }

  function formatMs(ms) {
    if (ms < 0.1) return '0.1 ms';
    if (ms < 10) return ms.toFixed(1) + ' ms';
    return Math.round(ms) + ' ms';
  }

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const clean = b64.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = clean.length % 4 ? clean + '='.repeat(4 - (clean.length % 4)) : clean;
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }

  async function digestHex(algo, text) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('WebCrypto subtle API requires HTTPS or localhost');
    }
    const buf = await window.crypto.subtle.digest(algo, new TextEncoder().encode(text));
    const arr = Array.from(new Uint8Array(buf));
    return {
      hex: arr.map((b) => b.toString(16).padStart(2, '0')).join(''),
      b64: btoa(String.fromCharCode.apply(null, arr)),
      bits: arr.length * 8
    };
  }

  function copyToClipboard(text, btn) {
    const done = () => {
      if (!btn) return;
      const orig = btn.innerHTML;
      btn.classList.add('success');
      btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg><span>Copied</span>';
      setTimeout(() => {
        btn.classList.remove('success');
        btn.innerHTML = orig;
      }, 1500);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, cb) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); cb(); } catch (_) {}
    document.body.removeChild(ta);
  }

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ==================== RAY.SO SYNTAX HIGHLIGHTER ==================== */
  function highlightJsonLine(line) {
    const re = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?|[{}\[\],:])/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(line)) !== null) {
      if (m.index > last) out += escHtml(line.slice(last, m.index));
      const tok = m[0];
      if (tok[0] === '"') {
        if (m[2]) {
          const keyPart = tok.slice(0, tok.length - m[2].length);
          out += '<span class="tok-key">' + escHtml(keyPart) + '</span><span class="tok-punct">' + escHtml(m[2]) + '</span>';
        } else {
          out += '<span class="tok-str">' + escHtml(tok) + '</span>';
        }
      } else if (/^(true|false|null)$/.test(tok)) {
        out += '<span class="tok-bool">' + escHtml(tok) + '</span>';
      } else if (/^[{}\[\],:]$/.test(tok)) {
        out += '<span class="tok-punct">' + escHtml(tok) + '</span>';
      } else {
        out += '<span class="tok-num">' + escHtml(tok) + '</span>';
      }
      last = m.index + tok.length;
    }
    if (last < line.length) out += escHtml(line.slice(last));
    return out || ' ';
  }

  function highlightYamlLine(line) {
    if (/^\s*#/.test(line)) return '<span class="tok-comment">' + escHtml(line) + '</span>';
    const m = line.match(/^(\s*-?\s*)([A-Za-z0-9_.-]+)(:)(\s*)(.*)$/);
    if (!m) return escHtml(line) || ' ';
    const [, indent, key, colon, sp, val] = m;
    let vHtml = escHtml(val);
    if (/^['"].*['"]$/.test(val)) vHtml = '<span class="tok-str">' + escHtml(val) + '</span>';
    else if (/^(true|false|null)$/i.test(val)) vHtml = '<span class="tok-bool">' + escHtml(val) + '</span>';
    else if (/^-?\d+(\.\d+)?$/.test(val)) vHtml = '<span class="tok-num">' + escHtml(val) + '</span>';
    return escHtml(indent) + '<span class="tok-key">' + escHtml(key) + '</span><span class="tok-punct">' + colon + '</span>' + escHtml(sp) + vHtml;
  }

  function highlightCsvLine(line, idx) {
    if (idx === 0) return '<span class="tok-key">' + escHtml(line) + '</span>';
    return escHtml(line).replace(/("[^"]*")/g, '<span class="tok-str">$1</span>');
  }

  function highlightShellLine(line) {
    if (/^\s*#/.test(line)) return '<span class="tok-comment">' + escHtml(line) + '</span>';
    return escHtml(line)
      .replace(/\b(npx|node|python3|curl|export|env)\b/g, '<span class="tok-bool">$1</span>')
      .replace(/(--?[a-zA-Z0-9_-]+)/g, '<span class="tok-key">$1</span>')
      .replace(/("[^"]*"|'[^']*')/g, '<span class="tok-str">$1</span>');
  }

  function renderCodeViewer(text, lang) {
    const lines = String(text == null ? '' : text).split('\n');
    const htmlLines = lines.map((line, idx) => {
      let highlighted;
      if (lang === 'json') highlighted = highlightJsonLine(line);
      else if (lang === 'yaml') highlighted = highlightYamlLine(line);
      else if (lang === 'csv') highlighted = highlightCsvLine(line, idx);
      else if (lang === 'sh') highlighted = highlightShellLine(line);
      else highlighted = escHtml(line) || ' ';
      return '<div class="code-line"><span class="line-num">' + (idx + 1) + '</span><span class="line-code">' + highlighted + '</span></div>';
    });
    return '<div class="code-viewer">' + htmlLines.join('') + '</div>';
  }

  function syncLineGutter(textarea, gutterEl) {
    if (!textarea || !gutterEl) return;
    const count = (textarea.value || '').split('\n').length;
    let nums = '';
    for (let i = 1; i <= Math.max(count, 16); i++) nums += i + '\n';
    gutterEl.textContent = nums;
  }

  function bindCodeEditor(textarea, gutterEl, onInput) {
    if (!textarea) return;
    syncLineGutter(textarea, gutterEl);
    textarea.addEventListener('input', () => {
      syncLineGutter(textarea, gutterEl);
      onInput();
    });
    textarea.addEventListener('scroll', () => {
      if (gutterEl) gutterEl.scrollTop = textarea.scrollTop;
    });
    textarea.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value = textarea.value.slice(0, s) + '  ' + textarea.value.slice(end);
        textarea.selectionStart = textarea.selectionEnd = s + 2;
        syncLineGutter(textarea, gutterEl);
        onInput();
      }
    });
  }

  /* ==================== JSON SCHEMA INFERENCE ==================== */
  function inferSchema(val) {
    if (val === null) return { type: 'null' };
    if (Array.isArray(val)) {
      if (!val.length) return { type: 'array', items: {} };
      const first = inferSchema(val[0]);
      if (first.type === 'object') {
        const merged = { type: 'object', properties: {}, required: [] };
        const counts = {};
        val.forEach((item) => {
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            Object.entries(item).forEach(([k, v]) => {
              counts[k] = (counts[k] || 0) + 1;
              if (!merged.properties[k]) merged.properties[k] = inferSchema(v);
            });
          }
        });
        merged.required = Object.keys(merged.properties).filter((k) => counts[k] === val.length);
        return { type: 'array', items: merged };
      }
      return { type: 'array', items: first };
    }
    if (typeof val === 'object') {
      const props = {};
      Object.entries(val).forEach(([k, v]) => { props[k] = inferSchema(v); });
      return { type: 'object', properties: props, required: Object.keys(props) };
    }
    if (typeof val === 'number') return { type: Number.isInteger(val) ? 'integer' : 'number' };
    if (typeof val === 'boolean') return { type: 'boolean' };
    if (typeof val === 'string') {
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(val)) return { type: 'string', format: 'date-time' };
      if (/^https?:\/\//.test(val)) return { type: 'string', format: 'uri' };
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) return { type: 'string', format: 'email' };
      return { type: 'string' };
    }
    return {};
  }

  function flattenObject(obj, prefix, out) {
    out = out || {};
    if (!obj || typeof obj !== 'object') return out;
    Object.entries(obj).forEach(([k, v]) => {
      const key = prefix ? prefix + '.' + k : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) flattenObject(v, key, out);
      else if (Array.isArray(v)) out[key] = JSON.stringify(v);
      else out[key] = v;
    });
    return out;
  }

  /* ==================== CRON PARSER & NEXT 5 UTC RUNS ==================== */
  function parseCronField(field, min, max, isDow) {
    const allowed = new Set();
    const parts = field.split(',');
    for (const raw of parts) {
      const p = raw.trim();
      if (!p) return null;
      const stepMatch = p.split('/');
      if (stepMatch.length > 2) return null;
      const base = stepMatch[0];
      const step = stepMatch[1] !== undefined ? parseInt(stepMatch[1], 10) : 1;
      if (!Number.isInteger(step) || step <= 0) return null;
      let start = min;
      let end = max;
      if (base !== '*') {
        if (base.includes('-')) {
          const [a, b] = base.split('-').map((x) => parseInt(x, 10));
          if (!Number.isInteger(a) || !Number.isInteger(b) || a > b) return null;
          start = a;
          end = b;
        } else {
          const v = parseInt(base, 10);
          if (!Number.isInteger(v)) return null;
          start = v;
          end = stepMatch[1] !== undefined ? max : v;
        }
      }
      if (start < min || end > (isDow ? 7 : max)) return null;
      for (let i = start; i <= end; i += step) {
        allowed.add(isDow && i === 7 ? 0 : i);
      }
    }
    return allowed.size ? allowed : null;
  }

  const DOW_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MON_NAMES = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function describeCron(parts) {
    const [m, h, dom, mon, dow] = parts;
    let timePart = '';
    if (m === '*' && h === '*') timePart = 'Every minute';
    else if (m.startsWith('*/') && h === '*') timePart = 'Every ' + m.slice(2) + ' minutes';
    else if (/^\d+$/.test(m) && h === '*') timePart = 'At minute ' + m.padStart(2, '0') + ' past every hour';
    else if (/^\d+$/.test(m) && h.startsWith('*/')) timePart = 'Every ' + h.slice(2) + ' hours at :' + m.padStart(2, '0') + ' UTC';
    else if (/^\d+$/.test(m) && /^[\d,]+$/.test(h)) {
      const hrs = h.split(',').map((x) => x.padStart(2, '0') + ':' + m.padStart(2, '0')).join(' and ');
      timePart = 'At ' + hrs + ' UTC';
    } else {
      timePart = 'At minute ' + m + ', hour ' + h + ' UTC';
    }
    const clauses = [timePart];
    if (dom !== '*') clauses.push('on day ' + dom + ' of the month');
    if (mon !== '*') {
      const mText = mon.split(',').map((x) => MON_NAMES[parseInt(x, 10)] || x).join(', ');
      clauses.push('in ' + mText);
    }
    if (dow !== '*') {
      const dText = dow.split(',').map((x) => {
        if (x.includes('-')) {
          const [a, b] = x.split('-').map((n) => parseInt(n, 10));
          return (DOW_NAMES[a % 7] || a) + '–' + (DOW_NAMES[b % 7] || b);
        }
        const n = parseInt(x, 10);
        return Number.isInteger(n) ? DOW_NAMES[n % 7] : x;
      }).join(', ');
      clauses.push('on ' + dText);
    } else if (dom === '*' && mon === '*') {
      clauses.push('every day');
    }
    return clauses.join(' ');
  }

  function nextCronRuns(parts, count) {
    const [mf, hf, domf, monf, dowf] = parts;
    const mins = parseCronField(mf, 0, 59, false);
    const hrs = parseCronField(hf, 0, 23, false);
    const doms = parseCronField(domf, 1, 31, false);
    const mons = parseCronField(monf, 1, 12, false);
    const dows = parseCronField(dowf, 0, 7, true);
    if (!mins || !hrs || !doms || !mons || !dows) return null;

    const results = [];
    const cursor = new Date();
    cursor.setUTCSeconds(0, 0);
    cursor.setUTCMinutes(cursor.getUTCMinutes() + 1);
    const maxIter = 525600; // 1 year in minutes
    for (let i = 0; i < maxIter && results.length < count; i++) {
      const mo = cursor.getUTCMonth() + 1;
      if (!mons.has(mo)) {
        cursor.setUTCMonth(cursor.getUTCMonth() + 1, 1);
        cursor.setUTCHours(0, 0, 0, 0);
        continue;
      }
      const domOk = doms.has(cursor.getUTCDate());
      const dowOk = dows.has(cursor.getUTCDay());
      const dayMatch = (domf === '*' && dowf === '*') ? true : (domf === '*' ? dowOk : (dowf === '*' ? domOk : (domOk || dowOk)));
      if (!dayMatch) {
        cursor.setUTCDate(cursor.getUTCDate() + 1);
        cursor.setUTCHours(0, 0, 0, 0);
        continue;
      }
      if (!hrs.has(cursor.getUTCHours())) {
        cursor.setUTCHours(cursor.getUTCHours() + 1, 0, 0, 0);
        continue;
      }
      if (mins.has(cursor.getUTCMinutes())) {
        results.push(new Date(cursor.getTime()));
      }
      cursor.setUTCMinutes(cursor.getUTCMinutes() + 1);
    }
    return results;
  }

  function relativeTime(targetDate) {
    const diffMs = targetDate.getTime() - Date.now();
    const abs = Math.abs(diffMs);
    const mins = Math.round(abs / 60000);
    const hrs = Math.floor(mins / 60);
    const days = Math.floor(hrs / 24);
    let str;
    if (days >= 365) str = Math.floor(days / 365) + 'y ' + (days % 365) + 'd';
    else if (days > 0) str = days + 'd ' + (hrs % 24) + 'h';
    else if (hrs > 0) str = hrs + 'h ' + (mins % 60) + 'm';
    else str = mins + 'm';
    return diffMs >= 0 ? 'in ' + str : str + ' ago';
  }

  /* ==================== 9 INTERACTIVE IDE TOOLS ==================== */
  const TOOL_MODULES = {
    json_tool: {
      tabs: [
        { id: 'pretty', label: 'Pretty' },
        { id: 'csv', label: 'CSV' },
        { id: 'schema', label: 'JSON Schema' },
        { id: 'minify', label: 'Minify' }
      ],
      presets: [
        {
          label: 'MCP Tool Payload',
          value: JSON.stringify([
            { id: 'sec:8k-9042', agency: 'SEC EDGAR', ticker: 'NVDA', severity: 'HIGH', verified: true, tokens: 1420, publishedAt: '2026-12-16T14:30:00Z' },
            { id: 'fda:rec-318', agency: 'openFDA', ticker: null, severity: 'MEDIUM', verified: true, tokens: 890, publishedAt: '2026-12-16T19:05:00Z' },
            { id: 'cisa:kev-77', agency: 'CISA KEV', ticker: 'CVE-2026-147577', severity: 'CRITICAL', verified: true, tokens: 640, publishedAt: '2026-12-17T01:15:00Z' }
          ], null, 2)
        },
        {
          label: 'Agent Manifest',
          value: JSON.stringify({
            name: 'qingjiao-compliance-agent',
            version: '2.4.0',
            privacyMode: 'fail-closed',
            maxContextTokens: 200000,
            promptCaching: true,
            tools: ['sec_8k_filings', 'cisa_kev_alerts', 'fda_recalls'],
            pricing: { currency: 'USD', perEvent: 0.01 }
          }, null, 2)
        },
        {
          label: 'Minified Input',
          value: '[{"event":"actor_run","runs":5000,"netUsd":410.0,"profitable":true},{"event":"mcp_call","runs":18200,"netUsd":1492.4,"profitable":true}]'
        }
      ],
      mount(ctx) {
        ctx.inputBody.innerHTML =
          '<div class="code-editor-wrap">' +
            '<div class="editor-gutter" id="edGutter"></div>' +
            '<textarea id="edInput" class="editor-textarea" spellcheck="false" placeholder="Paste JSON object or array..."></textarea>' +
          '</div>';
        const ta = ctx.inputBody.querySelector('#edInput');
        const gutter = ctx.inputBody.querySelector('#edGutter');
        ta.value = this.presets[0].value;
        ctx.setPreset = (p) => { ta.value = p.value; syncLineGutter(ta, gutter); run(); };
        ctx.clearInput = () => { ta.value = ''; syncLineGutter(ta, gutter); run(); };
        ctx.resetSample = () => { ta.value = this.presets[0].value; syncLineGutter(ta, gutter); run(); };

        const run = () => {
          const t0 = performance.now();
          const raw = ta.value;
          const lines = raw ? raw.split('\n').length : 0;
          ctx.setInputMeta(raw.length.toLocaleString() + ' chars · ' + lines + ' lines · ' + formatBytes(utf8Bytes(raw)));
          if (!raw.trim()) {
            ctx.setOutput('', 'empty.json', 'application/json', '<div class="visual-output"><div class="status-banner warn">Paste valid JSON on the left pane to inspect, convert to CSV, or infer a Draft 2020-12 JSON Schema.</div></div>', performance.now() - t0, false);
            return;
          }
          try {
            const parsed = JSON.parse(raw);
            let outText = '';
            let lang = 'json';
            let ext = 'json';
            let mime = 'application/json';

            if (ctx.activeTab === 'pretty') {
              outText = JSON.stringify(parsed, null, 2);
            } else if (ctx.activeTab === 'minify') {
              outText = JSON.stringify(parsed);
              ext = 'min.json';
            } else if (ctx.activeTab === 'csv') {
              const arr = (Array.isArray(parsed) ? parsed : [parsed]).map((row) => flattenObject(row));
              const keys = [...new Set(arr.flatMap((o) => Object.keys(o)))];
              const escCsv = (v) => {
                const s = v === null || v === undefined ? '' : String(v);
                return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
              };
              outText = [keys.map(escCsv).join(','), ...arr.map((r) => keys.map((k) => escCsv(r[k])).join(','))].join('\n');
              lang = 'csv';
              ext = 'csv';
              mime = 'text/csv';
            } else if (ctx.activeTab === 'schema') {
              const schema = Object.assign({ $schema: 'https://json-schema.org/draft/2020-12/schema' }, inferSchema(parsed));
              outText = JSON.stringify(schema, null, 2);
              ext = 'schema.json';
            }
            const dt = performance.now() - t0;
            ctx.setOutput(outText, 'qingjiao-output.' + ext, mime, renderCodeViewer(outText, lang), dt, false);
          } catch (e) {
            const dt = performance.now() - t0;
            const errHtml =
              '<div class="visual-output">' +
                '<div class="status-banner error"><div><strong>JSON Syntax Error</strong><div style="margin-top:4px"><code>' + escHtml(e.message) + '</code></div></div></div>' +
              '</div>';
            ctx.setOutput('Error: ' + e.message, 'error.txt', 'text/plain', errHtml, dt, true);
          }
        };

        ctx.onTabChange = run;
        bindCodeEditor(ta, gutter, run);
        run();
      }
    },

    ai_cost: {
      tabs: [
        { id: 'visual', label: 'Visual Breakdown' },
        { id: 'json', label: 'JSON Report' },
        { id: 'markdown', label: 'Markdown' }
      ],
      presets: [
        { label: 'Indie Agent (10M / 2M)', val: { inp: 10, out: 2, cache: 50, batch: false } },
        { label: 'SaaS Copilot (150M / 30M)', val: { inp: 150, out: 30, cache: 70, batch: false } },
        { label: 'Batch Pipeline (500M / 50M)', val: { inp: 500, out: 50, cache: 80, batch: true } }
      ],
      mount(ctx) {
        const state = Object.assign({}, this.presets[0].val);
        const models = [
          { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', tier: 'Ultra Budget', i: 0.10, o: 0.40, cd: 0.25 },
          { id: 'gpt-5-mini', name: 'GPT-5 Mini', tier: 'Fast Workhorse', i: 0.40, o: 1.60, cd: 0.50 },
          { id: 'grok-3-fast', name: 'Grok 3 Fast', tier: 'Low Latency', i: 0.50, o: 2.00, cd: 0.25 },
          { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', tier: 'Balanced 2026', i: 0.60, o: 2.40, cd: 0.25 },
          { id: 'claude-4.5-sonnet', name: 'Claude 4.5 Sonnet', tier: 'Coding & Agents', i: 3.00, o: 15.00, cd: 0.10 },
          { id: 'frontier-reasoning', name: 'Frontier Reasoning (Carbon / Opus)', tier: 'Deep Reasoning', i: 5.00, o: 25.00, cd: 0.10 }
        ];

        ctx.inputBody.innerHTML =
          '<div class="control-console">' +
            '<div class="field-group">' +
              '<div class="field-header"><span class="field-label">Monthly Input Tokens (millions)</span><span class="field-val" id="vInp">10M</span></div>' +
              '<div class="range-row"><input id="rInp" class="ide-range" type="range" min="0" max="600" step="1"><input id="nInp" class="ide-input" type="number" min="0" step="1"></div>' +
            '</div>' +
            '<div class="field-group">' +
              '<div class="field-header"><span class="field-label">Monthly Output Tokens (millions)</span><span class="field-val" id="vOut">2M</span></div>' +
              '<div class="range-row"><input id="rOut" class="ide-range" type="range" min="0" max="150" step="0.5"><input id="nOut" class="ide-input" type="number" min="0" step="0.5"></div>' +
            '</div>' +
            '<div class="field-group">' +
              '<div class="field-header"><span class="field-label">Prompt Cache Hit Ratio (%)</span><span class="field-val" id="vCache">50%</span></div>' +
              '<div class="range-row"><input id="rCache" class="ide-range" type="range" min="0" max="95" step="5"><input id="nCache" class="ide-input" type="number" min="0" max="95" step="5"></div>' +
            '</div>' +
            '<div class="field-group">' +
              '<div class="field-header"><span class="field-label">Execution Mode</span></div>' +
              '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
                '<button type="button" class="toggle-chip" id="btnBatch">Async Batch API (-50%)</button>' +
              '</div>' +
            '</div>' +
            '<div class="status-banner"><div><strong>Formula</strong><div style="margin-top:3px;color:var(--fg-secondary)"><code>effectiveInput = in * (1 - cache) * rate + in * cache * rate * cacheDiscount</code></div></div></div>' +
          '</div>';

        const rInp = ctx.inputBody.querySelector('#rInp'), nInp = ctx.inputBody.querySelector('#nInp'), vInp = ctx.inputBody.querySelector('#vInp');
        const rOut = ctx.inputBody.querySelector('#rOut'), nOut = ctx.inputBody.querySelector('#nOut'), vOut = ctx.inputBody.querySelector('#vOut');
        const rCache = ctx.inputBody.querySelector('#rCache'), nCache = ctx.inputBody.querySelector('#nCache'), vCache = ctx.inputBody.querySelector('#vCache');
        const btnBatch = ctx.inputBody.querySelector('#btnBatch');

        const syncControls = () => {
          rInp.value = Math.min(600, state.inp); nInp.value = state.inp; vInp.textContent = state.inp + 'M';
          rOut.value = Math.min(150, state.out); nOut.value = state.out; vOut.textContent = state.out + 'M';
          rCache.value = state.cache; nCache.value = state.cache; vCache.textContent = state.cache + '%';
          btnBatch.classList.toggle('active', !!state.batch);
        };

        const run = () => {
          const t0 = performance.now();
          const cache = Math.max(0, Math.min(95, state.cache)) / 100;
          const mult = state.batch ? 0.5 : 1;
          ctx.setInputMeta(state.inp + 'M in · ' + state.out + 'M out · ' + state.cache + '% cache' + (state.batch ? ' · batch' : ''));

          const rows = models.map((m) => {
            const rawIn = state.inp * m.i * mult;
            const effIn = (state.inp * (1 - cache) * m.i + state.inp * cache * m.i * m.cd) * mult;
            const effOut = state.out * m.o * mult;
            const total = effIn + effOut;
            const saved = rawIn - effIn;
            return { id: m.id, name: m.name, tier: m.tier, inputCost: +effIn.toFixed(2), outputCost: +effOut.toFixed(2), cacheSaved: +saved.toFixed(2), monthlyTotal: +total.toFixed(2), rateIn: m.i, rateOut: m.o };
          });

          const maxCost = Math.max(...rows.map((r) => r.monthlyTotal), 0.01);
          const cheapest = rows[0];
          const balanced = rows.find((r) => r.id === 'gemini-4-hydrogen') || rows[1];
          const frontier = rows[rows.length - 1];

          const jsonOut = JSON.stringify({
            assumptions: { monthlyInputMillions: state.inp, monthlyOutputMillions: state.out, promptCacheHitPct: state.cache, asyncBatchDiscount: state.batch },
            estimatesUSD: rows
          }, null, 2);

          const mdOut = [
            '| Model | Tier | Input ($/mo) | Output ($/mo) | Cache Saved | Total ($/mo) |',
            '| --- | --- | ---: | ---: | ---: | ---: |',
            ...rows.map((r) => `| ${r.name} | ${r.tier} | $${r.inputCost.toFixed(2)} | $${r.outputCost.toFixed(2)} | -$${r.cacheSaved.toFixed(2)} | **$${r.monthlyTotal.toFixed(2)}** |`)
          ].join('\n');

          let html = '';
          let copyText = jsonOut;
          let fname = 'llm-cost-estimate.json';
          let mime = 'application/json';

          if (ctx.activeTab === 'visual') {
            html =
              '<div class="visual-output">' +
                '<div class="kpi-strip">' +
                  '<div class="kpi-card"><div class="kpi-label">Ultra Budget</div><div class="kpi-value green">$' + cheapest.monthlyTotal.toFixed(2) + '</div><div class="kpi-sub">Flash-Lite / mo</div></div>' +
                  '<div class="kpi-card"><div class="kpi-label">Balanced 2026</div><div class="kpi-value cyan">$' + balanced.monthlyTotal.toFixed(2) + '</div><div class="kpi-sub">Gemini 4 Hydrogen</div></div>' +
                  '<div class="kpi-card"><div class="kpi-label">Frontier Tier</div><div class="kpi-value amber">$' + frontier.monthlyTotal.toFixed(2) + '</div><div class="kpi-sub">Carbon / Opus</div></div>' +
                  '<div class="kpi-card"><div class="kpi-label">Frontier Cache Saved</div><div class="kpi-value green">-$' + frontier.cacheSaved.toFixed(2) + '</div><div class="kpi-sub">' + state.cache + '% cache hit</div></div>' +
                '</div>' +
                '<div class="bar-list">' +
                  rows.map((r, i) => {
                    const pct = Math.max(2, (r.monthlyTotal / maxCost) * 100);
                    const cls = i === 0 ? 'green' : (i === rows.length - 1 ? 'amber' : '');
                    return '<div class="bar-item' + (i === 0 ? ' highlight' : '') + '">' +
                      '<div class="bar-head">' +
                        '<span class="bar-name">' + escHtml(r.name) + ' <span class="mini-pill">' + escHtml(r.tier) + '</span></span>' +
                        '<span class="bar-val">$' + r.monthlyTotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' / mo</span>' +
                      '</div>' +
                      '<div class="bar-track"><div class="bar-fill ' + cls + '" style="width:' + pct.toFixed(1) + '%"></div></div>' +
                      '<div class="bar-meta"><span>In: $' + r.inputCost.toFixed(2) + ' · Out: $' + r.outputCost.toFixed(2) + '</span><span>Saved $' + r.cacheSaved.toFixed(2) + ' via cache · ($' + r.rateIn + '/$' + r.rateOut + ' per 1M)</span></div>' +
                    '</div>';
                  }).join('') +
                '</div>' +
              '</div>';
            copyText = mdOut;
            fname = 'llm-cost-report.md';
            mime = 'text/markdown';
          } else if (ctx.activeTab === 'json') {
            html = renderCodeViewer(jsonOut, 'json');
          } else {
            html = renderCodeViewer(mdOut, 'plain');
            copyText = mdOut;
            fname = 'llm-cost-report.md';
            mime = 'text/markdown';
          }
          ctx.setOutput(copyText, fname, mime, html, performance.now() - t0, false);
        };

        const bindNum = (r, n, key) => {
          r.addEventListener('input', () => { state[key] = +r.value || 0; syncControls(); run(); });
          n.addEventListener('input', () => { state[key] = Math.max(0, +n.value || 0); syncControls(); run(); });
        };
        bindNum(rInp, nInp, 'inp');
        bindNum(rOut, nOut, 'out');
        bindNum(rCache, nCache, 'cache');
        btnBatch.addEventListener('click', () => { state.batch = !state.batch; syncControls(); run(); });

        ctx.setPreset = (p) => { Object.assign(state, p.val); syncControls(); run(); };
        ctx.clearInput = () => { state.inp = 0; state.out = 0; state.cache = 0; state.batch = false; syncControls(); run(); };
        ctx.resetSample = () => { Object.assign(state, this.presets[0].val); syncControls(); run(); };
        ctx.onTabChange = run;
        syncControls();
        run();
      }
    },

    mcp_config: {
      tabs: [
        { id: 'json', label: 'JSON Config' },
        { id: 'cli', label: 'CLI Inspector' },
        { id: 'paths', label: 'Install Paths' }
      ],
      presets: [
        {
          label: 'Apify Regulatory MCP',
          val: { client: 'claude', transport: 'stdio', srv: 'apify-regulatory-pulse', cmd: 'npx', args: '-y, @apify/actors-mcp-server, --actors, laudable_saddlebag/regulatory-compliance-pulse-mcp', url: 'https://mcp.apify.com', env: 'APIFY_TOKEN=apify_api_REPLACE_ME' }
        },
        {
          label: 'SEC 8-K + CISA KEV',
          val: { client: 'cursor', transport: 'stdio', srv: 'qingjiao-sec-cve-mcp', cmd: 'npx', args: '-y, @apify/actors-mcp-server, --actors, laudable_saddlebag/sec-8k-filings-mcp,laudable_saddlebag/cisa-kev-radar-mcp', url: 'https://mcp.apify.com', env: 'APIFY_TOKEN=apify_api_REPLACE_ME\nLOG_LEVEL=info' }
        },
        {
          label: 'Remote HTTP MCP',
          val: { client: 'vscode', transport: 'http', srv: 'qingjiao-remote-mcp', cmd: 'npx', args: '', url: 'https://mcp.qingjiaolab.com/sse', env: 'AUTHORIZATION=Bearer YOUR_TOKEN' }
        }
      ],
      mount(ctx) {
        const state = Object.assign({}, this.presets[0].val);
        ctx.inputBody.innerHTML =
          '<div class="control-console">' +
            '<div class="field-group">' +
              '<span class="field-label">Target MCP Host Client</span>' +
              '<div style="display:flex;gap:6px;flex-wrap:wrap;" id="clientBtns">' +
                '<button type="button" class="toggle-chip" data-c="claude">Claude Desktop</button>' +
                '<button type="button" class="toggle-chip" data-c="cursor">Cursor</button>' +
                '<button type="button" class="toggle-chip" data-c="hermes">Hermes / OpenClaw</button>' +
                '<button type="button" class="toggle-chip" data-c="vscode">VS Code</button>' +
              '</div>' +
            '</div>' +
            '<div class="field-grid-2">' +
              '<div class="field-group"><span class="field-label">Server ID</span><input id="mSrv" class="ide-input" placeholder="my-mcp-server"></div>' +
              '<div class="field-group"><span class="field-label">Transport</span><div style="display:flex;gap:6px;" id="transBtns">' +
                '<button type="button" class="toggle-chip" data-t="stdio">stdio</button>' +
                '<button type="button" class="toggle-chip" data-t="http">streamable-http</button>' +
              '</div></div>' +
            '</div>' +
            '<div id="stdioFields" style="display:flex;flex-direction:column;gap:12px;">' +
              '<div class="field-group"><span class="field-label">Executable Command</span><input id="mCmd" class="ide-input" placeholder="npx | uvx | node | python3"></div>' +
              '<div class="field-group"><span class="field-label">Arguments (comma or newline separated)</span><textarea id="mArgs" class="ide-input" style="height:68px;padding:8px 10px;resize:vertical;"></textarea></div>' +
            '</div>' +
            '<div id="httpFields" style="display:none;flex-direction:column;gap:12px;">' +
              '<div class="field-group"><span class="field-label">Remote MCP Endpoint URL</span><input id="mUrl" class="ide-input" placeholder="https://mcp.example.com/sse"></div>' +
            '</div>' +
            '<div class="field-group"><span class="field-label">Environment / Headers (KEY=VALUE, one per line)</span><textarea id="mEnv" class="ide-input" style="height:68px;padding:8px 10px;resize:vertical;" placeholder="APIFY_TOKEN=YOUR_TOKEN_HERE"></textarea></div>' +
          '</div>';

        const mSrv = ctx.inputBody.querySelector('#mSrv');
        const mCmd = ctx.inputBody.querySelector('#mCmd');
        const mArgs = ctx.inputBody.querySelector('#mArgs');
        const mUrl = ctx.inputBody.querySelector('#mUrl');
        const mEnv = ctx.inputBody.querySelector('#mEnv');
        const stdioFields = ctx.inputBody.querySelector('#stdioFields');
        const httpFields = ctx.inputBody.querySelector('#httpFields');
        const clientBtns = ctx.inputBody.querySelectorAll('#clientBtns button');
        const transBtns = ctx.inputBody.querySelectorAll('#transBtns button');

        const sync = () => {
          mSrv.value = state.srv; mCmd.value = state.cmd; mArgs.value = state.args; mUrl.value = state.url; mEnv.value = state.env;
          clientBtns.forEach((b) => b.classList.toggle('active', b.dataset.c === state.client));
          transBtns.forEach((b) => b.classList.toggle('active', b.dataset.t === state.transport));
          stdioFields.style.display = state.transport === 'stdio' ? 'flex' : 'none';
          httpFields.style.display = state.transport === 'http' ? 'flex' : 'none';
        };

        const run = () => {
          const t0 = performance.now();
          const srv = (state.srv || 'my-mcp').trim();
          const args = (state.args || '').split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
          const envObj = {};
          (state.env || '').split('\n').forEach((line) => {
            const idx = line.indexOf('=');
            if (idx > 0) envObj[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
          });

          const entry = state.transport === 'stdio'
            ? { command: (state.cmd || 'npx').trim(), args }
            : { type: 'http', url: (state.url || 'https://mcp.example.com').trim() };
          if (Object.keys(envObj).length) {
            if (state.transport === 'stdio') entry.env = envObj;
            else entry.headers = envObj;
          }

          const rootKey = state.client === 'vscode' ? 'servers' : 'mcpServers';
          const cfg = { [rootKey]: { [srv]: entry } };
          const jsonText = JSON.stringify(cfg, null, 2);

          const envPrefix = Object.entries(envObj).map(([k, v]) => `${k}="${v}"`).join(' ');
          const cliText = state.transport === 'stdio'
            ? `# Test your MCP server locally with the official Inspector\n${envPrefix ? envPrefix + ' \\\n' : ''}npx -y @modelcontextprotocol/inspector ${(state.cmd || 'npx').trim()} ${args.map((a) => /\s/.test(a) ? '"' + a + '"' : a).join(' ')}`
            : `# Probe Streamable-HTTP / SSE MCP endpoint\ncurl -i -N "${entry.url}"` + Object.entries(envObj).map(([k, v]) => ` \\\n  -H "${k}: ${v}"`).join('');

          const pathsText =
            '# macOS / Linux / Windows Config File Locations\n' +
            'Claude Desktop (macOS): ~/Library/Application Support/Claude/claude_desktop_config.json\n' +
            'Claude Desktop (Win):   %APPDATA%\\Claude\\claude_desktop_config.json\n' +
            'Cursor (Project):       .cursor/mcp.json\n' +
            'Cursor (Global):        ~/.cursor/mcp.json\n' +
            'VS Code (Workspace):    .vscode/mcp.json\n' +
            'Hermes / OpenClaw:      ~/.hermes/mcp.json';

          ctx.setInputMeta(state.client + ' · ' + state.transport + ' · ' + Object.keys(envObj).length + ' env');

          if (ctx.activeTab === 'json') {
            ctx.setOutput(jsonText, 'mcp-config.json', 'application/json', renderCodeViewer(jsonText, 'json'), performance.now() - t0, false);
          } else if (ctx.activeTab === 'cli') {
            ctx.setOutput(cliText, 'test-mcp.sh', 'text/x-sh', renderCodeViewer(cliText, 'sh'), performance.now() - t0, false);
          } else {
            ctx.setOutput(pathsText, 'mcp-paths.txt', 'text/plain', renderCodeViewer(pathsText, 'yaml'), performance.now() - t0, false);
          }
        };

        clientBtns.forEach((b) => b.addEventListener('click', () => { state.client = b.dataset.c; sync(); run(); }));
        transBtns.forEach((b) => b.addEventListener('click', () => { state.transport = b.dataset.t; sync(); run(); }));
        [ [mSrv, 'srv'], [mCmd, 'cmd'], [mArgs, 'args'], [mUrl, 'url'], [mEnv, 'env'] ].forEach(([el, k]) => {
          el.addEventListener('input', () => { state[k] = el.value; run(); });
        });
        ctx.setPreset = (p) => { Object.assign(state, p.val); sync(); run(); };
        ctx.clearInput = () => { state.srv = ''; state.args = ''; state.env = ''; sync(); run(); };
        ctx.resetSample = () => { Object.assign(state, this.presets[0].val); sync(); run(); };
        ctx.onTabChange = run;
        sync();
        run();
      }
    },

    apify_ppe: {
      tabs: [
        { id: 'visual', label: 'Margin Breakdown' },
        { id: 'json', label: 'JSON Model' },
        { id: 'markdown', label: 'Markdown' }
      ],
      presets: [
        { label: 'Growth (5K runs)', val: { runs: 5000, recs: 10, sf: 0.005, ef: 0.01, cost: 0.002 } },
        { label: 'New B2B Actor (1K)', val: { runs: 1000, recs: 15, sf: 0.005, ef: 0.015, cost: 0.0015 } },
        { label: 'Scale Store Hit (50K)', val: { runs: 50000, recs: 12, sf: 0.005, ef: 0.01, cost: 0.002 } }
      ],
      mount(ctx) {
        const state = Object.assign({}, this.presets[0].val);
        ctx.inputBody.innerHTML =
          '<div class="control-console">' +
            '<div class="field-group">' +
              '<div class="field-header"><span class="field-label">Monthly Actor Runs</span><span class="field-val" id="pRunsV">5,000</span></div>' +
              '<div class="range-row"><input id="pRunsR" class="ide-range" type="range" min="100" max="100000" step="100"><input id="pRunsN" class="ide-input" type="number" min="0" step="100"></div>' +
            '</div>' +
            '<div class="field-group">' +
              '<div class="field-header"><span class="field-label">Avg Paid Records / Run</span><span class="field-val" id="pRecsV">10</span></div>' +
              '<div class="range-row"><input id="pRecsR" class="ide-range" type="range" min="1" max="200" step="1"><input id="pRecsN" class="ide-input" type="number" min="1" step="1"></div>' +
            '</div>' +
            '<div class="field-grid-2">' +
              '<div class="field-group"><span class="field-label">Startup Event Fee ($)</span><input id="pSf" class="ide-input" type="number" min="0" step="0.001"></div>' +
              '<div class="field-group"><span class="field-label">Per-Record Event ($)</span><input id="pEf" class="ide-input" type="number" min="0" step="0.001"></div>' +
            '</div>' +
            '<div class="field-group">' +
              '<div class="field-header"><span class="field-label">Est. Compute + Proxy Cost / Run ($)</span><span class="field-val" id="pCostV">$0.002</span></div>' +
              '<div class="range-row"><input id="pCostR" class="ide-range" type="range" min="0" max="0.05" step="0.0005"><input id="pCostN" class="ide-input" type="number" min="0" step="0.0005"></div>' +
            '</div>' +
            '<div class="status-banner valid">Zero-proxy official Gov/Public API Actors typically hold compute below $0.002/run, achieving 76%+ net developer margin.</div>' +
          '</div>';

        const pRunsR = ctx.inputBody.querySelector('#pRunsR'), pRunsN = ctx.inputBody.querySelector('#pRunsN'), pRunsV = ctx.inputBody.querySelector('#pRunsV');
        const pRecsR = ctx.inputBody.querySelector('#pRecsR'), pRecsN = ctx.inputBody.querySelector('#pRecsN'), pRecsV = ctx.inputBody.querySelector('#pRecsV');
        const pSf = ctx.inputBody.querySelector('#pSf'), pEf = ctx.inputBody.querySelector('#pEf');
        const pCostR = ctx.inputBody.querySelector('#pCostR'), pCostN = ctx.inputBody.querySelector('#pCostN'), pCostV = ctx.inputBody.querySelector('#pCostV');

        const sync = () => {
          pRunsR.value = Math.min(100000, state.runs); pRunsN.value = state.runs; pRunsV.textContent = state.runs.toLocaleString();
          pRecsR.value = Math.min(200, state.recs); pRecsN.value = state.recs; pRecsV.textContent = state.recs.toLocaleString();
          pSf.value = state.sf; pEf.value = state.ef;
          pCostR.value = Math.min(0.05, state.cost); pCostN.value = state.cost; pCostV.textContent = '$' + state.cost;
        };

        const run = () => {
          const t0 = performance.now();
          const gross = state.runs * (state.sf + state.recs * state.ef);
          const apifyFee = 0.2 * gross;
          const platform = state.runs * state.cost;
          const net = 0.8 * gross - platform;
          const margin = gross > 0 ? (net / gross) * 100 : 0;
          const arr = net * 12;
          const totalEvents = state.runs * state.recs;
          ctx.setInputMeta(state.runs.toLocaleString() + ' runs · ' + totalEvents.toLocaleString() + ' events/mo');

          const model = {
            inputs: state,
            monthly: {
              grossRevenueUSD: +gross.toFixed(2),
              apify20PctShareUSD: +apifyFee.toFixed(2),
              computeAndProxyUSD: +platform.toFixed(2),
              developerNetProfitUSD: +net.toFixed(2),
              netMarginPct: +margin.toFixed(1),
              annualizedNetUSD: +arr.toFixed(2)
            }
          };
          const jsonOut = JSON.stringify(model, null, 2);
          const mdOut =
            '### Apify Pay-Per-Event (PPE) P&L Estimate\n\n' +
            '| Metric | Monthly | Annualized |\n| --- | ---: | ---: |\n' +
            `| Gross Revenue | $${gross.toFixed(2)} | $${(gross * 12).toFixed(2)} |\n` +
            `| Apify 20% Share | -$${apifyFee.toFixed(2)} | -$${(apifyFee * 12).toFixed(2)} |\n` +
            `| Compute & Proxies | -$${platform.toFixed(2)} | -$${(platform * 12).toFixed(2)} |\n` +
            `| **Estimated Net Profit** | **$${net.toFixed(2)}** | **$${arr.toFixed(2)}** |\n` +
            `| Net Margin | ${margin.toFixed(1)}% | — |`;

          if (ctx.activeTab === 'visual') {
            const pNet = gross > 0 ? Math.max(0, (net / gross) * 100) : 0;
            const pFee = gross > 0 ? (apifyFee / gross) * 100 : 0;
            const pCost = gross > 0 ? Math.min(100 - pFee, (platform / gross) * 100) : 0;
            const html =
              '<div class="visual-output">' +
                '<div class="kpi-strip">' +
                  '<div class="kpi-card"><div class="kpi-label">Developer Net / mo</div><div class="kpi-value ' + (net >= 0 ? 'green' : 'red') + '">$' + net.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</div><div class="kpi-sub">80% split − infra</div></div>' +
                  '<div class="kpi-card"><div class="kpi-label">Net Margin</div><div class="kpi-value cyan">' + margin.toFixed(1) + '%</div><div class="kpi-sub">of gross revenue</div></div>' +
                  '<div class="kpi-card"><div class="kpi-label">Annualized Net</div><div class="kpi-value amber">$' + arr.toLocaleString(undefined, { maximumFractionDigits: 0 }) + '</div><div class="kpi-sub">12-month run rate</div></div>' +
                '</div>' +
                '<div class="bar-item">' +
                  '<div class="bar-head"><span class="bar-name">Revenue Waterfall Split</span><span class="bar-val">$' + gross.toFixed(2) + ' gross</span></div>' +
                  '<div class="stacked-bar">' +
                    '<div class="stacked-seg-net" style="width:' + pNet.toFixed(1) + '%"></div>' +
                    '<div class="stacked-seg-fee" style="width:' + pFee.toFixed(1) + '%"></div>' +
                    '<div class="stacked-seg-cost" style="width:' + pCost.toFixed(1) + '%"></div>' +
                  '</div>' +
                  '<div class="bar-meta"><span style="color:var(--green)">■ Net ' + pNet.toFixed(1) + '%</span><span style="color:var(--accent-bright)">■ Apify 20.0%</span><span style="color:var(--amber)">■ Compute ' + pCost.toFixed(1) + '%</span></div>' +
                '</div>' +
                '<div class="sub-card"><div class="sub-card-head"><span>Monthly P&L Ledger</span><span>USD</span></div>' +
                  '<table class="kv-table">' +
                    '<tr><th>Gross Revenue</th><td>$' + gross.toFixed(2) + ' (' + state.runs.toLocaleString() + ' × $' + (state.sf + state.recs * state.ef).toFixed(4) + '/run)</td></tr>' +
                    '<tr><th>Apify 20% Store Share</th><td style="color:var(--syn-err)">-$' + apifyFee.toFixed(2) + '</td></tr>' +
                    '<tr><th>Compute &amp; Proxy Cost</th><td style="color:var(--syn-num)">-$' + platform.toFixed(2) + '</td></tr>' +
                    '<tr><th>Estimated Net Profit</th><td style="color:var(--syn-str);font-weight:700">$' + net.toFixed(2) + ' / mo</td></tr>' +
                  '</table>' +
                '</div>' +
              '</div>';
            ctx.setOutput(mdOut, 'apify-ppe-profit.md', 'text/markdown', html, performance.now() - t0, false);
          } else if (ctx.activeTab === 'json') {
            ctx.setOutput(jsonOut, 'apify-ppe-profit.json', 'application/json', renderCodeViewer(jsonOut, 'json'), performance.now() - t0, false);
          } else {
            ctx.setOutput(mdOut, 'apify-ppe-profit.md', 'text/markdown', renderCodeViewer(mdOut, 'plain'), performance.now() - t0, false);
          }
        };

        pRunsR.addEventListener('input', () => { state.runs = +pRunsR.value || 0; sync(); run(); });
        pRunsN.addEventListener('input', () => { state.runs = Math.max(0, +pRunsN.value || 0); sync(); run(); });
        pRecsR.addEventListener('input', () => { state.recs = +pRecsR.value || 1; sync(); run(); });
        pRecsN.addEventListener('input', () => { state.recs = Math.max(1, +pRecsN.value || 1); sync(); run(); });
        pSf.addEventListener('input', () => { state.sf = Math.max(0, +pSf.value || 0); run(); });
        pEf.addEventListener('input', () => { state.ef = Math.max(0, +pEf.value || 0); run(); });
        pCostR.addEventListener('input', () => { state.cost = +pCostR.value || 0; sync(); run(); });
        pCostN.addEventListener('input', () => { state.cost = Math.max(0, +pCostN.value || 0); sync(); run(); });

        ctx.setPreset = (p) => { Object.assign(state, p.val); sync(); run(); };
        ctx.clearInput = () => { state.runs = 0; sync(); run(); };
        ctx.resetSample = () => { Object.assign(state, this.presets[0].val); sync(); run(); };
        ctx.onTabChange = run;
        sync();
        run();
      }
    },

    cron_helper: {
      tabs: [
        { id: 'schedule', label: 'Schedule & Next Runs' },
        { id: 'gha', label: 'GitHub Actions' },
        { id: 'json', label: 'JSON' }
      ],
      presets: [
        { label: 'Daily 02:00', value: '0 2 * * *' },
        { label: 'Every 6h', value: '0 */6 * * *' },
        { label: '09:00 & 21:00', value: '0 9,21 * * *' },
        { label: 'Mon & Thu 04:00', value: '0 4 * * 1,4' },
        { label: 'Every 15m', value: '*/15 * * * *' }
      ],
      mount(ctx) {
        ctx.inputBody.innerHTML =
          '<div class="control-console">' +
            '<div class="field-group">' +
              '<span class="field-label">5-Field Cron Expression (UTC)</span>' +
              '<input id="cExpr" class="ide-input ide-input-lg" spellcheck="false" value="0 2 * * *">' +
            '</div>' +
            '<div class="field-grid-5">' +
              '<div class="field-group"><span class="field-label">Minute (0-59)</span><input id="cf0" class="ide-input" style="text-align:center"></div>' +
              '<div class="field-group"><span class="field-label">Hour (0-23)</span><input id="cf1" class="ide-input" style="text-align:center"></div>' +
              '<div class="field-group"><span class="field-label">Day (1-31)</span><input id="cf2" class="ide-input" style="text-align:center"></div>' +
              '<div class="field-group"><span class="field-label">Month (1-12)</span><input id="cf3" class="ide-input" style="text-align:center"></div>' +
              '<div class="field-group"><span class="field-label">Weekday (0-6)</span><input id="cf4" class="ide-input" style="text-align:center"></div>' +
            '</div>' +
            '<div class="sub-card"><div class="sub-card-head"><span>Cron Token Reference</span><span>POSIX 5-Field</span></div>' +
              '<table class="kv-table">' +
                '<tr><th>*</th><td>Every value in field</td></tr>' +
                '<tr><th>*/n</th><td>Step interval (e.g. */15 = every 15 min)</td></tr>' +
                '<tr><th>a,b</th><td>Discrete list (e.g. 9,21 = 09:00 and 21:00)</td></tr>' +
                '<tr><th>a-b</th><td>Inclusive range (e.g. 1-5 = Mon through Fri)</td></tr>' +
              '</table>' +
            '</div>' +
          '</div>';

        const cExpr = ctx.inputBody.querySelector('#cExpr');
        const fields = [0, 1, 2, 3, 4].map((i) => ctx.inputBody.querySelector('#cf' + i));

        const syncFromExpr = () => {
          const parts = cExpr.value.trim().split(/\s+/);
          fields.forEach((f, i) => { f.value = parts[i] || ''; });
        };

        const run = () => {
          const t0 = performance.now();
          const expr = cExpr.value.trim();
          const parts = expr.split(/\s+/).filter(Boolean);
          ctx.setInputMeta(parts.length + ' fields · UTC');

          if (parts.length !== 5) {
            const err = 'Standard 5-field cron requires exactly 5 space-separated fields: minute hour day-of-month month day-of-week.';
            ctx.setOutput(err, 'cron-error.txt', 'text/plain', '<div class="visual-output"><div class="status-banner error">' + escHtml(err) + '</div></div>', performance.now() - t0, true);
            return;
          }
          const runs = nextCronRuns(parts, 5);
          if (!runs) {
            const err = 'Invalid field value or range in "' + expr + '". Check bounds: min(0-59), hr(0-23), dom(1-31), mon(1-12), dow(0-7).';
            ctx.setOutput(err, 'cron-error.txt', 'text/plain', '<div class="visual-output"><div class="status-banner error">' + escHtml(err) + '</div></div>', performance.now() - t0, true);
            return;
          }

          const human = describeCron(parts);
          const isoRuns = runs.map((d) => d.toISOString().replace('.000Z', 'Z'));
          const yamlText = `on:\n  schedule:\n    # ${human}\n    - cron: '${expr}'\n  workflow_dispatch: {}`;
          const jsonText = JSON.stringify({ expression: expr, humanReadable: human, timezone: 'UTC', fields: { minute: parts[0], hour: parts[1], dayOfMonth: parts[2], month: parts[3], dayOfWeek: parts[4] }, next5RunsUTC: isoRuns }, null, 2);

          if (ctx.activeTab === 'schedule') {
            const html =
              '<div class="visual-output">' +
                '<div class="schedule-hero"><div class="schedule-eyebrow">Human Schedule (UTC)</div><div class="schedule-human">' + escHtml(human) + '</div></div>' +
                '<div><div class="kpi-label" style="margin-bottom:8px;">Next 5 Exact UTC Executions</div>' +
                  '<div class="run-list">' +
                    runs.map((d, idx) => '<div class="run-row"><div><span class="run-idx">#' + (idx + 1) + '</span><span class="run-ts">' + d.toISOString().replace('T', ' ').replace('.000Z', ' UTC') + '</span></div><span class="run-rel">' + relativeTime(d) + '</span></div>').join('') +
                  '</div>' +
                '</div>' +
                '<div class="sub-card"><div class="sub-card-head"><span>Parsed Field Map</span><span>' + escHtml(expr) + '</span></div>' +
                  '<table class="kv-table">' +
                    '<tr><th>Minute</th><td>' + escHtml(parts[0]) + '</td></tr>' +
                    '<tr><th>Hour</th><td>' + escHtml(parts[1]) + '</td></tr>' +
                    '<tr><th>Day of Month</th><td>' + escHtml(parts[2]) + '</td></tr>' +
                    '<tr><th>Month</th><td>' + escHtml(parts[3]) + '</td></tr>' +
                    '<tr><th>Day of Week</th><td>' + escHtml(parts[4]) + '</td></tr>' +
                  '</table>' +
                '</div>' +
              '</div>';
            ctx.setOutput(expr + '\n# ' + human + '\n' + isoRuns.join('\n'), 'cron-schedule.txt', 'text/plain', html, performance.now() - t0, false);
          } else if (ctx.activeTab === 'gha') {
            ctx.setOutput(yamlText, 'schedule.yml', 'text/yaml', renderCodeViewer(yamlText, 'yaml'), performance.now() - t0, false);
          } else {
            ctx.setOutput(jsonText, 'cron-schedule.json', 'application/json', renderCodeViewer(jsonText, 'json'), performance.now() - t0, false);
          }
        };

        cExpr.addEventListener('input', () => { syncFromExpr(); run(); });
        fields.forEach((f) => f.addEventListener('input', () => {
          cExpr.value = fields.map((x) => x.value.trim() || '*').join(' ');
          run();
        }));
        ctx.setPreset = (p) => { cExpr.value = p.value; syncFromExpr(); run(); };
        ctx.clearInput = () => { cExpr.value = '* * * * *'; syncFromExpr(); run(); };
        ctx.resetSample = () => { cExpr.value = this.presets[0].value; syncFromExpr(); run(); };
        ctx.onTabChange = run;
        syncFromExpr();
        run();
      }
    },

    jwt_tool: {
      tabs: [
        { id: 'decoded', label: 'Decoded View' },
        { id: 'raw', label: 'Raw JSON' },
        { id: 'claims', label: 'Claims Table' }
      ],
      presets: [
        {
          label: 'Valid 2030 Agent JWT',
          value: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhZ2VudF85MDQyIiwibmFtZSI6IlFpbmdKaWFvIE1DUCBBZ2VudCIsInNjb3BlIjoibWNwOnJlYWQgZGF0YTpzdHJlYW0iLCJpYXQiOjE3OTc0NjU2MDAsImV4cCI6MTg5MzQ1NjAwMH0.local_signature_never_uploaded'
        },
        {
          label: 'Expired Token',
          value: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c3JfMTg0MiIsImlzcyI6ImF1dGgucWluZ2ppYW9sYWIuY29tIiwicm9sZSI6ImFkbWluIiwiaWF0IjoxNzAwMDAwMDAwLCJleHAiOjE3MzU2ODk2MDB9.expired_demo_sig'
        },
        {
          label: 'RS256 OAuth Claims',
          value: 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCIsImtpZCI6ImtleS0yMDI2LTEyIn0.eyJpc3MiOiJodHRwczovL2F1dGgucWluZ2ppYW9sYWIuY29tIiwiYXVkIjoiYXBpLmRldiIsInN1YiI6InN2Y193b3JrZXJfNyIsImV4cCI6MTkyNDk5MjAwMCwidGVuYW50IjoiZW50ZXJwcmlzZSJ9.rs256_demo_signature'
        }
      ],
      mount(ctx) {
        ctx.inputBody.innerHTML =
          '<div class="jwt-segments" id="jwtSegs">' +
            '<div class="jwt-seg h"><div class="jwt-seg-title">HEADER</div><div class="jwt-seg-val" id="segH">—</div></div>' +
            '<div class="jwt-seg p"><div class="jwt-seg-title">PAYLOAD</div><div class="jwt-seg-val" id="segP">—</div></div>' +
            '<div class="jwt-seg s"><div class="jwt-seg-title">SIGNATURE</div><div class="jwt-seg-val" id="segS">—</div></div>' +
          '</div>' +
          '<div class="code-editor-wrap">' +
            '<div class="editor-gutter" id="jwtGutter"></div>' +
            '<textarea id="jwtInput" class="editor-textarea wrap" spellcheck="false" placeholder="Paste JWT (header.payload.signature)..."></textarea>' +
          '</div>';
        const ta = ctx.inputBody.querySelector('#jwtInput');
        const gutter = ctx.inputBody.querySelector('#jwtGutter');
        const segH = ctx.inputBody.querySelector('#segH');
        const segP = ctx.inputBody.querySelector('#segP');
        const segS = ctx.inputBody.querySelector('#segS');
        ta.value = this.presets[0].value;

        const CLAIM_DESC = {
          iss: 'Issuer', sub: 'Subject', aud: 'Audience', exp: 'Expiration Time', nbf: 'Not Before', iat: 'Issued At', jti: 'JWT ID', scope: 'OAuth Scopes', role: 'Role'
        };

        const run = () => {
          const t0 = performance.now();
          const raw = ta.value.trim();
          const parts = raw ? raw.split('.') : [];
          segH.textContent = parts[0] ? parts[0].length + ' chars' : 'missing';
          segP.textContent = parts[1] ? parts[1].length + ' chars' : 'missing';
          segS.textContent = parts[2] ? parts[2].length + ' chars' : 'unsigned';
          ctx.setInputMeta(parts.length + ' segments · ' + raw.length + ' chars');

          try {
            if (parts.length < 2) throw new Error('Expected at least 2 dot-separated Base64URL segments (header.payload.signature).');
            const header = JSON.parse(base64ToUtf8(parts[0]));
            const payload = JSON.parse(base64ToUtf8(parts[1]));
            const nowSec = Math.floor(Date.now() / 1000);
            let expStatus = 'warn';
            let expBadge = 'NO EXP CLAIM — token does not encode an expiration timestamp';
            let expIso = null;
            if (typeof payload.exp === 'number') {
              const expDate = new Date(payload.exp * 1000);
              expIso = expDate.toISOString();
              if (payload.exp > nowSec) {
                expStatus = 'valid';
                expBadge = 'VALID · expires ' + relativeTime(expDate) + ' (' + expIso.replace('T', ' ').replace('.000Z', ' UTC') + ')';
              } else {
                expStatus = 'error';
                expBadge = 'EXPIRED · ' + relativeTime(expDate) + ' (' + expIso.replace('T', ' ').replace('.000Z', ' UTC') + ')';
              }
            }

            const combined = JSON.stringify({ header, payload, expiresAtUTC: expIso || 'none', expired: typeof payload.exp === 'number' ? payload.exp <= nowSec : null }, null, 2);

            if (ctx.activeTab === 'decoded') {
              const html =
                '<div class="visual-output">' +
                  '<div class="status-banner ' + expStatus + '"><div><strong>' + escHtml(expBadge) + '</strong><div style="margin-top:2px;opacity:0.85;font-size:11.5px;">Algorithm: <code>' + escHtml(header.alg || 'unknown') + '</code> · Type: <code>' + escHtml(header.typ || 'JWT') + '</code> · Decoded 100% offline</div></div></div>' +
                  '<div class="sub-card"><div class="sub-card-head"><span>Header (JOSE)</span><span>' + escHtml(header.alg || '') + '</span></div>' + renderCodeViewer(JSON.stringify(header, null, 2), 'json') + '</div>' +
                  '<div class="sub-card"><div class="sub-card-head"><span>Payload Claims</span><span>' + Object.keys(payload).length + ' claims</span></div>' + renderCodeViewer(JSON.stringify(payload, null, 2), 'json') + '</div>' +
                '</div>';
              ctx.setOutput(combined, 'jwt-decoded.json', 'application/json', html, performance.now() - t0, false);
            } else if (ctx.activeTab === 'raw') {
              ctx.setOutput(combined, 'jwt-decoded.json', 'application/json', renderCodeViewer(combined, 'json'), performance.now() - t0, false);
            } else {
              const rows = Object.entries(payload).map(([k, v]) => {
                let extra = '';
                if ((k === 'exp' || k === 'iat' || k === 'nbf') && typeof v === 'number') {
                  extra = ' <span style="color:var(--syn-str)">(' + new Date(v * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC') + ')</span>';
                }
                return '<tr><th>' + escHtml(k) + (CLAIM_DESC[k] ? '<div style="font-size:10px;color:var(--fg-muted);font-weight:400">' + CLAIM_DESC[k] + '</div>' : '') + '</th><td>' + escHtml(typeof v === 'object' ? JSON.stringify(v) : String(v)) + extra + '</td></tr>';
              }).join('');
              const html =
                '<div class="visual-output">' +
                  '<div class="status-banner ' + expStatus + '">' + escHtml(expBadge) + '</div>' +
                  '<div class="sub-card"><div class="sub-card-head"><span>Decoded Payload Claims</span><span>Standard + Custom</span></div><table class="kv-table">' + rows + '</table></div>' +
                '</div>';
              ctx.setOutput(combined, 'jwt-claims.json', 'application/json', html, performance.now() - t0, false);
            }
          } catch (e) {
            ctx.setOutput('Invalid JWT: ' + e.message, 'jwt-error.txt', 'text/plain', '<div class="visual-output"><div class="status-banner error"><div><strong>Invalid JWT Token</strong><div style="margin-top:4px"><code>' + escHtml(e.message) + '</code></div></div></div></div>', performance.now() - t0, true);
          }
        };

        ctx.setPreset = (p) => { ta.value = p.value; syncLineGutter(ta, gutter); run(); };
        ctx.clearInput = () => { ta.value = ''; syncLineGutter(ta, gutter); run(); };
        ctx.resetSample = () => { ta.value = this.presets[0].value; syncLineGutter(ta, gutter); run(); };
        ctx.onTabChange = run;
        bindCodeEditor(ta, gutter, run);
        run();
      }
    },

    regex_tool: {
      tabs: [
        { id: 'matches', label: 'Live Matches' },
        { id: 'escaped', label: 'JSON Escaped' },
        { id: 'json', label: 'Matches JSON' }
      ],
      presets: [
        { label: 'CVE IDs', val: { pat: 'CVE-(\\d{4})-(\\d{4,7})', flags: 'gi', txt: 'Patched CVE-2026-136858 and CVE-2026-147577 on 2026-12-10.\nPending audit: cve-2025-9012 (critical).' } },
        { label: 'Email Extractor', val: { pat: '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}', flags: 'g', txt: 'Contact security@qingjiaolab.com or ops+alerts@dev.qingjiaolab.com for disclosure.' } },
        { label: 'ISO Timestamps', val: { pat: '\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z', flags: 'g', txt: '[2026-12-17T02:00:00Z] Synced SEC 8-K.\n[2026-12-17T03:15:42Z] Built static IDE.' } }
      ],
      mount(ctx) {
        const state = Object.assign({}, this.presets[0].val);
        ctx.inputBody.innerHTML =
          '<div class="control-bar">' +
            '<div style="flex:1 1 220px;display:flex;align-items:center;gap:6px;">' +
              '<span style="font-family:JetBrains Mono,monospace;color:var(--fg-muted);font-size:15px;">/</span>' +
              '<input id="rxPat" class="ide-input" spellcheck="false" placeholder="Regular expression pattern">' +
              '<span style="font-family:JetBrains Mono,monospace;color:var(--fg-muted);font-size:15px;">/</span>' +
            '</div>' +
            '<div style="display:flex;gap:4px;" id="rxFlags">' +
              ['g', 'i', 'm', 's', 'u'].map((f) => '<button type="button" class="toggle-chip" data-f="' + f + '" style="padding:0 8px;height:30px;">' + f + '</button>').join('') +
            '</div>' +
          '</div>' +
          '<div class="code-editor-wrap">' +
            '<div class="editor-gutter" id="rxGutter"></div>' +
            '<textarea id="rxTxt" class="editor-textarea wrap" spellcheck="false" placeholder="Paste test string..."></textarea>' +
          '</div>';

        const rxPat = ctx.inputBody.querySelector('#rxPat');
        const rxTxt = ctx.inputBody.querySelector('#rxTxt');
        const rxGutter = ctx.inputBody.querySelector('#rxGutter');
        const flagBtns = ctx.inputBody.querySelectorAll('#rxFlags button');

        const sync = () => {
          rxPat.value = state.pat;
          rxTxt.value = state.txt;
          flagBtns.forEach((b) => b.classList.toggle('active', state.flags.includes(b.dataset.f)));
          syncLineGutter(rxTxt, rxGutter);
        };

        const run = () => {
          const t0 = performance.now();
          state.pat = rxPat.value;
          state.txt = rxTxt.value;
          ctx.setInputMeta('/' + state.pat + '/' + state.flags + ' · ' + state.txt.length + ' chars');

          try {
            const re = new RegExp(state.pat, state.flags);
            const matches = [];
            if (state.pat !== '') {
              if (state.flags.includes('g')) {
                let m;
                let guard = 0;
                while ((m = re.exec(state.txt)) !== null && guard < 1000) {
                  matches.push({ value: m[0], index: m.index, end: m.index + m[0].length, groups: m.slice(1) });
                  if (m[0].length === 0) re.lastIndex++;
                  guard++;
                }
              } else {
                const m = re.exec(state.txt);
                if (m) matches.push({ value: m[0], index: m.index, end: m.index + m[0].length, groups: m.slice(1) });
              }
            }

            const jsonOut = JSON.stringify({ pattern: state.pat, flags: state.flags, count: matches.length, matches }, null, 2);
            const escapedOut = JSON.stringify({
              jsonRegexLiteral: state.pat,
              jsConstructor: `new RegExp(${JSON.stringify(state.pat)}, ${JSON.stringify(state.flags)})`,
              escapedTestText: state.txt
            }, null, 2);

            if (ctx.activeTab === 'matches') {
              let preview = '';
              let last = 0;
              matches.forEach((m, i) => {
                if (m.index > last) preview += escHtml(state.txt.slice(last, m.index));
                preview += '<mark class="' + (i % 2 === 0 ? 'rx-mark' : 'rx-mark-alt') + '" title="Match #' + (i + 1) + ' @ ' + m.index + '..' + m.end + '">' + escHtml(m.value || '∅') + '</mark>';
                last = m.end;
              });
              if (last < state.txt.length) preview += escHtml(state.txt.slice(last));

              const chips = matches.length
                ? matches.map((m, i) => '<span class="match-chip"><span class="match-chip-idx">#' + (i + 1) + '</span><span class="match-chip-val">' + escHtml(m.value) + '</span><span class="match-chip-pos">' + m.index + '..' + m.end + '</span>' + (m.groups.length ? '<span style="color:var(--syn-key);font-size:10px;">(' + escHtml(m.groups.join(', ')) + ')</span>' : '') + '</span>').join('')
                : '<span style="color:var(--fg-muted);font-size:12.5px;">No matches found.</span>';

              const html =
                '<div class="visual-output">' +
                  '<div class="status-banner ' + (matches.length ? 'valid' : 'warn') + '"><strong>' + matches.length + ' match' + (matches.length === 1 ? '' : 'es') + '</strong> found with <code>/' + escHtml(state.pat) + '/' + escHtml(state.flags) + '</code></div>' +
                  '<div><div class="kpi-label" style="margin-bottom:6px;">Highlighted Preview</div><div class="regex-preview">' + (preview || '<span style="color:var(--fg-muted)">Empty input</span>') + '</div></div>' +
                  '<div><div class="kpi-label" style="margin-bottom:8px;">Match Chips &amp; Capture Groups</div><div class="chip-cloud">' + chips + '</div></div>' +
                '</div>';
              ctx.setOutput(jsonOut, 'regex-matches.json', 'application/json', html, performance.now() - t0, false);
            } else if (ctx.activeTab === 'escaped') {
              ctx.setOutput(escapedOut, 'escaped-regex.json', 'application/json', renderCodeViewer(escapedOut, 'json'), performance.now() - t0, false);
            } else {
              ctx.setOutput(jsonOut, 'regex-matches.json', 'application/json', renderCodeViewer(jsonOut, 'json'), performance.now() - t0, false);
            }
          } catch (e) {
            ctx.setOutput('Regex Error: ' + e.message, 'regex-error.txt', 'text/plain', '<div class="visual-output"><div class="status-banner error"><div><strong>Invalid Regular Expression</strong><div style="margin-top:4px"><code>' + escHtml(e.message) + '</code></div></div></div></div>', performance.now() - t0, true);
          }
        };

        rxPat.addEventListener('input', run);
        flagBtns.forEach((b) => b.addEventListener('click', () => {
          const f = b.dataset.f;
          state.flags = state.flags.includes(f) ? state.flags.replace(f, '') : state.flags + f;
          sync();
          run();
        }));
        ctx.setPreset = (p) => { Object.assign(state, p.val); sync(); run(); };
        ctx.clearInput = () => { state.txt = ''; sync(); run(); };
        ctx.resetSample = () => { Object.assign(state, this.presets[0].val); sync(); run(); };
        ctx.onTabChange = run;
        sync();
        bindCodeEditor(rxTxt, rxGutter, run);
        run();
      }
    },

    crypto_tool: {
      tabs: [
        { id: 'b64e', label: 'Base64 Enc' },
        { id: 'b64d', label: 'Base64 Dec' },
        { id: 'sha256', label: 'SHA-256' },
        { id: 'sha512', label: 'SHA-512' },
        { id: 'url', label: 'URL Enc' }
      ],
      presets: [
        { label: 'Agent Payload', value: 'hello-ai-agent:mcp-v2026' },
        { label: 'UTF-8 JSON', value: '{"service":"QingJiao Dev","privacy":"100% 本地零上传"}' },
        { label: 'Base64 String', value: 'aGVsbG8tYWktYWdlbnQ6bWNwLXYyMDI2' }
      ],
      mount(ctx) {
        ctx.inputBody.innerHTML =
          '<div class="code-editor-wrap">' +
            '<div class="editor-gutter" id="crGutter"></div>' +
            '<textarea id="crInput" class="editor-textarea wrap" spellcheck="false" placeholder="Enter text, JSON, or Base64 payload..."></textarea>' +
          '</div>';
        const ta = ctx.inputBody.querySelector('#crInput');
        const gutter = ctx.inputBody.querySelector('#crGutter');
        ta.value = this.presets[0].value;
        let runSeq = 0;

        const run = async () => {
          const seq = ++runSeq;
          const t0 = performance.now();
          const val = ta.value;
          const bytes = utf8Bytes(val);
          ctx.setInputMeta(val.length + ' chars · ' + formatBytes(bytes) + ' UTF-8');

          try {
            let result = '';
            let metaTitle = '';
            let details = [];

            if (ctx.activeTab === 'b64e') {
              result = utf8ToBase64(val);
              metaTitle = 'Base64 Standard (RFC 4648)';
              const urlSafe = result.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
              details = [
                ['Standard Base64', result],
                ['Base64URL (No Pad)', urlSafe],
                ['Output Length', result.length + ' chars (' + (bytes ? Math.round((result.length / bytes) * 100) : 0) + '% ratio)']
              ];
            } else if (ctx.activeTab === 'b64d') {
              result = base64ToUtf8(val);
              metaTitle = 'UTF-8 Decoded Output';
              details = [
                ['Decoded UTF-8', result],
                ['Decoded Bytes', formatBytes(utf8Bytes(result))]
              ];
            } else if (ctx.activeTab === 'sha256' || ctx.activeTab === 'sha512') {
              const algo = ctx.activeTab === 'sha256' ? 'SHA-256' : 'SHA-512';
              const d = await digestHex(algo, val);
              if (seq !== runSeq) return;
              result = d.hex;
              metaTitle = algo + ' WebCrypto Digest (' + d.bits + '-bit)';
              details = [
                ['Hex (lowercase)', d.hex],
                ['Hex (uppercase)', d.hex.toUpperCase()],
                ['Base64 Digest', d.b64],
                ['Bit Length', d.bits + ' bits · ' + d.hex.length + ' hex chars']
              ];
            } else if (ctx.activeTab === 'url') {
              result = encodeURIComponent(val);
              let decoded = val;
              try { decoded = decodeURIComponent(val); } catch (_) {}
              metaTitle = 'Percent-Encoded URI Component';
              details = [
                ['encodeURIComponent', result],
                ['decodeURIComponent', decoded]
              ];
            }

            const html =
              '<div class="visual-output">' +
                '<div class="sub-card"><div class="sub-card-head"><span>' + escHtml(metaTitle) + '</span><span>100% Local WebCrypto</span></div>' +
                  renderCodeViewer(result, 'plain') +
                '</div>' +
                '<div class="sub-card"><div class="sub-card-head"><span>Derived Encodings &amp; Metadata</span><span>Instant</span></div>' +
                  '<table class="kv-table">' + details.map(([k, v]) => '<tr><th>' + escHtml(k) + '</th><td>' + escHtml(v) + '</td></tr>').join('') + '</table>' +
                '</div>' +
              '</div>';
            ctx.setOutput(result, 'qingjiao-' + ctx.activeTab + '.txt', 'text/plain', html, performance.now() - t0, false);
          } catch (e) {
            if (seq !== runSeq) return;
            ctx.setOutput('Error: ' + e.message, 'crypto-error.txt', 'text/plain', '<div class="visual-output"><div class="status-banner error"><div><strong>Transform Error</strong><div style="margin-top:4px"><code>' + escHtml(e.message) + '</code></div></div></div></div>', performance.now() - t0, true);
          }
        };

        ctx.setPreset = (p) => { ta.value = p.value; syncLineGutter(ta, gutter); run(); };
        ctx.clearInput = () => { ta.value = ''; syncLineGutter(ta, gutter); run(); };
        ctx.resetSample = () => { ta.value = this.presets[0].value; syncLineGutter(ta, gutter); run(); };
        ctx.onTabChange = run;
        bindCodeEditor(ta, gutter, run);
        run();
      }
    },

    token_counter: {
      tabs: [
        { id: 'meter', label: 'Context Meter' },
        { id: 'chunks', label: 'RAG Chunks' },
        { id: 'json', label: 'JSON Metrics' }
      ],
      presets: [
        {
          label: 'Compliance Agent Prompt',
          value: JSON.stringify({
            system: 'You are an autonomous B2B compliance agent.',
            tools: ['sec_8k_filings', 'cisa_kev_alerts', 'fda_recalls'],
            instructions: 'Summarize material risks in <= 500 tokens with exact citations and fail-closed redaction guarantees.'
          }, null, 2)
        },
        {
          label: 'Multilingual EN + CJK',
          value: 'QingJiao Redact 本地隐私气闸：在发送合同 PDF、Word、Excel 给 GPT / Claude / DeepSeek 之前，先在本地完成脱敏替换，返回后再 100% 精准还原。Zero server uploads.'
        }
      ],
      mount(ctx) {
        let chunkSize = 2000;
        ctx.inputBody.innerHTML =
          '<div class="control-bar">' +
            '<span class="field-label">RAG Chunk Size (tokens):</span>' +
            '<input id="tcChunk" class="ide-input" type="number" min="100" step="100" value="2000" style="width:96px;height:28px;">' +
            '<div style="display:flex;gap:5px;">' +
              [500, 1000, 2000, 4000].map((n) => '<button type="button" class="toggle-chip' + (n === 2000 ? ' active' : '') + '" data-cs="' + n + '" style="height:26px;padding:0 8px;">' + n + '</button>').join('') +
            '</div>' +
          '</div>' +
          '<div class="code-editor-wrap">' +
            '<div class="editor-gutter" id="tcGutter"></div>' +
            '<textarea id="tcInput" class="editor-textarea wrap" spellcheck="false" placeholder="Paste prompt, system instructions, or RAG document..."></textarea>' +
          '</div>';

        const ta = ctx.inputBody.querySelector('#tcInput');
        const gutter = ctx.inputBody.querySelector('#tcGutter');
        const tcChunk = ctx.inputBody.querySelector('#tcChunk');
        const csBtns = ctx.inputBody.querySelectorAll('[data-cs]');
        ta.value = this.presets[0].value;

        const run = () => {
          const t0 = performance.now();
          const s = ta.value;
          const chars = s.length;
          const bytes = utf8Bytes(s);
          const lines = s ? s.split(/\r?\n/).length : 0;
          const words = s.trim() ? s.trim().split(/\s+/).length : 0;
          const cjk = (s.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
          const asciiLen = chars - cjk;
          const estTokens = chars ? Math.ceil((asciiLen / 3.8) + (cjk * 1.5)) : 0;
          const csize = Math.max(100, chunkSize || 2000);
          const chunks = estTokens ? Math.ceil(estTokens / csize) : 0;

          ctx.setInputMeta(chars.toLocaleString() + ' chars · ' + words.toLocaleString() + ' words · ' + formatBytes(bytes));

          const windows = [
            { name: '128K Context (GPT-4o / o3)', cap: 128000 },
            { name: '200K Context (Claude 4.5 / Opus)', cap: 200000 },
            { name: '1M Context (Gemini 4 Hydrogen)', cap: 1000000 },
            { name: '2M Context (Gemini Long-Context)', cap: 2000000 }
          ];

          const metrics = {
            estimatedBPETokens: estTokens,
            characters: chars,
            utf8Bytes: bytes,
            words,
            lines,
            cjkCharacters: cjk,
            ragChunkSizeTokens: csize,
            ragChunkCount: chunks,
            contextUsagePct: Object.fromEntries(windows.map((w) => [w.name, +((estTokens / w.cap) * 100).toFixed(4)]))
          };
          const jsonText = JSON.stringify(metrics, null, 2);

          if (ctx.activeTab === 'meter') {
            const html =
              '<div class="visual-output">' +
                '<div class="kpi-strip">' +
                  '<div class="kpi-card"><div class="kpi-label">Est. BPE Tokens</div><div class="kpi-value cyan">~' + estTokens.toLocaleString() + '</div><div class="kpi-sub">EN/Code + CJK aware</div></div>' +
                  '<div class="kpi-card"><div class="kpi-label">UTF-8 Size</div><div class="kpi-value">' + formatBytes(bytes) + '</div><div class="kpi-sub">' + chars.toLocaleString() + ' chars</div></div>' +
                  '<div class="kpi-card"><div class="kpi-label">RAG Chunks</div><div class="kpi-value amber">' + chunks + '</div><div class="kpi-sub">@ ' + csize + ' tok/chunk</div></div>' +
                  '<div class="kpi-card"><div class="kpi-label">1-Call Cost (Hydrogen)</div><div class="kpi-value green">$' + ((estTokens / 1e6) * 0.60).toFixed(6) + '</div><div class="kpi-sub">Input @ $0.60/1M</div></div>' +
                '</div>' +
                '<div class="bar-list">' +
                  windows.map((w) => {
                    const pct = (estTokens / w.cap) * 100;
                    const barW = Math.min(100, Math.max(pct > 0 ? 1.5 : 0, pct));
                    const cls = pct > 80 ? 'red' : (pct > 45 ? 'amber' : 'green');
                    return '<div class="bar-item">' +
                      '<div class="bar-head"><span class="bar-name">' + escHtml(w.name) + '</span><span class="bar-val">' + pct.toFixed(3) + '%</span></div>' +
                      '<div class="bar-track"><div class="bar-fill ' + cls + '" style="width:' + barW + '%"></div></div>' +
                      '<div class="bar-meta"><span>' + estTokens.toLocaleString() + ' / ' + w.cap.toLocaleString() + ' tokens</span><span>' + Math.max(0, w.cap - estTokens).toLocaleString() + ' remaining</span></div>' +
                    '</div>';
                  }).join('') +
                '</div>' +
              '</div>';
            ctx.setOutput(jsonText, 'token-metrics.json', 'application/json', html, performance.now() - t0, false);
          } else if (ctx.activeTab === 'chunks') {
            const approxCharsPerChunk = Math.max(200, Math.round(csize * 3.8));
            const previewChunks = [];
            for (let i = 0; i < s.length && previewChunks.length < 25; i += approxCharsPerChunk) {
              const slice = s.slice(i, i + approxCharsPerChunk);
              const sliceCjk = (slice.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
              const sliceTok = Math.ceil(((slice.length - sliceCjk) / 3.8) + (sliceCjk * 1.5));
              previewChunks.push({ index: previewChunks.length + 1, chars: slice.length, estTokens: sliceTok, preview: slice.slice(0, 140) + (slice.length > 140 ? '…' : '') });
            }
            const chunkJson = JSON.stringify({ chunkSizeTokens: csize, totalChunks: chunks, chunks: previewChunks }, null, 2);
            ctx.setOutput(chunkJson, 'rag-chunks.json', 'application/json', renderCodeViewer(chunkJson, 'json'), performance.now() - t0, false);
          } else {
            ctx.setOutput(jsonText, 'token-metrics.json', 'application/json', renderCodeViewer(jsonText, 'json'), performance.now() - t0, false);
          }
        };

        tcChunk.addEventListener('input', () => {
          chunkSize = Math.max(100, +tcChunk.value || 2000);
          csBtns.forEach((b) => b.classList.toggle('active', +b.dataset.cs === chunkSize));
          run();
        });
        csBtns.forEach((b) => b.addEventListener('click', () => {
          chunkSize = +b.dataset.cs;
          tcChunk.value = chunkSize;
          csBtns.forEach((x) => x.classList.toggle('active', x === b));
          run();
        }));
        ctx.setPreset = (p) => { ta.value = p.value; syncLineGutter(ta, gutter); run(); };
        ctx.clearInput = () => { ta.value = ''; syncLineGutter(ta, gutter); run(); };
        ctx.resetSample = () => { ta.value = this.presets[0].value; syncLineGutter(ta, gutter); run(); };
        ctx.onTabChange = run;
        bindCodeEditor(ta, gutter, run);
        run();
      }
    }
  };

  /* ==================== THEME & SHELL CONTROLS ==================== */
  function initTheme() {
    const saved = localStorage.getItem('qj_theme');
    const theme = saved === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', theme);
    const btn = document.getElementById('themeToggle');
    const syncIcon = () => {
      if (!btn) return;
      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      btn.setAttribute('title', isDark ? 'Switch to Light IDE' : 'Switch to Dark IDE');
      btn.innerHTML = isDark
        ? '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>'
        : '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
    };
    syncIcon();
    if (btn) {
      btn.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem('qj_theme', next);
        syncIcon();
      });
    }
  }

  function initSidebar() {
    const shell = document.getElementById('ideShell');
    const collapseBtn = document.getElementById('sidebarCollapseBtn');
    const mobileBtn = document.getElementById('mobileMenuBtn');
    const backdrop = document.getElementById('sidebarBackdrop');
    const searchInput = document.getElementById('sidebarSearch');
    const clearBtn = document.getElementById('sidebarSearchClear');

    if (collapseBtn && shell) {
      collapseBtn.addEventListener('click', () => shell.classList.toggle('sidebar-collapsed'));
    }
    if (mobileBtn && shell) {
      mobileBtn.addEventListener('click', () => shell.classList.toggle('mobile-drawer-open'));
    }
    if (backdrop && shell) {
      backdrop.addEventListener('click', () => shell.classList.remove('mobile-drawer-open'));
    }

    if (searchInput) {
      const applyFilter = () => {
        const q = searchInput.value.trim().toLowerCase();
        if (clearBtn) clearBtn.classList.toggle('visible', q.length > 0);
        document.querySelectorAll('.sidebar-item').forEach((item) => {
          const hay = (item.dataset.q || item.textContent || '').toLowerCase();
          item.style.display = !q || hay.includes(q) ? 'flex' : 'none';
        });
        document.querySelectorAll('.sidebar-group').forEach((grp) => {
          const visible = [...grp.querySelectorAll('.sidebar-item')].some((i) => i.style.display !== 'none');
          grp.style.display = visible ? 'block' : 'none';
        });
      };
      searchInput.addEventListener('input', applyFilter);
      if (clearBtn) {
        clearBtn.addEventListener('click', () => { searchInput.value = ''; applyFilter(); searchInput.focus(); });
      }
    }
  }

  /* ==================== WORKBENCH CONTROLLER ==================== */
  let activeSlug = null;
  let activeCtx = null;

  function loadTool(slug, pushUrl) {
    const tool = TOOLS_BY_SLUG.get(slug) || DATA.tools[0];
    if (!tool) return;
    const mod = TOOL_MODULES[tool.widget];
    if (!mod) return;
    activeSlug = tool.slug;

    // Update sidebar active state
    document.querySelectorAll('.sidebar-tool-link').forEach((a) => {
      a.classList.toggle('active', a.dataset.slug === tool.slug);
    });

    // Close mobile drawer if open
    const shell = document.getElementById('ideShell');
    if (shell) shell.classList.remove('mobile-drawer-open');

    // Update header strip
    const titleEl = document.getElementById('toolTitle');
    const subEl = document.getElementById('toolSubtitle');
    const iconBadge = document.getElementById('toolIconBadge');
    const presetStrip = document.getElementById('presetStrip');
    const inputBody = document.getElementById('inputPaneBody');
    const outputBody = document.getElementById('outputPaneBody');
    const inputMeta = document.getElementById('inputMeta');
    const outputTabsEl = document.getElementById('outputTabs');
    const execBadge = document.getElementById('execBadge');
    const copyBtn = document.getElementById('copyOutBtn');
    const dlBtn = document.getElementById('downloadOutBtn');
    const sampleBtn = document.getElementById('sampleInBtn');
    const clearBtn = document.getElementById('clearInBtn');

    if (!inputBody || !outputBody) return;

    if (titleEl) titleEl.textContent = tool.title;
    if (subEl) subEl.textContent = tool.description;
    if (iconBadge && tool.iconSvg) iconBadge.innerHTML = tool.iconSvg;

    // Update contextual infra strip
    const aff = (DATA.affiliates || {})[tool.affiliateKey];
    const infraStrip = document.getElementById('infraStrip');
    if (infraStrip && aff) {
      infraStrip.innerHTML =
        '<div class="infra-left"><span class="infra-tag">Production Stack</span><span><strong>' + escHtml(aff.name) + '</strong> — Built for AI agent pipelines &amp; local-first teams.</span></div>' +
        '<a class="infra-link" href="' + escHtml(aff.url) + '" target="_blank" rel="sponsored noopener noreferrer">' + escHtml(aff.cta) + ' →</a>';
      infraStrip.style.display = 'flex';
    }

    // Update browser URL & title
    if (pushUrl) {
      const targetUrl = '/tools/' + tool.slug + '/';
      if (window.location.pathname !== targetUrl) {
        try { window.history.pushState({ toolSlug: tool.slug }, '', targetUrl); } catch (_) {}
      }
      document.title = tool.title + ' | QingJiao Dev';
    }

    // State container for current tool
    const ctx = {
      activeTab: mod.tabs[0].id,
      lastCopyText: '',
      lastFileName: 'output.txt',
      lastMime: 'text/plain',
      inputBody,
      outputBody,
      setPreset: null,
      clearInput: null,
      resetSample: null,
      onTabChange: null,
      setInputMeta(text) {
        if (inputMeta) inputMeta.textContent = text;
      },
      setOutput(copyText, fileName, mime, html, elapsedMs, isError) {
        ctx.lastCopyText = copyText;
        ctx.lastFileName = fileName;
        ctx.lastMime = mime;
        outputBody.innerHTML = html;
        if (execBadge) {
          execBadge.textContent = isError ? 'syntax error' : (formatMs(elapsedMs) + ' · local');
          execBadge.classList.toggle('error', !!isError);
        }
      }
    };
    activeCtx = ctx;

    // Render preset pills
    if (presetStrip) {
      presetStrip.innerHTML = (mod.presets || []).map((p, idx) =>
        '<button type="button" class="preset-pill' + (idx === 0 ? ' active' : '') + '" data-pidx="' + idx + '">' + escHtml(p.label) + '</button>'
      ).join('');
      presetStrip.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          presetStrip.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
          btn.classList.add('active');
          const p = mod.presets[+btn.dataset.pidx];
          if (ctx.setPreset && p) ctx.setPreset(p);
        });
      });
    }

    // Render output mode tabs
    if (outputTabsEl) {
      outputTabsEl.innerHTML = mod.tabs.map((tb, idx) =>
        '<button type="button" class="pane-tab' + (idx === 0 ? ' active' : '') + '" data-tab="' + escHtml(tb.id) + '">' + escHtml(tb.label) + '</button>'
      ).join('');
      outputTabsEl.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          outputTabsEl.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
          btn.classList.add('active');
          ctx.activeTab = btn.dataset.tab;
          if (ctx.onTabChange) ctx.onTabChange();
        });
      });
    }

    // Wire pane toolbar buttons cleanly
    if (copyBtn) copyBtn.onclick = () => copyToClipboard(ctx.lastCopyText, copyBtn);
    if (dlBtn) dlBtn.onclick = () => downloadFile(ctx.lastCopyText, ctx.lastFileName, ctx.lastMime);
    if (sampleBtn) sampleBtn.onclick = () => {
      if (presetStrip) {
        presetStrip.querySelectorAll('button').forEach((x, idx) => x.classList.toggle('active', idx === 0));
      }
      if (ctx.resetSample) ctx.resetSample();
    };
    if (clearBtn) clearBtn.onclick = () => { if (ctx.clearInput) ctx.clearInput(); };

    mod.mount(ctx);
  }

  function initWorkbench() {
    if (DATA.pageType !== 'workbench') return;

    // Intercept sidebar tool clicks for zero-latency IDE switching while preserving SEO hrefs
    document.querySelectorAll('.sidebar-tool-link').forEach((link) => {
      link.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        loadTool(link.dataset.slug, true);
        const stage = document.getElementById('workbench');
        if (stage && window.scrollY > 120) stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    window.addEventListener('popstate', (e) => {
      if (e.state && e.state.toolSlug) {
        loadTool(e.state.toolSlug, false);
      } else {
        const m = window.location.pathname.match(/^\/tools\/([^/]+)\/?$/);
        loadTool(m ? m[1] : DATA.initialTool, false);
      }
    });

    loadTool(DATA.initialTool, false);
  }

  /* ==================== ⌘K COMMAND PALETTE ==================== */
  function initCommandPalette() {
    const overlay = document.getElementById('cmdkOverlay');
    const input = document.getElementById('cmdkInput');
    const results = document.getElementById('cmdkResults');
    const trigger = document.getElementById('cmdkTrigger');
    if (!overlay || !input || !results) return;

    const items = [
      ...DATA.tools.map((t) => ({
        kind: 'tool',
        title: t.shortTitle || t.title,
        desc: t.description,
        cat: t.ideGroup || t.category,
        slug: t.slug,
        url: '/tools/' + t.slug + '/',
        icon: t.iconSvg || ''
      })),
      ...DATA.comparisons.map((c) => ({
        kind: 'benchmark',
        title: c.title,
        desc: c.description,
        cat: '2026 Benchmark',
        slug: c.slug,
        url: '/compare/' + c.slug + '/',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 3v18h18"/><path d="M7 14l4-4 4 4 5-6"/></svg>'
      })),
      {
        kind: 'action',
        id: 'theme',
        title: 'Toggle Light / Dark IDE Theme',
        desc: 'Switch between deep obsidian IDE and crisp light mode',
        cat: 'Action',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2"/></svg>'
      },
      {
        kind: 'link',
        title: 'Open QingJiao Redact (Local Privacy AI)',
        desc: 'Redact confidential PDFs, Word, Excel before sending to LLMs',
        cat: 'External ↗',
        url: 'https://global.qingjiaolab.com',
        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>'
      }
    ];

    let filtered = items.slice();
    let selectedIdx = 0;

    const close = () => overlay.classList.remove('open');
    const open = () => {
      overlay.classList.add('open');
      input.value = '';
      selectedIdx = 0;
      render();
      setTimeout(() => input.focus(), 10);
    };

    const execute = (item) => {
      if (!item) return;
      close();
      if (item.kind === 'tool') {
        if (DATA.pageType === 'workbench') {
          loadTool(item.slug, true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          window.location.href = item.url;
        }
      } else if (item.kind === 'benchmark') {
        window.location.href = item.url;
      } else if (item.kind === 'action' && item.id === 'theme') {
        const tBtn = document.getElementById('themeToggle');
        if (tBtn) tBtn.click();
      } else if (item.kind === 'link') {
        window.open(item.url, '_blank', 'noopener');
      }
    };

    const render = () => {
      const q = input.value.trim().toLowerCase();
      filtered = !q ? items : items.filter((it) => (it.title + ' ' + it.desc + ' ' + it.cat).toLowerCase().includes(q));
      if (selectedIdx >= filtered.length) selectedIdx = Math.max(0, filtered.length - 1);
      if (!filtered.length) {
        results.innerHTML = '<div style="padding:24px;text-align:center;color:var(--fg-muted);font-size:13px;">No matching tools or 2026 benchmarks.</div>';
        return;
      }
      results.innerHTML = filtered.map((it, i) =>
        '<div class="cmdk-item' + (i === selectedIdx ? ' selected' : '') + '" data-ci="' + i + '">' +
          '<div class="cmdk-item-left">' + it.icon +
            '<div style="min-width:0;"><div class="cmdk-item-title">' + escHtml(it.title) + '</div><div class="cmdk-item-desc">' + escHtml(it.desc) + '</div></div>' +
          '</div>' +
          '<span class="cmdk-item-cat">' + escHtml(it.cat) + '</span>' +
        '</div>'
      ).join('');
      results.querySelectorAll('.cmdk-item').forEach((el) => {
        el.addEventListener('click', () => execute(filtered[+el.dataset.ci]));
        el.addEventListener('mouseenter', () => {
          selectedIdx = +el.dataset.ci;
          results.querySelectorAll('.cmdk-item').forEach((x, idx) => x.classList.toggle('selected', idx === selectedIdx));
        });
      });
      const selEl = results.querySelector('.cmdk-item.selected');
      if (selEl) selEl.scrollIntoView({ block: 'nearest' });
    };

    if (trigger) trigger.addEventListener('click', open);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    input.addEventListener('input', () => { selectedIdx = 0; render(); });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); selectedIdx = (selectedIdx + 1) % Math.max(1, filtered.length); render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); selectedIdx = (selectedIdx - 1 + filtered.length) % Math.max(1, filtered.length); render(); }
      else if (e.key === 'Enter') { e.preventDefault(); execute(filtered[selectedIdx]); }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });

    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (overlay.classList.contains('open')) close(); else open();
      } else if (e.key === 'Escape' && overlay.classList.contains('open')) {
        close();
      }
    });
  }

  /* ==================== COMPARISON MATRIX SORT & FILTER ==================== */
  function initCompareMatrix() {
    const table = document.getElementById('compareTable');
    if (!table) return;
    const tbody = table.querySelector('tbody');
    const filterInput = document.getElementById('matrixFilter');
    const copyMdBtn = document.getElementById('copyMatrixMd');
    let sortCol = -1;
    let sortAsc = true;

    if (filterInput && tbody) {
      filterInput.addEventListener('input', () => {
        const q = filterInput.value.trim().toLowerCase();
        [...tbody.querySelectorAll('tr')].forEach((tr) => {
          tr.style.display = !q || tr.textContent.toLowerCase().includes(q) ? '' : 'none';
        });
      });
    }

    table.querySelectorAll('thead th[data-col]').forEach((th) => {
      th.addEventListener('click', () => {
        const col = +th.dataset.col;
        sortAsc = sortCol === col ? !sortAsc : true;
        sortCol = col;
        const rows = [...tbody.querySelectorAll('tr')];
        rows.sort((a, b) => {
          const av = (a.children[col]?.textContent || '').trim().toLowerCase();
          const bv = (b.children[col]?.textContent || '').trim().toLowerCase();
          return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
        rows.forEach((r) => tbody.appendChild(r));
        table.querySelectorAll('thead th .sort-ind').forEach((s) => { s.textContent = '↕'; });
        const ind = th.querySelector('.sort-ind');
        if (ind) ind.textContent = sortAsc ? '↑' : '↓';
      });
    });

    if (copyMdBtn) {
      copyMdBtn.addEventListener('click', () => {
        const headers = [...table.querySelectorAll('thead th')].map((th) => th.dataset.label || th.textContent.trim());
        const rows = [...tbody.querySelectorAll('tr')]
          .filter((tr) => tr.style.display !== 'none')
          .map((tr) => [...tr.children].map((td) => td.textContent.trim().replace(/\|/g, '\\|')));
        const md = [
          '| ' + headers.join(' | ') + ' |',
          '| ' + headers.map(() => '---').join(' | ') + ' |',
          ...rows.map((r) => '| ' + r.join(' | ') + ' |')
        ].join('\n');
        copyToClipboard(md, copyMdBtn);
      });
    }
  }

  /* ==================== MODE SWITCHER SCROLL SYNC ==================== */
  function initModeSwitcher() {
    document.querySelectorAll('.mode-tab[data-scroll]').forEach((tab) => {
      tab.addEventListener('click', (e) => {
        const id = tab.dataset.scroll;
        const target = document.getElementById(id);
        if (target) {
          e.preventDefault();
          document.querySelectorAll('.mode-tab').forEach((t) => t.classList.remove('active'));
          tab.classList.add('active');
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  /* ==================== BOOT ==================== */
  function boot() {
    initTheme();
    initSidebar();
    initWorkbench();
    initCommandPalette();
    initCompareMatrix();
    initModeSwitcher();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
