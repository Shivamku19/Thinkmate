import zlib from "node:zlib";

const COMPRESSIBLE_THRESHOLD = 1024; // bytes
const SKIP_CONTENT_TYPES = /^(image|video|audio)\/|text\/event-stream|application\/octet-stream/i;

/**
 * Lightweight zero-dependency Brotli / Gzip response compression middleware.
 * Compresses buffered Express responses (`res.json` / `res.send`) above 1KB
 * while leaving SSE streams (`res.write`) untouched for zero-buffering latency.
 */
export function compressionMiddleware(req, res, next) {
  if (req.method === "HEAD") return next();

  const acceptEncoding = String(req.headers["accept-encoding"] || "");
  const supportsBr = /\bbr\b/i.test(acceptEncoding);
  const supportsGzip = /\bgzip\b/i.test(acceptEncoding);

  if (!supportsBr && !supportsGzip) return next();

  const originalSend = res.send.bind(res);

  res.send = function compressedSend(body) {
    if (
      res.headersSent ||
      res.getHeader("Content-Encoding") ||
      body == null
    ) {
      return originalSend(body);
    }

    const contentType = String(res.getHeader("Content-Type") || "");
    if (SKIP_CONTENT_TYPES.test(contentType)) {
      return originalSend(body);
    }

    let buffer;
    if (Buffer.isBuffer(body)) {
      buffer = body;
    } else if (typeof body === "string") {
      if (!contentType) {
        res.setHeader("Content-Type", "text/html; charset=utf-8");
      }
      buffer = Buffer.from(body, "utf8");
    } else if (typeof body === "object") {
      if (!contentType) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
      }
      buffer = Buffer.from(JSON.stringify(body), "utf8");
    } else {
      return originalSend(body);
    }

    if (buffer.length < COMPRESSIBLE_THRESHOLD) {
      return originalSend(body);
    }

    res.setHeader("Vary", "Accept-Encoding");

    const compressFn = supportsBr ? zlib.brotliCompress : zlib.gzip;
    const encoding = supportsBr ? "br" : "gzip";
    const options = supportsBr
      ? { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }
      : { level: 6 };

    compressFn(buffer, options, (err, compressed) => {
      if (err || res.headersSent) {
        return originalSend(body);
      }
      res.setHeader("Content-Encoding", encoding);
      res.setHeader("Content-Length", compressed.length);
      return res.end(compressed);
    });

    return res;
  };

  next();
}
