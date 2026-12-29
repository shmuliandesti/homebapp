import test from 'node:test';
import assert from 'node:assert/strict';
import { recipeFilterMatches, leftoverInWeek, showMealShabbosCards, missingMealListGroups } from '../public/js/household.js';

test('Tonight’s Dinner passes missing ingredients and their dish names to the list chooser', () => {
  assert.deepEqual(missingMealListGroups([{item:'Carrots',for:['Soup','Salad']},{item:'Onion',for:['Soup']}]), [
    {title:'Soup, Salad',items:['Carrots']}, {title:'Soup',items:['Onion']}
  ]);
  assert.deepEqual(missingMealListGroups([]), []);
});

test('meal Shabbos cards show only on the current Friday or Saturday for kosher users', () => {
  for (const day of ['2026-12-27','2026-12-28','2026-12-29','2026-12-30','2026-12-31']) assert.equal(showMealShabbosCards(day,true),false);
  for (const day of ['2027-01-01','2027-01-02']) {
    assert.equal(showMealShabbosCards(day,true),true);
    assert.equal(showMealShabbosCards(day,false),false);
  }
});

test('recipes start unfiltered, including missing categories and statuses', () => {
  assert.equal(recipeFilterMatches({}), true);
});
test('multiple categories include any selected category and No category', () => {
  const cats = ['Soups', '__none'];
  assert.equal(recipeFilterMatches({category:'Soups'},cats), true);
  assert.equal(recipeFilterMatches({},cats), true);
  assert.equal(recipeFilterMatches({category:'Salads'},cats), false);
});
test('multiple statuses include any selected status', () => {
  assert.equal(recipeFilterMatches({kind:'meat'},[],['meat','pareve']), true);
  assert.equal(recipeFilterMatches({kind:'pareve'},[],['meat','pareve']), true);
  assert.equal(recipeFilterMatches({kind:'dairy'},[],['meat','pareve']), false);
});
test('category and status filters both must match; clearing returns to all', () => {
  const r = {category:'Soups',kind:'dairy'};
  assert.equal(recipeFilterMatches(r,['Soups'],['meat']), false);
  assert.equal(recipeFilterMatches(r,['Salads'],['dairy']), false);
  assert.equal(recipeFilterMatches(r,['Soups'],['dairy']), true);
  assert.equal(recipeFilterMatches(r,[],[]), true);
});
test('kosher off ignores status selection but still applies category filters', () => {
  assert.equal(recipeFilterMatches({category:'Soups',kind:'dairy'},['Soups'],['meat'],false), true);
  assert.equal(recipeFilterMatches({category:'Salads'},['Soups'],['meat'],false), false);
});
test('leftovers appear from made week through expiration week, not before or after', () => {
  const l = {made:'2026-12-23',useBy:'2027-01-06'};
  assert.equal(leftoverInWeek(l,'2026-12-13'), false);
  for (const week of ['2026-12-20','2026-12-27','2027-01-03']) assert.equal(leftoverInWeek(l,week),true);
  assert.equal(leftoverInWeek(l,'2027-01-10'),false);
});
test('expiration week includes days after use-by without changing the expiration date', () => {
  const l = {made:'2026-12-20',useBy:'2026-12-21'};
  assert.equal(leftoverInWeek(l,'2026-12-20'),true);
  assert.equal(l.useBy,'2026-12-21');
});
test('used, deleted and undated leftover records are excluded from weekly carryover', () => {
  const l = {made:'2026-12-23',useBy:'2026-12-29'};
  assert.equal(leftoverInWeek({...l,done:true},'2026-12-27'),false);
  assert.equal(leftoverInWeek({...l,deleted:true},'2026-12-27'),false);
  assert.equal(leftoverInWeek({...l,useBy:''},'2026-12-27'),false);
  assert.equal(leftoverInWeek({...l,made:''},'2026-12-27'),false);
});