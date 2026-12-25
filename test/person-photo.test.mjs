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
