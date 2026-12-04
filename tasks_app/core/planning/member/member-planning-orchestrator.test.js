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
