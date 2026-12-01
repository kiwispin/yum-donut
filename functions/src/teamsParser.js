const { DONUT_EMOJI } = require('./config');
const {
  DONUT_LABEL_PATTERN,
  DONUT_LITERAL_PATTERN,
  DONUT_SHORTCODE_PATTERN,
  countDonuts,
  decodeHtmlEntities,
} = require('./donutCounter');

const DONUT_ALT_TAG_PATTERN = new RegExp(
  `<[^>]*(?:alt|title|aria-label|itemid|data-tid|data-emoji-id)=["']\\s*${DONUT_LABEL_PATTERN}\\s*["'][^>]*(?:>\\s*<\\/[^>]+>|\\/?>|>)`,
  'giu'
);
const DONUT_EMOJI_TAG_PATTERN = new RegExp(
  `<[^>]*(?:emoji|emoticon)[^>]*(?:donut|doughnut|1f369)[^>]*(?:>\\s*<\\/[^>]+>|\\/?>|>)`,
  'giu'
);

function stripHtml(text) {
  return decodeHtmlEntities(text)
    .replace(/<at>.*?<\/at>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatMentionForMessage(mention, activity, preserveRecipientMention = false) {
  if (isBotMention(mention, activity) || !preserveRecipientMention) return ' ';
  return ` ${mention?.mentioned?.name || mention?.mentioned?.givenName || mention?.mentioned?.userPrincipalName || ''} `;
}

function replaceMentionTagsForMessage(text, mentions, activity) {
  let mentionIndex = 0;
  let lastMentionEnd = 0;
  let hasMessageTextBeforeMention = false;
  return String(text || '').replace(/<at>.*?<\/at>/gi, (tag, offset) => {
    const textSinceLastMention = String(text || '').slice(lastMentionEnd, offset);
    if (textSinceLastMention.trim()) hasMessageTextBeforeMention = true;
    const replacement = formatMentionForMessage(mentions[mentionIndex], activity, hasMessageTextBeforeMention);
    mentionIndex += 1;
    lastMentionEnd = offset + tag.length;
    return replacement;
  });
}

function normalizeTeamsDonutEmoji(text) {
  return decodeHtmlEntities(text)
    .replace(DONUT_SHORTCODE_PATTERN, DONUT_EMOJI)
    .replace(DONUT_ALT_TAG_PATTERN, DONUT_EMOJI)
    .replace(DONUT_EMOJI_TAG_PATTERN, DONUT_EMOJI);
}

function isBotMention(mention, activity) {
  const mentioned = mention?.mentioned || {};
  const recipient = activity?.recipient || {};
  return Boolean(
    mentioned.id && recipient.id && mentioned.id === recipient.id
  ) || Boolean(
    mentioned.name && recipient.name && mentioned.name === recipient.name
  );
}

// Teams can split one mention of "Amelia S" into "Amelia" and "S" for the same person.
// Keep one recipient per person, named from the distinct pieces in order.
function joinSplitMentions(mentionedUsers) {
  const byPerson = new Map();
  for (const user of mentionedUsers) {
    const key = user.aadObjectId || user.id || user.name;
    const entry = byPerson.get(key);
    if (!entry) {
      byPerson.set(key, { user: { ...user }, pieces: user.name ? [user.name] : [] });
    } else if (user.name && !entry.pieces.includes(user.name)) {
      entry.pieces.push(user.name);
    }
  }
  return [...byPerson.values()].map(({ user, pieces }) => (pieces.length > 1 ? { ...user, name: pieces.join(' ') } : user));
}

function parseTeamsDonutActivity(activity) {
  const text = normalizeTeamsDonutEmoji(activity?.text || '');
  const mentions = (activity?.entities || []).filter((entity) => entity.type === 'mention');
  const botWasMentioned = mentions.some((mention) => isBotMention(mention, activity));
  const recipientTeamsUsers = joinSplitMentions(mentions
    .filter((mention) => !isBotMention(mention, activity))
    .map((mention) => mention.mentioned)
    .filter(Boolean));

  const donutCount = countDonuts({ text: activity?.text, attachments: activity?.attachments || [] });
  const messageText = replaceMentionTagsForMessage(text, mentions, activity);
  const message = stripHtml(messageText.replace(DONUT_LITERAL_PATTERN, ''));

  const errors = [];
  if (!botWasMentioned) errors.push('BOT_NOT_MENTIONED');
  if (recipientTeamsUsers.length === 0) errors.push('NO_RECIPIENTS');
  if (donutCount === 0) errors.push('NO_DONUTS');

  return {
    botWasMentioned,
    recipientTeamsUsers,
    donutCount,
    message,
    errors,
  };
}

module.exports = {
  parseTeamsDonutActivity,
  normalizeTeamsDonutEmoji,
  replaceMentionTagsForMessage,
  stripHtml,
};
