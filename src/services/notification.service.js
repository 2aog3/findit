// Creates the notifications. The message builders are pure functions, so they are easy to
// test; the notify functions use the models. No req or res in here.
const notificationModel = require('../models/notification.model');
const itemModel = require('../models/item.model');
const { rankMatches } = require('./match.service');
const MATCH = require('../config/matching');

const MESSAGE_MAX = 255;
const TITLE_MAX = 80;
const NAME_MAX = 60;

// Cuts text to `max` characters (not UTF-16 units, so an emoji or a pair is never split) and
// ends it with an ellipsis. Titles and names are typed by users, so they get a share each:
// the fixed words in a message can then never push it over the column's 255 characters.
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
  // `newItem` has just been reported; `ownItem` belongs to the person being told.
  match: (newItem, ownItem, score) => finish(
    `A new ${newItem.type} report, "${clip(newItem.title, TITLE_MAX)}", may match your ${ownItem.type} item `
    + `"${clip(ownItem.title, TITLE_MAX)}" (${score}% match).`,
  ),
};

// Notifications are a convenience. They are created after the real change has been saved, so
// a failure here is logged and never turns a saved approval or report into an error page.
async function safely(work) {
  try {
    await work();
  } catch (error) {
    console.error('Notification failed:', error);
  }
}

// A student claimed a found item: tell its finder.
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

// One or several claimants: the one the finder rejected, or those rejected by an approval.
function notifyClaimRejected(item, claimantIds) {
  return safely(() => notificationModel.createMany(claimantIds.map((userId) => ({
    userId, itemId: item.id, type: 'claim_rejected', message: messages.claimRejected(item.title),
  }))));
}

// A new item was reported: tell the owner of every open item of the other type that matches
// it (60 or more points, the same rule as the suggestions on the item page). The
// notification opens the new item.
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
