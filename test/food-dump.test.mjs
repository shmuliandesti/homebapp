import test from 'node:test';
import assert from 'node:assert/strict';
import { FOOD_MODES, foodMode, cleanInventoryItem, inventoryReview, cleanRecipe, cleanSuggestions } from '../public/js/food-dump.js';
import { cleanPlan } from '../public/js/assistant.js';
import { emptyDoc, mergeDocs } from '../public/js/store.js';
import { FOOD_MEDIA_SOURCES } from '../public/js/food-media.js';

const blank = { target_id: '', title: '', items: [], list_id: '', date: '', start: '', end: '', who: [], reminder_minutes: 0, stars: 0, days: [], steps: [], slot: '', done: false, notes: '', location: '', repeat: '', prep_date: '', prep_time: '', source: '', quantity: '', serves: '', category: '' };
const ctx = { today: '2026-12-29', memberIds: ['mom'], kidIds: [], listIds: [], slotKeys: ['dinner'], find: () => null, viewer: { id: 'mom', role: 'parent' } };

test('Food Dump uses the approved names and the fridge icon for Fridge Peek', () => {
  assert.deepEqual(FOOD_MODES.map((m) => m.name), ['Fridge Peek', 'What’s Cooking?', 'From the Web', 'Recipe Card', 'Tell the Cook']);
  assert.equal(foodMode('inventory').icon, 'fridge');
  assert.equal(foodMode('url').icon, 'link');
  assert.equal(foodMode('voice').icon, 'mic');
  assert.equal(foodMode('unknown'), null);
});

test('Fridge Peek offers camera, video and Upload third, with matching file types', () => {
  assert.deepEqual(FOOD_MEDIA_SOURCES.map((s) => s.key), ['camera', 'video', 'upload']);
  assert.deepEqual(FOOD_MEDIA_SOURCES.map((s) => s.label), ['Take picture', 'Record video', 'Upload']);
  assert.equal(FOOD_MEDIA_SOURCES[0].accept, 'image/*');
  assert.equal(FOOD_MEDIA_SOURCES[1].accept, 'video/*');
  assert.equal(FOOD_MEDIA_SOURCES[2].accept, 'image/*,video/*');
  assert.equal(FOOD_MEDIA_SOURCES[0].capture, 'environment');
  assert.equal(FOOD_MEDIA_SOURCES[1].capture, 'environment');
  assert.equal(FOOD_MEDIA_SOURCES[2].capture, '');
});

test('Inventory review keeps quantities only when supplied and does not re-add exact duplicates', () => {
  assert.deepEqual(cleanInventoryItem({ name: '  Eggs  ', quantity: ' 12 ', note: 'Freezer' }), { name: 'Eggs', quantity: '12', note: 'Freezer' });
  const rows = inventoryReview([
    { name: 'Eggs', quantity: '', note: '' },
    { name: 'Milk', quantity: '2 gallons', note: '' },
    { name: 'eggs', quantity: '12', note: '' },
    { name: '  ', quantity: '2' },
  ], [{ id: 'eggs', name: 'Eggs', quantity: '', note: '' }, { id: 'milk', name: 'Milk', quantity: '1 gallon', note: 'Old' }]);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].already, true); assert.equal(rows[0].on, false);
  assert.equal(rows[1].update, true); assert.equal(rows[1].existingId, 'milk'); assert.equal(rows[1].on, true);
});

test('Recipes and online ideas are cleaned without inventing a source', () => {
  const recipe = cleanRecipe({ name: 'Soup', ingredients: ['Carrots', ''], directions: 'Simmer.', serves: '4', category: 'Dinner', kind: 'pareve', source: 'https://example.com/soup' });
  assert.equal(recipe.name, 'Soup'); assert.deepEqual(recipe.ingredients, ['Carrots']); assert.equal(recipe.kind, 'pareve'); assert.equal(recipe.source, 'https://example.com/soup');
  assert.equal(cleanRecipe({ name: 'Empty' }), null);
  assert.deepEqual(cleanSuggestions([{ name: 'Good', url: 'https://example.com/good', reason: 'Uses carrots' }, { name: 'Bad', url: 'javascript:alert(1)' }, { name: 'Again', url: 'https://example.com/good' }]), [{ name: 'Good', url: 'https://example.com/good', reason: 'Uses carrots' }]);
});

test('Brain Dump uses the same Inventory and recipe review shapes', () => {
  const plan = cleanPlan({ actions: [
    { ...blank, op: 'add', kind: 'inventory', title: 'Eggs', quantity: '12', notes: 'Freezer' },
    { ...blank, op: 'add', kind: 'recipe', title: 'Soup', items: ['Carrots'], notes: 'Simmer.', source: 'https://example.com/soup', serves: '4', category: 'Dinner' },
  ], suggestions: [{ name: 'Online soup', url: 'https://example.com/soup', reason: 'Uses carrots' }] }, ctx);
  assert.equal(plan.actions[0].kind, 'inventory'); assert.equal(plan.actions[0].quantity, '12');
  assert.equal(plan.actions[1].source, 'https://example.com/soup'); assert.equal(plan.actions[1].serves, '4');
  assert.equal(plan.suggestions.length, 1);
  const child = cleanPlan({ actions: [], suggestions: [{ name: 'Online', url: 'https://example.com', reason: '' }] }, { ...ctx, viewer: { id: 'kid', role: 'child' } });
  assert.deepEqual(child.suggestions, []);
});

test('Brain Dump can review an Inventory update and delete', () => {
  const existing = { id: 'i1', name: 'Eggs', quantity: '', note: '' };
  const find = (kind, id) => kind === 'inventory' && id === 'i1' ? existing : null;
  const plan = cleanPlan({ actions: [
    { ...blank, op: 'update', kind: 'inventory', target_id: 'i1', title: 'Eggs', quantity: '12' },
    { ...blank, op: 'delete', kind: 'inventory', target_id: 'i1', title: 'Eggs' },
  ] }, { ...ctx, find });
  assert.equal(plan.actions[0].patch.quantity, '12');
  assert.equal(plan.actions[1].id, 'i1');
});

test('Inventory records merge edits, deletes and restores across two devices', () => {
  const a = emptyDoc(); a.inventory = [{ id: 'i1', name: 'Eggs', quantity: '', updatedAt: 1 }];
  const b = emptyDoc(); b.inventory = [{ id: 'i1', name: 'Eggs', quantity: '12', updatedAt: 2 }, { id: 'i2', name: 'Milk', updatedAt: 2 }];
  const merged = mergeDocs(a, b);
  assert.equal(merged.inventory.find((x) => x.id === 'i1').quantity, '12');
  assert.equal(merged.inventory.some((x) => x.id === 'i2'), true);
  const deleted = mergeDocs(merged, { inventory: [{ id: 'i1', deleted: true, updatedAt: 3 }] });
  assert.equal(deleted.inventory.find((x) => x.id === 'i1').deleted, true);
  const restored = mergeDocs(deleted, { inventory: [{ id: 'i1', name: 'Eggs', quantity: '6', updatedAt: 4 }] });
  assert.equal(restored.inventory.find((x) => x.id === 'i1').deleted, undefined);
  assert.equal(restored.inventory.find((x) => x.id === 'i1').quantity, '6');
});
