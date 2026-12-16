'use strict';

const AvailabilityReplan = require('./availability-replan-queue.js');

describe('Availability replan queue', () => {
  test('détecte les périodes avant et après modification, y compris les jours fériés', () => {
    const previous = AvailabilityReplan.buildAvailabilitySourceSnapshot({
      Disponibilites: [{ id: 1, membre: 4, dateDebut: '2027-02-08', dateFin: '2027-02-19', dispo: 0 }],
      JoursFeries: [{ id: 2, date: '2027-05-06', actif: true }]
    });
    const next = AvailabilityReplan.buildAvailabilitySourceSnapshot({
      Disponibilites: [{ id: 1, membre: 4, dateDebut: '2027-02-15', dateFin: '2027-02-26', dispo: 0 }],
      JoursFeries: [{ id: 2, date: '2027-05-13', actif: true }]
    });
    const impacts = AvailabilityReplan.deriveAvailabilitySourceImpacts(previous, next);

    expect(impacts).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: 'Disponibilites', memberId: 4, startDate: '2027-02-08', endDate: '2027-02-19' }),
      expect.objectContaining({ source: 'Disponibilites', memberId: 4, startDate: '2027-02-15', endDate: '2027-02-26' }),
      expect.objectContaining({ source: 'JoursFeries', memberId: null, startDate: '2027-05-06', endDate: '2027-05-06' }),
      expect.objectContaining({ source: 'JoursFeries', memberId: null, startDate: '2027-05-13', endDate: '2027-05-13' })
    ]));
  });

  test('déduplique les impacts par membre et ne replannifie qu une fois', async () => {
    const calls = [];
    const queue = AvailabilityReplan.createAvailabilityReplanQueue({}, {
      setTimeout: () => 1,
      clearTimeout: () => {},
      getTodayIso: () => '2027-01-01',
      getCollectiveMemberIds: () => [4, 5],
      canReplanMember: memberId => memberId !== 5,
      orchestratorFactory: () => () => ({
        replanMemberAfterAvailabilityChange: async (...args) => {
          calls.push(args);
          return { success: true };
        }
      })
    });

    queue.enqueueImpacts([
      { source: 'Disponibilites', memberId: 4, startDate: '2027-02-08', endDate: '2027-02-19' },
      { source: 'IndisponibilitesPrevisionnelles', memberId: 4, startDate: '2027-02-15', endDate: '2027-02-26' },
      { source: 'JoursFeries', memberId: null, startDate: '2027-05-06', endDate: '2027-05-06' }
    ]);
    expect(queue.pendingCount()).toBe(1);

    const result = await queue.flush();
    expect(result.success).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe(4);
    expect(calls[0][1]).toBe('2027-02-08');
    expect(calls[0][2]).toBe('2027-05-06');
  });
});
