import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppChatUrl,
  normalizeWhatsAppPhone,
  resolveContactWhatsAppPhone,
} from './whatsappBridge';

test('normalizeWhatsAppPhone strips formatting and handles leading 00 prefix', () => {
  assert.equal(normalizeWhatsAppPhone('+1 (415) 555-0142'), '14155550142');
  assert.equal(normalizeWhatsAppPhone('0091 98765 43210'), '919876543210');
  assert.equal(normalizeWhatsAppPhone('12345'), '');
  assert.equal(normalizeWhatsAppPhone('12345678901234567'), '');
  assert.equal(normalizeWhatsAppPhone(''), '');
  assert.equal(normalizeWhatsAppPhone(undefined), '');
});

test('resolveContactWhatsAppPhone prefers saved contact phone over peer profile phone', () => {
  assert.equal(
    resolveContactWhatsAppPhone('+91 98765-43210', '+1 415 555 0142'),
    '919876543210'
  );
  assert.equal(
    resolveContactWhatsAppPhone('invalid', '+1 415 555 0142'),
    '14155550142'
  );
  assert.equal(resolveContactWhatsAppPhone('', ''), '');
});

test('buildWhatsAppChatUrl encodes optional pre-filled message safely', () => {
  assert.equal(
    buildWhatsAppChatUrl('+1 (415) 555-0142'),
    'https://wa.me/14155550142'
  );
  assert.equal(
    buildWhatsAppChatUrl('+1 (415) 555-0142', 'Hi there & welcome!'),
    'https://wa.me/14155550142?text=Hi%20there%20%26%20welcome!'
  );
  assert.equal(buildWhatsAppChatUrl('not-a-number', 'Hello'), null);
});
