// Simple flat illustrations that stand in for photos of made-up demo items, so the demo site
// looks used without any real photo. Drawn as SVG and turned into a PNG with sharp. Nothing here
// shows a real person, place or document.
const sharp = require('sharp');

// What each color in the app's list looks like on screen.
const PAINT = {
  Black: '#2b2f38',
  White: '#f7f7f4',
  Gray: '#9aa0aa',
  Blue: '#2f5fd0',
  Red: '#c0392b',
  Green: '#2e9b6a',
  Yellow: '#f2c230',
  Brown: '#8a5a3c',
  Gold: '#d9aa2b',
  Silver: '#bcc3ce',
  Pink: '#ee8fb4',
  Multicolor: 'url(#rainbow)',
  Other: '#7a8699',
};

const BACKGROUNDS = ['#dfe7fa', '#f6e3d6', '#dcefe2', '#efdcec', '#f5efcf', '#d9e9f0'];

// Words in the title that say what to draw. The first match wins; the category is the fallback.
const BY_WORD = [
  // First, so that "backpack with a keychain" is a backpack.
  [/backpack|gym bag|bag/i, 'backpack'],
  [/phone|iphone|samsung/i, 'phone'], [/tablet/i, 'tablet'], [/laptop sleeve|sleeve/i, 'sleeve'],
  [/charger|cable|plug/i, 'plug'], [/calculator/i, 'calculator'], [/earbud|earphone|airpod/i, 'earbuds'],
  [/usb|flash drive|power bank/i, 'stick'], [/watch/i, 'watch'], [/glasses/i, 'glasses'],
  [/\bring\b|bracelet|earring|beads|necklace|\bchain\b/i, 'ring'], [/key/i, 'keys'], [/wallet|holder|card/i, 'wallet'],
  [/bottle|flask/i, 'bottle'], [/umbrella/i, 'umbrella'],
  [/hoodie|jacket|raincoat|coat|towel/i, 'hoodie'], [/scarf|beanie|belt/i, 'scarf'],
  [/book|notebook|sketchbook|textbook|pencil/i, 'book'],
];
const BY_CATEGORY = {
  Electronics: 'phone', 'ID & Cards': 'wallet', Keys: 'keys', Bags: 'backpack', 'Books & Stationery': 'book',
  Clothing: 'hoodie', Accessories: 'ring', Other: 'box',
};

const SHAPES = {
  phone: (c) => `<rect x="250" y="70" width="140" height="280" rx="24" fill="${c}"/><rect x="262" y="92" width="116" height="226" rx="8" fill="#ffffff" opacity=".18"/><circle cx="320" cy="334" r="7" fill="#ffffff" opacity=".4"/>`,
  tablet: (c) => `<rect x="190" y="90" width="260" height="200" rx="20" fill="${c}"/><rect x="204" y="104" width="232" height="172" rx="8" fill="#ffffff" opacity=".18"/>`,
  sleeve: (c) => `<rect x="170" y="110" width="300" height="190" rx="22" fill="${c}"/><path d="M170 160h300" stroke="#ffffff" stroke-opacity=".3" stroke-width="6"/><rect x="290" y="150" width="60" height="14" rx="7" fill="#ffffff" opacity=".5"/>`,
  plug: (c) => `<rect x="230" y="150" width="90" height="90" rx="14" fill="${c}"/><rect x="326" y="170" width="40" height="14" fill="#8a929e"/><rect x="326" y="206" width="40" height="14" fill="#8a929e"/><path d="M230 195 C150 195 150 300 260 300 S420 330 470 290" fill="none" stroke="${c}" stroke-width="10" stroke-linecap="round"/>`,
  calculator: (c) => `<rect x="240" y="70" width="160" height="280" rx="18" fill="${c}"/><rect x="258" y="92" width="124" height="52" rx="6" fill="#cfe6d8"/>${[0, 1, 2].map((row) => [0, 1, 2, 3].map((col) => `<rect x="${258 + col * 32}" y="${164 + row * 56}" width="26" height="38" rx="6" fill="#ffffff" opacity=".35"/>`).join('')).join('')}`,
  earbuds: (c) => `<rect x="215" y="140" width="210" height="140" rx="60" fill="${c}"/><path d="M215 210h210" stroke="#ffffff" stroke-opacity=".3" stroke-width="5"/><circle cx="320" cy="140" r="14" fill="#ffffff" opacity=".35"/>`,
  stick: (c) => `<rect x="210" y="160" width="190" height="90" rx="14" fill="${c}"/><rect x="400" y="180" width="60" height="50" fill="#8a929e"/><circle cx="240" cy="205" r="10" fill="#ffffff" opacity=".5"/>`,
  watch: (c) => `<rect x="285" y="40" width="70" height="90" fill="#555d6a"/><rect x="285" y="270" width="70" height="90" fill="#555d6a"/><circle cx="320" cy="200" r="85" fill="${c}"/><circle cx="320" cy="200" r="66" fill="#ffffff" opacity=".85"/><path d="M320 200V150M320 200l34 18" stroke="#2b2f38" stroke-width="7" stroke-linecap="round"/>`,
  glasses: (c) => `<circle cx="250" cy="210" r="62" fill="none" stroke="${c}" stroke-width="12"/><circle cx="390" cy="210" r="62" fill="none" stroke="${c}" stroke-width="12"/><path d="M312 205q8-14 16 0M188 200l-40-24M452 200l40-24" fill="none" stroke="${c}" stroke-width="12" stroke-linecap="round"/>`,
  ring: (c) => `<circle cx="320" cy="215" r="86" fill="none" stroke="${c}" stroke-width="26"/><circle cx="320" cy="116" r="24" fill="#ffffff" opacity=".8"/>`,
  keys: (c) => `<circle cx="230" cy="200" r="62" fill="none" stroke="${c}" stroke-width="22"/><rect x="286" y="190" width="190" height="22" rx="8" fill="${c}"/><rect x="420" y="212" width="20" height="38" fill="${c}"/><rect x="452" y="212" width="20" height="28" fill="${c}"/><rect x="170" y="268" width="120" height="60" rx="14" fill="#c0392b"/>`,
  wallet: (c) => `<rect x="170" y="120" width="300" height="200" rx="26" fill="${c}"/><rect x="170" y="170" width="300" height="14" fill="#ffffff" opacity=".25"/><rect x="390" y="210" width="84" height="56" rx="14" fill="#ffffff" opacity=".3"/><circle cx="420" cy="238" r="9" fill="#ffffff" opacity=".7"/>`,
  backpack: (c) => `<rect x="215" y="90" width="210" height="260" rx="70" fill="${c}"/><rect x="240" y="230" width="160" height="90" rx="22" fill="#ffffff" opacity=".22"/><path d="M270 90 C270 40 370 40 370 90" fill="none" stroke="${c}" stroke-width="16"/><rect x="290" y="260" width="60" height="12" rx="6" fill="#ffffff" opacity=".5"/>`,
  bottle: (c) => `<rect x="288" y="40" width="64" height="40" rx="8" fill="#555d6a"/><rect x="262" y="80" width="116" height="280" rx="40" fill="${c}"/><rect x="290" y="150" width="60" height="110" rx="10" fill="#ffffff" opacity=".25"/>`,
  umbrella: (c) => `<path d="M130 220a190 150 0 0 1 380 0z" fill="${c}"/><path d="M320 220v110q0 34 40 34" fill="none" stroke="#555d6a" stroke-width="12" stroke-linecap="round"/><path d="M320 70v-20" stroke="#555d6a" stroke-width="12" stroke-linecap="round"/>`,
  hoodie: (c) => `<path d="M230 90l-100 80 40 50 40-30v160h240V190l40 30 40-50-100-80c-10 40-40 60-80 60s-70-20-80-60z" fill="${c}"/><path d="M290 90q30 50 60 0" fill="none" stroke="#ffffff" stroke-opacity=".4" stroke-width="6"/>`,
  scarf: (c) => `<rect x="170" y="120" width="300" height="70" rx="30" fill="${c}"/><rect x="380" y="170" width="70" height="190" rx="16" fill="${c}"/><path d="M200 120v70M250 120v70M300 120v70M350 120v70" stroke="#ffffff" stroke-opacity=".3" stroke-width="8"/>`,
  book: (c) => `<rect x="215" y="70" width="210" height="280" rx="14" fill="${c}"/><rect x="215" y="70" width="26" height="280" rx="10" fill="#000000" opacity=".25"/><rect x="262" y="120" width="130" height="14" rx="7" fill="#ffffff" opacity=".7"/><rect x="262" y="150" width="90" height="14" rx="7" fill="#ffffff" opacity=".5"/>`,
  box: (c) => `<rect x="180" y="130" width="280" height="190" rx="14" fill="${c}"/><rect x="180" y="130" width="280" height="50" rx="14" fill="#000000" opacity=".18"/><rect x="290" y="130" width="60" height="190" fill="#ffffff" opacity=".3"/>`,
  receipt: () => '<path d="M230 60h180v280l-22-14-23 14-23-14-22 14-23-14-22 14-23-14-22 14z" fill="#ffffff" stroke="#b9c0cc" stroke-width="4"/><rect x="258" y="100" width="124" height="12" rx="6" fill="#8a929e"/><rect x="258" y="136" width="90" height="12" rx="6" fill="#bcc3ce"/><rect x="258" y="172" width="110" height="12" rx="6" fill="#bcc3ce"/><rect x="258" y="208" width="70" height="12" rx="6" fill="#bcc3ce"/><rect x="300" y="262" width="82" height="16" rx="8" fill="#2e9b6a"/>',
  box_photo: () => '<rect x="190" y="110" width="260" height="210" rx="10" fill="#d8b98a"/><rect x="190" y="110" width="260" height="46" fill="#000000" opacity=".12"/><rect x="290" y="110" width="60" height="210" fill="#c9a572"/><rect x="230" y="236" width="110" height="46" rx="6" fill="#ffffff" opacity=".85"/>',
};

function kindFor(title, category) {
  const byWord = BY_WORD.find(([pattern]) => pattern.test(title));
  return byWord ? byWord[1] : BY_CATEGORY[category] || 'box';
}

function svg(kind, color, background) {
  const paint = PAINT[color] || PAINT.Other;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 640 480">
    <defs><linearGradient id="rainbow" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ef476f"/><stop offset=".35" stop-color="#ffd166"/><stop offset=".65" stop-color="#06d6a0"/><stop offset="1" stop-color="#118ab2"/>
    </linearGradient></defs>
    <rect width="640" height="480" fill="${background}"/>
    <ellipse cx="320" cy="400" rx="150" ry="16" fill="#000000" opacity=".12"/>
    <g transform="translate(0 20)">${SHAPES[kind](paint)}</g>
  </svg>`;
}

// A PNG for an item: what it is (from the title and category) in its color, on a pastel
// background that varies with the title so the cards do not all look alike.
async function illustration({ title, category, color }) {
  const kind = kindFor(title, category);
  const background = BACKGROUNDS[[...title].reduce((sum, char) => sum + char.charCodeAt(0), 0) % BACKGROUNDS.length];
  return sharp(Buffer.from(svg(kind, color, background))).png().toBuffer();
}

// The proof photo of a claim: a receipt or the box the item came in.
async function proofIllustration(kind) {
  return sharp(Buffer.from(svg(kind, 'Other', '#eef1f5'))).png().toBuffer();
}

module.exports = { illustration, proofIllustration, kindFor };
