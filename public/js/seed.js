import { _t, LANG } from './i18n.js';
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
// The same guesses for groceries typed in the family's other language (matched from the start of a word).
const AISLE_MORE = {
  es: [['Frozen', 'congelad|helado'], ['Produce', 'manzana|pl[aá]tano|banana|fresa|lechuga|tomate|pepino|pimiento|cebolla|ajo|papa|patata|zanahoria|apio|calabac|eneldo|perejil|cilantro|lim[oó]n|lima|aguacate|fruta|uva|naranja|espinaca|champi|jengibre|batata|br[oó]coli|coliflor'], ['Meat & fish', 'pollo|carne|pavo|salm[oó]n|at[uú]n|pescado|cordero|pechuga|falda'], ['Dairy & eggs', 'leche|queso|yogur|mantequilla|crema|huevo|reques[oó]n'], ['Bakery', 'jal[aá]|pan\\b|panes|bagel|pita|bollo|tortilla|pastel'], ['Baby & household', 'pa[nñ]al|toallit|papel|jab[oó]n|detergente|servilleta|plato|vaso|bolsa|vela'], ['Pantry', 'arroz|pasta|harina|az[uú]car|aceite|sal\\b|levadura|salsa|miel|frijol|cebada|especia|cereal|avena|mayonesa|mermelada|cacahuate|papitas|refresco|jugo|vino|t[eé]\\b|caf[eé]|vinagre|fideo|mostaza']],
  he: [['Frozen', 'קפוא|גלידה|בצק עלים'], ['Produce', 'תפוח|בננ|תות|חסה|עגבני|מלפפו|פלפל|בצל|שום|גזר|סלרי|קישוא|שמיר|פטרוזיליה|כוסברה|לימון|אבוקדו|פירות|ענבים|תפוז|תרד|פטריות|ג׳ינג׳ר|בטטה|ברוקולי|כרובית|ירקות'], ['Meat & fish', 'עוף|בשר|הודו|סלמון|טונה|דג|כבש|חזה|שניצל|פלאנקן'], ['Dairy & eggs', 'חלב|גבינ|יוגורט|חמאה|שמנת|ביצ|קוטג'], ['Bakery', 'חל(ה|ות)(?!ב)|לחם|בייגל|פית|לחמני|עוגה'], ['Baby & household', 'חיתול|מגבונ|נייר|סבון|מפיות|צלחות|כוסות|שקיות|נרות|אקונומיקה'], ['Pantry', 'אורז|פסטה|ספגטי|קמח|סוכר|שמן|מלח|שמרים|רוטב|דבש|שעועית|גריסים|פירורי|תבלין|דגני|שיבולת|מיונז|קטשופ|ריבה|מיץ|יין|תה|קפה|חומץ|אטריות|חרדל']],
  yi: [['Frozen', 'געפרוירענ|אייז ?קרים'], ['Produce', 'עפל|עפעל|באנאנ|טאמאט|אוגערק|פעפער|ציבל|קנאבל|קארטאפל|פאטעט|מערן|סעלערי|סקוואש|דיל|פעטרישקע|לעמאן|עוואקאדא|פרוכט|טרויבן|מאראנצ|ספינאטש|שוואמען|בראקאלי|קאליפלאוער|סאלאט|לעטוס'], ['Meat & fish', 'טשיקן|הון|פלייש|טורקי|אינדיק|סעלמאן|טונא|פיש|ברוסט|שניצל|פלאנקען'], ['Dairy & eggs', 'מילך|קעז|יאגורט|פוטער|קרים|סמעטענע|אייער'], ['Bakery', 'חלה|חלות|ברויט|בעיגל|פיטא|בולקע|קעיק|קיכל'], ['Baby & household', 'דייפער|ווייפס|פאפיר|זייף|סערוועט|טעלער|באגס|זעקלעך|ליכט'], ['Pantry', 'רייז|פאסטא|לאקשן|מעל|צוקער|אויל|זאלץ|הייוון|סאוס|האניג|בינס|בונדלעך|געווירץ|סיריעל|מיאניז|קעטשאפ|דזשעם|דזשוס|זאפט|וויין|טיי|קאווע|עסיג|מאסטערד']],
  ru: [['Frozen', 'заморо|морожен|слоеное тесто|слоёное тесто'], ['Produce', 'яблок|банан|клубник|ягод|салат|помидор|томаты|огур|перец сл|перц|лук|чеснок|картоф|картош|морков|сельдере|кабач|укроп|петруш|кинз|лимон|лайм|авокадо|фрукт|виноград|апельсин|шпинат|гриб|имбир|батат|брокколи|цветная'], ['Meat & fish', 'кур|мяс|говядин|индейк|лосос|сёмг|семг|тунец|рыб|баранин|фарш|грудинк|колбас'], ['Dairy & eggs', 'молок|сыр|йогурт|масло слив|сливочн|сливк|сметан|творог|яйц|яиц|кефир'], ['Bakery', 'хал[аыу]|хлеб|булк|булоч|батон|бублик|пит[аы]|торт'], ['Baby & household', 'подгузник|салфет|бумаг|мыл|порошок|тарелк|стакан|пакет|свеч'], ['Pantry', 'рис|макарон|спагетт|мука|муки|сахар|масло|соль|дрожж|соус|мёд|мед|фасол|перлов|крупа|греч|сухар|специ|хлопья|овсян|майонез|кетчуп|варень|сок|вино|чай|кофе|уксус|лапша|горчиц']],
}[LANG]?.map(([a, w]) => [a, new RegExp(`(?<!\\p{L})(?:${w})`, 'iu')]) || [];
export function guessAisle(name) { for (const [a, re] of AISLE_MORE) if (re.test(name)) return a; for (const [a, re] of AISLE_WORDS) if (re.test(name)) return a; return 'Other'; }

const MEALS = [
  [_t('Chicken soup'), 'meat', [_t('Chicken bottoms'), _t('Carrots'), _t('Celery'), _t('Onions'), _t('Zucchini'), _t('Fresh dill'), _t('Fresh parsley'), _t('Soup nuts or noodles')]],
  [_t('Challah'), 'pareve', [_t('Flour (5 lb)'), _t('Yeast'), _t('Sugar'), _t('Eggs'), _t('Oil'), _t('Salt'), _t('Sesame seeds')]],
  [_t('Roast chicken & potatoes'), 'meat', [_t('Whole chicken (2)'), _t('Potatoes'), _t('Onions'), _t('Garlic'), _t('Paprika')]],
  [_t('Cholent'), 'meat', [_t('Flanken'), _t('Potatoes'), _t('Barley'), _t('Cholent beans'), _t('Onions'), _t('Eggs'), _t('Kishka')]],
  [_t('Salmon & rice'), 'pareve', [_t('Salmon fillets'), _t('Rice'), _t('Lemons'), _t('Soy sauce'), _t('Honey')]],
  [_t('Baked ziti'), 'dairy', [_t('Ziti pasta'), _t('Marinara sauce'), _t('Shredded mozzarella'), _t('Ricotta cheese')]],
  [_t('Shnitzel & fries'), 'meat', [_t('Chicken cutlets'), _t('Panko crumbs'), _t('Eggs'), _t('Frozen fries')]],
  [_t('Sushi night'), 'pareve', [_t('Sushi rice'), _t('Nori sheets'), _t('Salmon (sushi grade)'), _t('Avocados'), _t('Sweet potato'), _t('Spicy mayo'), _t('Sweet soy sauce')]],
  [_t('Pizza bagels'), 'dairy', [_t('Bagels'), _t('Pizza sauce'), _t('Shredded mozzarella')]],
  [_t('Spaghetti & meatballs'), 'meat', [_t('Spaghetti'), _t('Ground beef'), _t('Marinara sauce'), _t('Eggs'), _t('Bread crumbs')]],
  [_t('Shakshuka'), 'dairy', [_t('Eggs'), _t('Crushed tomatoes'), _t('Red peppers'), _t('Onions'), _t('Feta cheese'), _t('Pita')]],
  [_t('Potato kugel'), 'pareve', [_t('Potatoes (5 lb)'), _t('Onions'), _t('Eggs'), _t('Oil'), _t('Salt')]],
  [_t('Deli roll'), 'meat', [_t('Puff pastry'), _t('Pastrami'), _t('Turkey'), _t('Mustard'), _t('Duck sauce')]],
  [_t('Grilled cheese & soup'), 'dairy', [_t('Bread'), _t('Sliced cheese'), _t('Butter'), _t('Tomato soup')]],
];

export function seedDoc({ family, parents, kids, sample, kosher = false }) {
  const d = emptyDoc();
  const t = now();
  d.family = { name: family || _t('Our Family'), zip: '44118', kosher: !!kosher };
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
  const plan = [[0, 'dinner', _t('Spaghetti & meatballs')], [1, 'dinner', _t('Salmon & rice')], [2, 'dinner', _t('Baked ziti')], [3, 'dinner', _t('Shnitzel & fries')], [4, 'dinner', _t('Pizza bagels')],
    [5, 'dinner', _t('Chicken soup')], [6, 'lunch', _t('Cholent')], [6, 'dinner', _t('Shakshuka')]];
  d.mealPlan = plan.map(([i, slot, n]) => ({ id: `${addDays(wk, i)}|${slot}`, date: addDays(wk, i), slot, mealId: meal(n), mealIds: [meal(n)], updatedAt: t }));
  // chores
  const [k1, k2] = ks;
  const routine = (r, list, stars) => { const g = S(r); d.routines.push(g); list.forEach((c, i) => d.chores.push(S({ kidId: r.kidId, days: r.days, time: r.time, ...c, routineId: g.id, routineOrder: i, stars: i >= list.length - stars ? 1 : 0 }))); };
  if (k1) routine({ title: _t('Morning routine'), emoji: '☀️', kidId: k1.id, days: [], time: '07:00' }, [...(kosher ? [{ emoji: '🙏', title: _t('Say Modeh Ani') }] : []), { emoji: '🪥', title: _t('Brush teeth') }, { emoji: '👗', title: _t('Get dressed') }, { emoji: '🥣', title: _t('Breakfast') }, { emoji: '👟', title: _t('Shoes on') }], 2);
  if (k1) d.chores.push(
    S({ title: _t('Put toys away'), emoji: '🧸', stars: 1, kidId: k1.id, days: [], time: '16:00' }),
    S(kosher ? { title: _t('Help set the Shabbos table'), emoji: '🕯️', stars: 2, kidId: k1.id, days: [5] } : { title: _t('Help set the table'), emoji: '🍽️', stars: 2, kidId: k1.id, days: [5] }),
  );
  if (k1) routine({ title: _t('Bedtime routine'), emoji: '🌙', kidId: k1.id, days: [], time: '19:00' }, [{ emoji: '🛁', title: _t('Bath') }, { emoji: '🪥', title: _t('Brush teeth') }, { emoji: '📖', title: _t('Two books') }, ...(kosher ? [{ emoji: '✡️', title: _t('Shema') }] : []), { emoji: '😴', title: _t('Lights out') }], 2);
  if (k2) d.chores.push(
    S({ title: _t('Shoes in the basket'), emoji: '👟', stars: 1, kidId: k2.id, days: [], time: '17:30' }),
    S({ title: _t('Clean-up song'), emoji: '🎵', stars: 1, kidId: k2.id, days: [] }),
    S({ title: _t('Tzedakah coin'), emoji: '🪙', stars: 1, kidId: k2.id, days: [5] }),
  );
  d.rewards = [S({ title: _t('Sticker'), emoji: '🌟', cost: 3 }), S({ title: _t('Extra bedtime story'), emoji: '📚', cost: 5 }), S({ title: _t('Trip to the park'), emoji: '🛝', cost: 10 }), S({ title: _t('Ice cream'), emoji: '🍦', cost: 15 })];
  // a few example events so the calendar isn't empty
  const p1 = ps[0], p2 = ps[1];
  d.events = [
    S({ title: _t('Playgroup'), date: addDays(wk, 1), start: '09:00', end: '12:00', who: k1 ? [k1.id] : ['family'], recur: { freq: 'weekly', days: [1, 2, 3, 4], until: '' } }),
    S({ title: _t('Grocery run'), date: addDays(wk, 4), start: '19:30', end: '20:30', who: [p1.id], recur: { freq: 'weekly', days: [4], until: '' } }),
    S({ title: kosher ? _t('Shul') : _t('Swim lessons'), date: addDays(wk, 6), start: '09:00', end: '11:30', who: p2 ? [p2.id] : ['family'], recur: { freq: 'weekly', days: [6], until: '' } }),
    S({ title: _t('Family walk'), date: addDays(wk, 0), start: '16:00', end: '17:00', who: ['family'], recur: { freq: 'weekly', days: [0], until: '' } }),
  ];
  d.todos = [S({ title: _t('Order sushi containers'), who: p1.id, due: addDays(today(), 2), done: false })];
  return d;
}
