// Who can open what (Esti, Dec 22: "Parents should be able to decide which features each child has
// access to and if it should be simple or complex view").
//
// Plain data and plain functions over a member object — no DOM, no store — so a native app can
// mirror the rules exactly. A parent sees everything; a child sees what a parent left on.
//
// member.features is the object the member sheet writes: { calendar: true, money: false, … }.
// A child saved before that field existed falls back to KID_DEFAULT.

export const FEATURES = [
  { key: 'calendar', label: 'Calendar' },
  { key: 'chores', label: 'Chores & Rewards' },
  { key: 'lists', label: 'Lists' },
  { key: 'meals', label: 'Meals' },
  { key: 'holidays', label: 'Holidays' },
  { key: 'fun', label: 'Fun' },
  { key: 'money', label: 'Money' },
  { key: 'sitter', label: 'Babysitter' },
  { key: 'brain', label: 'Brain Dump' },
];

// The everyday things a child gets until a parent changes them.
export const KID_DEFAULT = ['calendar', 'chores', 'lists', 'meals'];

// Which feature guards which page. Home and Settings are never gated.
export const ROUTE_FEATURE = {
  calendar: 'calendar', lists: 'lists', meals: 'meals', chores: 'chores',
  money: 'money', holidays: 'holidays', fun: 'fun', sitter: 'sitter',
};

/** The set of feature keys this person may use. Parents and the whole family see everything. */
export function allowedFeatures(member) {
  if (!member || member.role !== 'kid') return new Set(FEATURES.map((f) => f.key));
  const f = member.features;
  if (!f || typeof f !== 'object') return new Set(KID_DEFAULT);
  return new Set(FEATURES.filter((x) => f[x.key]).map((x) => x.key));
}

export const canUse = (member, key) => allowedFeatures(member).has(key);

/** May this person open this page? Pages with no feature (home, settings, more) are always open. */
export const routeAllowed = (member, route) => {
  const key = ROUTE_FEATURE[route];
  return !key || canUse(member, key);
};

/** The features a parent can tick for a child, as a plain object for the member sheet. */
export function featureFlags(member) {
  const on = allowedFeatures(member);
  return Object.fromEntries(FEATURES.map((f) => [f.key, on.has(f.key)]));
}
