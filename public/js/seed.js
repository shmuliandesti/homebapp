import { emptyDoc, uid, now } from './store.js';
import { today, addDays, startOfWeek, dow } from './util.js';

// Person colors for the Pastel theme: blush, mint, lavender, butter, sky, peach (dark text #2D2933 on them).
export const COLORS = ['#F4B3C2', '#A6DEC4', '#C8B6F0', '#F5DC84', '#A7CDF0', '#F8C2A0'];
// The v1.0–1.2 default colors → the nearest pastel. Only these are moved; a color someone picked stays.
export const LEGACY_COLORS = { '#E8846F': '#F8C2A0', '#6F9FD8': '#A7CDF0', '#7DB88F': '#A6DEC4', '#A68BD6': '#C8B6F0', '#E9A93A': '#F5DC84', '#E38FB4': '#F4B3C2', '#4FADA3': '#A6DEC4', '#8C8F94': '#C8B6F0' };
export const AISLES = ['Produce', 'Meat & fish', 'Dairy & eggs', 'Bakery', 'Pantry', 'Frozen', 'Baby & household', 'Other'];
const AISLE_WORDS = [
  ['Pantry', /(crushed tomatoes|tomato (soup|sauce|paste)|marinara|pizza sauce|soy sauce|duck sauce|sweet soy)/i],
  ['Produce', /\b(apple|banana|berr|lettuce|tomato|cucumber|pepper|onion|garlic|potato|carrot|celery|zucchini|squash|dill|parsley|cilantro|lemon|lime|avocado|fruit|grape|orange|herb|spinach|kale|mushroom|scallion|ginger|sweet potato|broccoli|cauliflower)/i],
  ['Meat & fish', /\b(chicken|beef|flanken|meat|turkey|salmon|tuna|fish|cutlet|brisket|lamb|deli|pastrami|hot dog|ground)/i],
  ['Dairy & eggs', /\b(milk|cheese|mozzarella|yogurt|butter|cream|egg|cottage|feta|parmesan)/i],
  ['Bakery', /\b(challah|bread|bagel|pita|roll|bun|wrap|tortilla|cake)/i],
  ['Frozen', /\b(frozen|ice cream|dorot|peas|kishka|puff pastry)/i],
  ['Baby & household', /\b(diaper|wipe|paper|foil|soap|detergent|tissue|napkin|plate|cup|bag|candle)/i],
  ['Pantry', /\b(rice|pasta|spaghetti|flour|sugar|oil|salt|yeast|sauce|soy|honey|beans|barley|panko|crumbs|spice|cereal|oats|nori|mayo|ketchup|jam|peanut|chips|soda|juice|wine|grape juice|tea|coffee|vinegar|cholent|noodle|soup nuts|puff pastry|mustard|duck sauce|tomato soup|crushed tomatoes)/i],
];
export function guessAisle(name) { for (const [a, re] of AISLE_WORDS) if (re.test(name)) return a; return 'Other'; }

const MEALS = [
  ['Chicken soup', 'meat', ['Chicken bottoms', 'Carrots', 'Celery', 'Onions', 'Zucchini', 'Fresh dill', 'Fresh parsley', 'Soup nuts or noodles']],
  ['Challah', 'pareve', ['Flour (5 lb)', 'Yeast', 'Sugar', 'Eggs', 'Oil', 'Salt', 'Sesame seeds']],
  ['Roast chicken & potatoes', 'meat', ['Whole chicken (2)', 'Potatoes', 'Onions', 'Garlic', 'Paprika']],
  ['Cholent', 'meat', ['Flanken', 'Potatoes', 'Barley', 'Cholent beans', 'Onions', 'Eggs', 'Kishka']],
  ['Salmon & rice', 'pareve', ['Salmon fillets', 'Rice', 'Lemons', 'Soy sauce', 'Honey']],
  ['Baked ziti', 'dairy', ['Ziti pasta', 'Marinara sauce', 'Shredded mozzarella', 'Ricotta cheese']],
  ['Shnitzel & fries', 'meat', ['Chicken cutlets', 'Panko crumbs', 'Eggs', 'Frozen fries']],
  ['Sushi night', 'pareve', ['Sushi rice', 'Nori sheets', 'Salmon (sushi grade)', 'Avocados', 'Sweet potato', 'Spicy mayo', 'Sweet soy sauce']],
  ['Pizza bagels', 'dairy', ['Bagels', 'Pizza sauce', 'Shredded mozzarella']],
  ['Spaghetti & meatballs', 'meat', ['Spaghetti', 'Ground beef', 'Marinara sauce', 'Eggs', 'Bread crumbs']],
  ['Shakshuka', 'dairy', ['Eggs', 'Crushed tomatoes', 'Red peppers', 'Onions', 'Feta cheese', 'Pita']],
  ['Potato kugel', 'pareve', ['Potatoes (5 lb)', 'Onions', 'Eggs', 'Oil', 'Salt']],
  ['Deli roll', 'meat', ['Puff pastry', 'Pastrami', 'Turkey', 'Mustard', 'Duck sauce']],
  ['Grilled cheese & soup', 'dairy', ['Bread', 'Sliced cheese', 'Butter', 'Tomato soup']],
];

export function seedDoc({ family, parents, kids, sample, kosher = false }) {
  const d = emptyDoc();
  const t = now();
  d.family = { name: family || 'Our Family', zip: '44118', kosher: !!kosher };
  d.familyUpdatedAt = t;
  const mem = (name, role, i, extra = {}) => ({ id: uid(), name, role, color: COLORS[i % COLORS.length], updatedAt: t, ...extra });
  const ps = parents.map((p, i) => mem(p, 'parent', i));
  const ks = kids.map((k, i) => mem(k.name, 'kid', i + 2, { age: k.age, emoji: ['🦊', '🐻', '🐰', '🐥'][i % 4] }));
  d.members = [...ps, ...ks];
  if (!sample) return d;
  const S = (o) => ({ id: uid(), updatedAt: t, sample: true, ...o });
  d.meals = MEALS.map(([name, kind, ingredients]) => ({ id: uid(), updatedAt: t, name, kind, ingredients }));
  const meal = (n) => d.meals.find((m) => m.name === n).id;
  // a starter week of meals
  const wk = startOfWeek(today());
  const plan = [[0, 'dinner', 'Spaghetti & meatballs'], [1, 'dinner', 'Salmon & rice'], [2, 'dinner', 'Baked ziti'], [3, 'dinner', 'Shnitzel & fries'], [4, 'dinner', 'Pizza bagels'],
    [5, 'dinner', 'Chicken soup'], [6, 'lunch', 'Cholent'], [6, 'dinner', 'Shakshuka']];
  d.mealPlan = plan.map(([i, slot, n]) => ({ id: `${addDays(wk, i)}|${slot}`, date: addDays(wk, i), slot, mealId: meal(n), mealIds: [meal(n)], updatedAt: t }));
  // chores
  const [k1, k2] = ks;
  if (k1) d.chores.push(
    S({ title: 'Morning routine', emoji: '☀️', stars: 2, kidId: k1.id, days: [], time: '07:00', steps: [...(kosher ? [{ emoji: '🙏', title: 'Say Modeh Ani' }] : []), { emoji: '🪥', title: 'Brush teeth' }, { emoji: '👗', title: 'Get dressed' }, { emoji: '🥣', title: 'Breakfast' }, { emoji: '👟', title: 'Shoes on' }] }),
    S({ title: 'Put toys away', emoji: '🧸', stars: 1, kidId: k1.id, days: [], time: '16:00' }),
    S(kosher ? { title: 'Help set the Shabbos table', emoji: '🕯️', stars: 2, kidId: k1.id, days: [5] } : { title: 'Help set the table', emoji: '🍽️', stars: 2, kidId: k1.id, days: [5] }),
    S({ title: 'Bedtime routine', emoji: '🌙', stars: 2, kidId: k1.id, days: [], time: '19:00', steps: [{ emoji: '🛁', title: 'Bath' }, { emoji: '🪥', title: 'Brush teeth' }, { emoji: '📖', title: 'Two books' }, ...(kosher ? [{ emoji: '✡️', title: 'Shema' }] : []), { emoji: '😴', title: 'Lights out' }] }),
  );
  if (k2) d.chores.push(
    S({ title: 'Shoes in the basket', emoji: '👟', stars: 1, kidId: k2.id, days: [], time: '17:30' }),
    S({ title: 'Clean-up song', emoji: '🎵', stars: 1, kidId: k2.id, days: [] }),
    S({ title: 'Tzedakah coin', emoji: '🪙', stars: 1, kidId: k2.id, days: [5] }),
  );
  d.rewards = [S({ title: 'Sticker', emoji: '🌟', cost: 3 }), S({ title: 'Extra bedtime story', emoji: '📚', cost: 5 }), S({ title: 'Trip to the park', emoji: '🛝', cost: 10 }), S({ title: 'Ice cream', emoji: '🍦', cost: 15 })];
  // a few example events so the calendar isn't empty
  const p1 = ps[0], p2 = ps[1];
  d.events = [
    S({ title: 'Playgroup', date: addDays(wk, 1), start: '09:00', end: '12:00', who: k1 ? [k1.id] : ['family'], recur: { freq: 'weekly', days: [1, 2, 3, 4], until: '' } }),
    S({ title: 'Grocery run', date: addDays(wk, 4), start: '19:30', end: '20:30', who: [p1.id], recur: { freq: 'weekly', days: [4], until: '' } }),
    S({ title: kosher ? 'Shul' : 'Swim lessons', date: addDays(wk, 6), start: '09:00', end: '11:30', who: p2 ? [p2.id] : ['family'], recur: { freq: 'weekly', days: [6], until: '' } }),
    S({ title: 'Family walk', date: addDays(wk, 0), start: '16:00', end: '17:00', who: ['family'], recur: { freq: 'weekly', days: [0], until: '' } }),
  ];
  d.todos = [S({ title: 'Order sushi containers', who: p1.id, due: addDays(today(), 2), done: false })];
  return d;
}
