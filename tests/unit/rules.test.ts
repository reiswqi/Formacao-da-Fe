import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadline48h, dayNumber, weekOfDay, weekRange, localToUtc, formatDateTimeFr } from '../../lib/dates.ts';
import { planEvent, retention, formatRatio, percent } from '../../lib/metrics.ts';
import { normalize } from '../../lib/text.ts';
import { render, typo } from '../../lib/markup.ts';

test('48 heures réelles, affichage local à travers le changement d’heure (Europe/Paris, 29 mars 2026)', () => {
  const decision = localToUtc('2026-03-28', '11:00', 'Europe/Paris'); // UTC+1
  assert.equal(decision.toISOString(), '2026-03-28T10:00:00.000Z');
  const dl = deadline48h(decision.toISOString());
  assert.equal(dl.toISOString(), '2026-03-30T10:00:00.000Z');
  // après le passage à l’heure d’été, 48 h réelles affichent 12:00 locales
  assert.match(formatDateTimeFr(dl, 'Europe/Paris'), /12:00/);
});

test('jour 1 = jour de la décision ; semaines 1–12 de 7 jours ; semaine 13 = jours 85–90 ; pas de jour 91', () => {
  const d = localToUtc('2026-03-01', '23:30', 'Europe/Paris').toISOString();
  assert.equal(dayNumber(d, localToUtc('2026-03-01', '23:59', 'Europe/Paris'), 'Europe/Paris'), 1);
  assert.equal(dayNumber(d, localToUtc('2026-03-02', '00:10', 'Europe/Paris'), 'Europe/Paris'), 2);
  // traversée du changement d’heure : toujours des jours calendaires
  assert.equal(dayNumber(d, localToUtc('2026-04-01', '12:00', 'Europe/Paris'), 'Europe/Paris'), 32);
  assert.equal(weekOfDay(1), 1); assert.equal(weekOfDay(7), 1); assert.equal(weekOfDay(8), 2);
  assert.equal(weekOfDay(84), 12); assert.equal(weekOfDay(85), 13); assert.equal(weekOfDay(90), 13);
  assert.equal(weekOfDay(91), null); assert.equal(weekOfDay(0), null);
  assert.deepEqual(weekRange(13), { from: 85, to: 90 });
});

test('événement fictif : 36 contacts, 5 bénévoles de capacité 6 → 30 places, 6 en attente, jamais au-delà de la capacité', () => {
  const r = planEvent({ volunteers: 5, capacityPerVolunteer: 6, authorizedContacts: 36 });
  assert.equal(r.places, 30); assert.equal(r.assigned, 30); assert.equal(r.pending, 6);
  assert.ok(r.perVolunteer.every((n) => n <= 6));
});

test('rétention : 18 présents sur 30 éligibles au jour 30 = 60 %, inconnus et refus séparés', () => {
  const r = retention({ present: 18, eligible: 30, unknown: 4, declined: 2, day: 30 });
  assert.match(r.text, /^60\s%/); assert.match(r.text, /inconnus : 4/); assert.match(r.text, /refus : 2/);
});

test('dénominateur nul → « Aucune donnée »', () => {
  assert.equal(formatRatio({ numerator: 0, denominator: 0, label: '' }), 'Aucune donnée');
});

test('progression du cours : 3/12 = 25 %', () => { assert.equal(percent(3, 12), 25); });

test('recherche sans accents', () => {
  assert.equal(normalize('Baptême, Prière, ŒUVRE'), 'bapteme, priere, oeuvre');
});

test('le texte éditorial est échappé et la typographie française appliquée', () => {
  const r = render('Bonjour <script>alert(1)</script> : vraiment ?', { verse: () => undefined, link: () => null, variant: 'eleve', itemId: 'x' });
  assert.ok(!r.html.includes('<script>'));
  assert.ok(r.html.includes('\u00A0:'));
  assert.equal(typo('« Oui »'), '«\u00A0Oui\u00A0»');
});
