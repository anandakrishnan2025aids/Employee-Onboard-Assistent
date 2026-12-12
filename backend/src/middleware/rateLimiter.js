const AppError = require('../utils/AppError');

const memoryBuckets = new Map();

function createRateLimiter({
  prefix,
  windowSeconds = 900,
  maxRequests = 30,
  keyGenerator = (req) => req.user?._id?.toString() || req.ip || 'anonymous',
  message = 'Too many requests. Please try again later.',
} = {}) {
  return (req, res, next) => {
    const identifier = keyGenerator(req);
    const key = `ratelimit:${prefix}:${identifier}`;
    const now = Date.now();
    const bucket = memoryBuckets.get(key);

    if (!bucket || bucket.expiresAt <= now) {
      memoryBuckets.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(maxRequests - 1));
      return next();
    }

    bucket.count += 1;
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - bucket.count)));

    if (bucket.count > maxRequests) {
      return next(new AppError(message, 429));
    }
    return next();
  };
}

const loginRateLimiter = createRateLimiter({
  prefix: 'auth-login',
  windowSeconds: 900,
  maxRequests: 25,
  keyGenerator: (req) => req.ip || 'anonymous',
  message: 'Too many login attempts. Please wait 15 minutes before trying again.',
});

const aiChatRateLimiter = createRateLimiter({
  prefix: 'ai-chat',
  windowSeconds: 900,
  maxRequests: 30,
  keyGenerator: (req) => req.user?._id?.toString() || req.ip || 'anonymous',
  message: 'AI assistant rate limit reached. Please wait a few minutes before sending more questions.',
});

module.exports = {
  createRateLimiter,
  loginRateLimiter,
  aiChatRateLimiter,
};
