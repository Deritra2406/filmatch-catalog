import fs from 'fs';

const REGIONS = [
  {
    code: 'IN',
    platform: 'JioHotstar / Netflix',
    buildUrl: (title) => `https://www.justwatch.com/in/search?q=${encodeURIComponent(title)}`
  },
  {
    code: 'US',
    platform: 'Max / Netflix',
    buildUrl: (title) => `https://www.justwatch.com/us/search?q=${encodeURIComponent(title)}`
  },
  {
    code: 'GB',
    platform: 'Netflix / Sky Go',
    buildUrl: (title) => `https://www.justwatch.com/uk/search?q=${encodeURIComponent(title)}`
  },
  {
    code: 'CA',
    platform: 'Crave / Netflix',
    buildUrl: (title) => `https://www.justwatch.com/ca/search?q=${encodeURIComponent(title)}`
  },
  {
    code: 'AE',
    platform: 'OSN+ / Netflix',
    buildUrl: (title) => `https://www.justwatch.com/ae/search?q=${encodeURIComponent(title)}`
  },
  {
    code: 'AU',
    platform: 'Stan / Netflix',
    buildUrl: (title) => `https://www.justwatch.com/au/search?q=${encodeURIComponent(title)}`
  }
];

const USER_AGENT = 'FilmatchCatalogBot/1.0 (https://github.com/Deritra2406/filmatch-catalog)';

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function loadOverrides() {
  try {
    if (fs.existsSync('overrides.json')) {
      return JSON.parse(fs.readFileSync('overrides.json', 'utf-8'));
    }
  } catch (err) {
    console.warn('Could not parse overrides.json, continuing without overrides:', err.message);
  }
  return {};
}

function extractCommonsFilename(specialFilePathUrl = '') {
  try {
    const clean = specialFilePathUrl.split('?')[0];
    const parts = clean.split('/Special:FilePath/');
    if (parts.length < 2) return null;
    return decodeURIComponent(parts[1]);
  } catch {
    return null;
  }
}

async function getCommonsThumbAndLicense(fileName) {
  if (!fileName) return null;
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    titles: fileName.startsWith('File:') ? fileName : `File:${fileName}`,
    prop: 'imageinfo',
    iiprop: 'url|extmetadata',
    iiurlwidth: '500'
  });

  try {
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, {
      headers: { 'User-Agent': USER_AGENT }
    });
    if (!res.ok) return null;
    const data = await res.json();
    const pages = data?.query?.pages || {};
    const page = Object.values(pages)[0];
    const info = page?.imageinfo?.[0];
    if (!info) return null;

    const license = info.extmetadata?.LicenseShortName?.value || '
