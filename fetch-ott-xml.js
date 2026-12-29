import fs from 'fs';

const TMDB_TOKEN = process.env.TMDB_TOKEN;
if (!TMDB_TOKEN) {
  console.error('Missing TMDB_TOKEN secret!');
  process.exit(1);
}

const REGION = 'IN';
const IMG_BASE = 'https://image.tmdb.org/t/p/w500';
const headers = {
  accept: 'application/json',
  Authorization: `Bearer ${TMDB_TOKEN}`
};

const ALLOWED_OTTS = [
  'Netflix',
  'Amazon Prime Video',
  'Disney Plus Hotstar',
  'JioHotstar',
  'ZEE5',
  'Sony Liv',
  'Apple TV+'
];

function escapeXml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function main() {
  const genreRes = await fetch('https://api.themoviedb.org/3/genre/movie/list?language=en-US', { headers });
  const { genres = [] } = await genreRes.json();
  const genreMap = Object.fromEntries(genres.map(g => [g.id, g.name]));

  const movies = [];
  for (let page = 1; page <= 2; page++) {
    const url = `https://api.themoviedb.org/3/discover/movie?watch_region=${REGION}&with_watch_monetization_types=flatrate&sort_by=popularity.desc&page=${page}`;
    const res = await fetch(url, { headers });
    const data = await res.json();

    for (const m of data.results || []) {
      const provRes = await fetch(`https://api.themoviedb.org/3/movie/${m.id}/watch/providers`, { headers });
      const provData = await provRes.json();
      const inFlatrate = provData.results?.[REGION]?.flatrate || [];

      const matchedOtt = inFlatrate.find(p =>
        ALLOWED_OTTS.some(name => p.provider_name.toLowerCase().includes(name.toLowerCase().split(' ')[0]))
      );
      if (!matchedOtt) continue;

      movies.push({
        id: m.id,
        title: m.title,
        platform: matchedOtt.provider_name,
        year: m.release_date ? m.release_date.slice(0, 4) : '',
        rating: m.vote_average ? m.vote_average.toFixed(1) : 'N/A',
        description: m.overview || 'No description available.',
        image: m.poster_path ? `${IMG_BASE}${m.poster_path}` : '',
        genres: (m.genre_ids || []).map(id => genreMap[id]).filter(Boolean),
        deeplink: provData.results?.[REGION]?.link || ''
      });
    }
  }

  const xmlItems = movies.map(m => `
  <movie id="${m.id}">
    <title>${escapeXml(m.title)}</title>
    <platform>${escapeXml(m.platform)}</platform>
    <year>${escapeXml(m.year)}</year>
    <rating>${escapeXml(m.rating)}</rating>
    <genres>${m.genres.map(g => `\n      <genre>${escapeXml(g)}</genre>`).join('')}
    </genres>
    <description>${escapeXml(m.description)}</description>
    <image>${escapeXml(m.image)}</image>
    <deeplink>${escapeXml(m.deeplink)}</deeplink>
  </movie>`).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<catalog region="${REGION}" updated="${new Date().toISOString().slice(0, 10)}">\n${xmlItems}\n</catalog>`;
  fs.writeFileSync('movies.xml', xml, 'utf-8');
  console.log(`Saved ${movies.length} movies to movies.xml`);
}

main();
