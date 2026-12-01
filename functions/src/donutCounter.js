const DONUT_LITERAL_PATTERN = /\u{1F369}\uFE0F?/gu;
const DONUT_SHORTCODE_PATTERN = /:(?:donut|doughnut):/giu;
const DONUT_LABEL_PATTERN = '(?:\\u{1F369}\\uFE0F?|1f369|u1f369|:(?:donut|doughnut):|donut|doughnut)';

const DONUT_LABEL = new RegExp(`^\\s*${DONUT_LABEL_PATTERN}\\s*$`, 'iu');
const DONUT_OR_SHORTCODE = new RegExp(`${DONUT_LITERAL_PATTERN.source}|${DONUT_SHORTCODE_PATTERN.source}`, 'iu');
const LABEL_ATTRIBUTES = ['alt', 'title', 'aria-label', 'itemid', 'data-tid', 'data-emoji-id'];
const VISIBLE = /[^\s\p{Cf}]/u;
const TAG_PATTERN =/<(\/?)([a-z][a-z0-9:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
const ATTRIBUTE_PATTERN = /([a-z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const MAX_DEPTH = 200;
const VOID_TAGS = new Set(['img', 'br', 'hr']);
const QUOTE_TAGS = new Set(['blockquote', 'quoted']);
const PICTURE_TAGS = new Set(['img', 'emoji', 'customemoji']);
const BLOCK_TAGS = new Set(['p', 'div', 'br', 'hr', 'li', 'ul', 'ol', 'table', 'tr', 'td', 'th', 'pre', 'h1', 'h2', 'h3']);

function decodeHtmlEntities(text) {
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'");
}

// Text becomes strings and tags become nodes. A tag that is never closed holds nothing:
// whatever follows it stays beside it.
function parseMarkup(source) {
  const stack = [{ name: '', children: [] }];
  const addText = (text) => { if (text) stack.at(-1).children.push(decodeHtmlEntities(text)); };
  const popUnclosed = () => {
    const { children } = stack.pop();
    for (const child of children.splice(0)) stack.at(-1).children.push(child);
  };

  const markup = String(source || '');
  let end = 0;
  for (const tag of markup.matchAll(TAG_PATTERN)) {
    addText(markup.slice(end, tag.index));
    end = tag.index + tag[0].length;
    const name = tag[2].toLowerCase();
    if (tag[1]) {
      const opened = stack.findLastIndex((node) => node.name === name);
      if (opened > 0) {
        while (stack.length - 1 > opened) popUnclosed();
        stack.pop();
      }
      continue;
    }
    const attributes = Object.fromEntries([...tag[3].matchAll(ATTRIBUTE_PATTERN)]
      .map(([, attribute, double, single]) => [attribute.toLowerCase(), decodeHtmlEntities(double ?? single)]));
    const node = { name, attributes, children: [] };
    stack.at(-1).children.push(node);
    if (!VOID_TAGS.has(name) && !tag[3].trimEnd().endsWith('/') && stack.length < MAX_DEPTH) stack.push(node);
  }
  addText(markup.slice(end));
  while (stack.length > 1) popUnclosed();
  return stack[0].children;
}

function isMention({ name, attributes }) {
  return name === 'at' || /\/Mention$/i.test(attributes.itemtype || '');
}

function isDonut({ name, attributes }) {
  if (LABEL_ATTRIBUTES.some((attribute) => DONUT_LABEL.test(attributes[attribute] || ''))) return true;
  const values = Object.values(attributes).join(' ');
  return /emoji|emoticon/i.test(`${name} ${values}`) && /donut|doughnut|1f369/i.test(values);
}

function isPicture({ name, attributes }) {
  return PICTURE_TAGS.has(name) || /\/Emoji$/i.test(attributes.itemtype || '');
}

// Reads one copy of a message:
// - fewest: the donuts it must hold. Different tags or characters side by side may all describe one donut.
// - most: the donuts it could hold if each of those were its own donut.
// - otherPictures: pictures that are not new donuts. quoted: donuts in earlier messages it quotes.
// In the formatted copy a space can sit between an emoji's label and its picture, so there only
// visible words separate donuts. In the plain text a space does too.
function readDonuts(nodes, spacesSeparate) {
  const found = { fewest: 0, most: 0, otherPictures: 0, quoted: 0, hasQuote: false };
  let sideBySide = new Map();
  const gap = () => {
    found.fewest += Math.max(0, ...sideBySide.values());
    sideBySide = new Map();
  };
  const addDonuts = (kind, count) => {
    sideBySide.set(kind, (sideBySide.get(kind) || 0) + count);
    found.most += count;
  };
  const addQuotes = (inner) => {
    found.quoted += inner.quoted;
    found.hasQuote = found.hasQuote || inner.hasQuote;
  };

  const visit = (node) => {
    if (typeof node === 'string') {
      node.split(DONUT_OR_SHORTCODE).forEach((words, index) => {
        if (index > 0) addDonuts('text', 1);
        if (spacesSeparate ? words : VISIBLE.test(words)) gap();
      });
      return;
    }
    if (isMention(node)) {
      gap();
      return;
    }
    if (QUOTE_TAGS.has(node.name)) {
      const inner = readDonuts(node.children, spacesSeparate);
      gap();
      addQuotes(inner);
      found.hasQuote = true;
      found.quoted += inner.fewest;
      found.otherPictures += inner.otherPictures + inner.fewest;
      return;
    }
    if (isDonut(node)) {
      // A label, its picture and a 🍩 inside it are one donut.
      const inner = readDonuts(node.children, spacesSeparate);
      addQuotes(inner);
      addDonuts(node.name, Math.max(1, inner.fewest));
      return;
    }
    if (isPicture(node)) {
      const inner = readDonuts(node.children, spacesSeparate);
      if (inner.most === 0) {
        gap();
        addQuotes(inner);
        found.otherPictures += Math.max(1, inner.otherPictures);
        return;
      }
    }
    const isBlock = BLOCK_TAGS.has(node.name);
    if (isBlock) gap();
    node.children.forEach(visit);
    if (isBlock) gap();
  };

  nodes.forEach(visit);
  gap();
  return found;
}

// Teams sends a message as plain text, a formatted (HTML) copy, and sometimes picture attachments.
// They describe the same donuts, so they are compared, never added together. When they disagree,
// the smaller count wins: a missed donut can be sent again, but an extra one has been paid for.
function countDonuts({ text, attachments = [] }) {
  const typeOf = (attachment) => String(attachment?.contentType || '').toLowerCase();
  const htmlCopy = attachments.find((attachment) => typeOf(attachment) === 'text/html');
  const pictures = attachments.filter((attachment) => typeOf(attachment) === 'image/*').length;
  const written = readDonuts(parseMarkup(text), true);
  const formatted = readDonuts(parseMarkup(typeof htmlCopy?.content === 'string' ? htmlCopy.content : ''), false);

  // Plain text can repeat a quoted message with nothing to mark it, so take those donuts off.
  const writtenCount = written.hasQuote ? written.fewest : Math.max(0, written.fewest - formatted.quoted);
  // Pictures only settle how many donuts side-by-side labels describe. They never add any.
  const donutPictures = pictures - formatted.otherPictures;
  const formattedCount = formatted.fewest === 0 ? 0
    : Math.min(formatted.most, Math.max(formatted.fewest, donutPictures));

  const counts = [writtenCount, formattedCount].filter((count) => count > 0);
  if (counts.length > 0) return Math.min(...counts);

  // Teams can attach an emoji picture that the formatted copy does not mention. Nothing says what
  // the picture shows, so it counts as one donut at most, and only if nothing else explains it.
  const unexplained = htmlCopy && pictures > 0 && formatted.otherPictures === 0
    && !written.hasQuote && !formatted.hasQuote;
  return unexplained ? 1 : 0;
}

module.exports = {
  DONUT_LABEL_PATTERN,
  DONUT_LITERAL_PATTERN,
  DONUT_SHORTCODE_PATTERN,
  countDonuts,
  decodeHtmlEntities,
};
