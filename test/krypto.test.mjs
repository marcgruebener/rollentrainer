import test from 'node:test';
import assert from 'node:assert/strict';
import { verschluessele, entschluessele, normalisiereCode, istCodeGueltig, FalscherCodeFehler, vonBase64, zuBase64, CODE_ALPHABET } from '../src/krypto.js';
import { TESTCODE } from './hilfen.mjs';

const KLARTEXT = JSON.stringify({ text: 'Übergrößenträger, 30/30', liste: Array.from({ length: 20000 }, (_, i) => i) });

test('verschlüsseln und entschlüsseln, auch mit unsauberer Eingabe', async () => {
  const umschlag = await verschluessele(KLARTEXT, TESTCODE);
  assert.deepEqual(Object.keys(umschlag).sort(), ['daten', 'iv', 'salt', 'v']);
  assert.equal(vonBase64(umschlag.salt).length, 16);
  assert.equal(vonBase64(umschlag.iv).length, 12);
  assert.equal(await entschluessele(umschlag, TESTCODE), KLARTEXT);
  assert.equal(await entschluessele(umschlag, 'test-test testTEST–2345'.replace('testTEST', 'test-test ')), KLARTEXT);
});

test('Salt und IV sind jedes Mal neu', async () => {
  const [a, b] = [await verschluessele('x', TESTCODE), await verschluessele('x', TESTCODE)];
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.daten, b.daten);
});

test('falscher Code und veränderte Daten werden erkannt', async () => {
  const umschlag = await verschluessele('geheim', TESTCODE);
  await assert.rejects(entschluessele(umschlag, 'FALSCHFALSCHFALSCH22'), FalscherCodeFehler);
  const bytes = vonBase64(umschlag.daten);
  bytes[0] ^= 1;
  await assert.rejects(entschluessele({ ...umschlag, daten: zuBase64(bytes) }, TESTCODE), FalscherCodeFehler);
  await assert.rejects(entschluessele({ v: 2 }, TESTCODE), /unbekanntes Format/);
});

test('Parameter wie im Vertrag: unabhängig mit node:crypto entschlüsselbar', async () => {
  const { pbkdf2Sync, createDecipheriv } = await import('node:crypto');
  const u = await verschluessele('Vertrag', TESTCODE);
  const schluessel = pbkdf2Sync(TESTCODE, Buffer.from(u.salt, 'base64'), 310000, 32, 'sha256');
  const daten = Buffer.from(u.daten, 'base64');
  const d = createDecipheriv('aes-256-gcm', schluessel, Buffer.from(u.iv, 'base64'));
  d.setAuthTag(daten.subarray(-16));
  assert.equal(d.update(daten.subarray(0, -16), undefined, 'utf8') + d.final('utf8'), 'Vertrag');
});

test('Code-Format', () => {
  assert.equal(CODE_ALPHABET.length, 32);
  assert.equal(normalisiereCode(' abcd-efgh jklm '), 'ABCDEFGHJKLM');
  assert.equal(istCodeGueltig(TESTCODE.toLowerCase()), true);
  assert.equal(istCodeGueltig('KURZ'), false);
  assert.equal(istCodeGueltig('O'.repeat(20)), false);
});
