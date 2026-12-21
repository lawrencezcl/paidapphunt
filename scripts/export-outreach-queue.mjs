// scripts/export-outreach-queue.mjs
import fs from 'node:fs';
import path from 'node:path';

const SITE_URL = (process.env.VITE_SITE_URL || 'https://paidapphunt.icu').replace(/\/$/, '');
const DATA_FILE = path.resolve('src/data/catalog1000.json');
const OUT_FILE = path.resolve('outreach-queue.csv');

function csvEscape(value = '') {
  const str = String(value).replace(/\r?\n/g, ' ').replace(/"/g, '""');
  return `"${str}"`;
}

function slugifyAppName(name, storeId, platform = 'ios') {
  const cleanName = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  const tag = platform === 'android' ? 'aos' : 'ios';
  const cleanId =
    platform === 'android'
      ? String(storeId || '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48)
      : String(storeId || '').replace(/[^0-9]/g, '');
  return `${cleanName || `${tag}-app`}-${tag}-${cleanId || 'teardown'}`;
}

if (!fs.existsSync(DATA_FILE)) {
  console.error(`Missing dataset file: ${DATA_FILE}`);
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const apps = Array.isArray(raw) ? raw : raw.apps || [];

const headers = [
  'app_name',
  'founder_x_or_email',
  'profile_url',
  'x_post_draft',
  'dm_draft',
  'email_subject',
  'email_body',
];

const rows = apps.map((app) => {
  const name = app.name || app.title || 'Unknown App';
  const slug =
    app.teardownSlug ||
    app.slug ||
    slugifyAppName(name, app.storeId || app.id, app.platform);
  const contact = app.founderX || app.founderEmail || app.twitter || app.developer || '';
  const profileUrl = `${SITE_URL}/teardown/${encodeURIComponent(slug)}`;
  const xPost = `Just broke down how ${contact || name} built ${name}. Full teardown + monetization snapshot: ${profileUrl}`;
  const dm = `Hey! Featured ${name} on PaidAppHunt (${profileUrl}). Reply if any details need updating or if you'd like the embed badge.`;
  const emailSubject = `Featured ${name} on PaidAppHunt`;
  const emailBody = `Hi, I published a teardown of ${name} on PaidAppHunt: ${profileUrl}. Let me know if you want to update any metric or grab the Featured badge.`;

  return [name, contact, profileUrl, xPost, dm, emailSubject, emailBody]
    .map(csvEscape)
    .join(',');
});

fs.writeFileSync(OUT_FILE, [headers.join(','), ...rows].join('\n'), 'utf8');
console.log(`Exported ${rows.length} outreach rows to ${OUT_FILE}`);
