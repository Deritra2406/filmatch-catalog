import fs from 'fs';

const REGIONS = [
  { code: 'IN', platform: 'JioHotstar / Netflix', buildUrl: (t) => `https://www.justwatch.com/in/search?q=${encodeURIComponent(t)}` },
  { code: 'US', platform: 'Max / Netflix', buildUrl: (t) => `https://www.justwatch.com/us/search?q=${encodeURIComponent(t)}` },
  { code: 'GB', platform: 'Netflix / Sky Go', buildUrl: (t) => `https://www.justwatch.com/uk/search?q=${encodeURIComponent(t)}` },
  { code: 'CA', platform: 'Crave / Netflix', buildUrl: (t) => `https://www.justwatch.com/ca/search?q=${encodeURIComponent(t)}` },
  { code: 'AE', platform: 'OSN+ / Netflix', buildUrl: (t) => `https://www.justwatch.com/ae/search?q=${encodeURIComponent(t)}` },
  { code: 'AU', platform: 'Stan / Netflix', buildUrl: (t) => `https://www.justwatch.com/au/search?q=${encodeURIComponent(t)}` }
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
    console.warn('Could not parse overrides.json:', err.message);
  }
  return {};
}

function extractCommonsFilename(url = '') {
  try {
    const clean = url.split('?')[0];
    const parts = clean.split('/Special:FilePath/');
    return parts.length >= 2 ? decodeURIComponent(parts[1]) : null;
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
    const page = Object.values(data?.query?.pages || {})[0];
    const info = page?.imageinfo?.[0];
    if (!info) return null;

    const license = info.extmetadata?.LicenseShortName?.value || 'CC';
    const artist = (info.extmetadata?.Artist?.value || '')
      .replace(/<[^>]*>/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      posterUrl: info.thumburl || info.url,
      credit: artist ? `${license} - ${artist}` : license
    };
  } catch {
    return null;
  }
}

async function fetchWikidataMovies() {
  const sparql = `
    SELECT DISTINCT ?film ?filmLabel ?filmDescription ?year ?runtime ?poster ?genreLabel WHERE {
      ?film wdt:P31 wd:Q11424;
            wdt:P577 ?pubDate;
            wdt:P18 ?poster.
      BIND(YEAR(?pubDate) AS ?year)
      FILTER(?year >= 2022 && ?year <= 2026)
      OPTIONAL { ?film wdt:P136 ?genre. }
      OPTIONAL { ?film wdt:P2047 ?runtime. }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    }
    ORDER BY DESC(?year)
    LIMIT 60
  `;

  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`Wikidata SPARQL error: HTTP ${res.status}`);

  const data = await res.json();
  const seen = new Set();
  const candidates = [];

  for (const row of data.results.bindings) {
    const qid = row.film?.value?.split('/').pop();
    const title = row.filmLabel?.value;
    if (!qid || !title || title.startsWith('Q') || seen.has(qid)) continue;
    seen.add(qid);

    const rawPoster = (row.poster?.value || '').replace('http://', 'https://');
    candidates.push({
      id: qid,
      title,
      year: row.year?.value || '2025',
      genre: row.genreLabel?.value || 'Feature Film',
      runtime: row.runtime?.value ? `${Math.round(Number(row.runtime.value))} min` : '120 min',
      rating: '8.0',
      rawPoster: rawPoster ? `${rawPoster}?width=500` : '',
      fileName: extractCommonsFilename(rawPoster),
      overview: row.filmDescription?.value || `A ${row.year?.value || ''} film available to watch together across regions.`
    });

    if (candidates.length >= 30) break;
  }

  const movies = [];
  for (const movie of candidates) {
    const commonsInfo = await getCommonsThumbAndLicense(movie.fileName);
    movies.push({
      id: movie.id,
      title: movie.title,
      year: movie.year,
      genre: movie.genre,
      runtime: movie.runtime,
      rating: movie.rating,
      poster: commonsInfo?.posterUrl || movie.rawPoster,
      credit: commonsInfo?.credit || 'Wikimedia Commons',
      overview: movie.overview
    });
  }
  return movies;
}

async function main() {
  const overrides = loadOverrides();
  const movies = await fetchWikidataMovies();

  const xmlItems = movies.map((m) => {
    const movieOverride = overrides[m.id] || {};
    const regionsXml = REGIONS.map((r) => {
      const regionOverride = movieOverride[r.code];
      const platform = regionOverride?.platform || r.platform;
      const deeplink = regionOverride?.deeplink || r.buildUrl(m.title);
      return `      <region code="${r.code}" platform="${escapeXml(platform)}" deeplink="${escapeXml(deeplink)}" />`;
    }).join('\n');

    return `  <movie id="${escapeXml(m.id)}">
    <title>${escapeXml(m.title)}</title>
    <year>${escapeXml(m.year)}</year>
    <genre>${escapeXml(m.genre)}</genre>
    <runtime>${escapeXml(m.runtime)}</runtime>
    <rating>${escapeXml(m.rating)}</rating>
    <poster>${escapeXml(m.poster)}</poster>
    <credit>${escapeXml(m.credit)}</credit>
    <overview>${escapeXml(m.overview)}</overview>
    <availability>
${regionsXml}
    </availability>
  </movie>`;
  }).join('\n');

  const today = new Date().toISOString().slice(0, 10);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<catalog updated="${today}" source="Wikidata-CC0">\n${xmlItems}\n</catalog>\n`;

  fs.writeFileSync('movies.xml', xml, 'utf-8');
  console.log(`Generated movies.xml with ${movies.length} movies.`);
}

main().catch((err) => {
  console.error('Failed to generate movies.xml:', err);
  process.exit(1);
});
