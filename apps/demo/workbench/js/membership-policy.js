(function (root) {
  'use strict';
  const plans = Object.freeze({
    standard: Object.freeze({ calls: 150, points: 150 }),
    enhanced: Object.freeze({ calls: 400, points: 250 }),
  });
  const checkInPoints = 5;
  const checkInLimit = 100;

  function checkInAward(entries, day) {
    const month = day.slice(0, 7);
    const issued = entries.reduce((sum, entry) =>
      entry?.label === '每日签到' && typeof entry.date === 'string' && entry.date.slice(0, 7) === month &&
      Number.isSafeInteger(entry.amount) && entry.amount > 0 ? sum + entry.amount : sum, 0);
    return Math.max(0, Math.min(checkInPoints, checkInLimit - issued));
  }

  const policy = { plans, checkInPoints, checkInLimit, checkInAward };
  if (typeof module === 'object' && module.exports) module.exports = policy;
  else root.JWMembershipPolicy = policy;
})(typeof window === 'undefined' ? null : window);
