import test from 'node:test';
import assert from 'node:assert/strict';
import { formatDuration, formatFileSize, getFileCategory } from './uploadMedia.js';

test('formatFileSize formats bytes, KB, MB, GB, and TB accurately', () => {
  assert.equal(formatFileSize(0), '0 KB');
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(5 * 1024 * 1024), '5.0 MB');
  assert.equal(formatFileSize(2.5 * 1024 * 1024 * 1024), '2.50 GB');
  assert.equal(formatFileSize(1.25 * 1024 * 1024 * 1024 * 1024), '1.25 TB');
});

test('getFileCategory classifies mime types and file extensions', () => {
  assert.equal(getFileCategory('image/png', 'photo.png'), 'image');
  assert.equal(getFileCategory('', 'clip.MP4'), 'video');
  assert.equal(getFileCategory('audio/webm', 'voice.webm'), 'audio');
  assert.equal(getFileCategory('application/pdf', 'report.pdf'), 'document');
  assert.equal(getFileCategory('', 'archive.zip'), 'document');
});

test('formatDuration formats seconds as MM:SS', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(65), '01:05');
});
