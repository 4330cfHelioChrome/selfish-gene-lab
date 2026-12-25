import { defineConfig } from 'vite';

// The strategy worker is inlined as a blob, so it inherits this policy:
// custom code can be evaluated but cannot reach the network.
const policy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval'",
  "worker-src blob:",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data:",
  "connect-src 'none'",
].join('; ');

export default defineConfig({
  build: { chunkSizeWarningLimit: 600 }, // the code editor, loaded only when opened
  base: './', // relative paths work under /<repository>/ on GitHub Pages
  plugins: [
    {
      name: 'content-security-policy',
      apply: 'build',
      transformIndexHtml: () => [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
          injectTo: 'head-prepend',
        },
      ],
    },
  ],
});
