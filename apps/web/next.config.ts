// next.config.ts
// Config Next.js 16 du template.
//
// cacheComponents: true → active le Partial Pre-rendering (PPR) par défaut.
// Conséquence architecturale : toute page qui lit des données non cachées
// SANS accès direct aux cookies (via getUserInfo → Supabase) doit appeler
// `await connection()` (next/server) en tête de fonction, sinon Next lève
// "Uncached data was accessed outside of <Suspense>".

const path = require('path')
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

module.exports = {
  turbopack: { root: path.join(__dirname, '../..') },
  allowedDevOrigins: ['172.29.128.1'],
  experimental: {
    // Transforme les imports barrel en imports directs au build (bundle size)
    optimizePackageImports: ['lucide-react'],
  
  },

  cacheComponents: true,
  // Comportement de navigation actuel conservé (option lue à partir de Next 16.3)
  partialPrefetching: false,

  images: {
    remotePatterns: [
      // ⚠ À ÉTENDRE PAR PROJET — ajouter les hosts d'images du projet
      // (ex : le domaine de stockage Supabase du projet)
      ...(supabaseUrl
        ? [
            {
              protocol: 'https',
              hostname: new URL(supabaseUrl).hostname,
            },
          ]
        : []),
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      }
    ],
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
      {
        source: '/sw.js',
        headers: [
          {
            key: 'Content-Type',
            value: 'application/javascript; charset=utf-8',
          },
          {
            key: 'Cache-Control',
            value: 'no-cache, no-store, must-revalidate',
          },
          {
            key: 'Content-Security-Policy',
            value: "default-src 'self'; script-src 'self'",
          },
        ],
      },
    ]
  },
}