// ─────────────────────────────────────────────────────────────────────────────
// store.js — نگهداری نشست حساب روبینو روی سرور (فایل JSON با دسترسی ۶۰۰)
// ─────────────────────────────────────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const SESSION_FILE = path.join(DATA_DIR, 'session.json');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
}

export function readSession() {
  try {
    const raw = fs.readFileSync(SESSION_FILE, 'utf8');
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return null;
    return data;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  ensureDir();
  const tmp = `${SESSION_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(session, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, SESSION_FILE);
  try {
    fs.chmodSync(SESSION_FILE, 0o600);
  } catch {
    /* در ویندوز معنا ندارد */
  }
  return session;
}

export function patchSession(patch) {
  const current = readSession() || {};
  return saveSession({ ...current, ...patch, updatedAt: new Date().toISOString() });
}

export function clearSession() {
  try {
    fs.unlinkSync(SESSION_FILE);
  } catch {
    /* فایل نبوده */
  }
}

export function sessionFile() {
  return SESSION_FILE;
}
