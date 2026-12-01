'use strict';

// Synthetic messages. Their emoji markup is made up: Microsoft does not document what Teams sends to bots.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseTeamsDonutActivity } = require('../src/teamsParser');
const { handleTeamsTurn } = require('../src/teamsBot');
const { mappingKeyForTeamsUser } = require('../src/identity');

const ROOT = 'artifacts/yum-donut-school';
const TEXT = '<at>YumDonut</at> <at>Alison</at> <at>Linaree</at> well done';
const activity = (text, attachments) => ({
  type: 'message', channelId: 'msteams', id: 'activity-1', text, attachments,
  from: { id: '29:teacher', aadObjectId: 'aad-teacher', name: 'Mr Rayner' },
  recipient: { id: '28:bot', name: 'YumDonut' },
  entities: [['28:bot', 'YumDonut'], ['29:alison', 'Alison'], ['29:linaree', 'Linaree']]
    .map(([id, name]) => ({ type: 'mention', mentioned: { id, name } })),
});
const count = (text, attachments) => parseTeamsDonutActivity(activity(text, attachments)).donutCount;

const html = content => ({ contentType: 'text/html', content });
const pictures = amount => Array.from({ length: amount }, () => ({ contentType: 'image/*' }));
const emoji = (id, character, title) => `<img itemscope itemtype="http://schema.skype.com/Emoji" itemid="${id}" alt="${character}" title="${title}" src="https://statics.example/emoticons/${id}/20_f.png">`;
const donut = emoji('donut', '🍩', 'Doughnut');
const clap = emoji('clap', '👏', 'Clap');
const party = emoji('party', '🎉', 'Party');
const photo = '<img alt="image" src="https://graph.example/hostedContents/1/$value">';
const quote = words => `<blockquote itemscope itemtype="http://schema.skype.com/Reply"><strong>Mr Rayner</strong><p>${words}</p></blockquote>`;

test('other pictures are never counted as donuts', () => {
  assert.equal(count(TEXT, [...pictures(3), html(`<p>${donut}${clap}${party}</p>`)]), 1);
  assert.equal(count(TEXT, [...pictures(3), html(`<p>${clap}${donut}${donut}</p>`)]), 2);
  assert.equal(count(`${TEXT} 🍩`, [...pictures(3), html(`<p>${donut}${clap}${party}</p>`)]), 1);
  assert.equal(count(TEXT, [...pictures(2), html(`<p>${donut}${photo}</p>`)]), 1);
  assert.equal(count(TEXT, [...pictures(1), html(`<p>${donut}${donut}${donut}${photo}</p>`)]), 3);
});

test('a message with pictures but no donut is refused', () => {
  for (const content of [`${clap}${party}${clap}`, photo, `${photo}${clap}`, '<emoji id="clap" alt="👏">👏</emoji>']) {
    const parsed = parseTeamsDonutActivity(activity(TEXT, [...pictures(3), html(`<p>${content}</p>`)]));
    assert.deepEqual([parsed.donutCount, parsed.errors], [0, ['NO_DONUTS']], content);
  }
});

test('pictures the formatted copy does not explain count as one donut at most', () => {
  assert.equal(count(TEXT, [...pictures(1), html('<p></p>')]), 1);
  assert.equal(count(TEXT, [...pictures(3), html('<p></p>')]), 1);
  assert.equal(count(TEXT, pictures(3)), 0);
  assert.equal(count(TEXT, [...pictures(3), html(`${quote('thanks')}<p></p>`)]), 0);
});

test('a label, its picture and the character inside it are one donut', () => {
  const copies = [
    donut,
    `<span title="Doughnut" type="(donut)" class="animated-emoticon-20-donut">${donut}</span>`,
    '<span title="Doughnut"><img src="https://statics.example/a.png"></span>',
    '<emoji id="donut" alt="🍩" title="Doughnut">🍩</emoji>',
    '<span title="Doughnut"><emoji alt="🍩">🍩</emoji></span>',
    '<span itemtype="http://schema.skype.com/Emoji"><img alt="🍩" src="x"></span>',
    '<img alt="&#x1F369;" src="x"><span itemid="1f369" itemtype="http://schema.skype.com/Emoji"></span>',
    '<img alt="🍩" src="x">🍩',
  ];
  for (const copy of copies) {
    assert.equal(count(TEXT, [html(`<p>${copy}</p>`)]), 1, copy);
    assert.equal(count(TEXT, [...pictures(1), html(`<p>${copy}</p>`)]), 1, `with its picture: ${copy}`);
    assert.equal(count(`${TEXT} ${copy}`, []), 1, `in the text: ${copy}`);
    assert.equal(count(TEXT, [html(`<p>${copy} ${copy}</p><p>${copy}</p>`)]), 3, `three times: ${copy}`);
  }
});

test('a space between a label and its picture does not make two donuts', () => {
  for (const space of [' ', '   ', '&nbsp;', '&#x200B;']) {
    const copy = `<span title="Doughnut"></span>${space}<img alt="🍩" src="x">`;
    assert.equal(count(TEXT, [html(copy)]), 1, space);
    assert.equal(count(TEXT, [...pictures(1), html(copy)]), 1, space);
    assert.equal(count(TEXT, [html(`${copy} ${copy}`)]), 2, space);
    assert.equal(count(TEXT, [...pictures(2), html(`${copy} ${copy}`)]), 2, space);
  }
});

test('every real donut still counts', () => {
  assert.equal(count(`${TEXT} 🍩🍩🍩`, []), 3);
  assert.equal(count(`${TEXT} 🍩🍩🍩`, [html('<p>well done 🍩🍩🍩</p>')]), 3);
  assert.equal(count(`${TEXT} 🍩\uFE0F :donut: :doughnut:`, []), 3);
  assert.equal(count(TEXT, [...pictures(3), html(`<p>${donut}${donut}${donut}</p>`)]), 3);
  assert.equal(count(TEXT, [html(`<p>${`<span title="Doughnut">${donut}</span>`.repeat(3)}</p>`)]), 3);
  assert.equal(count(TEXT, [html('<p>🍩 well done <img alt="🍩" src="x"></p>')]), 2);
  assert.equal(count(`${TEXT} 🍩`, null), 1);
  assert.equal(count(`${TEXT} 🍩`, [{ contentType: 'text/html' }, {}]), 1);
});

test('donuts in a quoted message or a name are not given again', () => {
  // Older quotes: the plain text may repeat the quoted words, or may leave them out.
  const reply = html(`${quote('Sent 🍩🍩')}<p>well done 🍩</p>`);
  assert.equal(count(`Mr Rayner Sent 🍩🍩 ${TEXT} 🍩`, [reply]), 1);
  assert.equal(count(`${TEXT} 🍩`, [reply]), 1);
  assert.equal(count(`${quote('Sent 🍩🍩')} ${TEXT} 🍩`, []), 1);
  assert.equal(count(`Mr Rayner Sent 🍩🍩 ${TEXT}`, [html(`${quote('Sent 🍩🍩')}<p>well done</p>`)]), 0);
  assert.equal(count(TEXT, [...pictures(1), html(`${quote(donut)}<p>well done</p>`)]), 0);
  // Newer quotes: a marker in the text, with the quoted words kept elsewhere.
  assert.equal(count(`<quoted messageId="1"/> ${TEXT} 🍩`, []), 1);
  assert.equal(count(`<quoted messageId="1"/> ${TEXT} 🍩`, [html(`${quote('🍩🍩')}<p>🍩</p>`)]), 1);
  // Other attachments, such as a forwarded message, and names.
  assert.equal(count(`${TEXT} 🍩`, [{ contentType: 'messageReference', name: '🍩', content: '{"messagePreview":"🍩🍩"}' }]), 1);
  assert.equal(count(TEXT, [{ contentType: 'messageReference', content: '{"messagePreview":"🍩🍩"}' }]), 0);
  assert.equal(count(`<at>🍩 fan</at> ${TEXT}`, [html('<span itemtype="http://schema.skype.com/Mention">🍩 fan</span>')]), 0);
});

test('when the two copies disagree the smaller count is used', () => {
  assert.equal(count(`${TEXT} 🍩`, [html('<p>🍩 and 🍩 and 🍩</p>')]), 1);
  assert.equal(count(`${TEXT} 🍩 🍩 🍩`, [html('<p>🍩</p>')]), 1);
  assert.equal(count(`${TEXT} 🍩`, [html('<p>well done</p>')]), 1);
});

test('broken, unusual or very long markup is read safely and quickly', () => {
  assert.equal(count(TEXT, [html(`<p><b>${donut}<i></p></div>${donut}`)]), 2);
  assert.equal(count(TEXT, [html('<span title="Doughnut">one <span title="Doughnut">two')]), 2);
  assert.equal(count(TEXT, [html('<img title="a > b" alt="🍩" src="x">')]), 1);
  assert.equal(count(`${TEXT} &lt;img alt="donut"&gt;`, []), 0, 'typed code is words, not an emoji');
  const started = Date.now();
  for (const content of ['<p '.repeat(9000), '<b>'.repeat(3000), '<img alt="'.repeat(3000), `${'<i>'.repeat(20000)}${'</i>'.repeat(20000)}`]) {
    assert.equal(count(TEXT, [html(content)]), 0);
  }
  assert.ok(Date.now() - started < 5000);
});

function giftDb() {
  const documents = new Map();
  const docRef = path => ({
    path,
    collection: name => collectionRef(`${path}/${name}`),
    set: async () => {},
  });
  let autoId = 0;
  const collectionRef = path => ({ doc: (id = `auto-${autoId += 1}`) => docRef(`${path}/${id}`) });
  const write = (ref, value, current = {}) => {
    const next = { ...current };
    for (const [key, field] of Object.entries(value)) next[key] = field?.increment === undefined ? field : (next[key] || 0) + field.increment;
    documents.set(ref.path, next);
  };
  return {
    documents,
    collection: collectionRef,
    batch: () => ({ set: () => {}, commit: async () => {} }),
    runTransaction: callback => callback({
      get: async ref => ({ exists: documents.has(ref.path), data: () => structuredClone(documents.get(ref.path)) }),
      set: (ref, value, options) => write(ref, value, options?.merge ? documents.get(ref.path) : {}),
      update: (ref, value) => write(ref, value, documents.get(ref.path)),
    }),
  };
}

test('one donut among three emoji sends Alison and Linaree one donut each', async () => {
  const db = giftDb();
  const people = [['aad-teacher', 'Mr Rayner'], ['29:alison', 'Alison'], ['29:linaree', 'Linaree']];
  db.documents.set(`${ROOT}/public/data/config/roster`, { names: people.map(([, name]) => name) });
  for (const [id, name] of people) {
    db.documents.set(`${ROOT}/public/data/integrations/teams/mappings/${mappingKeyForTeamsUser({ id })}`, { yumName: name });
    db.documents.set(`${ROOT}/public/data/users/${name}`, { name, balance: 5, bank_balance: 0, lifetime_given: 0, lifetime_received: 5 });
  }
  const replies = [];
  await handleTeamsTurn({
    activity: activity(TEXT, [...pictures(3), html(`<p>well done ${donut}${clap}${party}</p>`)]),
    sendActivity: async reply => replies.push(reply),
  }, { db, FieldValue: { serverTimestamp: () => 'NOW', increment: increment => ({ increment }) } });

  assert.deepEqual(replies, ['🍩 Sent 1 donut each to Alison and Linaree. Sweet shout-out!']);
  for (const name of ['Alison', 'Linaree']) {
    assert.equal(db.documents.get(`${ROOT}/public/data/users/${name}`).balance, 6);
  }
});
