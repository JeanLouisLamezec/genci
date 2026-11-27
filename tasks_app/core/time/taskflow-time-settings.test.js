'use strict';

const settings = require('./taskflow-time-settings.js');

describe('TaskFlowTimeSettings', () => {
  test('utilise la convention historique en l’absence de configuration', () => {
    expect(settings.normalizeSettings()).toEqual({
      hoursPerDay: 7,
      displayUnit: 'heures',
      revision: 1
    });
    expect(settings.defaultWeeklyCapacity()).toBe(35);
  });

  test('calcule un temps plein à partir de la journée configurable', () => {
    const configured = settings.normalizeSettings({
      heuresParJour: 8,
      uniteAffichageDefaut: 'jours',
      revision: 4
    });
    expect(settings.defaultWeeklyCapacity(configured)).toBe(40);
    expect(settings.weeklyCapacityForMember({ capaciteHebdo: null }, configured)).toBe(40);
    expect(settings.dayCapacityForMember({ capaciteHebdo: null }, configured)).toBe(8);
  });

  test('préserve les dérogations, dont zéro', () => {
    const configured = { heuresParJour: 8 };
    expect(settings.weeklyCapacityForMember({ capaciteHebdo: 28 }, configured)).toBe(28);
    expect(settings.weeklyCapacityForMember({ capaciteHebdo: 0 }, configured)).toBe(0);
  });

  test('applique les pas de saisie attendus par unité', () => {
    expect(settings.inputStep('heures')).toBe(0.5);
    expect(settings.inputStep('jours')).toBe(0.25);
  });
});
