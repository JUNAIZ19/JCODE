import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canViewProfilePhoto,
  isCustomWallpaperUrl,
  isSafeImageSrc,
} from './imageDataUrl';

test('isSafeImageSrc allows safe http/https, uploads, and raster base64 data URIs while blocking XSS payloads', () => {
  assert.equal(isSafeImageSrc('https://lh3.googleusercontent.com/a/avatar.png'), true);
  assert.equal(isSafeImageSrc('/uploads/avatar_123.jpg'), true);
  assert.equal(isSafeImageSrc('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(isSafeImageSrc('data:image/webp;base64,UklGRh4AAABXRUJQ'), true);

  assert.equal(isSafeImageSrc('javascript:alert(1)'), false);
  assert.equal(isSafeImageSrc('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeImageSrc('data:text/html;base64,PGgxPkhpPC9oMT4='), false);
  assert.equal(isSafeImageSrc(''), false);
});

test('isCustomWallpaperUrl distinguishes custom photos from preset wallpaper IDs', () => {
  assert.equal(isCustomWallpaperUrl('default'), false);
  assert.equal(isCustomWallpaperUrl('sage'), false);
  assert.equal(isCustomWallpaperUrl('data:image/jpeg;base64,/9j/4AAQ=='), true);
  assert.equal(isCustomWallpaperUrl('https://example.com/bg.jpg'), true);
  assert.equal(isCustomWallpaperUrl('/uploads/bg_1.jpg'), true);
});

test('canViewProfilePhoto enforces everyone, contacts, and nobody privacy modes', () => {
  assert.equal(canViewProfilePhoto({ privacyPhoto: 'nobody', isSelf: true }), true);
  assert.equal(canViewProfilePhoto({ privacyPhoto: 'nobody', isSelf: false, isContact: true }), false);
  assert.equal(canViewProfilePhoto({ privacyPhoto: 'contacts', isContact: true }), true);
  assert.equal(canViewProfilePhoto({ privacyPhoto: 'contacts', isContact: false }), false);
  assert.equal(canViewProfilePhoto({ privacyPhoto: 'everyone', isContact: false }), true);
  assert.equal(canViewProfilePhoto({ privacyPhoto: undefined, isContact: false }), true);
});
