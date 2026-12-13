const prisma = require('../config/database');

const CACHE_TTL_MS = 15 * 1000;
let _cache = new Map();

/**
 * Fetch a SystemSetting value with short-lived in-process caching.
 * Safe in tests/offline mode: falls back to defaultValue if DB fails.
 */
async function getSetting(key, defaultValue = null) {
  const cached = _cache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }
  try {
    const row = await prisma.systemSetting.findUnique({ where: { key } });
    const value = row ? row.value : defaultValue;
    _cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
    return value;
  } catch (_) {
    return defaultValue;
  }
}

async function getBooleanSetting(key, defaultValue = false) {
  const raw = await getSetting(key, String(defaultValue));
  return raw === 'true' || raw === true;
}

async function getNumberSetting(key, defaultValue = 0) {
  const raw = await getSetting(key, String(defaultValue));
  const num = parseFloat(raw);
  return Number.isFinite(num) ? num : defaultValue;
}

function invalidateSettingsCache() {
  _cache.clear();
}

module.exports = {
  getSetting,
  getBooleanSetting,
  getNumberSetting,
  invalidateSettingsCache,
};
