const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config();

const db = require('./config/database');
const productRoutes = require('./routes/productRoutes');
const userRoutes = require('./routes/userRoutes');
const cartRoutes = require('./routes/cartRoutes');
const orderRoutes = require('./routes/orderRoutes');

const app = express();
const PORT = process.env.PORT || 3000;

const INDEX_HTML_PATH = path.join(__dirname, 'views', 'index.html');
const INDEX_ROBOTS = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
const NOINDEX_ROBOTS = 'noindex, follow';
const DEFAULT_TITLE = 'Avani Life Organics | Pure Organic Products & Farm Visits';
const DEFAULT_DESCRIPTION = 'Shop pure organic oils, spices, sweeteners, skincare and grains from Avani Life Organics. Visit our farm in Amdapur, Moinabad, Rangareddy.';
const CATEGORY_LABELS = {
  oils: 'Oils',
  spices: 'Spices',
  sweeteners: 'Sweeteners',
  skincare: 'Skincare',
  beverages: 'Beverages',
  grains: 'Grains & Pulses',
};
const CATEGORY_DESCRIPTIONS = {
  oils: 'Shop pure, naturally sourced organic oils from Avani Life Organics — cold-pressed and authentic for everyday cooking and wellness.',
  spices: 'Discover aromatic organic spices from Avani Life Organics, naturally grown and carefully sourced for rich flavor and purity.',
  sweeteners: 'Explore natural organic sweeteners from Avani Life Organics — pure alternatives for wholesome cooking and daily wellness.',
  skincare: 'Browse gentle organic skincare essentials from Avani Life Organics, made with naturally sourced ingredients for healthy skin.',
  beverages: 'Shop refreshing organic beverages from Avani Life Organics, crafted from naturally grown ingredients for everyday wellness.',
  grains: 'Buy organic grains and pulses from Avani Life Organics — wholesome, naturally grown staples for your kitchen.',
};

let cachedIndexHtml = null;

function getIndexTemplate() {
  if (!cachedIndexHtml) {
    cachedIndexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  }
  return cachedIndexHtml;
}

function getSiteUrl(req) {
  const configured = (process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;

  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = forwardedProto
    ? String(forwardedProto).split(',')[0].trim()
    : (req.protocol || 'https');
  const host = req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeJsonForScript(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function truncateMeta(text, maxLength = 155) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}

function formatDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function renderIndexHtml({ siteUrl, title, description, canonicalUrl, ogType, ogImage, jsonLd, robots }) {
  const replacements = {
    '%SITE_URL%': siteUrl,
    '%PAGE_TITLE%': escapeHtml(title),
    '%PAGE_DESCRIPTION%': escapeHtml(description),
    '%CANONICAL_URL%': escapeHtml(canonicalUrl),
    '%OG_TYPE%': escapeHtml(ogType),
    '%OG_IMAGE%': escapeHtml(ogImage),
    '%ROBOTS%': escapeHtml(robots || INDEX_ROBOTS),
  };

  let html = getIndexTemplate();
  for (const [token, value] of Object.entries(replacements)) {
    html = html.split(token).join(value);
  }

  const jsonLdTag = jsonLd
    ? `<script type="application/ld+json" id="page-jsonld">${escapeJsonForScript(jsonLd)}</script>`
    : '';
  return html.replace('<!--PAGE_JSON_LD-->', () => jsonLdTag);
}

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve uploaded images from PostgreSQL (serverless-safe), with local fallback
app.get('/uploads/:filename', async (req, res, next) => {
  try {
    const result = await db.query(
      'SELECT mimetype, data FROM uploaded_files WHERE filename = $1',
      [req.params.filename]
    );
    if (result.rows.length > 0) {
      res.set('Content-Type', result.rows[0].mimetype);
      res.set('Cache-Control', 'public, max-age=31536000, immutable');
      return res.send(result.rows[0].data);
    }
    next();
  } catch (err) {
    next(err);
  }
});
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// SEO: robots.txt
app.get('/robots.txt', (req, res) => {
  const siteUrl = getSiteUrl(req);
  res
    .type('text/plain')
    .set('Cache-Control', 'public, max-age=3600, s-maxage=3600')
    .send([
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /admin.html',
      'Disallow: /api/',
      '',
      `Sitemap: ${siteUrl}/sitemap.xml`,
      '',
    ].join('\n'));
});

// SEO: dynamic sitemap with categories and products
app.get('/sitemap.xml', async (req, res, next) => {
  try {
    const siteUrl = getSiteUrl(req);
    const today = new Date().toISOString().slice(0, 10);
    const urls = [
      { loc: `${siteUrl}/`, lastmod: today, changefreq: 'daily', priority: '1.0' },
      ...Object.keys(CATEGORY_LABELS).map((category) => ({
        loc: `${siteUrl}/?category=${category}`,
        lastmod: today,
        changefreq: 'weekly',
        priority: '0.8',
      })),
    ];

    try {
      const result = await db.query('SELECT id, created_at FROM products ORDER BY created_at DESC');
      for (const product of result.rows) {
        urls.push({
          loc: `${siteUrl}/?product=${product.id}`,
          lastmod: formatDate(product.created_at) || today,
          changefreq: 'weekly',
          priority: '0.7',
        });
      }
    } catch (err) {
      console.error('Sitemap product query failed:', err.message);
    }

    const body = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls.map((url) => [
        '  <url>',
        `    <loc>${escapeXml(url.loc)}</loc>`,
        ...(url.lastmod ? [`    <lastmod>${escapeXml(url.lastmod)}</lastmod>`] : []),
        `    <changefreq>${url.changefreq}</changefreq>`,
        `    <priority>${url.priority}</priority>`,
        '  </url>',
      ].join('\n')),
      '</urlset>',
      '',
    ].join('\n');

    res
      .type('application/xml')
      .set('Cache-Control', 'public, max-age=3600, s-maxage=3600')
      .send(body);
  } catch (err) {
    next(err);
  }
});

// SEO: server-rendered homepage with dynamic metadata for products and categories
app.get(['/', '/index.html'], async (req, res, next) => {
  try {
    const siteUrl = getSiteUrl(req);
    const ogImage = `${siteUrl}/og-image.png`;
    let title = DEFAULT_TITLE;
    let description = DEFAULT_DESCRIPTION;
    let canonicalUrl = `${siteUrl}/`;
    let ogType = 'website';
    let robots = INDEX_ROBOTS;
    let jsonLd = null;

    const productParam = typeof req.query.product === 'string' ? req.query.product.trim() : '';
    const categoryParam = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const searchParam = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    if (searchParam) {
      robots = NOINDEX_ROBOTS;
    }

    if (productParam) {
      const productId = Number(productParam);
      if (Number.isInteger(productId) && productId > 0) {
        try {
          const result = await db.query(
            'SELECT id, name, description, price, category, stock, image FROM products WHERE id = $1',
            [productId]
          );

          if (result.rows.length > 0) {
            const product = result.rows[0];
            const productUrl = `${siteUrl}/?product=${product.id}`;
            const categoryLabel = CATEGORY_LABELS[product.category] || product.category;
            title = `${product.name} | Avani Life Organics`;
            description = truncateMeta(
              product.description || `Buy ${product.name} (${categoryLabel}) online from Avani Life Organics — pure organic products delivered fresh.`
            );
            canonicalUrl = productUrl;
            ogType = 'product';
            robots = searchParam ? NOINDEX_ROBOTS : INDEX_ROBOTS;

            let imageUrl;
            if (product.image) {
              try {
                imageUrl = new URL(product.image, `${siteUrl}/`).href;
              } catch (_) {
                imageUrl = undefined;
              }
            }

            jsonLd = {
              '@context': 'https://schema.org',
              '@type': 'Product',
              '@id': `${productUrl}#product`,
              name: product.name,
              description: product.description || description,
              ...(imageUrl ? { image: [imageUrl] } : {}),
              sku: `ALO-${product.id}`,
              category: categoryLabel,
              url: productUrl,
              brand: { '@type': 'Brand', name: 'Avani Life Organics' },
              offers: {
                '@type': 'Offer',
                url: productUrl,
                priceCurrency: 'INR',
                price: Number(product.price).toFixed(2),
                availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
                itemCondition: 'https://schema.org/NewCondition',
                seller: { '@type': 'Organization', name: 'Avani Life Organics' },
              },
            };
          } else {
            robots = NOINDEX_ROBOTS;
          }
        } catch (err) {
          console.error('SEO product lookup failed:', err.message);
        }
      } else {
        robots = NOINDEX_ROBOTS;
      }
    } else if (categoryParam) {
      if (Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, categoryParam)) {
        const label = CATEGORY_LABELS[categoryParam];
        title = `Organic ${label} | Avani Life Organics`;
        description = truncateMeta(CATEGORY_DESCRIPTIONS[categoryParam] || DEFAULT_DESCRIPTION);
        canonicalUrl = `${siteUrl}/?category=${encodeURIComponent(categoryParam)}`;
      } else {
        robots = NOINDEX_ROBOTS;
      }
    }

    res
      .set('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=86400')
      .type('html')
      .send(renderIndexHtml({ siteUrl, title, description, canonicalUrl, ogType, ogImage, jsonLd, robots }));
  } catch (err) {
    next(err);
  }
});

// Dedicated Admin Portal route (never indexed)
app.get(['/admin', '/admin.html'], (req, res) => {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// Serve frontend static assets
app.use(express.static(path.join(__dirname, 'public')));

// Health check endpoint for cloud hosting
app.get('/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (err) {
    res.status(500).json({ status: 'error', database: 'disconnected' });
  }
});

// Keep API responses out of search indexes
app.use('/api', (req, res, next) => {
  res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});

// API Info route
app.get('/api', (req, res) => {
  res.json({
    name: 'Avani Life Organics API',
    version: '1.0.0',
    endpoints: {
      products: '/api/products',
      users: '/api/users',
      cart: '/api/cart',
      orders: '/api/orders',
    },
  });
});

app.use('/api/products', productRoutes);
app.use('/api/users', userRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);

// Handle multer errors
app.use((err, req, res, next) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'File too large. Max size is 4MB.' });
  }
  if (err.message && err.message.includes('images are allowed')) {
    return res.status(400).json({ error: err.message });
  }
  next(err);
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Avani Life Organics server running on http://localhost:${PORT}`);
  });
}

module.exports = app;
