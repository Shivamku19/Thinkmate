const USER_CACHE_TTL_MS = 15_000;
const MAX_CACHE_SIZE = 500;

const cache = new Map();

export function getCachedUser(userId) {
  const key = String(userId);
  const entry = cache.get(key);
  if (!entry) return null;

  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }

  return entry.user;
}

export function setCachedUser(userId, user) {
  if (!user) return;
  const key = String(userId);

  if (cache.size >= MAX_CACHE_SIZE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }

  cache.set(key, {
    user,
    expiresAt: Date.now() + USER_CACHE_TTL_MS,
  });
}

export function invalidateUserCache(userId) {
  if (!userId) return;
  cache.delete(String(userId));
}
