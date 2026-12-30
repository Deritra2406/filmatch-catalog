import fs from 'fs';

const TARGET_COUNT = 10000;
const START_YEAR = 2026;
const END_YEAR = 1980;

const USER_AGENT = 'FilmatchCatalogBot/1.0 (https://github.com/Deritra2406/filmatch-catalog)';

// Hollywood (English) + Indian languages from Wikidata (wdt:P364)
const LANGUAGES = [
  { name: 'English', qid: 'wd:Q1860', limit: 150 },
  { name: 'Hindi', qid: 'wd:Q1568', limit: 250 },
  { name: 'Telugu', qid: 'wd:Q8097', limit: 250 },
  { name: 'Tamil', qid: 'wd:Q5885', limit: 250 },
  { name: 'Malayalam', qid: 'wd:Q36236', limit: 250 },
  { name: 'Kannada', qid: 'wd:Q33673', limit: 250 }
];

const BAD_IMAGE_WORDS = [
  'premiere', 'festival', 'cannes', 'sundance', 'venice', 'tiff',
  'ovation', 'cast', 'crew', 'press', 'conference', 'screening',
  'red carpet', 'carpet', 'panel', 'q&a', 'award', 'ceremony',
  'actor', 'actress', 'director', 'producer', 'talk', 'interview'
];

function isLikelyEventPhoto(fileUrl = '') {
  const decoded = decodeURIComponent(fileUrl).toLowerCase();
  return BAD_IMAGE_WORDS.some((word) => decoded.includes(word));
}

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function fetchYearAndLanguage(year, lang) {
  const sparql = `
    SELECT DISTINCT ?film ?filmLabel ?filmDescription ?poster ?genreLabel ?runtime WHERE {
      ?film wdt:P31 wd:Q11424;
            wdt:P364 ${lang.qid};
            wdt:P577 ?pubDate;
            wdt:P18 ?poster.
      FILTER(YEAR(?pubDate) = ${year})
      OPTIONAL { ?film wdt:P136 ?genre. }
      OPTIONAL { ?film wdt:P2047 ?runtime. }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    }
    LIMIT ${lang.limit}
  `;

  const url = `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT }
  });

  if (!res.ok) {
    console.warn(`${lang.name} ${year} skipped (HTTP ${res.status})`);
    return [];
  }

  const data = await res.json();
  return data?.results?.bindings || [];
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const seen = new Set();
  const movies = [];

  for (let year = START_YEAR; year >= END_YEAR; year--) {
    if (movies.length >= TARGET_COUNT) break;

    for (const lang of LANGUAGES) {
      if (movies.length >= TARGET_COUNT) break;

      console.log(`Fetching ${lang.name} ${year}... (total so far: ${movies.length})`);
      const rows = await fetchYearAndLanguage(year, lang);

      for (const row of rows) {
        if (movies.length >= TARGET_COUNT) break;

        const qid = row.film?.value?.split('/').pop();
        const title = row.filmLabel?.value;
        if (!qid || !title || title.startsWith('Q') || seen.has(qid)) continue;

        const rawPoster = (row.poster?.value || '').replace('http://', 'https://');
        if (!rawPoster || isLikelyEventPhoto(rawPoster)) {
          continue; // Skip event/crew photos instead of using them as a poster
        }

        seen.add(qid);
        const poster = `${rawPoster}?width=500`;
        const runtime = row.runtime?.value ? `${Math.round(Number(row.runtime.value))} min` : '120 min';

        movies.push({
          id: qid,
          title,
          language: lang.name,
          year: String(year),
          genre: row.genreLabel?.value || 'Feature Film',
          runtime,
          poster,
          overview: row.filmDescription?.value || `${lang.name} film released in ${year}.`
        });
      }

      // Small pause to respect Wikidata's rate limits
      await sleep(400);
    }
  }

  const xmlItems = movies.map((m) => `  <movie id="${escapeXml(m.id)}">
    <title>${escapeXml(m.title)}</title>
    <language>${escapeXml(m.language)}</language>
    <year>${escapeXml(m.year)}</year>
    <genre>${escapeXml(m.genre)}</genre>
    <runtime>${escapeXml(m.runtime)}</runtime>
    <poster>${escapeXml(m.poster)}</poster>
    <overview>${escapeXml(m.overview)}</overview>
  </movie>`).join('\n');

  const today = new Date().toISOString().slice(0, 10);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<catalog updated="${today}" count="${movies.length}" source="Wikidata-CC0">\n${xmlItems}\n</catalog>\n`;

  fs.writeFileSync('movies.xml', xml, 'utf-8');
  console.log(`Done! Generated movies.xml with ${movies.length} movies.`);
}

main().catch((err) => {
  console.error('Failed:', err);
  process.exit(1);
});
