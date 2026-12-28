const notificationModel = require('../models/notification.model');
const itemModel = require('../models/item.model');
const { rankMatches } = require('./match.service');
const MATCH = require('../config/matching');

const MESSAGE_MAX = 255;
const TITLE_MAX = 80;
const NAME_MAX = 60;

// counts code points so an emoji isn't split; each user text gets a share so messages fit in 255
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
  match: (newItem, ownItem, score) => finish(
    `A new ${newItem.type} report, "${clip(newItem.title, TITLE_MAX)}", may match your ${ownItem.type} item `
    + `"${clip(ownItem.title, TITLE_MAX)}" (${score}% match).`,
  ),
};

// best effort: the change is already saved, so a failure is only logged
async function safely(work) {
  try {
    await work();
  } catch (error) {
    console.error('Notification failed:', error);
  }
}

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

function notifyClaimRejected(item, claimantIds) {
  return safely(() => notificationModel.createMany(claimantIds.map((userId) => ({
    userId, itemId: item.id, type: 'claim_rejected', message: messages.claimRejected(item.title),
  }))));
}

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
