import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, DEFAULT_CONFIG, hasCredentials } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig keeps user values over the defaults', () => {
  const config = normalizeConfig({
    email: ' user@example.com ',
    password: ' p ',
    frost_threshold: 2,
  });
  assert.equal(config.email, 'user@example.com', 'the email is trimmed');
  assert.equal(config.password, ' p ', 'the password is kept as typed');
  assert.equal(config.frost_threshold, 2);
});

test('normalizeConfig coerces numeric strings coming from a form', () => {
  const config = normalizeConfig({ poll_frequency: '600', frost_threshold: '-1.5' });
  assert.equal(config.poll_frequency, 600);
  assert.equal(config.frost_threshold, -1.5);
});

test('normalizeConfig falls back to the default for a missing or invalid number', () => {
  assert.equal(normalizeConfig({ poll_frequency: '' }).poll_frequency, 300);
  assert.equal(normalizeConfig({ frost_threshold: 'abc' }).frost_threshold, 0);
  assert.equal(normalizeConfig({ frost_threshold: null }).frost_threshold, 0);
});

test('the refresh interval stays between 5 minutes and 1 hour', () => {
  assert.equal(normalizeConfig({ poll_frequency: 60 }).poll_frequency, 300);
  assert.equal(normalizeConfig({ poll_frequency: 99999 }).poll_frequency, 3600);
});

test('hasCredentials needs both the email and the password', () => {
  assert.equal(hasCredentials(normalizeConfig()), false);
  assert.equal(hasCredentials(normalizeConfig({ email: 'a@b.c' })), false);
  assert.equal(hasCredentials(normalizeConfig({ email: 'a@b.c', password: 'x' })), true);
});
