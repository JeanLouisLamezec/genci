/**
 * Tests pour Member Planning Orchestrator
 * Vérifie le partage de capacité entre plusieurs affectations
 */

(function (global) {
  'use strict';
  
  var describe = global.describe || function(name, fn) { fn(); };
  var it = global.it || function(name, fn) { fn(); };
  var expect = global.expect || function(actual) {
    return {
      toBe: function(expected) {
        if (actual !== expected) {
          throw new Error('Expected ' + expected + ' but got ' + actual);
        }
      },
      toEqual: function(expected) {
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
          throw new Error('Expected ' + JSON.stringify(expected) + ' but got ' + JSON.stringify(actual));
        }
      }
    };
  };
  
  var createMemberPlanningOrchestrator = typeof module !== 'undefined' && module.exports
    ? require('./member-planning-orchestrator.js').createMemberPlanningOrchestrator
    : global.createMemberPlanningOrchestrator;
  var planningInputFingerprint = typeof module !== 'undefined' && module.exports
    ? require('./member-planning-orchestrator.js').planningInputFingerprint
    : null;
  var resolveLegacyTimeEntries = typeof module !== 'undefined' && module.exports
    ? require('./member-planning-orchestrator.js').resolveLegacyTimeEntries
    : null;
  var findCleanablePunctualForecastEntries = typeof module !== 'undefined' && module.exports
    ? require('./member-planning-orchestrator.js').findCleanablePunctualForecastEntries
    : null;
  
  if (!createMemberPlanningOrchestrator) {
    throw new Error('createMemberPlanningOrchestrator is not defined in global scope');
  }
  
  describe('Member Planning Orchestrator - API publique', function() {
    
    it('Orchestrateur créé avec succès', function() {
      var mockGrist = {
        docApi: {
          fetchTable: function() { return Promise.resolve({ id: [] }); },
          applyUserActions: function() { return Promise.resolve({ retValues: [] }); }
        }
      };
      
      var orchestrator = createMemberPlanningOrchestrator(mockGrist);
      
      expect(orchestrator.previewMember).toBeDefined();
      expect(orchestrator.commitMember).toBeDefined();
      expect(orchestrator.replanMembers).toBeDefined();
      expect(orchestrator.replanTask).toBeDefined();
      expect(orchestrator.replanTasks).toBeDefined();
      expect(orchestrator.loadPlanningSyncStatus).toBeDefined();
      expect(orchestrator.reconcilePunctualForecastEntries).toBeDefined();
      expect(orchestrator.reconcileLegacyTechnicalZeroActuals).toBeDefined();
    });

    it('normalise uniquement les zéros techniques hérités dans un brouillon', async function() {
      var appliedActions = [];
      var tables = {
        Team: { id: [1], nom: ['Cochard'], capaciteHebdo: [40] },
        TaskAssignments: { id: [], membre: [] },
        Tasks: { id: [] },
        TimeEntries: {
          id: [115, 116], membre: [1, 1], heures: [0, 0], heuresPrevues: [0, 0],
          feuille: [77, 77], revisionPlan: [0, 1], description: [null, null], imputation: [null, null]
        },
        Feuilles: { id: [77], statut: ['brouillon'], membre: [1], semaine: [null] },
        Disponibilites: { id: [] },
        MemberDailyCapacities: { id: [] },
        JoursFeries: { id: [] },
        TaskFlowSettings: { id: [] }
      };
      var mockGrist = {
        docApi: {
          fetchTable: function(table) { return Promise.resolve(tables[table] || { id: [] }); },
          applyUserActions: function(actions) {
            appliedActions = actions;
            return Promise.resolve({ retValues: actions.map(function() { return null; }) });
          }
        }
      };

      var result = await createMemberPlanningOrchestrator(mockGrist)
        .reconcileLegacyTechnicalZeroActuals(1);

      expect(result.success).toBe(true);
      expect(result.normalizedEntryIds).toEqual([115]);
      expect(appliedActions).toEqual([
        ['UpdateRecord', 'TimeEntries', 115, { heures: null }]
      ]);
    });
    
    it('PreviewMember retourne un résultat structuré', async function() {
      var mockGrist = {
        docApi: {
          fetchTable: function(table) {
            if (table === 'Team') {
              return Promise.resolve({ id: [1], nom: ['Alice'], capaciteHebdo: [35] });
            }
            return Promise.resolve({ id: [] });
          },
          applyUserActions: function() { return Promise.resolve({ retValues: [] }); }
        }
      };
      
      var orchestrator = createMemberPlanningOrchestrator(mockGrist);
      var result = await orchestrator.previewMember(1);
      
      expect(result.success).toBeDefined();
      expect(result.memberId).toBe(1);
    });
    
    it('PreviewMember sans affectations retourne NO_ASSIGNMENTS', async function() {
      var mockGrist = {
        docApi: {
          fetchTable: function(table) {
            if (table === 'Team') {
              return Promise.resolve({ id: [1], nom: ['Alice'], capaciteHebdo: [35] });
            }
            return Promise.resolve({ id: [] });
          },
          applyUserActions: function() { return Promise.resolve({ retValues: [] }); }
        }
      };
      
      var orchestrator = createMemberPlanningOrchestrator(mockGrist);
      var result = await orchestrator.previewMember(1);
      
      expect(result.success).toBe(true);
      expect(result.code).toBe('NO_ASSIGNMENTS');
    });

    it('empreinte les capacités et affectations, sans dépendre de l’identifiant de capacité', function() {
      var assignment = [{
        id: 9, membre: 1, heuresAllouees: 14,
        dateDebut: 1781740800, dateFin: 1781913600, modeRepartition: 'uniforme', actif: true
      }];
      var initial = planningInputFingerprint(1, assignment, [{
        id: 1, membre: 1, date: 1781740800,
        capaciteTheorique: 7, capaciteDisponible: 7, disponibiliteRatio: 1
      }]);
      var sameBusinessData = planningInputFingerprint(1, assignment, [{
        id: 999, membre: 1, date: 1781740800,
        capaciteTheorique: 7, capaciteDisponible: 7, disponibiliteRatio: 1
      }]);
      var changedAvailability = planningInputFingerprint(1, assignment, [{
        id: 999, membre: 1, date: 1781740800,
        capaciteTheorique: 7, capaciteDisponible: 0, disponibiliteRatio: 0
      }]);

      expect(initial).toBe(sameBusinessData);
      expect(changedAvailability === initial).toBe(false);
    });

    it('invalide le plan lorsqu’un jour férié actif couvre une affectation', function() {
      var assignment = [{
        id: 9, membre: 1, heuresAllouees: 14,
        dateDebut: '2027-01-01', dateFin: '2027-01-31', modeRepartition: 'uniforme', actif: true
      }];
      var withoutHoliday = planningInputFingerprint(1, assignment, [], []);
      var withHoliday = planningInputFingerprint(1, assignment, [], [{
        id: 2, date: '2027-01-01', libelle: 'Jour de l’an', actif: true
      }]);
      var withRenamedHoliday = planningInputFingerprint(1, assignment, [], [{
        id: 2, date: '2027-01-01', libelle: 'Nouvel intitulé', actif: true
      }]);

      expect(withHoliday === withoutHoliday).toBe(false);
      expect(withRenamedHoliday).toBe(withHoliday);
    });

    it('signale un plan périmé lorsqu’un jour férié a été ajouté après son calcul', async function() {
      var assignments = {
        id: [9], membre: [1], tache: [20], heuresAllouees: [14],
        dateDebut: ['2027-01-01'], dateFin: ['2027-01-31'],
        modeRepartition: ['uniforme'], actif: [true]
      };
      var fingerprintBeforeHoliday = planningInputFingerprint(1, [{
        id: 9, membre: 1, heuresAllouees: 14,
        dateDebut: '2027-01-01', dateFin: '2027-01-31', modeRepartition: 'uniforme', actif: true
      }], [], []);
      var mockGrist = { docApi: {
        fetchTable: function(table) {
          var data = {
            TaskAssignments: assignments,
            MemberDailyCapacities: { id: [] },
            MemberPlanningState: { id: [1], membre: [1], inputFingerprint: [fingerprintBeforeHoliday], status: ['idle'] },
            TimeEntries: { id: [] },
            Feuilles: { id: [] },
            JoursFeries: { id: [2], date: ['2027-01-01'], libelle: ['Jour de l’an'], actif: [true] }
          };
          return Promise.resolve(data[table] || { id: [] });
        },
        applyUserActions: function() { return Promise.resolve({}); }
      }};

      var status = (await createMemberPlanningOrchestrator(mockGrist)
        .loadPlanningSyncStatus([1], { todayIso: '2026-12-17' }))[0];

      expect(status.stale).toBe(true);
    });

    it('rattache une ancienne prévision uniquement si son affectation active est unique', function() {
      var entries = [
        { id: 1, taskId: 20, date: '2027-02-08', plannedHours: 7, actualHours: null, feuille: null },
        { id: 2, taskId: 20, date: '2027-02-08', plannedHours: 7, actualHours: null, feuille: 4 },
        { id: 3, taskId: 20, date: '2027-02-08', plannedHours: 7, actualHours: 0, feuille: null },
        { id: 4, taskId: 20, date: '2027-02-08', plannedHours: 7, actualHours: null, feuille: null }
      ];
      resolveLegacyTimeEntries(entries, [
        { id: 7, tache: 20, dateDebut: '2027-02-01', dateFin: '2027-02-28', actif: true, modeRepartition: 'uniforme' },
        { id: 8, tache: 20, dateDebut: '2027-02-08', dateFin: '2027-02-08', actif: true, modeRepartition: 'ponctuel' },
        { id: 9, tache: 20, dateDebut: '2027-03-01', dateFin: '2027-03-31', actif: true, modeRepartition: 'uniforme' }
      ]);
      expect(entries[0].assignmentId).toBe(7);
      expect(entries[0].legacyAssignmentResolved).toBe(true);
      expect(entries[1].legacyAssignmentResolved).toBe(false);
      expect(entries[2].legacyAssignmentResolved).toBe(false);

      resolveLegacyTimeEntries([entries[3]], [
        { id: 7, tache: 20, dateDebut: '2027-02-01', dateFin: '2027-02-28', actif: true },
        { id: 10, tache: 20, dateDebut: '2027-02-01', dateFin: '2027-02-28', actif: true }
      ]);
      expect(entries[3].legacyAssignmentResolved).toBe(false);
    });

    it('identifie uniquement les prévisions futures incompatibles avec le mode ponctuel', function() {
      var entries = [
        { id: 1, assignmentId: 7, taskId: 20, date: '2027-02-08', plannedHours: 7, actualHours: null, feuille: null },
        { id: 2, assignmentId: 7, taskId: 20, date: '2027-02-09', plannedHours: 7, actualHours: 0, feuille: null },
        { id: 3, assignmentId: 7, taskId: 20, date: '2027-02-10', plannedHours: 7, actualHours: null, feuille: 4 },
        { id: 4, assignmentId: 7, taskId: 20, date: '2027-01-31', plannedHours: 7, actualHours: null, feuille: null },
        { id: 5, taskId: 21, date: '2027-02-08', plannedHours: 7, actualHours: null, feuille: null },
        { id: 6, taskId: 22, date: '2027-02-08', plannedHours: 7, actualHours: null, feuille: null }
      ];
      var assignments = [
        { id: 7, tache: 20, dateDebut: '2027-02-01', dateFin: '2027-02-28', actif: true, modeRepartition: 'ponctuel' },
        { id: 8, tache: 21, dateDebut: '2027-02-01', dateFin: '2027-02-28', actif: true, modeRepartition: 'ponctuel' },
        { id: 9, tache: 22, dateDebut: '2027-02-01', dateFin: '2027-02-28', actif: true, modeRepartition: 'ponctuel' },
        { id: 10, tache: 22, dateDebut: '2027-02-01', dateFin: '2027-02-28', actif: true, modeRepartition: 'uniforme' }
      ];

      var cleanable = findCleanablePunctualForecastEntries(entries, assignments, '2027-02-01');
      expect(cleanable.map(function(entry) { return entry.id; })).toEqual([1, 5]);
    });

    it('signale une prévision ponctuelle matérialisée même si l’empreinte est à jour', async function() {
      var assignments = {
        id: [7], membre: [1], tache: [20], heuresAllouees: [14],
        dateDebut: ['2027-02-01'], dateFin: ['2027-02-28'],
        modeRepartition: ['ponctuel'], actif: [true]
      };
      var fingerprint = planningInputFingerprint(1, [{
        id: 7, membre: 1, tache: 20, heuresAllouees: 14,
        dateDebut: '2027-02-01', dateFin: '2027-02-28', modeRepartition: 'ponctuel', actif: true
      }], []);
      var mockGrist = { docApi: {
        fetchTable: function(table) {
          var data = {
            TaskAssignments: assignments,
            MemberDailyCapacities: { id: [] },
            MemberPlanningState: { id: [1], membre: [1], inputFingerprint: [fingerprint], status: ['idle'] },
            TimeEntries: {
              id: [4], membre: [1], tache: [20], affectation: [7], date: ['2027-02-08'],
              heuresPrevues: [7], heures: [null], feuille: [null]
            },
            Feuilles: { id: [] }
          };
          return Promise.resolve(data[table] || { id: [] });
        },
        applyUserActions: function() { return Promise.resolve({}); }
      }};
      var status = (await createMemberPlanningOrchestrator(mockGrist)
        .loadPlanningSyncStatus([1], { todayIso: '2027-02-01' }))[0];

      expect(status.hasActiveAssignments).toBe(false);
      expect(status.punctualForecastCleanupCount).toBe(1);
      expect(status.stale).toBe(true);
    });

    it('déclenche un seul recalcul pour une prévision legacy résoluble', async function() {
      var assignments = {
        id: [9], membre: [1], tache: [20], heuresAllouees: [14],
        dateDebut: ['2027-02-01'], dateFin: ['2027-02-28'],
        modeRepartition: ['uniforme'], actif: [true]
      };
      var capacities = {
        id: [1], membre: [1], date: ['2027-02-08'],
        capaciteTheorique: [8], capaciteDisponible: [0], disponibiliteRatio: [0]
      };
      var fingerprint = planningInputFingerprint(1,
        [{ id: 9, membre: 1, heuresAllouees: 14, dateDebut: '2027-02-01', dateFin: '2027-02-28', modeRepartition: 'uniforme', actif: true }],
        [{ id: 1, membre: 1, date: '2027-02-08', capaciteTheorique: 8, capaciteDisponible: 0, disponibiliteRatio: 0 }]);
      var legacyIsLinked = false;
      var mockGrist = { docApi: {
        fetchTable: function(table) {
          var data = {
            TaskAssignments: assignments,
            MemberDailyCapacities: capacities,
            MemberPlanningState: { id: [1], membre: [1], inputFingerprint: [fingerprint], status: ['idle'] },
            TimeEntries: { id: [4], membre: [1], tache: [20], date: ['2027-02-08'], affectation: [legacyIsLinked ? 9 : null], heures: [null], feuille: [null] },
            Feuilles: { id: [] }
          };
          return Promise.resolve(data[table] || { id: [] });
        },
        applyUserActions: function() { return Promise.resolve({}); }
      }};
      var orchestrator = createMemberPlanningOrchestrator(mockGrist);
      var before = await orchestrator.loadPlanningSyncStatus([1], { todayIso: '2027-01-01' });
      expect(before[0].legacyReconciliationCount).toBe(1);
      expect(before[0].stale).toBe(true);
      legacyIsLinked = true;
      var after = await orchestrator.loadPlanningSyncStatus([1], { todayIso: '2027-01-01' });
      expect(after[0].legacyReconciliationCount).toBe(0);
      expect(after[0].stale).toBe(false);
    });

    it('ne marque comme obsolète que le membre dont les capacités ont changé', async function() {
      var mockGrist = {
        docApi: {
          fetchTable: function(table) {
            var data = {
              TaskAssignments: {
                id: [9, 10], membre: [1, 2], heuresAllouees: [14, 14],
                dateDebut: [1781740800, 1781740800], dateFin: [1781913600, 1781913600],
                modeRepartition: ['uniforme', 'uniforme'], actif: [true, true]
              },
              MemberDailyCapacities: {
                id: [1, 2], membre: [1, 2], date: [1781740800, 1781740800],
                capaciteTheorique: [7, 7], capaciteDisponible: [0, 7], disponibiliteRatio: [0, 1]
              },
              MemberPlanningState: {
                id: [1, 2], membre: [1, 2], inputFingerprint: ['', 'legacy'],
                status: ['idle', 'idle']
              }
            };
            return Promise.resolve(data[table] || { id: [] });
          },
          applyUserActions: function() { return Promise.resolve({}); }
        }
      };
      var orchestrator = createMemberPlanningOrchestrator(mockGrist);
      var before = await orchestrator.loadPlanningSyncStatus([1, 2]);
      var expectedSecondFingerprint = before[1].fingerprint;
      mockGrist.docApi.fetchTable = function(table) {
        var data = {
          TaskAssignments: {
            id: [9, 10], membre: [1, 2], heuresAllouees: [14, 14],
            dateDebut: [1781740800, 1781740800], dateFin: [1781913600, 1781913600],
            modeRepartition: ['uniforme', 'uniforme'], actif: [true, true]
          },
          MemberDailyCapacities: {
            id: [1, 2], membre: [1, 2], date: [1781740800, 1781740800],
            capaciteTheorique: [7, 7], capaciteDisponible: [0, 7], disponibiliteRatio: [0, 1]
          },
          MemberPlanningState: {
            id: [1, 2], membre: [1, 2], inputFingerprint: ['', expectedSecondFingerprint],
            status: ['idle', 'idle']
          }
        };
        return Promise.resolve(data[table] || { id: [] });
      };
      var statuses = await orchestrator.loadPlanningSyncStatus([1, 2]);

      expect(statuses[0].stale).toBe(true);
      expect(statuses[1].stale).toBe(false);
    });
  });
  
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
