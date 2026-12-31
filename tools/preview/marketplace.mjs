// Builds the sample data for the marketplace preview (web/src/marketplace/data.json): the demo
// agency's real published listings and project, plus generated agencies, builders, projects,
// listings and association dealers so the portal looks like a city-wide marketplace.
// Run after record.mjs and media.mjs.   node tools/preview/marketplace.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const pub = JSON.parse(readFileSync(new URL('../../web/src/preview/fixtures/public.json', import.meta.url), 'utf8'));
const OUT = new URL('../../web/src/marketplace/data.json', import.meta.url);

let seed = 20261231;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const int = (lo, hi) => Math.floor(lo + rnd() * (hi - lo + 1));
const round = (n, step) => Math.round(n / step) * step;
const id = (n) => (0x6c00000000 + n).toString(16).padStart(24, 'a');

// Photos recorded from the demo data (already rewritten to /preview-media/ by media.mjs).
const photos = [...new Set(JSON.stringify(pub).match(/\/preview-media\/[^"]+?\.(jpg|jpeg|png|webp)/g) ?? [])].filter((u) => !u.includes('-thumb'));

// Demo photos grouped by the kind of property they show, so a generated house gets a house photo.
const KIND = { HOUSE: 'home', PORTION: 'home', FARMHOUSE: 'home', FLAT: 'flat', APARTMENT: 'flat', RESIDENTIAL_PLOT: 'plot', COMMERCIAL_PLOT: 'plot', SHOP: 'shop', OFFICE: 'office' };
const byKind = {};
for (const l of pub['GET /public/sites/yousuf-estate-demo/listings?limit=48']?.data ?? []) {
  const k = KIND[l.propertyType];
  const img = l.coverImageUrl;
  if (k && img) (byKind[k] ??= []).push(img);
}
const photosFor = (type) => byKind[KIND[type]] ?? [];

const CITIES = {
  Karachi: { lat: 24.86, lng: 67.01, areas: ['DHA Phase 6', 'DHA Phase 8', 'Clifton Block 5', 'Gulshan-e-Iqbal', 'Bahria Town Karachi', 'Scheme 33', 'North Nazimabad', 'PECHS', 'Gulistan-e-Jauhar', 'Malir Cantt'] },
  Lahore: { lat: 31.52, lng: 74.35, areas: ['DHA Phase 5', 'DHA Phase 6', 'Bahria Town Lahore', 'Johar Town', 'Gulberg III', 'Model Town', 'Lake City', 'Wapda Town'] },
  Islamabad: { lat: 33.68, lng: 73.05, areas: ['F-7', 'E-11', 'G-13', 'Bahria Enclave', 'DHA Phase 2', 'B-17', 'Gulberg Greens'] },
  Rawalpindi: { lat: 33.6, lng: 73.04, areas: ['Bahria Town Phase 7', 'Saddar', 'Satellite Town', 'Chaklala Scheme 3'] },
  Faisalabad: { lat: 31.42, lng: 73.08, areas: ['Canal Road', 'Madina Town', 'Citi Housing'] },
};
const AGENCIES = [
  ['crescent-realty', 'Crescent Realty', 'Karachi', 2004, 'DHA and Clifton specialists — homes, flats and investment plots.'],
  ['lahore-estate-hub', 'Lahore Estate Hub', 'Lahore', 2011, 'Verified listings across DHA, Bahria and Johar Town.'],
  ['capital-property-point', 'Capital Property Point', 'Islamabad', 2009, 'Sector homes, apartments and farmhouses in the capital.'],
  ['al-noor-associates', 'Al-Noor Associates', 'Karachi', 1996, 'Family dealers in Gulshan and Jauhar for three decades.'],
  ['skyline-marketing', 'Skyline Real Estate Marketing', 'Rawalpindi', 2015, 'Bahria Town and new projects, sale and rent.'],
  ['green-acres-realtors', 'Green Acres Realtors', 'Faisalabad', 2013, 'Plots, houses and commercial property in Faisalabad.'],
];
const AGENT_NAMES = ['Ahsan Malik', 'Sana Tariq', 'Usman Ghani', 'Hira Javed', 'Kashif Mehmood', 'Ayesha Noor', 'Rizwan Akhtar', 'Mehwish Ali', 'Faisal Rauf', 'Zainab Iqbal', 'Hamza Sheikh', 'Nimra Khalid'];
const BUILDERS = [
  ['emaar-heights-builders', 'Heights Builders & Developers', 'Karachi', 2001, 'High-rise apartments and gated communities in Karachi.'],
  ['indus-developers', 'Indus Developers', 'Lahore', 2008, 'Mid-rise apartments and commercial towers in Lahore.'],
  ['margalla-builders', 'Margalla Builders', 'Islamabad', 2012, 'Smart homes and farmhouses around the capital.'],
];
const TYPES = [
  ['HOUSE', 'SALE', [5, 10, 20], 'MARLA', [18e6, 95e6], 0.26],
  ['FLAT', 'SALE', [950, 2600], 'SQ_FT', [8.5e6, 48e6], 0.2],
  ['RESIDENTIAL_PLOT', 'SALE', [120, 1000], 'SQ_YARD', [6e6, 140e6], 0.18],
  ['HOUSE', 'RENT', [5, 10, 20], 'MARLA', [70e3, 450e3], 0.1],
  ['FLAT', 'RENT', [900, 2200], 'SQ_FT', [45e3, 280e3], 0.1],
  ['SHOP', 'SALE', [180, 600], 'SQ_FT', [9e6, 45e6], 0.05],
  ['OFFICE', 'RENT', [500, 3000], 'SQ_FT', [90e3, 650e3], 0.05],
  ['COMMERCIAL_PLOT', 'SALE', [100, 400], 'SQ_YARD', [25e6, 180e6], 0.03],
  ['FARMHOUSE', 'SALE', [4, 16], 'KANAL', [60e6, 260e6], 0.03],
];
const AMENITIES = ['Parking', 'Gas', 'Electricity backup', 'Water boring', 'Security', 'Park nearby', 'Mosque nearby', 'School nearby', 'Lift', 'Servant quarter', 'Drawing room', 'Lawn', 'Corner', 'Main road'];
const pickType = () => {
  let r = rnd();
  for (const t of TYPES) if ((r -= t[5]) <= 0) return t;
  return TYPES[0];
};
const titleOf = (type, purpose, size, unit, area) => {
  const u = { MARLA: 'Marla', SQ_FT: 'sq ft', SQ_YARD: 'sq yd', KANAL: 'Kanal' }[unit] ?? unit.toLowerCase().replace(/_/g, ' ');
  const noun = { HOUSE: 'house', FLAT: 'apartment', RESIDENTIAL_PLOT: 'residential plot', SHOP: 'shop', OFFICE: 'office', COMMERCIAL_PLOT: 'commercial plot', FARMHOUSE: 'farmhouse' }[type] ?? type.toLowerCase().replace(/_/g, ' ');
  return `${size} ${u} ${noun} for ${purpose === 'RENT' ? 'rent' : 'sale'} in ${area}`;
};

const agencies = [];
const listings = [];
let n = 0;
// The demo agency, from its recorded public website.
const site = pub['GET /public/sites/yousuf-estate-demo']?.data;
const demoListings = pub['GET /public/sites/yousuf-estate-demo/listings?limit=48']?.data ?? [];
if (site) {
  agencies.push({ slug: site.slug, name: site.name.replace(/^DEMO\s*—\s*/, ''), city: 'Karachi', since: 1998, tagline: site.tagline, about: site.about, phone: site.phone, whatsapp: site.whatsapp, verified: true, agents: site.agents.map((a) => ({ id: a._id, name: a.fullName })), demoSite: true });
  for (const l of demoListings) {
    const detail = pub[`GET /public/sites/${site.slug}/listings/${l._id}`]?.data ?? {};
    listings.push({
      id: l._id, agencySlug: site.slug, agentId: site.agents[0]?._id, purpose: l.listingPurpose, type: l.propertyType,
      title: l.headline ?? titleOf(l.propertyType, l.listingPurpose, l.size, l.sizeUnit, l.location.society ?? l.location.area),
      city: l.location.city, area: l.location.society ?? l.location.area, block: l.location.block ?? null, size: l.size, sizeUnit: l.sizeUnit,
      price: l.price, beds: l.bedrooms ?? detail.bedrooms ?? null, baths: l.bathrooms ?? detail.bathrooms ?? null, verified: true, featured: true,
      images: (detail.media?.map((m) => m.url).filter(Boolean) ?? []).concat(l.coverImageUrl ? [l.coverImageUrl] : []).filter((v, i, a) => a.indexOf(v) === i),
      description: l.description, amenities: l.amenities ?? [], publishedAt: l.publishedAt, lat: l.approxLocation?.lat, lng: l.approxLocation?.lng,
    });
  }
}
for (const [slug, name, city, since, tagline] of AGENCIES) {
  const agents = Array.from({ length: int(2, 4) }, () => ({ id: id(++n), name: pick(AGENT_NAMES) }));
  agencies.push({ slug, name, city, since, tagline, about: `${name} has helped families in ${city} buy, sell and rent property since ${since}. Every listing is checked with the owner before it goes online.`, phone: `+92 3${int(0, 4)}${int(0, 9)} ${int(1000000, 9999999)}`, whatsapp: null, verified: rnd() > 0.25, agents });
  const count = int(9, 14);
  for (let i = 0; i < count; i++) {
    const [type, purpose, sizes, unit, [lo, hi]] = pickType();
    const c = rnd() < 0.6 ? city : pick(Object.keys(CITIES));
    const area = pick(CITIES[c].areas);
    const size = sizes.length === 3 ? pick(sizes) : round(int(sizes[0], sizes[1]), unit === 'SQ_FT' ? 50 : 10);
    const price = round(lo + rnd() * (hi - lo), purpose === 'RENT' ? 5000 : 100000);
    const beds = ['HOUSE', 'FLAT', 'FARMHOUSE'].includes(type) ? int(2, type === 'FLAT' ? 4 : 6) : null;
    const days = int(0, 40);
    listings.push({
      id: id(++n), agencySlug: slug, agentId: pick(agents).id, purpose, type, title: titleOf(type, purpose, size, unit, area), city: c, area, block: rnd() > 0.5 ? `Block ${int(1, 19)}` : null,
      size, sizeUnit: unit, price, beds, baths: beds ? Math.max(1, beds - int(0, 1)) : null, verified: rnd() > 0.35, featured: rnd() > 0.82,
      images: photosFor(type).length ? [pick(photosFor(type))] : [],
      description: `${titleOf(type, purpose, size, unit, area)}. ${beds ? `${beds} bedrooms with attached baths, ` : ''}close to schools, markets and the main boulevard. Clear documents; viewing by appointment.`,
      amenities: AMENITIES.filter(() => rnd() > 0.65), publishedAt: new Date(Date.now() - days * 86400000).toISOString(),
      lat: CITIES[c].lat + (rnd() - 0.5) * 0.12, lng: CITIES[c].lng + (rnd() - 0.5) * 0.12,
    });
  }
}

const builders = [];
const projects = [];
const demoProject = pub['GET /public/sites/yousuf-estate-demo/projects/yousuf-residencia']?.data;
const demoProjectCard = pub['GET /public/sites/yousuf-estate-demo/projects']?.data?.[0];
if (demoProjectCard) {
  builders.push({ slug: 'yousuf-estate-demo', name: 'Yousuf Estate & Builders', city: 'Karachi', since: 1998, about: site?.about ?? '', verified: true });
  projects.push({
    slug: demoProjectCard.slug, name: demoProjectCard.name, builderSlug: 'yousuf-estate-demo', city: demoProjectCard.city, area: demoProjectCard.address, type: demoProjectCard.type, status: demoProjectCard.status,
    progressPct: demoProjectCard.progressPct, possession: demoProjectCard.possessionDate, priceFrom: demoProjectCard.from, available: demoProjectCard.available, total: demoProject?.units?.total ?? 64,
    cover: demoProjectCard.coverUrl ?? (photosFor('RESIDENTIAL_PLOT')[0] ?? null), standing: demoProjectCard.standing, about: demoProject?.description ?? 'A gated housing society with parks, a mosque and a community centre.',
    unitTypes: [{ name: '120 sq yd plot', price: 6.5e6 }, { name: '240 sq yd plot', price: 12.8e6 }, { name: '200 sq yd villa', price: 24.5e6 }],
    plan: { downPct: 20, months: 36, possessionPct: 10 }, demoSite: true,
  });
}
const PROJECT_NAMES = [['Ocean View Residency', 'APARTMENTS'], ['Heights Tower II', 'APARTMENTS'], ['Indus Business Square', 'COMMERCIAL'], ['Riverside Apartments', 'APARTMENTS'], ['Margalla Smart Villas', 'HOUSING_SOCIETY'], ['Green Valley Farms', 'FARMHOUSES']];
let p = 0;
for (const [slug, name, city, since, about] of BUILDERS) {
  builders.push({ slug, name, city, since, about, verified: true });
  for (let i = 0; i < 2; i++) {
    const [pname, type] = PROJECT_NAMES[p++];
    const total = int(80, 420);
    const from = type === 'COMMERCIAL' ? int(12, 30) * 1e6 : type === 'FARMHOUSES' ? int(40, 90) * 1e6 : int(65, 180) * 1e5;
    projects.push({
      slug: pname.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name: pname, builderSlug: slug, city, area: pick(CITIES[city].areas), type,
      status: pick(['PRE_LAUNCH', 'LAUNCHED', 'UNDER_CONSTRUCTION', 'UNDER_CONSTRUCTION']), progressPct: int(5, 85),
      possession: new Date(Date.now() + int(10, 40) * 30 * 86400000).toISOString(), priceFrom: from, available: int(Math.floor(total / 4), total), total,
      cover: type === 'COMMERCIAL' ? (photosFor('OFFICE')[0] ?? null) : type === 'FARMHOUSES' ? (photosFor('HOUSE')[0] ?? null) : (photosFor('FLAT')[0] ?? null), standing: 'APPROVED',
      about: `${pname} by ${name}: ${type === 'COMMERCIAL' ? 'shops and offices with dedicated parking and 24/7 security' : 'modern homes with parks, gym, mosque, backup power and gated security'} in ${city}.`,
      unitTypes: type === 'COMMERCIAL' ? [{ name: 'Shop, ground floor', price: from }, { name: 'Office, 600 sq ft', price: from * 0.8 }] : [{ name: type === 'FARMHOUSES' ? '4 Kanal farmhouse' : '2-bed apartment', price: from }, { name: type === 'FARMHOUSES' ? '8 Kanal farmhouse' : '3-bed apartment', price: Math.round(from * 1.45) }, { name: type === 'FARMHOUSES' ? '16 Kanal farmhouse' : 'Penthouse', price: Math.round(from * 2.6) }],
      plan: { downPct: pick([10, 15, 20, 25]), months: pick([24, 36, 48, 60]), possessionPct: pick([10, 15, 20]) },
    });
  }
}

const dealers = [];
const FIRMS = ['Madina Estate', 'Al-Habib Property', 'Royal Associates', 'Zam Zam Estate', 'Pak Land Developers', 'Faisal Real Estate', 'Star Builders', 'City Property Advisor', 'Prime Estate', 'Hilltop Builders', 'Gulshan Estate Centre', 'Unique Associates'];
FIRMS.forEach((firm, i) => dealers.push({ memberNo: `KEAA-${String(1040 + i).padStart(4, '0')}`, name: pick(AGENT_NAMES), firm, category: /Builders|Developers/.test(firm) ? 'BUILDER' : 'DEALER', city: pick(['Karachi', 'Karachi', 'Lahore', 'Islamabad']), standing: i % 5 === 4 ? 'PENDING' : 'APPROVED' }));

writeFileSync(OUT, JSON.stringify({ generatedAt: new Date().toISOString(), agencies, builders, projects, listings, dealers }));
console.log(`marketplace: ${agencies.length} agencies, ${builders.length} builders, ${projects.length} projects, ${listings.length} listings, ${dealers.length} dealers, ${photos.length} photos`);
