/**
 * Tests pour Member Planning Orchestrator - Version Node.js
 * Vérifie le partage de capacité entre plusieurs affectations
 */

'use strict';

var PlanningEngine = require('../planning-engine.js');
var PlanningReconciliation = require('../reconciliation/planning-reconciliation.js');
var OrchestratorModule = require('./member-planning-orchestrator.js');

var createMemberPlanningOrchestrator = OrchestratorModule.createMemberPlanningOrchestrator;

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
    var result = await orchestrator.previewMember(1, { todayIso: '2026-07-20' });
    
    expect(result.success).toBe(true);
    expect(result.code).toBe('NO_ASSIGNMENTS');
  });
});

describe('Member Planning Orchestrator - Scénarios métier', function() {
  
  function createMockGristWithData(data) {
    var expectedColumns = {
      'Team': ['id', 'nom', 'capaciteHebdo'],
      'TaskAssignments': ['id', 'tache', 'membre', 'heuresAllouees', 'dateDebut', 'dateFin', 'actif', 'modeRepartition'],
      'Tasks': ['id', 'titre', 'dateDebut', 'dateEcheance'],
      'TimeEntries': ['id', 'affectation', 'tache', 'membre', 'date', 'heuresPrevues', 'heures', 'feuille', 'capaciteTheorique', 'capaciteDisponible', 'capaciteJour', 'revisionPlan'],
      'Feuilles': ['id', 'membre', 'semaine', 'statut'],
      'Disponibilites': ['id', 'membre', 'type', 'dateDebut', 'dateFin', 'date', 'dispo', 'actif'],
      'MemberDailyCapacities': ['id', 'membre', 'date', 'capaciteTheorique', 'disponibiliteRatio', 'capaciteDisponible', 'absenceHeures', 'source', 'revision'],
      'TaskFlow_Meta': ['id', 'schemaVersion']
    };
    
    return {
      docApi: {
        fetchTable: function(table) {
          var tableData = data[table] || [];
          var columns = expectedColumns[table] || ['id'];
          var result = {};
          
          for (var i = 0; i < columns.length; i++) {
            result[columns[i]] = [];
          }
          
          for (var i = 0; i < tableData.length; i++) {
            for (var j = 0; j < columns.length; j++) {
              var col = columns[j];
              result[col].push(tableData[i][col] !== undefined ? tableData[i][col] : null);
            }
          }
          
          return Promise.resolve(result);
        },
        applyUserActions: function(actions) {
          return Promise.resolve({ retValues: actions.map(function() { return 1; }) });
        }
      }
    };
  }
  
  it('Scénario 1: Une affectation de 35h sur 5 jours', async function() {
    var monday = new Date(Date.UTC(2026, 6, 20)).getTime() / 1000;
    var friday = new Date(Date.UTC(2026, 6, 24)).getTime() / 1000;
    
    var mockGrist = createMockGristWithData({
      'Team': [
        { id: 1, nom: 'Alice', capaciteHebdo: 35 }
      ],
      'TaskAssignments': [
        { id: 1, tache: 1, membre: 1, heuresAllouees: 35, dateDebut: monday, dateFin: friday, actif: true }
      ],
      'Tasks': [
        { id: 1, titre: 'Tâche A' }
      ],
      'TimeEntries': [],
      'Feuilles': [],
      'Disponibilites': [],
      'MemberDailyCapacities': [
        { id: 1, membre: 1, date: monday, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 2, membre: 1, date: monday + 86400, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 3, membre: 1, date: monday + 2 * 86400, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 4, membre: 1, date: monday + 3 * 86400, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 5, membre: 1, date: monday + 4 * 86400, capaciteTheorique: 7, capaciteDisponible: 7 }
      ]
    });
    
    var orchestrator = createMemberPlanningOrchestrator(mockGrist);
    var result = await orchestrator.previewMember(1, { todayIso: '2026-07-20' });
    
    expect(result.success).toBe(true);
    expect(typeof result.totals.totalAllocatedHours).toBe('number');
    expect(typeof result.totals.totalPlannedHours).toBe('number');
    expect(result.totals.totalAllocatedHours).toBe(35);
    expect(result.totals.totalPlannedHours).toBe(35);
    expect(result.totals.totalUnplannedHours).toBe(0);
    expect(result.canCommit).toBe(true);
  });

  it('planifie avec les indisponibilités journalières SIRH v10+', async function() {
    var monday = new Date(Date.UTC(2027, 0, 4)).getTime() / 1000;
    var friday = new Date(Date.UTC(2027, 0, 8)).getTime() / 1000;
    var mockGrist = createMockGristWithData({
      'Team': [{ id: 16, nom: 'Mehr', capaciteHebdo: 40 }],
      'TaskAssignments': [{
        id: 136, tache: 124, membre: 16, heuresAllouees: 40,
        dateDebut: monday, dateFin: friday, actif: true, modeRepartition: 'uniforme'
      }],
      'Tasks': [{ id: 124, titre: 'Prospection utilisateurs' }],
      'TimeEntries': [],
      'Feuilles': [],
      // Un fait SIRH quotidien, hors période de l'affectation. Avant la
      // correction, l'absence de dateDebut/dateFin invalidait tout le calcul.
      'Disponibilites': [{
        id: 1, membre: 16, type: 'conge', date: new Date(Date.UTC(2027, 2, 8)).getTime() / 1000,
        dispo: 0, actif: true
      }],
      'MemberDailyCapacities': [],
      'TaskFlow_Meta': [{ id: 1, schemaVersion: 14 }]
    });

    var result = await createMemberPlanningOrchestrator(mockGrist)
      .previewMember(16, { todayIso: '2026-12-07' });

    expect(result.success).toBe(true);
    expect(result.canCommit).toBe(true);
    expect(result.totals.totalAllocatedHours).toBe(40);
    expect(result.totals.totalPlannedHours).toBe(40);
    expect(result.totals.totalUnplannedHours).toBe(0);
  });
  
  it('Scénario 2: Capacité partagée 20h + 15h = 35h', async function() {
    var monday = new Date(Date.UTC(2026, 6, 20)).getTime() / 1000;
    var friday = new Date(Date.UTC(2026, 6, 24)).getTime() / 1000;
    
    var mockGrist = createMockGristWithData({
      'Team': [
        { id: 1, nom: 'Alice', capaciteHebdo: 35 }
      ],
      'TaskAssignments': [
        { id: 1, tache: 1, membre: 1, heuresAllouees: 20, dateDebut: monday, dateFin: friday, actif: true },
        { id: 2, tache: 2, membre: 1, heuresAllouees: 15, dateDebut: monday, dateFin: friday, actif: true }
      ],
      'Tasks': [
        { id: 1, titre: 'Tâche A' },
        { id: 2, titre: 'Tâche B' }
      ],
      'TimeEntries': [],
      'Feuilles': [],
      'Disponibilites': [],
      'MemberDailyCapacities': [
        { id: 1, membre: 1, date: monday, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 2, membre: 1, date: monday + 86400, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 3, membre: 1, date: monday + 2 * 86400, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 4, membre: 1, date: monday + 3 * 86400, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 5, membre: 1, date: monday + 4 * 86400, capaciteTheorique: 7, capaciteDisponible: 7 }
      ]
    });
    
    var orchestrator = createMemberPlanningOrchestrator(mockGrist);
    var result = await orchestrator.previewMember(1, { todayIso: '2026-07-20' });
    
    expect(result.success).toBe(true);
    expect(typeof result.totals.totalAllocatedHours).toBe('number');
    expect(typeof result.totals.totalPlannedHours).toBe('number');
    expect(result.totals.totalAllocatedHours).toBe(35);
    expect(result.totals.totalPlannedHours).toBe(35);
    expect(result.totals.totalUnplannedHours).toBe(0);
    expect(result.canCommit).toBe(true);
  });
  
  it('Scénario 3: Surcharge 30h + 30h = 60h planifiés avec alerte', async function() {
    var monday = new Date(Date.UTC(2026, 6, 20)).getTime() / 1000;
    var friday = new Date(Date.UTC(2026, 6, 24)).getTime() / 1000;
    
    var mockGrist = createMockGristWithData({
      'Team': [
        { id: 1, nom: 'Alice', capaciteHebdo: 35 }
      ],
      'TaskAssignments': [
        { id: 1, tache: 1, membre: 1, heuresAllouees: 30, dateDebut: monday, dateFin: friday, actif: true },
        { id: 2, tache: 2, membre: 1, heuresAllouees: 30, dateDebut: monday, dateFin: friday, actif: true }
      ],
      'Tasks': [
        { id: 1, titre: 'Tâche A' },
        { id: 2, titre: 'Tâche B' }
      ],
      'TimeEntries': [],
      'Feuilles': [],
      'Disponibilites': [],
      'MemberDailyCapacities': [
        { id: 1, membre: 1, date: monday, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 2, membre: 1, date: monday + 86400, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 3, membre: 1, date: monday + 2 * 86400, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 4, membre: 1, date: monday + 3 * 86400, capaciteTheorique: 7, capaciteDisponible: 7 },
        { id: 5, membre: 1, date: monday + 4 * 86400, capaciteTheorique: 7, capaciteDisponible: 7 }
      ]
    });
    
    var orchestrator = createMemberPlanningOrchestrator(mockGrist);
    var result = await orchestrator.previewMember(1, { todayIso: '2026-07-20' });

    expect(result.success).toBe(true);
    expect(typeof result.totals.totalAllocatedHours).toBe('number');
    expect(typeof result.totals.totalPlannedHours).toBe('number');
    expect(result.totals.totalAllocatedHours).toBe(60);
    expect(result.totals.totalPlannedHours).toBe(60);
    expect(result.totals.totalUnplannedHours).toBe(0);
    expect(result.canCommit).toBe(true);
    expect(result.code).toBe('SUCCESS');
    expect(result.diagnostics.some(function(diagnostic) {
      return diagnostic.code === 'CAPACITY_OVERCOMMITMENT_ALLOWED';
    })).toBe(true);
  });

  it('Une affectation passée vide est planifiée depuis sa date de début', async function() {
    var monday = new Date(Date.UTC(2026, 6, 20)).getTime() / 1000;
    var friday = new Date(Date.UTC(2026, 6, 24)).getTime() / 1000;
    var capacities = [];
    for (var i = 0; i < 5; i++) {
      capacities.push({
        id: i + 1,
        membre: 1,
        date: monday + i * 86400,
        capaciteTheorique: 7,
        capaciteDisponible: 7
      });
    }

    var mockGrist = createMockGristWithData({
      'Team': [{ id: 1, nom: 'Alice', capaciteHebdo: 35 }],
      'TaskAssignments': [{
        id: 10,
        tache: 10,
        membre: 1,
        heuresAllouees: 35,
        dateDebut: monday,
        dateFin: friday,
        actif: true,
        modeRepartition: 'uniforme'
      }],
      'Tasks': [{ id: 10, titre: 'Tâche rétroactive' }],
      'TimeEntries': [],
      'Feuilles': [],
      'Disponibilites': [],
      'MemberDailyCapacities': capacities
    });

    var orchestrator = createMemberPlanningOrchestrator(mockGrist);
    var result = await orchestrator.previewMember(1, { todayIso: '2026-08-27' });

    expect(result.success).toBe(true);
    expect(result.canCommit).toBe(true);
    expect(result.assignmentResults[0].plannedEntries.map(function(entry) {
      return entry.date;
    })).toEqual([
      '2026-07-20',
      '2026-07-21',
      '2026-07-22',
      '2026-07-23',
      '2026-07-24'
    ]);
  });

  it('Une surconsommation validée est signalée sans bloquer le membre', async function() {
    var start = new Date(Date.UTC(2026, 6, 20)).getTime() / 1000;
    var end = new Date(Date.UTC(2026, 8, 4)).getTime() / 1000;
    var mockGrist = createMockGristWithData({
      'Team': [{ id: 1, nom: 'Alice', capaciteHebdo: 35 }],
      'TaskAssignments': [{
        id: 6,
        tache: 8,
        membre: 1,
        heuresAllouees: 10,
        dateDebut: start,
        dateFin: end,
        actif: true,
        modeRepartition: 'uniforme'
      }],
      'Tasks': [{ id: 8, titre: 'Tâche surconsommée', dateDebut: start, dateEcheance: end }],
      'TimeEntries': [{
        id: 600,
        affectation: 6,
        tache: 8,
        membre: 1,
        date: start,
        heuresPrevues: 10,
        heures: 13.5,
        feuille: 1,
        capaciteTheorique: 7,
        capaciteDisponible: 7,
        capaciteJour: 1,
        revisionPlan: 1
      }],
      'Feuilles': [{ id: 1, membre: 1, semaine: '2026-W30', statut: 'valide' }],
      'Disponibilites': [],
      'MemberDailyCapacities': [{
        id: 1,
        membre: 1,
        date: start,
        capaciteTheorique: 7,
        disponibiliteRatio: 1,
        capaciteDisponible: 7,
        absenceHeures: 0,
        source: 'calcul',
        revision: 1
      }]
    });

    var orchestrator = createMemberPlanningOrchestrator(mockGrist);
    var result = await orchestrator.previewMember(1, { todayIso: '2026-08-25' });

    expect(result.success).toBe(true);
    expect(result.canCommit).toBe(true);
    expect(result.diagnostics.some(function(diagnostic) {
      return diagnostic.code === 'OVERCONSUMPTION';
    })).toBe(true);
  });

  it('tolère les colonnes techniques optionnelles absentes pendant une migration', async function() {
    var monday = new Date(Date.UTC(2026, 6, 20)).getTime() / 1000;
    var capacities = { id: [1, 2, 3, 4, 5], membre: [1, 1, 1, 1, 1], date: [], capaciteTheorique: [7, 7, 7, 7, 7], capaciteDisponible: [7, 7, 7, 7, 7] };
    for (var i = 0; i < 5; i++) capacities.date.push(monday + i * 86400);

    var tables = {
      Team: { id: [1], nom: ['Alice'] },
      TaskAssignments: { id: [1], tache: [10], membre: [1], heuresAllouees: [7], dateDebut: [monday], dateFin: [monday + 4 * 86400] },
      Tasks: { id: [10], titre: ['Tâche A'] },
      TimeEntries: { id: [] },
      Feuilles: { id: [] },
      Disponibilites: { id: [] },
      MemberDailyCapacities: capacities,
      TaskFlowSettings: { id: [1] },
      TaskFlow_Meta: { id: [] },
      _grist_Tables: { id: [] },
      _grist_Tables_column: { id: [] }
    };
    var mockGrist = {
      docApi: {
        fetchTable: function(name) { return Promise.resolve(tables[name] || { id: [] }); },
        applyUserActions: function() { return Promise.resolve({ retValues: [] }); }
      }
    };

    var result = await createMemberPlanningOrchestrator(mockGrist).previewMember(1, { todayIso: '2026-07-20' });

    expect(result.success).toBe(true);
    expect(result.code).not.toBe('PREVIEW_ERROR');
  });
});
