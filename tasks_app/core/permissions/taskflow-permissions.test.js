'use strict';

const permissions = require('./taskflow-permissions.js');
const weeklySheet = require('../cra/workflow/cra-weekly-sheet.js');

function fixture(actorMemberId = 1, overrides = {}) {
  const team = overrides.team || [
    { id: 1, nom: 'Admin', gristUserId: 101, actif: true, estAdmin: true },
    { id: 2, nom: 'Manager', gristUserId: 102, actif: true },
    { id: 3, nom: 'CP direct', gristUserId: 103, actif: true, responsable: 2 },
    { id: 4, nom: 'Executant', gristUserId: 104, actif: true, responsable: 3 },
    { id: 5, nom: 'Autre CP', gristUserId: 105, actif: true },
    { id: 6, nom: 'Autre executant', gristUserId: 106, actif: true, responsable: 5 }
  ];
  const projects = overrides.projects || [
    { id: 10, nom: 'Projet direct', responsable: 3 },
    { id: 20, nom: 'Autre projet', responsable: 5 }
  ];
  const tasks = overrides.tasks || [
    { id: 100, titre: 'Tache directe', projet: 10, assignees: ['L', 4] },
    { id: 101, titre: 'Tache non affectee', projet: 10, assignees: ['L', 6] },
    { id: 200, titre: 'Tache etrangere', projet: 20, assignees: ['L', 6] }
  ];
  const actions = overrides.actions || [
    { id: 1000, titre: 'Action propre', task: 100, assignee: 4 },
    { id: 1001, titre: 'Action autre', task: 100, assignee: 6 },
    { id: 2000, titre: 'Action etrangere', task: 200, assignee: 6 },
    { id: 3000, titre: 'Action libre', task: null, assignee: 4 }
  ];
  const member = team.find(m => m.id === actorMemberId);
  const identity = permissions.resolveActorIdentity({
    team,
    currentGristUserId: member ? member.gristUserId : 999
  });
  return permissions.createSnapshot({
    Team: team,
    Projects: projects,
    Tasks: tasks,
    Actions: actions,
    Entites: [{ id: 1, nom: 'Equipe' }],
    Programmes: [{ id: 1, nom: 'Programme' }],
    KanbanSteps: [{ id: 1, nom: 'A faire' }],
    UserFilters: overrides.userFilters || [],
    Feuilles: overrides.feuilles || [],
    TimeEntries: overrides.timeEntries || [],
    TaskAssignments: overrides.taskAssignments || [
      { id: 1, tache: 100, membre: 4, heuresAllouees: 7, actif: true }
    ],
    Disponibilites: overrides.disponibilites || [],
    IndisponibilitesPrevisionnelles: overrides.indisponibilitesPrevisionnelles || [],
    JoursFeries: overrides.joursFeries || [],
    MemberDailyCapacities: overrides.memberDailyCapacities || [],
    MemberCapacityCoverage: overrides.memberCapacityCoverage || [],
    MemberPlanningState: overrides.memberPlanningState || [],
    TaskFlowSettings: overrides.taskFlowSettings || [{ id: 1, heuresParJour: 7, uniteAffichageDefaut: 'heures' }],
    TaskFlow_Meta: overrides.taskFlowMeta || [{ id: 1, schemaVersion: 8 }],
    Competences: overrides.competences || [{ id: 1, nom: 'JavaScript' }]
  }, identity);
}

function authorize(snapshot, action) {
  return permissions.authorizeMutationBatch(snapshot, [action]);
}

describe('TaskFlow permissions - identité', () => {
  test('associe un gristUserId unique et expose estAdmin', () => {
    const snapshot = fixture(1);
    expect(snapshot.actor.identified).toBe(true);
    expect(snapshot.actor.memberId).toBe(1);
    expect(snapshot.actor.isAdmin).toBe(true);
  });

  test('échoue fermé sur un identifiant dupliqué', () => {
    const team = [
      { id: 1, gristUserId: 101, actif: true },
      { id: 2, gristUserId: 101, actif: true }
    ];
    const identity = permissions.resolveActorIdentity({ team, currentGristUserId: 101 });
    expect(identity.identified).toBe(false);
    expect(identity.status).toBe('GRIST_USER_ID_DUPLICATED');
  });

  test('échoue fermé pour un membre inactif', () => {
    const team = [{ id: 1, gristUserId: 101, actif: false, estAdmin: true }];
    const identity = permissions.resolveActorIdentity({ team, currentGristUserId: 101 });
    expect(identity.identified).toBe(false);
    expect(identity.status).toBe('MEMBER_INACTIVE');
    expect(identity.isAdmin).toBe(false);
  });
});

describe('TaskFlow permissions - création des feuilles CRA', () => {
  const draftFieldsFor = (memberId, metadata = {}) => weeklySheet.buildDraftSheetCreationPayload({
    membre: memberId,
    semaine: 1753048800,
    statut: 'brouillon',
    revisionValidation: 0
  }, metadata);

  test('un contributeur non-admin peut créer sa feuille avec createdAt', () => {
    const snapshot = fixture(4);
    const fields = draftFieldsFor(4, { createdAt: 1753048800 });

    expect(permissions.canCreateSheet(snapshot, fields)).toMatchObject({
      allowed: true,
      code: 'CRA_SHEET_OWNER_CREATE'
    });
    expect(authorize(snapshot, ['AddRecord', 'Feuilles', null, fields])).toMatchObject({
      allowed: true,
      code: 'BATCH_ALLOWED'
    });
  });

  test('la création d’un contributeur reste bloquée hors de son périmètre ou du contrat', () => {
    const snapshot = fixture(4);

    expect(permissions.canCreateSheet(snapshot, draftFieldsFor(3, { createdAt: 1753048800 }))).toMatchObject({
      allowed: false,
      code: 'CRA_SHEET_CREATE_FORBIDDEN'
    });
    expect(permissions.canCreateSheet(snapshot, {
      ...draftFieldsFor(4, { createdAt: 1753048800 }),
      soumisPar: 4
    })).toMatchObject({
      allowed: false,
      code: 'CRA_SHEET_CREATE_FIELDS_FORBIDDEN'
    });
    expect(permissions.canCreateSheet(snapshot, {
      ...draftFieldsFor(4),
      createdAt: '1753048800'
    })).toMatchObject({
      allowed: false,
      code: 'CRA_SHEET_CREATE_FIELDS_FORBIDDEN'
    });
  });
});

describe('TaskFlow permissions - projets et tâches', () => {
  test('admin peut modifier mais ne supprime pas un projet qui contient des tâches', () => {
    const snapshot = fixture(1);
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 200, { titre: 'X' }]).allowed).toBe(true);
    expect(authorize(snapshot, ['RemoveRecord', 'Projects', 20])).toMatchObject({
      allowed: false,
      code: 'PROJECT_DELETE_HAS_TASKS'
    });
    expect(authorize(snapshot, ['UpdateRecord', 'Team', 6, { nom: 'X' }]).allowed).toBe(true);
  });

  test('admin peut supprimer un projet vide', () => {
    const snapshot = fixture(1, {
      projects: [{ id: 30, nom: 'Projet vide', responsable: 5 }],
      tasks: []
    });
    expect(authorize(snapshot, ['RemoveRecord', 'Projects', 30])).toMatchObject({
      allowed: true,
      code: 'BATCH_ALLOWED'
    });
  });

  test('le responsable peut supprimer son projet vide, mais pas un projet étranger', () => {
    const ownerSnapshot = fixture(3, { tasks: [] });
    expect(authorize(ownerSnapshot, ['RemoveRecord', 'Projects', 10])).toMatchObject({
      allowed: true,
      code: 'BATCH_ALLOWED'
    });
    expect(authorize(ownerSnapshot, ['RemoveRecord', 'Projects', 20])).toMatchObject({
      allowed: false,
      code: 'PROJECT_DELETE_FORBIDDEN'
    });
  });

  test('le manager direct ne remplace pas le responsable pour supprimer un projet', () => {
    const managerSnapshot = fixture(2, { tasks: [] });
    expect(authorize(managerSnapshot, ['RemoveRecord', 'Projects', 10])).toMatchObject({
      allowed: false,
      code: 'PROJECT_DELETE_FORBIDDEN'
    });
  });

  test('chef de projet agit uniquement dans son projet', () => {
    const snapshot = fixture(3);
    expect(authorize(snapshot, ['AddRecord', 'Tasks', null, { titre: 'X', projet: 10 }]).allowed).toBe(true);
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 100, { titre: 'X' }]).allowed).toBe(true);
    expect(authorize(snapshot, ['RemoveRecord', 'Tasks', 101]).allowed).toBe(true);
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 200, { titre: 'X' }]).allowed).toBe(false);
  });

  test('un jalon doit être rattaché à une vraie tâche du même projet', () => {
    const snapshot = fixture(3, {
      tasks: [{ id: 100, titre: 'Tâche porteuse', projet: 10, type: 'tache', dateDebut: 1000, dateEcheance: 3000 }]
    });
    expect(authorize(snapshot, ['AddRecord', 'Tasks', null, {
      titre: 'Jalon isolé',
      type: 'jalon',
      projet: 10
    }])).toMatchObject({
      allowed: false,
      code: 'MILESTONE_PARENT_REQUIRED'
    });
    expect(authorize(snapshot, ['AddRecord', 'Tasks', null, {
      titre: 'Jalon valide',
      type: 'jalon',
      projet: 10,
      parentTask: 100,
      dateDebut: 2000,
      dateEcheance: 2000
    }]).allowed).toBe(true);
  });

  test('un jalon reste dans les dates de sa tâche porteuse, même pour un admin', () => {
    const tasks = [
      { id: 100, titre: 'Tâche porteuse', projet: 10, type: 'tache', dateDebut: 1000, dateEcheance: 3000 },
      { id: 110, titre: 'Jalon', projet: 10, type: 'jalon', parentTask: 100, dateDebut: 2000, dateEcheance: 2000 }
    ];
    const snapshot = fixture(1, { tasks });
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 110, {
      dateDebut: 4000,
      dateEcheance: 4000
    }])).toMatchObject({
      allowed: false,
      code: 'MILESTONE_OUTSIDE_PARENT_RANGE'
    });
  });

  test('un jalon ne peut pas être rattaché à une tâche d’un autre projet', () => {
    const tasks = [
      { id: 100, titre: 'Tâche projet 10', projet: 10, type: 'tache', dateDebut: 1000, dateEcheance: 3000 },
      { id: 200, titre: 'Tâche projet 20', projet: 20, type: 'tache', dateDebut: 1000, dateEcheance: 3000 }
    ];
    const snapshot = fixture(1, { tasks });
    expect(authorize(snapshot, ['AddRecord', 'Tasks', null, {
      titre: 'Jalon mal rattaché',
      type: 'jalon',
      projet: 10,
      parentTask: 200,
      dateDebut: 2000,
      dateEcheance: 2000
    }])).toMatchObject({
      allowed: false,
      code: 'TASK_PARENT_PROJECT_MISMATCH'
    });
  });

  test('une modification non temporelle reste possible sur un ancien jalon hors plage', () => {
    const tasks = [
      { id: 100, titre: 'Tâche porteuse', projet: 10, type: 'tache', dateDebut: 1000, dateEcheance: 3000 },
      { id: 110, titre: 'Jalon legacy', projet: 10, type: 'jalon', parentTask: 100, dateDebut: 4000, dateEcheance: 4000 }
    ];
    const snapshot = fixture(1, { tasks });
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 110, { titre: 'Titre corrigé' }]).allowed).toBe(true);
  });

  test('une tâche ne peut pas être placée sous un jalon, même par un admin', () => {
    const tasks = [
      { id: 100, titre: 'Tâche', projet: 10, type: 'tache' },
      { id: 110, titre: 'Jalon', projet: 10, type: 'jalon', parentTask: 100 }
    ];
    const snapshot = fixture(1, { tasks });
    expect(authorize(snapshot, ['AddRecord', 'Tasks', null, {
      titre: 'Enfant invalide',
      type: 'tache',
      projet: 10,
      parentTask: 110
    }])).toMatchObject({
      allowed: false,
      code: 'MILESTONE_CANNOT_BE_PARENT'
    });
  });

  test('une tâche qui contient déjà des enfants ne peut pas devenir un jalon', () => {
    const tasks = [
      { id: 100, titre: 'Parent', projet: 10, type: 'tache' },
      { id: 110, titre: 'Enfant', projet: 10, type: 'tache', parentTask: 100 }
    ];
    const snapshot = fixture(1, { tasks });
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 100, {
      type: 'jalon',
      parentTask: 110
    }])).toMatchObject({
      allowed: false,
      code: 'MILESTONE_CHILDREN_FORBIDDEN'
    });
  });

  test('un jalon ne peut pas dépendre d’un autre jalon', () => {
    const tasks = [
      { id: 100, titre: 'Tâche', projet: 10, type: 'tache' },
      { id: 110, titre: 'Jalon amont', projet: 10, type: 'jalon', parentTask: 100 }
    ];
    const snapshot = fixture(1, { tasks });
    expect(authorize(snapshot, ['AddRecord', 'Tasks', null, {
      titre: 'Jalon aval',
      type: 'jalon',
      projet: 10,
      parentTask: 100,
      dependDe: ['L', 110]
    }])).toMatchObject({
      allowed: false,
      code: 'MILESTONE_DEPENDENCY_INVALID'
    });
  });

  test('chef d’équipe agit sur les projets de ses chefs de projet directs', () => {
    const snapshot = fixture(2);
    expect(authorize(snapshot, ['UpdateRecord', 'Projects', 10, { nom: 'X' }]).allowed).toBe(true);
    expect(authorize(snapshot, ['AddRecord', 'Tasks', null, { titre: 'X', projet: 10 }]).allowed).toBe(true);
    expect(authorize(snapshot, ['RemoveRecord', 'Tasks', 100]).allowed).toBe(true);
    expect(authorize(snapshot, ['UpdateRecord', 'Projects', 20, { nom: 'X' }]).allowed).toBe(false);
  });

  test('un déplacement de tâche exige les droits sur les projets source et cible', () => {
    const snapshot = fixture(3);
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 100, { projet: 20 }])).toMatchObject({
      allowed: false,
      code: 'TASK_TARGET_PROJECT_FORBIDDEN'
    });
  });

  test('la relation de management ne remonte pas au-delà du responsable direct', () => {
    const snapshot = fixture(2);
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 100, { titre: 'X' }]).allowed).toBe(true);
    expect(authorize(snapshot, ['UpdateRecord', 'Actions', 1000, { titre: 'X' }]).allowed).toBe(true);
    const topManagerTeam = snapshot.tables.Team.map(member => Object.assign({}, member));
    topManagerTeam.push({ id: 7, gristUserId: 107, actif: true });
    topManagerTeam.find(member => member.id === 2).responsable = 7;
    const topSnapshot = fixture(7, { team: topManagerTeam });
    expect(authorize(topSnapshot, ['UpdateRecord', 'Tasks', 100, { titre: 'X' }]).allowed).toBe(false);
  });

  test('exécutant affecté peut modifier un champ ordinaire mais jamais les dates ni supprimer une tâche', () => {
    const snapshot = fixture(4);
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 100, { progression: 50 }]).allowed).toBe(true);
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 100, { dateDebut: 123 }]).code).toBe('TASK_SCOPE_FIELDS_ADMIN_OR_MANAGER_REQUIRED');
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 100, { dateEcheance: 456 }]).allowed).toBe(false);
    const deleteDecision = authorize(snapshot, ['RemoveRecord', 'Tasks', 100]);
    expect(deleteDecision.allowed).toBe(false);
    expect(deleteDecision.code).toBe('TASK_DELETE_FORBIDDEN');
    expect(deleteDecision.message).toContain('hors de votre périmètre');
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 101, { titre: 'X' }]).allowed).toBe(false);
  });

  test('exécutant affecté ne peut pas déplacer ni réaffecter une tâche', () => {
    const snapshot = fixture(4);
    expect(permissions.canUpdateTask(snapshot, snapshot.tables.Tasks[0], { statut: 'en_cours' }).allowed).toBe(true);
    expect(permissions.canUpdateTask(snapshot, snapshot.tables.Tasks[0], { projet: 99 }).code).toBe('TASK_SCOPE_FIELDS_ADMIN_OR_MANAGER_REQUIRED');
    expect(permissions.canUpdateTask(snapshot, snapshot.tables.Tasks[0], { assignees: ['L', 4, 5] }).allowed).toBe(false);
  });

  test('seul un administrateur peut transférer la responsabilité d’un projet', () => {
    const owner = fixture(3);
    const admin = fixture(1);
    expect(permissions.canUpdateProject(owner, owner.tables.Projects[0], { responsable: 4 }).code).toBe('PROJECT_RESPONSIBLE_CHANGE_ADMIN_REQUIRED');
    expect(permissions.canUpdateProject(admin, admin.tables.Projects[0], { responsable: 4 }).allowed).toBe(true);
  });

  test('équipe, organisation, programme et étapes Kanban sont admin uniquement', () => {
    const snapshot = fixture(2);
    expect(authorize(snapshot, ['UpdateRecord', 'Team', 3, { nom: 'X' }]).code).toBe('ADMIN_REQUIRED');
    expect(authorize(snapshot, ['UpdateRecord', 'Entites', 1, { nom: 'X' }]).allowed).toBe(false);
    expect(authorize(snapshot, ['UpdateRecord', 'Programmes', 1, { nom: 'X' }]).allowed).toBe(false);
    expect(authorize(snapshot, ['UpdateRecord', 'KanbanSteps', 1, { nom: 'X' }]).allowed).toBe(false);
  });
});


describe('TaskFlow permissions - séparation opérationnel / planification', () => {
  test('Tasks.assignees suffit au droit opérationnel sans TaskAssignment', () => {
    const snapshot = fixture(4, { taskAssignments: [] });
    const task = snapshot.tables.Tasks.find(row => row.id === 100);

    expect(permissions.isOperationalTaskAssignee(snapshot, task)).toBe(true);
    expect(permissions.hasActivePlanningAssignment(snapshot, 4, 100)).toBe(false);
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 100, { progression: 30 }])).toMatchObject({
      allowed: true,
      code: 'BATCH_ALLOWED'
    });
    expect(authorize(snapshot, ['AddRecord', 'Actions', null, {
      titre: 'Action opérationnelle',
      task: 100,
      assignee: 4
    }]).allowed).toBe(true);
  });

  test('TaskAssignments autorise le CRA mais ne donne aucun droit opérationnel implicite', () => {
    const snapshot = fixture(4, {
      tasks: [{ id: 100, titre: 'Planifiée seulement', projet: 10, assignees: ['L'] }],
      taskAssignments: [{ id: 1, tache: 100, membre: 4, heuresAllouees: 7, actif: true }],
      feuilles: [{ id: 50, membre: 4, statut: 'brouillon' }]
    });
    const task = snapshot.tables.Tasks[0];

    expect(permissions.isOperationalTaskAssignee(snapshot, task)).toBe(false);
    expect(permissions.hasActivePlanningAssignment(snapshot, 4, 100)).toBe(true);
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 100, { progression: 30 }])).toMatchObject({
      allowed: false,
      code: 'TASK_OUTSIDE_SCOPE'
    });
    expect(authorize(snapshot, ['AddRecord', 'Actions', null, {
      titre: 'Action refusée',
      task: 100,
      assignee: 4
    }]).allowed).toBe(false);
    expect(authorize(snapshot, ['AddRecord', 'TimeEntries', null, {
      membre: 4,
      tache: 100,
      date: 1,
      heures: 7,
      affectation: 1,
      feuille: 50
    }])).toMatchObject({
      allowed: true,
      code: 'BATCH_ALLOWED'
    });
  });

  test('une affectation de planification inactive ne vaut pas autorisation CRA', () => {
    const snapshot = fixture(4, {
      taskAssignments: [{ id: 1, tache: 100, membre: 4, heuresAllouees: 7, actif: false }],
      feuilles: [{ id: 50, membre: 4, statut: 'brouillon' }]
    });

    expect(permissions.isOperationalTaskAssignee(snapshot, snapshot.tables.Tasks[0])).toBe(true);
    expect(permissions.hasActivePlanningAssignment(snapshot, 4, 100)).toBe(false);
    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 100, { progression: 30 }]).allowed).toBe(true);
    expect(authorize(snapshot, ['AddRecord', 'TimeEntries', null, {
      membre: 4,
      tache: 100,
      date: 1,
      heures: 7,
      affectation: 1,
      feuille: 50
    }])).toMatchObject({
      allowed: false,
      code: 'CRA_TIME_ENTRY_ASSIGNMENT_REQUIRED'
    });
  });

  test('les index du snapshot sont invalidés après chaque mutation du lot', () => {
    const result = permissions.authorizeMutationBatch(fixture(3), [
      ['UpdateRecord', 'Tasks', 100, { assignees: ['L', 6] }],
      ['UpdateRecord', 'TaskAssignments', 1, { actif: false }]
    ]);

    expect(result.allowed).toBe(true);
    const nextTask = result.nextSnapshot.tables.Tasks.find(row => row.id === 100);
    expect(permissions.isOperationalTaskAssignee(result.nextSnapshot, nextTask, 4)).toBe(false);
    expect(permissions.isOperationalTaskAssignee(result.nextSnapshot, nextTask, 6)).toBe(true);
    expect(permissions.hasActivePlanningAssignment(result.nextSnapshot, 4, 100)).toBe(false);
  });

  test('les droits de périmètre projet restent prioritaires sans aucune affectation', () => {
    const snapshot = fixture(3, {
      tasks: [{ id: 100, titre: 'Sans affectation', projet: 10, assignees: ['L'] }],
      taskAssignments: []
    });

    expect(authorize(snapshot, ['UpdateRecord', 'Tasks', 100, { dateDebut: 1 }]).allowed).toBe(true);
    expect(authorize(snapshot, ['AddRecord', 'TaskAssignments', null, {
      tache: 100,
      membre: 4,
      heuresAllouees: 7,
      actif: true
    }]).allowed).toBe(true);
  });

  test('les index restent cohérents au volume cible de 51 projets, 306 tâches et 50 membres', () => {
    const team = [];
    for (let memberId = 1; memberId <= 50; memberId += 1) {
      team.push({ id: memberId, gristUserId: 100 + memberId, actif: true, estAdmin: false });
    }
    const projects = Array.from({ length: 51 }, (_, index) => ({
      id: index + 1,
      nom: `Projet ${index + 1}`,
      responsable: 50
    }));
    const tasks = [];
    const taskAssignments = [];
    projects.forEach(project => {
      for (let taskOffset = 0; taskOffset < 6; taskOffset += 1) {
        const index = tasks.length;
        const taskId = 1000 + index;
        tasks.push({ id: taskId, projet: project.id, assignees: ['L', 2 + (index % 49)] });
        taskAssignments.push({ id: 2000 + index, tache: taskId, membre: 2 + ((index + 1) % 49), actif: true });
      }
    });

    const snapshot = fixture(4, { team, projects, tasks, taskAssignments });
    const expected = tasks.filter(task => task.assignees[1] === 4).map(task => task.id);
    expect(permissions.listActionTaskCandidates(snapshot).map(task => task.id)).toEqual(expected);
    const planningOnly = taskAssignments.find(assignment => assignment.membre === 4);
    const planningTask = tasks.find(task => task.id === planningOnly.tache);
    expect(permissions.hasActivePlanningAssignment(snapshot, 4, planningTask.id)).toBe(true);
    expect(permissions.isOperationalTaskAssignee(snapshot, planningTask)).toBe(false);
  });
});

describe('TaskFlow permissions - actions', () => {
  test('préfiltre les tâches liables avec la même portée que la création d’action', () => {
    expect(permissions.listActionTaskCandidates(fixture(1)).map(task => task.id)).toEqual([100, 101, 200]);
    expect(permissions.listActionTaskCandidates(fixture(3)).map(task => task.id)).toEqual([100, 101]);
    expect(permissions.listActionTaskCandidates(fixture(2)).map(task => task.id)).toEqual([100, 101]);
    expect(permissions.listActionTaskCandidates(fixture(4)).map(task => task.id)).toEqual([100]);
    expect(permissions.listActionTaskCandidates(fixture(6)).map(task => task.id)).toEqual([101, 200]);
  });

  test('exécutant affecté crée uniquement une action assignée à lui-même', () => {
    const snapshot = fixture(4);
    expect(authorize(snapshot, ['AddRecord', 'Actions', null, { titre: 'X', task: 100, assignee: 4 }]).allowed).toBe(true);
    expect(authorize(snapshot, ['AddRecord', 'Actions', null, { titre: 'X', task: 100, assignee: 6 }]).code).toBe('ACTION_CREATE_FORBIDDEN');
    expect(authorize(snapshot, ['AddRecord', 'Actions', null, { titre: 'X', task: 200, assignee: 4 }]).allowed).toBe(false);
  });

  test('propriétaire modifie et supprime son action, même sans tâche', () => {
    const snapshot = fixture(4);
    expect(authorize(snapshot, ['UpdateRecord', 'Actions', 1000, { titre: 'X' }]).allowed).toBe(true);
    expect(authorize(snapshot, ['RemoveRecord', 'Actions', 1000]).allowed).toBe(true);
    expect(authorize(snapshot, ['UpdateRecord', 'Actions', 3000, { titre: 'X' }]).allowed).toBe(true);
  });

  test('propriétaire ne peut ni réassigner ni rattacher à une tâche étrangère', () => {
    const snapshot = fixture(4);
    expect(authorize(snapshot, ['UpdateRecord', 'Actions', 1000, { assignee: 6 }]).code).toBe('ACTION_REASSIGN_FORBIDDEN');
    expect(authorize(snapshot, ['UpdateRecord', 'Actions', 1000, { task: 200 }]).code).toBe('ACTION_TASK_CHANGE_FORBIDDEN');
  });

  test('chef de projet et chef d’équipe agissent sur les actions de leur périmètre', () => {
    expect(authorize(fixture(3), ['UpdateRecord', 'Actions', 1001, { assignee: 4 }]).allowed).toBe(true);
    expect(authorize(fixture(2), ['RemoveRecord', 'Actions', 1001]).allowed).toBe(true);
    expect(authorize(fixture(2), ['UpdateRecord', 'Actions', 2000, { titre: 'X' }]).allowed).toBe(false);
  });

  test('un chef de projet ne rattache pas une action à une tâche hors périmètre', () => {
    const snapshot = fixture(3);
    expect(authorize(snapshot, ['UpdateRecord', 'Actions', 1000, { task: 200 }])).toMatchObject({
      allowed: false,
      code: 'ACTION_TARGET_TASK_FORBIDDEN'
    });
  });
});

describe('TaskFlow permissions - tables de planification et techniques', () => {
  test('les affectations vérifient les projets source et cible', () => {
    const snapshot = fixture(3);
    expect(authorize(snapshot, ['UpdateRecord', 'TaskAssignments', 1, { heuresAllouees: 14 }]).allowed).toBe(true);
    expect(authorize(snapshot, ['UpdateRecord', 'TaskAssignments', 1, { tache: 200 }])).toMatchObject({
      allowed: false,
      code: 'TASK_ASSIGNMENT_TARGET_FORBIDDEN'
    });
    expect(authorize(fixture(4), ['UpdateRecord', 'TaskAssignments', 1, { heuresAllouees: 14 }])).toMatchObject({
      allowed: false,
      code: 'TASK_ASSIGNMENT_SOURCE_FORBIDDEN'
    });
  });

  test('les disponibilités restent limitées à soi ou à un collaborateur direct', () => {
    expect(authorize(fixture(4), ['AddRecord', 'Disponibilites', null, { membre: 4, dispo: 0 }]).allowed).toBe(true);
    expect(authorize(fixture(3), ['AddRecord', 'Disponibilites', null, { membre: 4, dispo: 0 }]).allowed).toBe(true);
    expect(authorize(fixture(5), ['AddRecord', 'Disponibilites', null, { membre: 4, dispo: 0 }])).toMatchObject({
      allowed: false,
      code: 'AVAILABILITY_TARGET_FORBIDDEN'
    });
  });

  test('les indisponibilités prévisionnelles sont réservées aux administrateurs', () => {
    const fields = { membre: 4, dateDebut: 1, dateFin: 2, type: 'conge_previsionnel', actif: true };
    expect(authorize(fixture(1), ['AddRecord', 'IndisponibilitesPrevisionnelles', null, fields]).allowed).toBe(true);
    expect(authorize(fixture(3), ['AddRecord', 'IndisponibilitesPrevisionnelles', null, fields])).toMatchObject({
      allowed: false,
      code: 'PLANNED_UNAVAILABILITY_ADMIN_REQUIRED'
    });
  });

  test('le calendrier collectif des jours fériés est réservé aux administrateurs', () => {
    const fields = { date: 1780272000, libelle: 'Fête nationale', actif: true };
    expect(authorize(fixture(1), ['AddRecord', 'JoursFeries', null, fields]).allowed).toBe(true);
    expect(authorize(fixture(3), ['AddRecord', 'JoursFeries', null, fields])).toMatchObject({
      allowed: false,
      code: 'ADMIN_REQUIRED'
    });
  });

  test('l’état de planification est limité au membre ou à son responsable direct', () => {
    const fields = {
      membre: 4, inputFingerprint: 'v1', plannedAt: 1, plannedFrom: 1, plannedTo: 2,
      status: 'idle', lockToken: null, lockExpiresAt: null, lastError: null, revision: 1
    };
    expect(authorize(fixture(4), ['AddRecord', 'MemberPlanningState', null, fields]).allowed).toBe(true);
    expect(authorize(fixture(3), ['AddRecord', 'MemberPlanningState', null, fields]).allowed).toBe(true);
    expect(authorize(fixture(5), ['AddRecord', 'MemberPlanningState', null, fields])).toMatchObject({
      allowed: false,
      code: 'PLANNING_STATE_MEMBER_SCOPE_FORBIDDEN'
    });
  });

  test('le responsable projet peut recalculer la capacité d’un membre affecté', () => {
    const snapshot = fixture(3, {
      taskAssignments: [{ id: 2, tache: 100, membre: 6, heuresAllouees: 7, actif: true }]
    });
    expect(authorize(snapshot, ['AddRecord', 'MemberDailyCapacities', null, { membre: 6, date: 1 }]).allowed).toBe(true);
    expect(authorize(fixture(5), ['AddRecord', 'MemberDailyCapacities', null, { membre: 4, date: 1 }])).toMatchObject({
      allowed: false,
      code: 'CAPACITY_TARGET_FORBIDDEN'
    });
  });

  test('le responsable projet peut matérialiser la couverture technique du membre affecté', () => {
    const snapshot = fixture(3, {
      taskAssignments: [{ id: 2, tache: 100, membre: 6, heuresAllouees: 7, actif: true }]
    });
    const fields = { membre: 6, dateDebut: 1780272000, dateFin: 1780358400 };

    expect(authorize(snapshot, ['AddRecord', 'MemberCapacityCoverage', null, fields]).allowed).toBe(true);
    expect(authorize(fixture(5), ['AddRecord', 'MemberCapacityCoverage', null, { membre: 4, dateDebut: 1, dateFin: 2 }])).toMatchObject({
      allowed: false,
      code: 'CAPACITY_TARGET_FORBIDDEN'
    });
  });

  test('les métadonnées et compétences sont réservées aux administrateurs', () => {
    expect(authorize(fixture(3), ['UpdateRecord', 'TaskFlow_Meta', 1, { schemaVersion: 9 }])).toMatchObject({
      allowed: false,
      code: 'ADMIN_REQUIRED'
    });
    expect(authorize(fixture(1), ['UpdateRecord', 'Competences', 1, { nom: 'Sécurité' }]).allowed).toBe(true);
  });

  test('la configuration documentaire du temps est réservée aux administrateurs', () => {
    expect(authorize(fixture(3), ['UpdateRecord', 'TaskFlowSettings', 1, { heuresParJour: 8 }])).toMatchObject({
      allowed: false,
      code: 'ADMIN_REQUIRED'
    });
    expect(authorize(fixture(1), ['UpdateRecord', 'TaskFlowSettings', 1, {
      heuresParJour: 8,
      uniteAffichageDefaut: 'jours'
    }])).toMatchObject({
      allowed: true,
      code: 'BATCH_ALLOWED'
    });
  });

  test('refuse les tables et types inconnus, et réserve le schéma aux administrateurs', () => {
    expect(authorize(fixture(1), ['UpdateRecord', 'TableInconnue', 1, { valeur: true }])).toMatchObject({
      allowed: false,
      code: 'TABLE_MUTATION_NOT_ALLOWED'
    });
    expect(authorize(fixture(1), ['CommandeInconnue', 'Tasks', 1, {}])).toMatchObject({
      allowed: false,
      code: 'MUTATION_TYPE_NOT_ALLOWED'
    });
    expect(authorize(fixture(3), ['ModifyColumn', 'Tasks', 'titre', { label: 'Nom' }])).toMatchObject({
      allowed: false,
      code: 'SCHEMA_ADMIN_REQUIRED'
    });
    expect(authorize(fixture(1), ['ModifyColumn', 'Tasks', 'titre', { label: 'Nom' }])).toMatchObject({
      allowed: true,
      code: 'BATCH_ALLOWED'
    });
    expect(authorize(fixture(3), ['UpdateRecord', '_grist_Tables_column', 1, { visibleCol: 2 }])).toMatchObject({
      allowed: false,
      code: 'SCHEMA_ADMIN_REQUIRED'
    });
    expect(authorize(fixture(1), ['UpdateRecord', '_grist_Tables_column', 1, { visibleCol: 2 }])).toMatchObject({
      allowed: true,
      code: 'BATCH_ALLOWED'
    });
  });
});

describe('TaskFlow permissions - filtres personnels', () => {
  test('tout utilisateur associé peut créer uniquement sa propre ligne', () => {
    const snapshot = fixture(4);
    expect(authorize(snapshot, ['AddRecord', 'UserFilters', null, { gristUserId: 104, filters: '{}' }]).allowed).toBe(true);
    expect(authorize(snapshot, ['AddRecord', 'UserFilters', null, { gristUserId: 106, filters: '{}' }]).code).toBe('USER_FILTER_OWNER_REQUIRED');
  });

  test('un utilisateur ne peut modifier que sa ligne et admin peut tout gérer', () => {
    const rows = [
      { id: 1, gristUserId: 104, filters: '{}' },
      { id: 2, gristUserId: 106, filters: '{}' }
    ];
    expect(authorize(fixture(4, { userFilters: rows }), ['UpdateRecord', 'UserFilters', 1, { filters: '{"task":["1"]}' }]).allowed).toBe(true);
    expect(authorize(fixture(4, { userFilters: rows }), ['UpdateRecord', 'UserFilters', 2, { filters: '{}' }]).allowed).toBe(false);
    expect(authorize(fixture(1, { userFilters: rows }), ['RemoveRecord', 'UserFilters', 2]).allowed).toBe(true);
  });
});

describe('TaskFlow permissions - lots atomiques', () => {
  test('refuse tout le lot dès qu’une tâche est hors périmètre', () => {
    const result = permissions.authorizeMutationBatch(fixture(4), [
      ['UpdateRecord', 'Tasks', 100, { progression: 25 }],
      ['UpdateRecord', 'Tasks', 200, { progression: 25 }]
    ]);
    expect(result.allowed).toBe(false);
    expect(result.code).toBe('TASK_OUTSIDE_SCOPE');
    expect(result.deniedIndex).toBe(1);
    expect(result.resourceLabel).toBe('Tache etrangere');
  });

  test('autorise un lot complet dans le même périmètre', () => {
    const result = permissions.authorizeMutationBatch(fixture(3), [
      ['UpdateRecord', 'Tasks', 100, { dateDebut: 1 }],
      ['UpdateRecord', 'Tasks', 101, { dateDebut: 1 }]
    ]);
    expect(result.allowed).toBe(true);
  });

  test('échoue fermé lorsque l’acteur n’est pas identifié', () => {
    const snapshot = permissions.createSnapshot({ Tasks: [{ id: 1, titre: 'X' }] }, {
      identified: false,
      status: 'TEAM_ASSOCIATION_REQUIRED'
    });
    const result = authorize(snapshot, ['UpdateRecord', 'Tasks', 1, { titre: 'Y' }]);
    expect(result.allowed).toBe(false);
    expect(result.code).toBe('TEAM_ASSOCIATION_REQUIRED');
  });
});

describe('TaskFlow permissions - snapshots ciblés', () => {
  test('conserve les mêmes décisions que le snapshot complet', () => {
    const scenarios = [
      { actor: 3, action: ['AddRecord', 'Projects', null, { nom: 'Nouveau', responsable: 4 }] },
      { actor: 3, action: ['UpdateRecord', 'Projects', 10, { nom: 'Renommé' }] },
      { actor: 3, action: ['RemoveRecord', 'Projects', 10] },
      { actor: 3, action: ['AddRecord', 'Tasks', null, { titre: 'Nouvelle', projet: 10 }] },
      { actor: 3, action: ['UpdateRecord', 'Tasks', 100, { titre: 'Renommée' }] },
      { actor: 3, action: ['RemoveRecord', 'Tasks', 100] },
      { actor: 3, action: ['AddRecord', 'Actions', null, { titre: 'Action', task: 100, assignee: 4 }] },
      { actor: 3, action: ['UpdateRecord', 'Actions', 1000, { titre: 'Action renommée' }] },
      { actor: 3, action: ['RemoveRecord', 'Actions', 1000] },
      {
        actor: 3,
        action: ['AddRecord', 'Feuilles', null, {
          membre: 3, semaine: 1, statut: 'brouillon', revisionValidation: 0
        }]
      },
      {
        actor: 3,
        action: ['AddRecord', 'TimeEntries', null, {
          affectation: 1, tache: 100, membre: 4, date: 1,
          heuresPrevues: 1, heures: null, capaciteTheorique: 7,
          capaciteDisponible: 7, capaciteJour: null, revisionPlan: 1,
          description: null, imputation: null
        }]
      },
      { actor: 3, action: ['AddRecord', 'UserFilters', null, { gristUserId: 103, filters: '{}' }] },
      {
        actor: 3,
        action: ['AddRecord', 'TaskAssignments', null, {
          tache: 100, membre: 4, heuresAllouees: 7, actif: true
        }]
      },
      { actor: 3, action: ['AddRecord', 'Disponibilites', null, { membre: 4, dispo: 0 }] },
      { actor: 3, action: ['AddRecord', 'MemberDailyCapacities', null, { membre: 4, date: 1 }] },
      { actor: 1, action: ['UpdateRecord', 'Entites', 1, { nom: 'Équipe renommée' }] }
    ];

    scenarios.forEach(({ actor, action }) => {
      const full = fixture(actor);
      const requested = permissions.permissionTablesForActions([action]);
      const scopedData = {};
      requested.forEach(table => {
        scopedData[table] = full.tables[table];
      });
      const scoped = permissions.createSnapshot(scopedData, full.actor);
      const fullDecision = permissions.authorizeMutationBatch(full, [action]);
      const scopedDecision = permissions.authorizeMutationBatch(scoped, [action]);

      expect({
        action: action.slice(0, 2),
        allowed: scopedDecision.allowed,
        code: scopedDecision.code
      }).toEqual({
        action: action.slice(0, 2),
        allowed: fullDecision.allowed,
        code: fullDecision.code
      });
    });
  });
});
