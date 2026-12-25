import test from 'node:test';
import assert from 'node:assert/strict';
import { safePhoto, photoFileError, PHOTO_MAX_LENGTH, PHOTO_MAX_BYTES } from '../public/js/person-photo.js';
test('person photos: only small embedded JPEGs are accepted, never remote links or SVG', () => {
  assert.equal(safePhoto('data:image/jpeg;base64,YWJj'), 'data:image/jpeg;base64,YWJj');
  for (const value of ['https://example.com/face.jpg', 'data:image/svg+xml;base64,YWJj', 'data:image/jpeg;base64," onerror="alert(1)', 'data:image/jpeg;base64,' + 'a'.repeat(PHOTO_MAX_LENGTH), null]) assert.equal(safePhoto(value), '');
});
test('person photos: unsupported files and files larger than 8 MB are rejected', () => {
  assert.equal(photoFileError({type:'image/png',size:PHOTO_MAX_BYTES}), '');
  assert.equal(photoFileError({type:'image/png',size:PHOTO_MAX_BYTES+1}), 'Choose a picture smaller than 8 MB.');
  assert.equal(photoFileError({type:'image/svg+xml',size:100}), 'Choose a JPG, PNG or WebP picture.');
});

test('photo icons: family-wide switch is off by default and hides without deleting pictures', async () => {
  const {photosEnabled,visiblePhoto} = await import('../public/js/person-photo.js');
  const member = {photo:'data:image/jpeg;base64,YWJj'};
  assert.equal(photosEnabled({}), false);
  assert.equal(visiblePhoto(member, {photoIcons:false}), '');
  assert.equal(member.photo, 'data:image/jpeg;base64,YWJj');
  assert.equal(visiblePhoto(member, {photoIcons:true}), member.photo);
});
test('photo management: parents only, never children or unknown viewers', async () => {
  const {canManagePhotos} = await import('../public/js/person-photo.js');
  assert.equal(canManagePhotos({role:'parent'}), true);
  assert.equal(canManagePhotos({role:'child'}), false);
  assert.equal(canManagePhotos(null), false);
});

test('person photos: member pictures and the family display switch survive sync merging', async () => {
  const {emptyDoc,mergeDocs} = await import('../public/js/store.js');
  const a=emptyDoc(), b=emptyDoc();
  a.members=[{id:'mom',name:'Mom',updatedAt:1}];
  b.members=[{id:'mom',name:'Mom',photo:'data:image/jpeg;base64,YWJj',updatedAt:2}];
  b.family={...b.family,photoIcons:true};b.familyUpdatedAt=2;
  const merged=mergeDocs(a,b);
  assert.equal(merged.members[0].photo,b.members[0].photo);
  assert.equal(merged.family.photoIcons,true);
});
