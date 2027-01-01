const dev = process.env.NODE_ENV === 'development'

/**
 * Files people open here are often private. This policy makes the browser refuse to send
 * anything to another site, even if a future dependency tries to.
 */
const policy = [
  "default-src 'self'",
  // The reader of text in pictures is WebAssembly. This allows that alone, and not code made from text.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data: blob:",
  "connect-src 'self' blob: data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ')

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  webpack: (config) => {
    // pdf.js asks for this only when it runs in Node.
    config.resolve.alias.canvas = false
    return config
  },
  /** Someone who chose Bangla gets the ready-made Bangla copy in app/bn, at the same address. */
  async rewrites() {
    const has = [{ type: 'cookie', key: 'lang', value: 'bn' }]
    return {
      beforeFiles: [
        { source: '/', has, destination: '/bn' },
        // One word and no dot, so a page and not a file. Not "bn" itself, which the line above may have put there.
        { source: '/:page((?!bn$)[^./]+)', has, destination: '/bn/:page' },
      ],
    }
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: policy },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
        ],
      },
    ]
  },
}

module.exports = nextConfig
