#!/usr/bin/env node
/**
 * BriefReady translation checks.
 *
 *   npm run i18n:check            -> key parity + hardcoded-text scan (fails on any problem)
 *   npm run i18n:check -- --report -> print findings but always exit 0
 *
 * 1. Key parity: every namespace must define identical keys for en / hi / mr, no empty values, and the
 *    same {placeholders} in every language. (TypeScript also enforces key parity at compile time.)
 * 2. Untranslated values: hi / mr values identical to English are flagged unless they only contain
 *    allowed proper nouns (BriefReady, GitHub, Jira, Google Meet, ...).
 * 3. Hardcoded UI text: scans .tsx files for JSX text, user-facing attributes (placeholder, title,
 *    aria-label, alt), toast/error calls and label-like object properties that contain English words
 *    instead of t('...') calls. Append `// i18n-ignore` to a line to mark intentional English
 *    (e.g. brand names, sample data).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'src');
const REPORT_ONLY = process.argv.includes('--report');

// Proper nouns / technical tokens that may legitimately stay in English inside any language.
const ALLOWED_TERMS = [
  'BriefReady', 'GitHub', 'Jira', 'Google Meet', 'Google Calendar', 'Google', 'Gemini', 'WhatsApp',
  'OAuth', 'OTP', 'API', 'URL', 'URLs', 'PDF', 'MVP', 'UPI', 'SHA-256', 'SHA', 'AI', 'ID', 'IDs', 'MB',
  'KB', 'MP3', 'WAV', 'M4A', 'WebM', 'OGG', 'MP4', 'SMTP', 'Gmail', 'English', 'Hindi', 'Marathi',
  'Hinglish', 'INR', 'USD', 'EUR', 'GBP', 'BR', 'PR', 'PRs', 'UI', 'UX', 'QA', 'CSV', 'JSON', 'HTTP',
  'HTTPS', 'Webhook', 'webhook', 'Chrome', 'Edge', 'Safari', 'Firefox', 'Whisper', 'OpenAI', 'iOS',
  'Android', 'Given', 'When', 'Then', 'v', 'hrs', 'h', 'min', 'px', 'ms', 'Inter', 'React', 'FastAPI',
];

const IGNORE_DIRS = new Set(['i18n', 'data', 'types']);
const IGNORE_FILES = new Set([]);

function stripAllowed(text) {
  let out = ` ${text} `;
  for (const term of [...ALLOWED_TERMS].sort((a, b) => b.length - a.length)) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(^|[^A-Za-z])${escaped}(?=[^A-Za-z]|$)`, 'g'), '$1');
  }
  return out;
}

/** True when the text still contains an English word (2+ letters) after removing allowed terms. */
function hasEnglishWords(text) {
  const cleaned = stripAllowed(text)
    .replace(/\{[^}]*\}/g, ' ') // placeholders / JSX expressions
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[A-Z]{2,}-\d+/g, ' ') // requirement codes, Jira keys
    .replace(/&[a-z]+;/g, ' ');
  return /[A-Za-z]{2,}/.test(cleaned);
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (!IGNORE_DIRS.has(entry)) walk(full, out);
    } else if (entry.endsWith('.tsx') && !IGNORE_FILES.has(entry)) {
      out.push(full);
    }
  }
  return out;
}

function lineOf(content, index) {
  return content.slice(0, index).split('\n').length;
}

function scanFile(file) {
  const content = readFileSync(file, 'utf8');
  const lines = content.split('\n');
  const findings = [];
  const add = (index, kind, text) => {
    const ln = lineOf(content, index);
    const lineText = lines[ln - 1] ?? '';
    if (lineText.includes('i18n-ignore')) return;
    const prev = lines[ln - 2] ?? '';
    if (prev.includes('i18n-ignore-next-line')) return;
    findings.push({ file: relative(ROOT, file).split(sep).join('/'), line: ln, kind, text: text.trim().slice(0, 90) });
  };

  // 1. JSX text nodes: >  Some words  <
  const jsxText = />([^<>{}`=;()]*?[A-Za-z][^<>{}`=;()]*?)</g;
  for (const m of content.matchAll(jsxText)) {
    const raw = m[1];
    const text = raw.replace(/\s+/g, ' ').trim();
    if (!text || !hasEnglishWords(text)) continue;
    // Skip TS generics / comparisons that look like text (e.g. "Promise<void>", "a > b && c < d").
    if (/^[\w.$\s|&,[\]]+$/.test(text) && !/\s/.test(text) && /^[a-z]/.test(text)) continue;
    if (/(&&|\|\||=>|\?\s|:\s*$|^\s*[\w.]+\s*$)/.test(text) && !/\s[a-z]+\s/i.test(text)) continue;
    add(m.index + 1, 'jsx-text', text);
  }

  // 2. User-facing string attributes.
  const attr = /\b(placeholder|title|aria-label|alt|label|description|helperText|tooltip)=("([^"]*)"|'([^']*)')/g;
  for (const m of content.matchAll(attr)) {
    const text = m[3] ?? m[4] ?? '';
    if (hasEnglishWords(text)) add(m.index, `attr:${m[1]}`, text);
  }

  // 3. Toasts / error setters with literal English.
  const calls = /\b(showToast|setError|setErrorMessage|setMessage|setNotice|setStatusMessage|setMicError|setFormError|setInfo|setSuccess|alert|confirm)\(\s*(['"`])((?:(?!\2).)*?[A-Za-z]{3,}(?:(?!\2).)*?)\2/g;
  for (const m of content.matchAll(calls)) {
    if (hasEnglishWords(m[3])) add(m.index, `call:${m[1]}`, m[3]);
  }

  // 4. Fallback strings in error handling: err.message : 'Something'
  const fallback = /\.message\s*:\s*(['"`])((?:(?!\1).)*?[A-Za-z]{3,}(?:(?!\1).)*?)\1/g;
  for (const m of content.matchAll(fallback)) {
    if (hasEnglishWords(m[2])) add(m.index, 'error-fallback', m[2]);
  }

  // 5. Label-like object properties: { label: 'Something visible' }
  const props = /\b(label|title|description|placeholder|helper|hint|tooltip|emptyText|cta|subtitle|heading|caption)\s*:\s*(['"])((?:(?!\2).)*?[A-Za-z]{3,}(?:(?!\2).)*?)\2/g;
  for (const m of content.matchAll(props)) {
    const text = m[3];
    if (/^[a-z][a-zA-Z]*$/.test(text)) continue; // identifiers such as 'primary'
    if (/^[a-z]+\.[A-Za-z.]+$/.test(text)) continue; // translation keys
    if (hasEnglishWords(text)) add(m.index, `prop:${m[1]}`, text);
  }

  return findings;
}

function placeholders(str) {
  return [...String(str).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
}

async function loadMessages() {
  const server = await createServer({
    root: ROOT,
    configFile: false,
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const mod = await server.ssrLoadModule('/src/i18n/messages/index.ts');
    return mod.messages;
  } finally {
    await server.close();
  }
}

async function main() {
  const problems = [];
  const messages = await loadMessages();
  let keyCount = 0;
  const namespaceStats = [];

  for (const [ns, bundle] of Object.entries(messages)) {
    const enKeys = Object.keys(bundle.en);
    keyCount += enKeys.length;
    namespaceStats.push([ns, enKeys.length]);
    for (const lang of ['hi', 'mr']) {
      const dict = bundle[lang] ?? {};
      const keys = Object.keys(dict);
      for (const k of enKeys) {
        if (!(k in dict)) problems.push(`[missing-key] ${lang}: ${ns}.${k}`);
        else if (!String(dict[k]).trim()) problems.push(`[empty-value] ${lang}: ${ns}.${k}`);
        else {
          if (placeholders(dict[k]) !== placeholders(bundle.en[k])) {
            problems.push(`[placeholder-mismatch] ${lang}: ${ns}.${k} ("${bundle.en[k]}" vs "${dict[k]}")`);
          }
          if (dict[k] === bundle.en[k] && hasEnglishWords(bundle.en[k])) {
            problems.push(`[untranslated-value] ${lang}: ${ns}.${k} = "${String(dict[k]).slice(0, 70)}"`);
          }
        }
      }
      for (const k of keys) {
        if (!(k in bundle.en)) problems.push(`[extra-key] ${lang}: ${ns}.${k}`);
      }
    }
  }

  const files = walk(SRC);
  const hardcoded = files.flatMap(scanFile);

  console.log(`\nBriefReady i18n check`);
  console.log(`  Namespaces: ${namespaceStats.length}   Keys per language: ${keyCount}   Languages: en, hi, mr`);
  console.log(`  Scanned ${files.length} .tsx files for hardcoded interface text.\n`);

  if (problems.length) {
    console.log(`Dictionary problems (${problems.length}):`);
    for (const p of problems) console.log(`  ${p}`);
    console.log('');
  } else {
    console.log('Dictionary parity: OK (all namespaces have matching, non-empty en/hi/mr keys and placeholders).\n');
  }

  if (hardcoded.length) {
    const byFile = new Map();
    for (const f of hardcoded) {
      if (!byFile.has(f.file)) byFile.set(f.file, []);
      byFile.get(f.file).push(f);
    }
    console.log(`Possible hardcoded English interface text (${hardcoded.length} in ${byFile.size} files):`);
    for (const [file, list] of byFile) {
      console.log(`  ${file}`);
      for (const f of list) console.log(`    L${f.line} [${f.kind}] ${f.text}`);
    }
    console.log('');
  } else {
    console.log('Hardcoded text scan: OK (no untranslated interface text found).\n');
  }

  const failed = problems.length > 0 || hardcoded.length > 0;
  if (failed && !REPORT_ONLY) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
