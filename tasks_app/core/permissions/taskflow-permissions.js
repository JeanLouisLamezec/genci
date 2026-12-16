/* ============================================================================
 * taskflow-permissions.js — Autorisations fonctionnelles communes TaskFlow
 * ----------------------------------------------------------------------------
 * Ce module ne pose aucune ACL Grist. Il applique la matrice fonctionnelle des
 * widgets a partir des relations Team / Projects / Tasks / Actions.
 *
 * Le coeur metier est pur et testable. createGristPermissionRuntime est le fin
 * adaptateur charge de lire l'identite Grist et les tables necessaires.
 * ========================================================================== */

(function (global) {
    'use strict';

    var identityDomain = global && global.TaskFlowIdentity;
    var identityRuntimeModule = global && global.TaskFlowIdentityRuntime;
    // Le bundle CRA est chargé avant ce coeur partagé dans cra.html. En Node,
    // l'import direct garantit la même règle dans les tests.
    var weeklySheetContract = global && global.TaskFlowCra && global.TaskFlowCra.weeklySheet;
    if (typeof module !== 'undefined' && module.exports) {
        identityDomain = require('../identity/taskflow-identity.js');
        identityRuntimeModule = require('../identity/taskflow-identity-runtime.js');
        weeklySheetContract = require('../cra/workflow/cra-weekly-sheet.js');
    }

    var CONTROLLED_TABLES = [
        'Team',
        'Entites',
        'Programmes',
        'Projects',
        'Tasks',
        'Actions',
        'KanbanSteps',
        'Feuilles',
        'TimeEntries',
        'UserFilters',
        'TaskAssignments',
        'Disponibilites',
        'IndisponibilitesPrevisionnelles',
        'JoursFeries',
        'MemberDailyCapacities',
        'MemberCapacityCoverage',
        'MemberPlanningState',
        'TaskFlowSettings',
        'CRAExportSettings',
        'TaskFlow_Meta',
        'TaskFlowIdentityProbe',
        'CRAExportSettings',
        'Competences'
    ];

    // Les tables de capacité peuvent contenir plusieurs centaines de lignes.
    // Elles sont contrôlées, mais chargées à la demande uniquement lorsqu'une
    // mutation les vise afin de ne pas ralentir chaque écriture ordinaire.
    var OPTIONAL_PERMISSION_DATA_TABLES = [
        'Disponibilites',
        'IndisponibilitesPrevisionnelles',
        'JoursFeries',
        'MemberDailyCapacities',
        'MemberCapacityCoverage',
        'MemberPlanningState',
        'TaskFlow_Meta',
        'TaskFlowIdentityProbe',
        'Competences'
    ];
    var PERMISSION_DATA_TABLES = CONTROLLED_TABLES.filter(function (table) {
        return OPTIONAL_PERMISSION_DATA_TABLES.indexOf(table) === -1;
    });
    var SNAPSHOT_TABLES = CONTROLLED_TABLES.slice();

    var RECORD_ACTIONS = [
        'AddRecord',
        'UpdateRecord',
        'RemoveRecord',
        'BulkAddRecord',
        'BulkUpdateRecord',
        'BulkRemoveRecord'
    ];

    var SCHEMA_ACTIONS = [
        'AddTable',
        'RemoveTable',
        'RenameTable',
        'AddColumn',
        'RemoveColumn',
        'RenameColumn',
        'ModifyColumn'
    ];
    var SCHEMA_METADATA_TABLES = ['_grist_Tables', '_grist_Tables_column'];

    function normalizeId(value) {
        if (value === null || value === undefined || value === '') return null;
        var numeric = Number(value);
        return Number.isInteger(numeric) && numeric > 0 ? numeric : null;
    }

    function normalizeRefList(value) {
        if (!Array.isArray(value)) return [];
        var values = value[0] === 'L' ? value.slice(1) : value.slice();
        return values.map(normalizeId).filter(function (id) { return id !== null; });
    }

    function columnarToRows(data) {
        if (!data) return [];
        if (Array.isArray(data)) return data.slice();
        var keys = Object.keys(data);
        if (!keys.length) return [];
        var count = Array.isArray(data[keys[0]]) ? data[keys[0]].length : 0;
        var rows = [];
        for (var i = 0; i < count; i++) {
            var row = {};
            for (var j = 0; j < keys.length; j++) row[keys[j]] = data[keys[j]][i];
            rows.push(row);
        }
        return rows;
    }

    function indexById(rows) {
        var index = new Map();
        (rows || []).forEach(function (row) {
            var id = normalizeId(row && row.id);
            if (id !== null) index.set(id, row);
        });
        return index;
    }

    function addToSetMap(index, key, value) {
        if (key === null || value === null) return;
        var values = index.get(key);
        if (!values) {
            values = new Set();
            index.set(key, values);
        }
        values.add(value);
    }

    function addToArrayMap(index, key, value) {
        if (key === null || !value) return;
        var values = index.get(key);
        if (!values) {
            values = [];
            index.set(key, values);
        }
        values.push(value);
    }

    function isActivePlanningAssignment(assignment) {
        if (!assignment) return false;
        var active = assignment.actif;
        return active === null || active === undefined || active === '' || isTruthy(active);
    }

    function isTruthy(value) {
        return value === true || value === 1 || value === '1' || String(value).toLowerCase() === 'true';
    }

    function duplicateGristUserIds(team) {
        return identityDomain.findDuplicateGristUserIds(team || []);
    }

    function resolveActorIdentity(options) {
        return identityDomain.resolveActorIdentity(options || {});
    }

    function createSnapshot(data, identity) {
        data = data || {};
        return {
            actor: identity || { identified: false, status: 'IDENTITY_NOT_LOADED' },
            tables: {
                Team: (data.Team || data.team || []).slice(),
                Entites: (data.Entites || data.entites || []).slice(),
                Programmes: (data.Programmes || data.programmes || []).slice(),
                Projects: (data.Projects || data.projects || []).slice(),
                Tasks: (data.Tasks || data.tasks || []).slice(),
                Actions: (data.Actions || data.actions || []).slice(),
                KanbanSteps: (data.KanbanSteps || data.kanbanSteps || []).slice(),
                Feuilles: (data.Feuilles || data.feuilles || []).slice(),
                TimeEntries: (data.TimeEntries || data.timeEntries || []).slice(),
                TaskAssignments: (data.TaskAssignments || data.taskAssignments || []).slice(),
                UserFilters: (data.UserFilters || data.userFilters || []).slice(),
                Disponibilites: (data.Disponibilites || data.disponibilites || []).slice(),
                IndisponibilitesPrevisionnelles: (data.IndisponibilitesPrevisionnelles || data.indisponibilitesPrevisionnelles || []).slice(),
                JoursFeries: (data.JoursFeries || data.joursFeries || []).slice(),
                MemberDailyCapacities: (data.MemberDailyCapacities || data.memberDailyCapacities || []).slice(),
                MemberCapacityCoverage: (data.MemberCapacityCoverage || data.memberCapacityCoverage || []).slice(),
                MemberPlanningState: (data.MemberPlanningState || data.memberPlanningState || []).slice(),
                TaskFlowSettings: (data.TaskFlowSettings || data.taskFlowSettings || []).slice(),
                CRAExportSettings: (data.CRAExportSettings || data.craExportSettings || []).slice(),
                TaskFlow_Meta: (data.TaskFlow_Meta || data.taskFlowMeta || []).slice(),
                TaskFlowIdentityProbe: (data.TaskFlowIdentityProbe || data.taskFlowIdentityProbe || []).slice(),
                Competences: (data.Competences || data.competences || []).slice()
            },
            indexes: null
        };
    }

    function ensureIndexes(snapshot) {
        if (!snapshot.indexes) {
            var operationalTaskIdsByMember = new Map();
            (snapshot.tables.Tasks || []).forEach(function (task) {
                var taskId = normalizeId(task && task.id);
                normalizeRefList(task && task.assignees).forEach(function (memberId) {
                    addToSetMap(operationalTaskIdsByMember, memberId, taskId);
                });
            });

            var activePlanningAssignmentsByMember = new Map();
            (snapshot.tables.TaskAssignments || []).forEach(function (assignment) {
                if (!isActivePlanningAssignment(assignment)) return;
                addToArrayMap(
                    activePlanningAssignmentsByMember,
                    normalizeId(assignment && assignment.membre),
                    assignment
                );
            });

            snapshot.indexes = {
                Team: indexById(snapshot.tables.Team),
                Entites: indexById(snapshot.tables.Entites),
                Programmes: indexById(snapshot.tables.Programmes),
                Projects: indexById(snapshot.tables.Projects),
                Tasks: indexById(snapshot.tables.Tasks),
                Actions: indexById(snapshot.tables.Actions),
                KanbanSteps: indexById(snapshot.tables.KanbanSteps),
                Feuilles: indexById(snapshot.tables.Feuilles),
                TimeEntries: indexById(snapshot.tables.TimeEntries),
                TaskAssignments: indexById(snapshot.tables.TaskAssignments),
                UserFilters: indexById(snapshot.tables.UserFilters),
                Disponibilites: indexById(snapshot.tables.Disponibilites),
                IndisponibilitesPrevisionnelles: indexById(snapshot.tables.IndisponibilitesPrevisionnelles),
                JoursFeries: indexById(snapshot.tables.JoursFeries),
                MemberDailyCapacities: indexById(snapshot.tables.MemberDailyCapacities),
                MemberCapacityCoverage: indexById(snapshot.tables.MemberCapacityCoverage),
                MemberPlanningState: indexById(snapshot.tables.MemberPlanningState),
                TaskFlowSettings: indexById(snapshot.tables.TaskFlowSettings),
                TaskFlow_Meta: indexById(snapshot.tables.TaskFlow_Meta),
                TaskFlowIdentityProbe: indexById(snapshot.tables.TaskFlowIdentityProbe),
                Competences: indexById(snapshot.tables.Competences),
                operationalTaskIdsByMember: operationalTaskIdsByMember,
                activePlanningAssignmentsByMember: activePlanningAssignmentsByMember
            };
        }
        return snapshot.indexes;
    }

    function allow(code) {
        return { allowed: true, code: code || 'ALLOWED' };
    }

    function deny(code, message, details) {
        return Object.assign({ allowed: false, code: code, message: message }, details || {});
    }

    function actorId(snapshot) {
        return normalizeId(snapshot && snapshot.actor && snapshot.actor.memberId);
    }

    function requireActor(snapshot) {
        if (!snapshot || !snapshot.actor || !snapshot.actor.identified || actorId(snapshot) === null) {
            var status = snapshot && snapshot.actor && snapshot.actor.status;
            return deny(
                status || 'ACTOR_NOT_IDENTIFIED',
                'Votre compte Grist n\'est pas associe de maniere unique a un membre actif de Team.'
            );
        }
        return null;
    }

    function actorIsAdmin(snapshot) {
        return Boolean(snapshot && snapshot.actor && snapshot.actor.identified && snapshot.actor.isAdmin);
    }

    function isProjectOwner(snapshot, project) {
        return Boolean(project) && normalizeId(project.responsable) === actorId(snapshot);
    }

    function isDirectManagerOfMember(snapshot, memberId) {
        var member = ensureIndexes(snapshot).Team.get(normalizeId(memberId));
        return Boolean(member) && normalizeId(member.responsable) === actorId(snapshot);
    }

    function isDirectManagerOfProjectOwner(snapshot, project) {
        return Boolean(project) && isDirectManagerOfMember(snapshot, project.responsable);
    }

    function canManageProject(snapshot, project) {
        return actorIsAdmin(snapshot) || isProjectOwner(snapshot, project) || isDirectManagerOfProjectOwner(snapshot, project);
    }

    function projectForTask(snapshot, task) {
        if (!task) return null;
        return ensureIndexes(snapshot).Projects.get(normalizeId(task.projet)) || null;
    }

    function taskForAction(snapshot, action) {
        if (!action) return null;
        return ensureIndexes(snapshot).Tasks.get(normalizeId(action.task)) || null;
    }

    function isOperationalTaskAssignee(snapshot, task, memberId) {
        var resolvedMemberId = normalizeId(memberId);
        if (resolvedMemberId === null) resolvedMemberId = actorId(snapshot);
        var taskId = normalizeId(task && task.id);
        if (resolvedMemberId === null || taskId === null) return false;
        var taskIds = ensureIndexes(snapshot).operationalTaskIdsByMember.get(resolvedMemberId);
        return Boolean(taskIds && taskIds.has(taskId));
    }

    // Alias public historique. Les décisions métier internes emploient le nom
    // explicite afin de ne jamais confondre Tasks.assignees (opérationnel) avec
    // TaskAssignments (charge et planification).
    function isTaskAssignee(snapshot, task) {
        return isOperationalTaskAssignee(snapshot, task);
    }

    function hasActivePlanningAssignment(snapshot, memberId, taskId) {
        memberId = normalizeId(memberId);
        taskId = normalizeId(taskId);
        if (memberId === null) return false;
        var assignments = ensureIndexes(snapshot).activePlanningAssignmentsByMember.get(memberId) || [];
        if (taskId === null) return assignments.length > 0;
        return assignments.some(function (assignment) {
            return normalizeId(assignment && assignment.tache) === taskId;
        });
    }

    function isActionOwner(snapshot, action) {
        return Boolean(action) && normalizeId(action.assignee) === actorId(snapshot);
    }

    function canSelectTaskForAction(snapshot, task) {
        if (requireActor(snapshot)) return false;
        if (actorIsAdmin(snapshot)) return true;
        var project = projectForTask(snapshot, task);
        return Boolean((project && canManageProject(snapshot, project)) || isOperationalTaskAssignee(snapshot, task));
    }

    function listActionTaskCandidates(snapshot) {
        if (requireActor(snapshot)) return [];
        var taskRows = snapshot && snapshot.tables && Array.isArray(snapshot.tables.Tasks)
            ? snapshot.tables.Tasks
            : [];
        return taskRows.filter(function (task) {
            return canSelectTaskForAction(snapshot, task);
        });
    }

    function recordLabel(table, record) {
        if (!record) return table;
        return record.titre || record.nom || (table + ' #' + (record.id || '?'));
    }

    function validateTaskStructure(snapshot, task, currentTaskId) {
        task = task || {};
        var taskId = normalizeId(currentTaskId || task.id);
        var parentId = normalizeId(task.parentTask);
        var taskIndex = ensureIndexes(snapshot).Tasks;
        var parent = parentId ? taskIndex.get(parentId) : null;
        var isMilestone = task.type === 'jalon';

        if (isMilestone && !parentId) {
            return deny(
                'MILESTONE_PARENT_REQUIRED',
                'Un jalon doit être rattaché à une tâche du même projet.'
            );
        }
        if (parentId && !parent) {
            return deny(
                'TASK_PARENT_NOT_FOUND',
                'La tâche parente sélectionnée est introuvable.'
            );
        }
        if (parent && parent.type === 'jalon') {
            return deny(
                'MILESTONE_CANNOT_BE_PARENT',
                'Un jalon ne peut pas contenir une tâche ou un autre jalon.'
            );
        }
        if (parent && normalizeId(parent.projet) !== normalizeId(task.projet)) {
            return deny(
                'TASK_PARENT_PROJECT_MISMATCH',
                'La tâche parente doit appartenir au même projet.'
            );
        }
        if (isMilestone && taskId) {
            var hasChildren = (snapshot.tables.Tasks || []).some(function (candidate) {
                return normalizeId(candidate && candidate.parentTask) === taskId;
            });
            if (hasChildren) {
                return deny(
                    'MILESTONE_CHILDREN_FORBIDDEN',
                    'Un jalon ne peut pas contenir de tâche. Détachez ses enfants avant de poursuivre.'
                );
            }
        }
        if (isMilestone) {
            var invalidDependency = normalizeRefList(task.dependDe).some(function (dependencyId) {
                var dependency = taskIndex.get(dependencyId);
                return dependency && dependency.type === 'jalon';
            });
            if (invalidDependency) {
                return deny(
                    'MILESTONE_DEPENDENCY_INVALID',
                    'Un jalon doit dépendre d’une tâche, pas d’un autre jalon.'
                );
            }
        }
        return null;
    }

    function taskDateMillis(value) {
        if (value instanceof Date) return value.getTime();
        if (typeof value === 'number' && Number.isFinite(value)) {
            return Math.abs(value) < 100000000000 ? value * 1000 : value;
        }
        if (typeof value === 'string' && value) {
            var parsed = Date.parse(value);
            return Number.isNaN(parsed) ? null : parsed;
        }
        return null;
    }

    function validateMilestoneTemporalScope(snapshot, task, currentTask) {
        task = task || {};
        if (task.type !== 'jalon') return null;

        // Ne pas bloquer une modification sans rapport avec les dates sur une
        // ancienne ligne incohérente. En création ou dès que le périmètre
        // temporel change, le contrôle redevient strict et précède l'override admin.
        if (currentTask) {
            var unchanged = currentTask.type === task.type &&
                normalizeId(currentTask.parentTask) === normalizeId(task.parentTask) &&
                normalizeId(currentTask.projet) === normalizeId(task.projet) &&
                taskDateMillis(currentTask.dateDebut) === taskDateMillis(task.dateDebut) &&
                taskDateMillis(currentTask.dateEcheance) === taskDateMillis(task.dateEcheance);
            if (unchanged) return null;
        }

        var start = taskDateMillis(task.dateDebut);
        var end = taskDateMillis(task.dateEcheance);
        if (start === null || end === null) {
            return deny('MILESTONE_DATE_REQUIRED', 'Un jalon doit avoir une date comprise dans sa tâche de rattachement.');
        }
        if (start !== end) {
            return deny('MILESTONE_SINGLE_DATE_REQUIRED', 'Un jalon correspond à une date unique.');
        }

        var parent = ensureIndexes(snapshot).Tasks.get(normalizeId(task.parentTask));
        if (!parent) return null; // Le garde structurel fournit le motif précis.
        var parentStart = taskDateMillis(parent.dateDebut);
        var parentEnd = taskDateMillis(parent.dateEcheance);
        if (parentStart === null || parentEnd === null || parentStart > parentEnd) {
            return deny('MILESTONE_PARENT_DATES_INVALID', 'La tâche de rattachement doit avoir une plage de dates valide.');
        }
        if (start < parentStart || end > parentEnd) {
            return deny('MILESTONE_OUTSIDE_PARENT_RANGE', 'Le jalon doit rester compris dans la plage de sa tâche de rattachement.');
        }
        return null;
    }

    function canCreateProject(snapshot, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var responsibleId = normalizeId(proposed && proposed.responsable);
        if (responsibleId === actorId(snapshot)) return allow('PROJECT_SELF_RESPONSIBLE');
        if (isDirectManagerOfMember(snapshot, responsibleId)) return allow('DIRECT_MANAGER');
        return deny('PROJECT_CREATE_FORBIDDEN', 'Vous ne pouvez creer que votre propre projet ou celui d\'un collaborateur direct.');
    }

    function canUpdateProject(snapshot, current, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        if (Object.prototype.hasOwnProperty.call(proposed || {}, 'responsable') &&
            normalizeId(proposed.responsable) !== normalizeId(current && current.responsable)) {
            return deny('PROJECT_RESPONSIBLE_CHANGE_ADMIN_REQUIRED', 'Seul un administrateur peut changer le responsable d\'un projet.');
        }
        if (canManageProject(snapshot, current)) return allow('PROJECT_SCOPE');
        return deny('PROJECT_OUTSIDE_SCOPE', 'Ce projet est hors de votre perimetre.', {
            resourceLabel: recordLabel('Projects', current)
        });
    }

    function canCreateTask(snapshot, proposed) {
        var structureError = validateTaskStructure(snapshot, proposed);
        if (structureError) return structureError;
        var temporalError = validateMilestoneTemporalScope(snapshot, proposed, null);
        if (temporalError) return temporalError;
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var project = projectForTask(snapshot, proposed);
        if (project && canManageProject(snapshot, project)) return allow('PROJECT_SCOPE');
        return deny('TASK_CREATE_FORBIDDEN', 'Vous ne pouvez creer une tache que dans un projet dont vous etes responsable ou manager direct.');
    }

    function canUpdateTask(snapshot, current, proposed) {
        var nextTask = Object.assign({}, current || {}, proposed || {});
        var structureError = validateTaskStructure(snapshot, nextTask, current && current.id);
        if (structureError) return structureError;
        var temporalError = validateMilestoneTemporalScope(snapshot, nextTask, current);
        if (temporalError) return temporalError;
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var project = projectForTask(snapshot, current);
        if (project && canManageProject(snapshot, project)) {
            if (normalizeId(nextTask.projet) !== normalizeId(current && current.projet)) {
                var targetProject = projectForTask(snapshot, nextTask);
                if (!targetProject || !canManageProject(snapshot, targetProject)) {
                    return deny(
                        'TASK_TARGET_PROJECT_FORBIDDEN',
                        'Vous devez disposer des droits sur le projet de départ et le projet de destination.'
                    );
                }
            }
            return allow('PROJECT_SCOPE');
        }
        if (isOperationalTaskAssignee(snapshot, current)) {
            var protectedFields = ['projet', 'assignees', 'dependDe', 'parentTask', 'dateDebut', 'dateEcheance'];
            var changesScope = Object.keys(proposed || {}).some(function (field) {
                return protectedFields.indexOf(field) !== -1;
            });
            if (changesScope) return deny('TASK_SCOPE_FIELDS_ADMIN_OR_MANAGER_REQUIRED', 'Un executant ne peut pas modifier les dates de planification, le projet, les affectations ou les dependances de la tache.');
            return allow('TASK_ASSIGNEE');
        }
        return deny('TASK_OUTSIDE_SCOPE', 'La tache « ' + recordLabel('Tasks', current) + ' » est hors de votre perimetre.', {
            resourceLabel: recordLabel('Tasks', current)
        });
    }

    function canDeleteTask(snapshot, current) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var project = projectForTask(snapshot, current);
        if (project && canManageProject(snapshot, project)) return allow('PROJECT_SCOPE');
        return deny('TASK_DELETE_FORBIDDEN', 'Suppression refusée : la tâche « ' + recordLabel('Tasks', current) + ' » est hors de votre périmètre. Seuls le responsable du projet, son manager direct ou un administrateur peuvent la supprimer.', {
            resourceLabel: recordLabel('Tasks', current)
        });
    }

    function canDeleteProject(snapshot, current) {
        var isAdmin = actorIsAdmin(snapshot);
        var isOwner = isProjectOwner(snapshot, current);
        if (!isAdmin && !isOwner) {
            return deny('PROJECT_DELETE_FORBIDDEN', 'Seuls le responsable du projet ou un administrateur peuvent supprimer ce projet.');
        }
        var projectId = normalizeId(current && current.id);
        var linkedTasks = (snapshot.tables.Tasks || []).filter(function (task) {
            return normalizeId(task && task.projet) === projectId;
        });
        if (linkedTasks.length) {
            return deny(
                'PROJECT_DELETE_HAS_TASKS',
                'Ce projet contient encore ' + linkedTasks.length + ' tâche(s). Déplacez-les ou supprimez-les avant de supprimer le projet.',
                { resourceLabel: recordLabel('Projects', current), taskCount: linkedTasks.length }
            );
        }
        return allow(isAdmin ? 'ADMIN' : 'PROJECT_OWNER');
    }

    function canCreateAction(snapshot, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var task = taskForAction(snapshot, proposed);
        var project = projectForTask(snapshot, task);
        if (task && project && canManageProject(snapshot, project)) return allow('PROJECT_SCOPE');
        if (task && isOperationalTaskAssignee(snapshot, task) && normalizeId(proposed.assignee) === actorId(snapshot)) {
            return allow('TASK_ASSIGNEE_OWN_ACTION');
        }
        if (!task && normalizeId(proposed && proposed.assignee) === actorId(snapshot)) return allow('OWN_UNLINKED_ACTION');
        return deny('ACTION_CREATE_FORBIDDEN', 'Vous ne pouvez creer qu\'une action qui vous est assignee sur une tache a laquelle vous etes affecte.');
    }

    function canUpdateAction(snapshot, current, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var task = taskForAction(snapshot, current);
        var project = projectForTask(snapshot, task);
        if (task && project && canManageProject(snapshot, project)) {
            if (Object.prototype.hasOwnProperty.call(proposed || {}, 'task')) {
                var managedTargetTaskId = normalizeId(proposed.task);
                if (managedTargetTaskId !== null) {
                    var managedTargetTask = ensureIndexes(snapshot).Tasks.get(managedTargetTaskId) || null;
                    var managedTargetProject = projectForTask(snapshot, managedTargetTask);
                    if (!managedTargetTask || !managedTargetProject || !canManageProject(snapshot, managedTargetProject)) {
                        return deny(
                            'ACTION_TARGET_TASK_FORBIDDEN',
                            'Vous devez disposer des droits sur les tâches de départ et de destination.'
                        );
                    }
                }
            }
            return allow('PROJECT_SCOPE');
        }

        if (!isActionOwner(snapshot, current)) {
            return deny('ACTION_OUTSIDE_SCOPE', 'Cette action ne vous appartient pas et son projet est hors de votre perimetre.');
        }

        if (Object.prototype.hasOwnProperty.call(proposed || {}, 'assignee') && normalizeId(proposed.assignee) !== actorId(snapshot)) {
            return deny('ACTION_REASSIGN_FORBIDDEN', 'Un executant ne peut pas reassigner son action.');
        }

        if (Object.prototype.hasOwnProperty.call(proposed || {}, 'task')) {
            var nextTaskId = normalizeId(proposed.task);
            if (nextTaskId !== null) {
                var nextTask = ensureIndexes(snapshot).Tasks.get(nextTaskId);
                if (!nextTask || !isOperationalTaskAssignee(snapshot, nextTask)) {
                    return deny('ACTION_TASK_CHANGE_FORBIDDEN', 'Vous ne pouvez rattacher votre action qu\'a une tache a laquelle vous etes affecte.');
                }
            }
        }

        return allow('ACTION_OWNER');
    }

    function canDeleteAction(snapshot, current) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var task = taskForAction(snapshot, current);
        var project = projectForTask(snapshot, task);
        if (task && project && canManageProject(snapshot, project)) return allow('PROJECT_SCOPE');
        if (isActionOwner(snapshot, current)) return allow('ACTION_OWNER');
        return deny('ACTION_DELETE_FORBIDDEN', 'Vous ne pouvez supprimer que vos propres actions ou celles de votre perimetre projet.');
    }

    function normalizeStatus(value) {
        return String(value || '').trim().toLowerCase();
    }

    function hasExactFields(fields, expected) {
        var actual = Object.keys(fields || {}).sort();
        return actual.length === expected.length && actual.every(function (key, index) {
            return key === expected.slice().sort()[index];
        });
    }

    function hasOnlyFields(fields, allowed) {
        return Object.keys(fields || {}).every(function (key) { return allowed.indexOf(key) !== -1; });
    }

    function sheetForEntry(snapshot, entry) {
        return entry ? ensureIndexes(snapshot).Feuilles.get(normalizeId(entry.feuille)) || null : null;
    }

    function isSheetOwner(snapshot, sheet) {
        return Boolean(sheet) && normalizeId(sheet.membre) === actorId(snapshot);
    }

    function isSheetValidationManager(snapshot, sheet) {
        return Boolean(sheet) && normalizeId(sheet.responsableValidation) === actorId(snapshot);
    }

    function canCreateSheet(snapshot, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var validCreationPayload = weeklySheetContract &&
            typeof weeklySheetContract.isValidDraftSheetCreationPayload === 'function'
            ? weeklySheetContract.isValidDraftSheetCreationPayload(proposed)
            // Les widgets sans bundle CRA ne créent normalement pas de feuille.
            // Préserver leur contrat historique, strict et fermé, plutôt que
            // d'élargir leurs droits si leur bundle est absent.
            : hasExactFields(proposed, ['membre', 'semaine', 'statut', 'revisionValidation']);
        if (!validCreationPayload) {
            return deny('CRA_SHEET_CREATE_FIELDS_FORBIDDEN', 'La creation d\'une feuille doit utiliser uniquement les champs initiaux du workflow.');
        }
        if (normalizeId(proposed.membre) !== actorId(snapshot) || normalizeStatus(proposed.statut) !== 'brouillon' || Number(proposed.revisionValidation) !== 0) {
            return deny('CRA_SHEET_CREATE_FORBIDDEN', 'Vous ne pouvez creer que votre propre feuille en brouillon.');
        }
        return allow('CRA_SHEET_OWNER_CREATE');
    }

    function canUpdateSheet(snapshot, current, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var from = normalizeStatus(current && current.statut);
        var to = Object.prototype.hasOwnProperty.call(proposed || {}, 'statut') ? normalizeStatus(proposed.statut) : from;
        var owner = isSheetOwner(snapshot, current);
        var manager = isSheetValidationManager(snapshot, current);
        var sheetMember = ensureIndexes(snapshot).Team.get(normalizeId(current && current.membre)) || null;

        if (owner && (from === 'brouillon' || from === 'rejete') && to === 'soumis' &&
            hasExactFields(proposed, ['statut', 'responsableValidation', 'soumisPar', 'dateSoumission', 'validePar', 'dateValidation', 'motifRejet', 'motifCorrection', 'revisionValidation']) &&
            normalizeId(proposed.soumisPar) === actorId(snapshot) &&
            normalizeId(proposed.responsableValidation) === normalizeId(sheetMember && sheetMember.responsable) &&
            normalizeId(proposed.responsableValidation) !== null &&
            proposed.validePar == null && proposed.dateValidation == null &&
            Number(proposed.revisionValidation) === Number(current.revisionValidation || 0)) return allow('CRA_SUBMIT');

        if (owner && from === 'soumis' && to === 'brouillon' &&
            hasExactFields(proposed, ['statut', 'responsableValidation', 'soumisPar', 'dateSoumission', 'validePar', 'dateValidation', 'motifRejet', 'motifCorrection'])) return allow('CRA_WITHDRAW');

        if (manager && from === 'soumis' && to === 'valide' &&
            hasExactFields(proposed, ['statut', 'validePar', 'dateValidation', 'revisionValidation', 'motifRejet']) &&
            normalizeId(proposed.validePar) === actorId(snapshot) &&
            Number(proposed.revisionValidation) === Number(current.revisionValidation || 0) + 1) return allow('CRA_VALIDATE');

        if (manager && from === 'soumis' && to === 'rejete' &&
            hasExactFields(proposed, ['statut', 'motifRejet', 'validePar', 'dateValidation']) && String(proposed.motifRejet || '').trim()) return allow('CRA_REJECT');

        if (manager && from === 'valide' && to === 'correction_manager' &&
            hasExactFields(proposed, ['statut', 'motifCorrection']) && String(proposed.motifCorrection || '').trim()) return allow('CRA_OPEN_CORRECTION');

        if (manager && from === 'correction_manager' && to === 'valide' &&
            hasExactFields(proposed, ['statut', 'validePar', 'dateValidation', 'revisionValidation']) &&
            normalizeId(proposed.validePar) === actorId(snapshot) &&
            Number(proposed.revisionValidation) === Number(current.revisionValidation || 0) + 1) return allow('CRA_REVALIDATE');

        if (from === 'brouillon' && to === 'correction_manager' &&
            isDirectManagerOfMember(snapshot, current && current.membre) &&
            hasExactFields(proposed, ['statut', 'responsableValidation', 'motifCorrection']) &&
            normalizeId(proposed.responsableValidation) === actorId(snapshot) && String(proposed.motifCorrection || '').trim()) {
            return allow('CRA_RETROACTIVE_CORRECTION');
        }

        return deny('CRA_SHEET_TRANSITION_FORBIDDEN', 'Transition de feuille ou champs systeme non autorises.');
    }

    var TIME_ENTRY_CREATE_FIELDS = [
        'membre', 'tache', 'date', 'heures', 'imputation', 'description', 'heuresPrevues',
        'capaciteTheorique', 'capaciteDisponible', 'revisionPlan', 'affectation', 'feuille', 'capaciteJour'
    ];

    var PLANNING_TIME_ENTRY_CREATE_FIELDS = [
        'affectation', 'tache', 'membre', 'date', 'heuresPrevues', 'heures',
        'capaciteTheorique', 'capaciteDisponible', 'capaciteJour', 'revisionPlan',
        'description', 'imputation'
    ];
    var PLANNING_TIME_ENTRY_UPDATE_FIELDS = [
        'heuresPrevues', 'capaciteTheorique', 'capaciteDisponible', 'capaciteJour', 'revisionPlan'
    ];

    function planningAssignmentForEntry(snapshot, entry) {
        return entry
            ? ensureIndexes(snapshot).TaskAssignments.get(normalizeId(entry.affectation)) || null
            : null;
    }

    function canManagePlanningEntry(snapshot, entry) {
        var assignment = planningAssignmentForEntry(snapshot, entry);
        if (!isActivePlanningAssignment(assignment)) return false;
        if (normalizeId(assignment.membre) !== normalizeId(entry && entry.membre) ||
            normalizeId(assignment.tache) !== normalizeId(entry && entry.tache)) return false;
        var task = ensureIndexes(snapshot).Tasks.get(normalizeId(assignment.tache)) || null;
        var project = projectForTask(snapshot, task);
        return Boolean(task && project && canManageProject(snapshot, project));
    }

    function isPlanningOnlyCreation(proposed) {
        return hasExactFields(proposed, PLANNING_TIME_ENTRY_CREATE_FIELDS) &&
            proposed.heures == null && proposed.description == null && proposed.imputation == null;
    }

    function isPlanningOnlyUpdate(current, proposed, snapshot) {
        var fields = Object.keys(proposed || {});
        if (!current || fields.length === 0 || !hasOnlyFields(proposed, PLANNING_TIME_ENTRY_UPDATE_FIELDS)) return false;
        var sheet = sheetForEntry(snapshot, current);
        return !sheet || ['soumis', 'valide', 'correction_manager'].indexOf(normalizeStatus(sheet.statut)) === -1;
    }

    function isPlanningOnlyDeletion(current) {
        if (!current) return false;
        var actual = current.heures;
        var hasActual = actual !== null && actual !== undefined && actual !== '' && Number(actual) !== 0;
        return !hasActual && !current.feuille && !String(current.description || '').trim() && !String(current.imputation || '').trim();
    }

    function canCreateTimeEntry(snapshot, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        if (isPlanningOnlyCreation(proposed) && canManagePlanningEntry(snapshot, proposed)) {
            return allow('PROJECT_SCOPE_PLANNING_CREATE');
        }
        var sheet = ensureIndexes(snapshot).Feuilles.get(normalizeId(proposed && proposed.feuille)) || null;
        if (normalizeId(proposed && proposed.membre) !== actorId(snapshot) || !sheet || !isSheetOwner(snapshot, sheet)) {
            return deny('CRA_TIME_ENTRY_CREATE_FORBIDDEN', 'Vous ne pouvez creer que vos propres saisies dans votre feuille.');
        }
        if (['brouillon', 'rejete'].indexOf(normalizeStatus(sheet.statut)) === -1 || !hasOnlyFields(proposed, TIME_ENTRY_CREATE_FIELDS)) {
            return deny('CRA_TIME_ENTRY_CREATE_FIELDS_FORBIDDEN', 'La feuille est verrouillee ou contient des champs de saisie interdits.');
        }
        var assignment = ensureIndexes(snapshot).TaskAssignments.get(normalizeId(proposed.affectation)) || null;
        if (!isActivePlanningAssignment(assignment) || normalizeId(assignment.membre) !== actorId(snapshot) || normalizeId(assignment.tache) !== normalizeId(proposed.tache)) {
            return deny('CRA_TIME_ENTRY_ASSIGNMENT_REQUIRED', 'Une affectation active correspondant au membre et a la tache est obligatoire.');
        }
        return allow('CRA_TIME_ENTRY_OWNER_CREATE');
    }

    function canUpdateTimeEntry(snapshot, current, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        if (isPlanningOnlyUpdate(current, proposed, snapshot) && canManagePlanningEntry(snapshot, current)) {
            return allow('PROJECT_SCOPE_PLANNING_UPDATE');
        }
        var sheet = sheetForEntry(snapshot, current);
        var ownsEntry = normalizeId(current && current.membre) === actorId(snapshot);
        var fields = Object.keys(proposed || {});
        if (ownsEntry && sheet && isSheetOwner(snapshot, sheet) && ['brouillon', 'rejete'].indexOf(normalizeStatus(sheet.statut)) !== -1 &&
            fields.length > 0 && hasOnlyFields(proposed, ['heures', 'feuille'])) return allow('CRA_TIME_ENTRY_OWNER_UPDATE');

        if (sheet && normalizeStatus(sheet.statut) === 'correction_manager' && isSheetValidationManager(snapshot, sheet) &&
            hasExactFields(proposed, ['heures'])) return allow('CRA_TIME_ENTRY_MANAGER_CORRECTION');

        if (ownsEntry && hasExactFields(proposed, ['feuille'])) {
            var targetSheet = ensureIndexes(snapshot).Feuilles.get(normalizeId(proposed.feuille)) || null;
            if (targetSheet && isSheetOwner(snapshot, targetSheet) && ['brouillon', 'rejete'].indexOf(normalizeStatus(targetSheet.statut)) !== -1) {
                return allow('CRA_TIME_ENTRY_OWNER_LINK');
            }
        }

        if (hasExactFields(proposed, ['feuille'])) {
            var correctionSheet = ensureIndexes(snapshot).Feuilles.get(normalizeId(proposed.feuille)) || null;
            if (correctionSheet && normalizeStatus(correctionSheet.statut) === 'correction_manager' && isSheetValidationManager(snapshot, correctionSheet) &&
                normalizeId(correctionSheet.membre) === normalizeId(current && current.membre)) return allow('CRA_TIME_ENTRY_MANAGER_LINK');
        }

        return deny('CRA_TIME_ENTRY_UPDATE_FORBIDDEN', 'Cette saisie est verrouillee ou les champs demandes sont interdits.');
    }

    function canDeleteTimeEntry(snapshot, current) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        if (isPlanningOnlyDeletion(current) && canManagePlanningEntry(snapshot, current)) {
            return allow('PROJECT_SCOPE_PLANNING_DELETE');
        }
        var sheet = sheetForEntry(snapshot, current);
        if (normalizeId(current && current.membre) === actorId(snapshot) &&
            (!sheet || (isSheetOwner(snapshot, sheet) && ['brouillon', 'rejete'].indexOf(normalizeStatus(sheet.statut)) !== -1))) {
            return allow('CRA_TIME_ENTRY_OWNER_DELETE');
        }
        return deny('CRA_TIME_ENTRY_DELETE_FORBIDDEN', 'Cette saisie ne peut pas etre supprimee dans son etat actuel.');
    }

    function canMutateUserFilters(snapshot, kind, current, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var currentUserId = normalizeId(snapshot && snapshot.actor && snapshot.actor.gristUserId);
        var ownerUserId = normalizeId(current && current.gristUserId);
        var proposedUserId = normalizeId(proposed && proposed.gristUserId);

        if (kind === 'create') {
            if (proposedUserId !== currentUserId) {
                return deny('USER_FILTER_OWNER_REQUIRED', 'Vous ne pouvez enregistrer que vos propres filtres.');
            }
            var duplicate = (snapshot.tables.UserFilters || []).some(function (row) {
                return normalizeId(row.gristUserId) === currentUserId;
            });
            return duplicate
                ? deny('USER_FILTER_ALREADY_EXISTS', 'Une ligne de filtres existe déjà pour ce compte Grist.')
                : allow('USER_FILTER_OWNER');
        }

        if (ownerUserId !== currentUserId) {
            return deny('USER_FILTER_OWNER_REQUIRED', 'Cette ligne de filtres appartient à un autre utilisateur.');
        }
        if (kind === 'update' && Object.prototype.hasOwnProperty.call(proposed || {}, 'gristUserId') && proposedUserId !== currentUserId) {
            return deny('USER_FILTER_OWNER_CHANGE_FORBIDDEN', 'Le propriétaire des filtres ne peut pas être modifié.');
        }
        return allow('USER_FILTER_OWNER');
    }

    function canManageMember(snapshot, memberId) {
        memberId = normalizeId(memberId);
        return memberId !== null && (
            actorIsAdmin(snapshot) ||
            memberId === actorId(snapshot) ||
            isDirectManagerOfMember(snapshot, memberId)
        );
    }

    function canManageAssignmentRecord(snapshot, assignment) {
        var task = ensureIndexes(snapshot).Tasks.get(normalizeId(assignment && assignment.tache)) || null;
        var project = projectForTask(snapshot, task);
        return Boolean(task && project && canManageProject(snapshot, project));
    }

    function canMutateTaskAssignment(snapshot, kind, current, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var next = Object.assign({}, current || {}, proposed || {});
        if (kind !== 'create' && !canManageAssignmentRecord(snapshot, current)) {
            return deny('TASK_ASSIGNMENT_SOURCE_FORBIDDEN', 'Cette affectation appartient à un projet hors de votre périmètre.');
        }
        if (kind !== 'delete' && !canManageAssignmentRecord(snapshot, next)) {
            return deny('TASK_ASSIGNMENT_TARGET_FORBIDDEN', 'Vous ne pouvez affecter un membre que sur une tâche de votre périmètre projet.');
        }
        return allow('PROJECT_SCOPE_ASSIGNMENT');
    }

    function canMutateAvailability(snapshot, kind, current, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var next = Object.assign({}, current || {}, proposed || {});
        if (kind !== 'create' && !canManageMember(snapshot, current && current.membre)) {
            return deny('AVAILABILITY_SOURCE_FORBIDDEN', 'Cette disponibilité appartient à un membre hors de votre périmètre.');
        }
        if (kind !== 'delete' && !canManageMember(snapshot, next.membre)) {
            return deny('AVAILABILITY_TARGET_FORBIDDEN', 'Vous ne pouvez gérer que vos disponibilités ou celles de vos collaborateurs directs.');
        }
        return allow('MEMBER_SCOPE_AVAILABILITY');
    }

    function canMutatePlannedUnavailability(snapshot) {
        return actorIsAdmin(snapshot)
            ? allow('ADMIN')
            : deny('PLANNED_UNAVAILABILITY_ADMIN_REQUIRED', 'Les indisponibilités prévisionnelles sont gérées par les administrateurs.');
    }

    function canMutatePlanningState(snapshot, kind, current, proposed) {
        var next = Object.assign({}, current || {}, proposed || {});
        var memberId = normalizeId(next.membre || (current && current.membre));
        if (!canManageMember(snapshot, memberId)) {
            return deny('PLANNING_STATE_MEMBER_SCOPE_FORBIDDEN', 'Vous ne pouvez synchroniser que votre plan ou celui de vos collaborateurs directs.');
        }
        var allowedFields = [
            'membre', 'inputFingerprint', 'plannedAt', 'plannedFrom', 'plannedTo',
            'status', 'lockToken', 'lockExpiresAt', 'lastError', 'revision'
        ];
        if (!hasOnlyFields(proposed || {}, allowedFields)) {
            return deny('PLANNING_STATE_FIELDS_FORBIDDEN', 'Les champs de l’état de planification ne correspondent pas au contrat attendu.');
        }
        if (kind === 'update' && Object.prototype.hasOwnProperty.call(proposed || {}, 'membre') &&
            normalizeId(proposed.membre) !== normalizeId(current && current.membre)) {
            return deny('PLANNING_STATE_MEMBER_CHANGE_FORBIDDEN', 'Le membre d’un état de planification ne peut pas être modifié.');
        }
        return allow('MEMBER_SCOPE_PLANNING_STATE');
    }

    function canManageCapacityMember(snapshot, memberId) {
        memberId = normalizeId(memberId);
        if (canManageMember(snapshot, memberId)) return true;
        var assignments = ensureIndexes(snapshot).activePlanningAssignmentsByMember.get(memberId) || [];
        return assignments.some(function (assignment) {
            return canManageAssignmentRecord(snapshot, assignment);
        });
    }

    function canMutateDailyCapacity(snapshot, kind, current, proposed) {
        if (actorIsAdmin(snapshot)) return allow('ADMIN');
        var next = Object.assign({}, current || {}, proposed || {});
        if (kind !== 'create' && !canManageCapacityMember(snapshot, current && current.membre)) {
            return deny('CAPACITY_SOURCE_FORBIDDEN', 'Cette capacité appartient à un membre hors de votre périmètre.');
        }
        if (kind !== 'delete' && !canManageCapacityMember(snapshot, next.membre)) {
            return deny('CAPACITY_TARGET_FORBIDDEN', 'Vous ne pouvez recalculer la capacité que pour un membre rattaché à votre périmètre.');
        }
        return allow('MEMBER_SCOPE_CAPACITY');
    }

    function authorizeRecordMutation(snapshot, mutation) {
        var actorError = requireActor(snapshot);
        if (actorError) return actorError;

        var table = mutation.table;
        var kind = mutation.kind;
        var current = mutation.current;
        var proposed = mutation.proposed || {};

        if (table === 'Team' || table === 'Entites' || table === 'Programmes' || table === 'KanbanSteps' || table === 'JoursFeries' ||
            table === 'TaskFlowSettings' || table === 'CRAExportSettings' || table === 'TaskFlow_Meta' || table === 'Competences') {
            return actorIsAdmin(snapshot)
                ? allow('ADMIN')
                : deny('ADMIN_REQUIRED', 'Cette operation est reservee aux administrateurs.');
        }

        if (table === 'Projects') {
            if (kind === 'create') return canCreateProject(snapshot, proposed);
            if (kind === 'update') return canUpdateProject(snapshot, current, proposed);
            return canDeleteProject(snapshot, current);
        }

        if (table === 'Tasks') {
            if (kind === 'create') return canCreateTask(snapshot, proposed);
            if (kind === 'update') return canUpdateTask(snapshot, current, proposed);
            return canDeleteTask(snapshot, current);
        }

        if (table === 'Actions') {
            if (kind === 'create') return canCreateAction(snapshot, proposed);
            if (kind === 'update') return canUpdateAction(snapshot, current, proposed);
            return canDeleteAction(snapshot, current);
        }

        if (table === 'Feuilles') {
            if (kind === 'create') return canCreateSheet(snapshot, proposed);
            if (kind === 'update') return canUpdateSheet(snapshot, current, proposed);
            return actorIsAdmin(snapshot) ? allow('ADMIN') : deny('CRA_SHEET_DELETE_FORBIDDEN', 'Seul un administrateur peut supprimer une feuille.');
        }

        if (table === 'TimeEntries') {
            if (kind === 'create') return canCreateTimeEntry(snapshot, proposed);
            if (kind === 'update') return canUpdateTimeEntry(snapshot, current, proposed);
            return canDeleteTimeEntry(snapshot, current);
        }

        if (table === 'UserFilters') {
            return canMutateUserFilters(snapshot, kind, current, proposed);
        }

        if (table === 'TaskAssignments') {
            return canMutateTaskAssignment(snapshot, kind, current, proposed);
        }

        if (table === 'Disponibilites') {
            return canMutateAvailability(snapshot, kind, current, proposed);
        }

        if (table === 'IndisponibilitesPrevisionnelles') {
            return canMutatePlannedUnavailability(snapshot);
        }

        if (table === 'MemberDailyCapacities') {
            return canMutateDailyCapacity(snapshot, kind, current, proposed);
        }

        // Index technique de couverture utilisé uniquement pour matérialiser
        // les jours nécessaires aux capacités formulées. Il suit exactement
        // le même périmètre membre/projet que la capacité quotidienne.
        if (table === 'MemberCapacityCoverage') {
            return canMutateDailyCapacity(snapshot, kind, current, proposed);
        }

        if (table === 'MemberPlanningState') {
            return canMutatePlanningState(snapshot, kind, current, proposed);
        }

        if (table === 'TaskFlowIdentityProbe') {
            return deny('IDENTITY_PROBE_DIRECT_MUTATION_FORBIDDEN', 'La table technique d’association d’identité ne peut être modifiée que par le parcours sécurisé.');
        }

        return deny('TABLE_MUTATION_NOT_ALLOWED', 'Cette table n’est pas autorisée par le garde d’écriture TaskFlow.');
    }

    function cloneTables(snapshot) {
        var out = {};
        SNAPSHOT_TABLES.forEach(function (table) {
            out[table] = (snapshot.tables[table] || []).map(function (row) { return Object.assign({}, row); });
        });
        return out;
    }

    function copySnapshot(snapshot) {
        return createSnapshot(cloneTables(snapshot), snapshot.actor);
    }

    function expandBulkAction(action) {
        var type = action[0];
        var table = action[1];
        if (type === 'BulkAddRecord') {
            var addIds = Array.isArray(action[2]) ? action[2] : [];
            var addFields = action[3] || {};
            var addCount = addIds.length || Object.keys(addFields).reduce(function (max, key) {
                return Math.max(max, Array.isArray(addFields[key]) ? addFields[key].length : 0);
            }, 0);
            var adds = [];
            for (var i = 0; i < addCount; i++) {
                var addRecord = {};
                Object.keys(addFields).forEach(function (key) { addRecord[key] = addFields[key][i]; });
                adds.push(['AddRecord', table, addIds[i] == null ? null : addIds[i], addRecord]);
            }
            return adds;
        }
        if (type === 'BulkUpdateRecord') {
            var updateIds = Array.isArray(action[2]) ? action[2] : [];
            var updateFields = action[3] || {};
            return updateIds.map(function (id, index) {
                var values = {};
                Object.keys(updateFields).forEach(function (key) { values[key] = updateFields[key][index]; });
                return ['UpdateRecord', table, id, values];
            });
        }
        if (type === 'BulkRemoveRecord') {
            return (Array.isArray(action[2]) ? action[2] : []).map(function (id) {
                return ['RemoveRecord', table, id];
            });
        }
        return [action];
    }

    function normalizeRecordAction(action, snapshot) {
        var type = action[0];
        var table = action[1];
        var id = normalizeId(action[2]);
        var fields = action[3] || {};
        var current = id === null ? null : ensureIndexes(snapshot)[table].get(id) || null;
        if (type === 'AddRecord') {
            return { table: table, kind: 'create', id: id, current: null, proposed: Object.assign({}, fields) };
        }
        if (type === 'UpdateRecord') {
            return { table: table, kind: 'update', id: id, current: current, proposed: Object.assign({}, fields) };
        }
        return { table: table, kind: 'delete', id: id, current: current, proposed: null };
    }

    function applyMutationToSnapshot(snapshot, mutation) {
        var rows = snapshot.tables[mutation.table];
        if (!rows) return;
        if (mutation.kind === 'create') {
            rows.push(Object.assign({ id: mutation.id }, mutation.proposed));
        } else {
            var index = rows.findIndex(function (row) { return normalizeId(row.id) === mutation.id; });
            if (index !== -1 && mutation.kind === 'update') rows[index] = Object.assign({}, rows[index], mutation.proposed);
            if (index !== -1 && mutation.kind === 'delete') rows.splice(index, 1);
        }
        snapshot.indexes = null;
    }

    function authorizeMutationBatch(snapshot, actions) {
        var working = copySnapshot(snapshot);
        var flat = [];
        if (!Array.isArray(actions)) {
            return deny('INVALID_MUTATION_BATCH', 'Le lot d’écriture est invalide.');
        }
        actions.forEach(function (action) {
            flat = flat.concat(expandBulkAction(action));
        });

        for (var i = 0; i < flat.length; i++) {
            var action = flat[i];
            var type = action && action[0];
            var table = action && action[1];
            if (!Array.isArray(action) || typeof type !== 'string' || typeof table !== 'string') {
                return deny('INVALID_MUTATION_ACTION', 'Une action d’écriture est mal formée.', {
                    deniedAction: action,
                    deniedIndex: i
                });
            }

            if (SCHEMA_ACTIONS.indexOf(type) !== -1) {
                var schemaActorError = requireActor(working);
                if (schemaActorError) return Object.assign(schemaActorError, { deniedAction: action, deniedIndex: i, table: table });
                if (!actorIsAdmin(working)) {
                    return deny('SCHEMA_ADMIN_REQUIRED', 'Les migrations et changements de schéma sont réservés aux administrateurs.', {
                        deniedAction: action,
                        deniedIndex: i,
                        table: table
                    });
                }
                continue;
            }

            if (SCHEMA_METADATA_TABLES.indexOf(table) !== -1 && RECORD_ACTIONS.indexOf(type) !== -1) {
                var metadataActorError = requireActor(working);
                if (metadataActorError) return Object.assign(metadataActorError, { deniedAction: action, deniedIndex: i, table: table });
                if (!actorIsAdmin(working)) {
                    return deny('SCHEMA_ADMIN_REQUIRED', 'Les migrations et changements de schéma sont réservés aux administrateurs.', {
                        deniedAction: action,
                        deniedIndex: i,
                        table: table
                    });
                }
                continue;
            }

            if (RECORD_ACTIONS.indexOf(type) === -1) {
                return deny('MUTATION_TYPE_NOT_ALLOWED', 'Ce type de mutation n’est pas autorisé par le garde TaskFlow.', {
                    deniedAction: action,
                    deniedIndex: i,
                    table: table
                });
            }

            if (CONTROLLED_TABLES.indexOf(table) === -1) {
                return deny('TABLE_MUTATION_NOT_ALLOWED', 'Cette table n’est pas autorisée par le garde d’écriture TaskFlow.', {
                    deniedAction: action,
                    deniedIndex: i,
                    table: table
                });
            }

            var mutation = normalizeRecordAction(action, working);
            if (mutation.kind !== 'create' && !mutation.current) {
                return deny('RESOURCE_NOT_FOUND', 'Enregistrement introuvable avant controle des droits.', {
                    deniedAction: action,
                    deniedIndex: i,
                    table: table,
                    recordId: mutation.id
                });
            }

            var result = authorizeRecordMutation(working, mutation);
            if (!result.allowed) {
                return Object.assign(result, {
                    deniedAction: action,
                    deniedIndex: i,
                    table: table,
                    recordId: mutation.id
                });
            }
            applyMutationToSnapshot(working, mutation);
        }

        return { allowed: true, code: 'BATCH_ALLOWED', checkedActions: flat.length, nextSnapshot: working };
    }

    function decodeJwtPayload(token) {
        try {
            var parts = String(token || '').split('.');
            if (parts.length !== 3) return null;
            var normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
            while (normalized.length % 4) normalized += '=';
            var json;
            if (typeof atob === 'function') {
                json = decodeURIComponent(Array.prototype.map.call(atob(normalized), function (c) {
                    return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
                }).join(''));
            } else if (typeof Buffer !== 'undefined') {
                json = Buffer.from(normalized, 'base64').toString('utf8');
            } else {
                return null;
            }
            return JSON.parse(json);
        } catch (e) {
            return null;
        }
    }

    var getCurrentGristUser = identityRuntimeModule.getCurrentGristUser;

    function isExactIdentityClaimAction(actions, claim) {
        if (!claim || !claim.allowed || claim.idempotent || !claim.action) return false;
        if (!Array.isArray(actions) || actions.length !== 1) return false;
        var action = actions[0];
        if (!Array.isArray(action) || action[0] !== 'UpdateRecord' || action[1] !== 'Team') return false;
        if (normalizeId(action[2]) !== claim.teamMemberId) return false;
        var fields = action[3];
        if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return false;
        var keys = Object.keys(fields);
        return keys.length === 1 && keys[0] === 'gristUserId' &&
            normalizeId(fields.gristUserId) === claim.gristUserId;
    }

    function addPermissionTable(requested, table) {
        if (CONTROLLED_TABLES.indexOf(table) !== -1 && requested.indexOf(table) === -1) {
            requested.push(table);
        }
    }

    function recordActionKind(type) {
        if (type === 'AddRecord' || type === 'BulkAddRecord') return 'create';
        if (type === 'UpdateRecord' || type === 'BulkUpdateRecord') return 'update';
        if (type === 'RemoveRecord' || type === 'BulkRemoveRecord') return 'delete';
        return null;
    }

    // Dépendances minimales du cœur pur ci-dessus. Team est fourni par le
    // runtime d'identité et reste relu avant chaque écriture. Cette matrice ne
    // change aucune règle : elle évite seulement de télécharger des tables
    // sans rapport avec la mutation (notamment TimeEntries, très volumineuse).
    function permissionTablesForActions(actions) {
        var requested = ['Team'];
        (Array.isArray(actions) ? actions : []).forEach(function (action) {
            if (!Array.isArray(action)) return;
            var type = action[0];
            var table = action[1];
            var kind = recordActionKind(type);
            if (!kind || CONTROLLED_TABLES.indexOf(table) === -1) return;

            // Une mise à jour/suppression doit toujours relire la ligne source.
            if (kind !== 'create') addPermissionTable(requested, table);

            if (table === 'Projects') {
                if (kind === 'delete') addPermissionTable(requested, 'Tasks');
                return;
            }
            if (table === 'Tasks') {
                addPermissionTable(requested, 'Tasks');
                addPermissionTable(requested, 'Projects');
                return;
            }
            if (table === 'Actions') {
                addPermissionTable(requested, 'Tasks');
                addPermissionTable(requested, 'Projects');
                return;
            }
            if (table === 'Feuilles') {
                return;
            }
            if (table === 'TimeEntries') {
                addPermissionTable(requested, 'Feuilles');
                addPermissionTable(requested, 'TaskAssignments');
                addPermissionTable(requested, 'Tasks');
                addPermissionTable(requested, 'Projects');
                return;
            }
            if (table === 'UserFilters') {
                // La création contrôle aussi l'unicité de la ligne utilisateur.
                addPermissionTable(requested, 'UserFilters');
                return;
            }
            if (table === 'TaskAssignments') {
                addPermissionTable(requested, 'Tasks');
                addPermissionTable(requested, 'Projects');
                return;
            }
            if (table === 'MemberDailyCapacities') {
                addPermissionTable(requested, 'TaskAssignments');
                addPermissionTable(requested, 'Tasks');
                addPermissionTable(requested, 'Projects');
            }
        });
        return requested;
    }

    function createGristPermissionRuntime(grist, options) {
        options = options || {};
        var snapshot = null;
        var valid = false;
        var loading = null;
        var identityRuntime = options.identityRuntime || identityRuntimeModule.createGristIdentityRuntime(grist, {
            onError: options.onError,
            onIdentity: options.onIdentity
        });

        async function refresh(refreshOptions) {
            refreshOptions = refreshOptions || {};
            var force = !!refreshOptions.force;
            var extraTables = Array.isArray(refreshOptions.extraTables) ? refreshOptions.extraTables : [];
            var scopedTables = Array.isArray(refreshOptions.tables) ? refreshOptions.tables : null;
            var publish = refreshOptions.publish !== false;

            // Toute décision d'écriture utilise force=true. Si un chargement
            // plus ancien est encore actif, attendre sa fin puis reconstruire
            // un snapshot neuf évite de conserver un ancien passe-droit admin.
            if (force) {
                while (loading) await loading;
            } else {
                if (loading) {
                    await loading;
                    if (valid) return snapshot;
                }
                if (valid) return snapshot;
            }

            var request = (async function () {
                try {
                var identityState = await identityRuntime.refresh({ force: force });
                var existingTables = await grist.docApi.listTables();
                var data = { Team: identityState.team || [] };
                var requestedTables = scopedTables ? scopedTables.slice() : PERMISSION_DATA_TABLES.slice();
                if (requestedTables.indexOf('Team') === -1) requestedTables.unshift('Team');
                extraTables.forEach(function (table) {
                    if (CONTROLLED_TABLES.indexOf(table) !== -1 && requestedTables.indexOf(table) === -1) {
                        requestedTables.push(table);
                    }
                });
                await Promise.all(requestedTables.map(async function (table) {
                    if (table === 'Team') return;
                    if (existingTables.indexOf(table) === -1) {
                        data[table] = [];
                        return;
                    }
                    data[table] = columnarToRows(await grist.docApi.fetchTable(table));
                }));
                var loadedSnapshot = createSnapshot(data, identityState.actor);
                if (publish) {
                    snapshot = loadedSnapshot;
                    valid = true;
                }
                return loadedSnapshot;
                } catch (error) {
                    var identity = { identified: false, status: 'PERMISSION_DATA_UNAVAILABLE', memberId: null, member: null, isAdmin: false };
                    var unavailableSnapshot = createSnapshot({}, identity);
                    if (publish) {
                        snapshot = unavailableSnapshot;
                        valid = true;
                    }
                    if (typeof options.onError === 'function') options.onError(error);
                    if (typeof options.onIdentity === 'function') options.onIdentity(identity);
                    return unavailableSnapshot;
                }
            })();
            loading = request;
            try {
                return await request;
            } finally {
                if (loading === request) loading = null;
            }
        }

        async function authorizeIdentityProbe(actions) {
            var hasProbeAction = Array.isArray(actions) && actions.some(function (action) {
                return Array.isArray(action) && action[1] === 'TaskFlowIdentityProbe';
            });
            if (!hasProbeAction) return null;
            if (actions.length !== 1 || !Array.isArray(actions[0])) {
                return deny('IDENTITY_PROBE_BATCH_FORBIDDEN', 'La sonde d’identité doit être exécutée seule.');
            }

            var action = actions[0];
            var currentUser = await getCurrentGristUser(grist);
            var currentUserId = normalizeId(currentUser && currentUser.userId);
            if (currentUserId === null) {
                return deny('IDENTITY_PROBE_USER_UNAVAILABLE', 'L’identifiant du compte Grist est indisponible.');
            }

            if (action[0] === 'AddRecord') {
                var fields = action[3];
                var nonce = fields && typeof fields.nonce === 'string' ? fields.nonce.trim() : '';
                if (fields && hasExactFields(fields, ['gristUserId', 'nonce']) &&
                    normalizeId(fields.gristUserId) === currentUserId && nonce.length > 0 && nonce.length <= 200) {
                    return { allowed: true, code: 'IDENTITY_PROBE_CREATE_ALLOWED', checkedActions: 1, identityProbe: true };
                }
                return deny('IDENTITY_PROBE_CREATE_FORBIDDEN', 'La sonde d’identité ne correspond pas au compte Grist courant.');
            }

            if (action[0] === 'RemoveRecord') {
                var probeId = normalizeId(action[2]);
                if (probeId === null) return deny('IDENTITY_PROBE_DELETE_FORBIDDEN', 'La sonde d’identité à supprimer est invalide.');
                try {
                    var probeRows = columnarToRows(await grist.docApi.fetchTable('TaskFlowIdentityProbe'));
                    var probe = probeRows.find(function (row) { return normalizeId(row && row.id) === probeId; }) || null;
                    if (probe && normalizeId(probe.gristUserId) === currentUserId) {
                        return { allowed: true, code: 'IDENTITY_PROBE_DELETE_ALLOWED', checkedActions: 1, identityProbe: true };
                    }
                } catch (error) {
                    return deny('IDENTITY_PROBE_DATA_UNAVAILABLE', 'La sonde d’identité ne peut pas être vérifiée.');
                }
                return deny('IDENTITY_PROBE_DELETE_FORBIDDEN', 'Vous ne pouvez supprimer que votre propre sonde d’identité.');
            }

            return deny('IDENTITY_PROBE_MUTATION_FORBIDDEN', 'Cette mutation de la sonde d’identité n’est pas autorisée.');
        }

        async function authorize(actions) {
            var probeDecision = await authorizeIdentityProbe(actions);
            if (probeDecision) return probeDecision;
            if (Array.isArray(actions) && actions.length === 1) {
                var action = actions[0];
                if (Array.isArray(action) && action[0] === 'UpdateRecord' && action[1] === 'Team') {
                    var claim = await identityRuntime.buildClaim(action[2]);
                    if (isExactIdentityClaimAction(actions, claim)) {
                        return {
                            allowed: true,
                            code: 'IDENTITY_CLAIM_ALLOWED',
                            checkedActions: 1,
                            identityClaim: true
                        };
                    }
                }
            }
            var authorizationSnapshot = await refresh({
                force: true,
                tables: permissionTablesForActions(actions),
                publish: false
            });
            return authorizeMutationBatch(authorizationSnapshot, actions);
        }

        return {
            refresh: refresh,
            authorize: authorize,
            invalidate: function () { valid = false; identityRuntime.invalidate(); },
            getSnapshot: function () { return snapshot; },
            getActor: function () {
                return identityRuntime.getActor ? identityRuntime.getActor() : (snapshot && snapshot.actor);
            },
            getIdentityRuntime: function () { return identityRuntime; }
        };
    }

    var api = {
        CONTROLLED_TABLES: CONTROLLED_TABLES,
        PERMISSION_DATA_TABLES: PERMISSION_DATA_TABLES,
        OPTIONAL_PERMISSION_DATA_TABLES: OPTIONAL_PERMISSION_DATA_TABLES,
        permissionTablesForActions: permissionTablesForActions,
        RECORD_ACTIONS: RECORD_ACTIONS,
        SCHEMA_ACTIONS: SCHEMA_ACTIONS,
        SCHEMA_METADATA_TABLES: SCHEMA_METADATA_TABLES,
        normalizeId: normalizeId,
        normalizeRefList: normalizeRefList,
        columnarToRows: columnarToRows,
        duplicateGristUserIds: duplicateGristUserIds,
        resolveActorIdentity: resolveActorIdentity,
        createSnapshot: createSnapshot,
        isProjectOwner: isProjectOwner,
        isDirectManagerOfProjectOwner: isDirectManagerOfProjectOwner,
        isOperationalTaskAssignee: isOperationalTaskAssignee,
        isTaskAssignee: isTaskAssignee,
        isActivePlanningAssignment: isActivePlanningAssignment,
        hasActivePlanningAssignment: hasActivePlanningAssignment,
        isActionOwner: isActionOwner,
        canSelectTaskForAction: canSelectTaskForAction,
        listActionTaskCandidates: listActionTaskCandidates,
        canCreateProject: canCreateProject,
        canUpdateProject: canUpdateProject,
        canCreateTask: canCreateTask,
        canUpdateTask: canUpdateTask,
        canDeleteTask: canDeleteTask,
        canCreateAction: canCreateAction,
        canUpdateAction: canUpdateAction,
        canDeleteAction: canDeleteAction,
        canCreateSheet: canCreateSheet,
        canUpdateSheet: canUpdateSheet,
        canCreateTimeEntry: canCreateTimeEntry,
        canUpdateTimeEntry: canUpdateTimeEntry,
        canDeleteTimeEntry: canDeleteTimeEntry,
        canMutateUserFilters: canMutateUserFilters,
        authorizeRecordMutation: authorizeRecordMutation,
        authorizeMutationBatch: authorizeMutationBatch,
        decodeJwtPayload: decodeJwtPayload,
        getCurrentGristUser: getCurrentGristUser,
        isExactIdentityClaimAction: isExactIdentityClaimAction,
        createGristPermissionRuntime: createGristPermissionRuntime
    };

    global.TaskFlowPermissions = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;

})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
