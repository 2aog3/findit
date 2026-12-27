// Creates notifications. The message builders are pure (easy to test); the notify functions use the models.
const notificationModel = require('../models/notification.model');
const itemModel = require('../models/item.model');
const { rankMatches } = require('./match.service');
const MATCH = require('../config/matching');

const MESSAGE_MAX = 255;
const TITLE_MAX = 80;
const NAME_MAX = 60;

// Cuts to `max` characters (counted as code points, so an emoji is not split) with an ellipsis. Titles and
// names are user text and get a share each, so the fixed words can never push a message past 255.
function clip(text, max) {
  const characters = Array.from(String(text));
  if (characters.length <= max) return characters.join('');
  return `${characters.slice(0, max - 1).join('')}\u2026`;
}

const finish = (message) => clip(message, MESSAGE_MAX);

const messages = {
  newClaim: (claimantName, itemTitle) => finish(
    `${clip(claimantName, NAME_MAX)} claimed your found item "${clip(itemTitle, TITLE_MAX)}".`,
  ),
  claimApproved: (itemTitle) => finish(
    `Your claim on "${clip(itemTitle, TITLE_MAX)}" was approved. Open it to contact the finder.`,
  ),
  claimRejected: (itemTitle) => finish(
    `Your claim on "${clip(itemTitle, TITLE_MAX)}" was not accepted.`,
  ),
  // `newItem` was just reported; `ownItem` belongs to the person being told
  match: (newItem, ownItem, score) => finish(
    `A new ${newItem.type} report, "${clip(newItem.title, TITLE_MAX)}", may match your ${ownItem.type} item `
    + `"${clip(ownItem.title, TITLE_MAX)}" (${score}% match).`,
  ),
};

// Best effort: created after the change is saved; a failure is logged, never turned into an error page.
async function safely(work) {
  try {
    await work();
  } catch (error) {
    console.error('Notification failed:', error);
  }
}

// a claim on a found item tells its finder
function notifyNewClaim(item, claimantName) {
  return safely(() => notificationModel.createMany([{
    userId: item.user_id, itemId: item.id, type: 'new_claim', message: messages.newClaim(claimantName, item.title),
  }]));
}

function notifyClaimApproved(item, claimantId) {
  return safely(() => notificationModel.createMany([{
    userId: claimantId, itemId: item.id, type: 'claim_approved', message: messages.claimApproved(item.title),
  }]));
}

// one or several claimants: the rejected one, or those rejected by an approval
function notifyClaimRejected(item, claimantIds) {
  return safely(() => notificationModel.createMany(claimantIds.map((userId) => ({
    userId, itemId: item.id, type: 'claim_rejected', message: messages.claimRejected(item.title),
  }))));
}

// A new item tells the owner of every matching open item of the other type (60+, same rule as the page suggestions).
function notifyMatches(newItem) {
  return safely(async () => {
    const candidates = await itemModel.findMatchCandidates(newItem);
    const matches = rankMatches(newItem, candidates, MATCH.maxCandidates);
    await notificationModel.createMany(matches.map((match) => ({
      userId: match.item.user_id,
      itemId: newItem.id,
      type: 'match',
      message: messages.match(newItem, match.item, match.score),
    })));
  });
}

module.exports = {
  clip, messages, notifyNewClaim, notifyClaimApproved, notifyClaimRejected, notifyMatches, MESSAGE_MAX,
};
