/**
 * CRA Time Entry Controller — Logique métier pour la saisie des temps dans le CRA
 * 
 * CONTRATS EXPLICITES (Phase 2) :
 * =================================
 * 1. heuresPrevues = LECTURE SEULE (provient du planning canonique)
 * 2. heures = EDITABLE (réalisé saisi par l'utilisateur)
 * 3. affectation + date = CLÉ CANONIQUE pour retrouver une TimeEntry
 * 4. record ID Grist doit être CONSERVÉ dans toutes les opérations
 * 5. Feuille soumis/validée/submitted/validated = VERROUILLÉE
 * 6. AUCUNE écriture dans MemberDailyCapacities
 * 7. AUCUNE écriture dans TaskAssignments.heuresAllouees
 * 8. AUCUN déclenchement du moteur de planification depuis le CRA
 * 9. Création d'une TimeEntry uniquement si aucune ligne n'existe pour affectation+date
 * 10. Mise à jour minimale : ne renvoyer que les champs modifiés dans UpdateRecord
 * 
 * Ce module centralise la logique critique de saisie des temps pour :
 * - Résoudre les affectations actives
 * - Identifier la ligne TimeEntry éditable sans ambiguïté
 * - Déterminer si une ligne peut être supprimée
 * - Protéger les lignes planifiées contre la suppression
 * 
 * Testable indépendamment du widget CRA.
 */

'use strict';

// Le contrôleur est aussi chargé directement par cra.html, avant le bundle.
// En Node, il importe le module ; dans le navigateur, il le récupère une fois
// que le bundle CRA a exposé TaskFlowCra.calendar. Les opérations de saisie
// arrivent après ce chargement et ne dépendent donc jamais de Date.setDate().
let civilDate = null;
let timesheetValidator = null;
let documentTimeSettings = null;
if (typeof module !== 'undefined' && module.exports) {
  civilDate = require('../../calendar/civil-date');
  timesheetValidator = require('../../timesheets/timesheet-validator');
  documentTimeSettings = require('../../time/taskflow-time-settings');
}

function getCivilDate() {
  if (civilDate) return civilDate;
  if (
    typeof globalThis !== 'undefined' &&
    globalThis.TaskFlowCra &&
    globalThis.TaskFlowCra.calendar
  ) {
    return globalThis.TaskFlowCra.calendar;
  }
  throw new Error('Calendrier civil CRA indisponible.');
}

function getTimesheetValidator() {
  if (timesheetValidator) return timesheetValidator;
  if (
    typeof globalThis !== 'undefined' &&
    globalThis.TaskFlowCra &&
    globalThis.TaskFlowCra.validator
  ) {
    return globalThis.TaskFlowCra.validator;
  }
  return null;
}

function getDocumentTimeSettings() {
  if (documentTimeSettings) return documentTimeSettings;
  if (typeof globalThis !== 'undefined' && globalThis.TaskFlowTimeSettings) {
    return globalThis.TaskFlowTimeSettings;
  }
  return null;
}

// Défense en profondeur : le widget coalesce les clics rapides, mais le
// contrôleur reste le dernier rempart pour tout appel direct dans la même
// iframe. Une opération concurrente sur la même cellule ne doit jamais créer
// une seconde TimeEntry depuis le même snapshot.
const pendingCellWrites = new Map();

function cellWriteKey(input) {
  if (!input) return null;
  const taskId = Number(input.taskId);
  const personId = Number(input.personId);
  const dateIso = String(input.dateIso || '');
  if (!Number.isFinite(taskId) || !Number.isFinite(personId) || !dateIso) return null;
  return `${personId}:${taskId}:${dateIso}`;
}

/**
 * Résout l'affectation active pour une tâche et une personne données
 * 
 * CONTRAT :
 * - Une affectation est active si actif !== false
 * - Pour le mode uniforme : la date saisie doit être dans [dateDebut, dateFin]
 * - Pour le mode ponctuel : la date saisie doit être dans les dates du projet parent
 * - Retourne 'missing' si aucune affectation active
 * - Retourne 'found' avec l'affectation unique si une seule correspond
 * - Retourne 'ambiguous' si plusieurs affectations actives (blocage)
 * 
 * PHASE 1.1.3 - SENSIBLE À LA DATE :
 * - Ajout du paramètre dateIso
 * - Vérification que dateDebut <= date <= dateFin (mode uniforme)
 * - Empêche de rattacher une saisie à une affectation terminée
 * 
 * PHASE B — MODE PONCTUEL :
 * - Si modeRepartition = 'ponctuel', la fenêtre de saisie est étendue
 * - La date doit être dans les dates du projet parent (à fournir en contexte)
 * - Si les dates du projet ne sont pas disponibles, utiliser les dates de l'affectation
 * 
 * @param {number} taskId - ID de la tâche
 * @param {number} personId - ID de la personne
 * @param {string} dateIso - Date ISO (YYYY-MM-DD) à vérifier
 * @param {Array} assignments - Toutes les affectations (TaskAssignments)
 * @param {Object} [context] - Contexte optionnel avec projectStartDate, projectEndDate
 * @returns {{ status: 'found' | 'missing' | 'ambiguous', assignment: null | object, assignments: Array }}
 */
function resolveActiveAssignment(taskId, personId, dateIso, assignments, context) {
  context = context || {};
  
  const dateObj = parseStrictIsoDate(dateIso);
  if (!dateObj) {
    return {
      status: 'invalid',
      assignment: null,
      assignments: [],
      code: 'INVALID_ENTRY_DATE'
    };
  }
  
  // ÉTAPE 1 : Filtrer les affectations par tâche, membre et actif
  const candidateAssignments = (assignments || []).filter(a => {
    if (a.actif === false) return false;
    if (a.tache !== taskId || a.membre !== personId) return false;
    return true;
  });
  
  // ÉTAPE 2 : Vérifier si une affectation candidate a un mode invalide
  const validModes = ['uniforme', 'ponctuel'];
  const hasInvalidMode = candidateAssignments.some(a => {
    // Absence de mode = uniforme (rétrocompatibilité)
    if (!a.modeRepartition) return false;
    return !validModes.includes(a.modeRepartition);
  });
  
  if (hasInvalidMode) {
    return {
      status: 'invalid',
      assignment: null,
      assignments: candidateAssignments,
      code: 'INVALID_DISTRIBUTION_MODE'
    };
  }
  
  // ÉTAPE 3 : Filtrer par date selon le mode
  const activeAssignments = candidateAssignments.filter(a => {
    // Rétrocompatibilité : absence de mode = uniforme
    const mode = a.modeRepartition || 'uniforme';
    
    // PHASE B — MODE PONCTUEL
    const isPonctuel = (mode === 'ponctuel');
    
    // Calculer les bornes effectives
    let lowerBound = null;
    let upperBound = null;
    
    if (isPonctuel) {
      // Mode ponctuel : priorité aux dates du projet
      const projectStart = context.projectStartDate ? gristDateKey(context.projectStartDate) : null;
      const projectEnd = context.projectEndDate ? gristDateKey(context.projectEndDate) : null;
      
      if (projectStart) lowerBound = projectStart;
      if (projectEnd) upperBound = projectEnd;
      
      // Fallback sur dates affectation si projet indisponible
      if (!lowerBound && a.dateDebut != null) {
        const assignmentStart = gristDateKey(a.dateDebut);
        if (assignmentStart) lowerBound = assignmentStart;
      }
      if (!upperBound && a.dateFin != null) {
        const assignmentEnd = gristDateKey(a.dateFin);
        if (assignmentEnd) upperBound = assignmentEnd;
      }
    } else {
      // Mode uniforme : bornes = dates affectation
      if (a.dateDebut != null) {
        const assignmentStart = gristDateKey(a.dateDebut);
        if (assignmentStart) lowerBound = assignmentStart;
      }
      if (a.dateFin != null) {
        const assignmentEnd = gristDateKey(a.dateFin);
        if (assignmentEnd) upperBound = assignmentEnd;
      }
    }
    
    // Rejeter si aucune borne connue
    if (lowerBound === null && upperBound === null) {
      return false;
    }
    
    // Vérifier la date par rapport aux bornes
    if (lowerBound !== null && dateIso < lowerBound) {
      return false;
    }
    if (upperBound !== null && dateIso > upperBound) {
      return false;
    }
    
    // MODE PONCTUEL SEULEMENT : Vérifier que ce n'est pas un week-end
    if (isPonctuel && !context.allowWeekends) {
      if (dateObj.dayOfWeek === 6 || dateObj.dayOfWeek === 7) {
        return false;
      }
    }
    
    return true;
  });
  
  if (activeAssignments.length === 0) {
    return {
      status: 'missing',
      assignment: null,
      assignments: []
    };
  }
  
  if (activeAssignments.length === 1) {
    return {
      status: 'found',
      assignment: activeAssignments[0],
      assignments: activeAssignments
    };
  }
  
  // Plusieurs affectations actives = ambiguïté bloquante
  return {
    status: 'ambiguous',
    assignment: null,
    assignments: activeAssignments
  };
}

/**
 * Résout la ligne TimeEntry éditable pour une cellule donnée
 * 
 * CONTRAT (CLÉ CANONIQUE) :
 * - La clé principale est : affectation + membre + date (si affectation présente)
 * - Fallback : tache + membre + date (pour données legacy sans affectation)
 * - Priorité à l'entrée avec affectation correspondante
 * - Retourne 'multiple' en cas d'ambiguïté non résolue (blocage)
 * - CRITIQUE : Ne jamais retourner une entrée d'une autre tâche ou affectation
 * 
 * @param {Array} entries - Toutes les TimeEntries
 * @param {number} taskId - ID de la tâche
 * @param {string} dateIso - Date ISO (YYYY-MM-DD)
 * @param {number} personId - ID de la personne
 * @param {object|null} activeAssignment - Affectation active (ou null)
 * @returns {{ status: 'found' | 'multiple' | 'none', entry: null | object, entries: Array }}
 */
function resolveEditableCellEntry(entries, taskId, dateIso, personId, activeAssignment) {
  // ÉTAPE 1 : Filtrer par membre + date (critères de base)
  const candidates = (entries || []).filter(e => {
    const entryDate = gristDateKey(e.date);
    return e.membre === personId && entryDate === dateIso;
  });
  
  if (candidates.length === 0) {
    return {
      status: 'none',
      entry: null,
      entries: []
    };
  }
  
  // ÉTAPE 2 : Si une affectation active est présente, l'utiliser comme clé principale
  if (activeAssignment && activeAssignment.id) {
    // Filtrer les entrées qui correspondent EXACTEMENT à l'affectation active
    const matchingAssignmentEntries = candidates.filter(e => e.affectation === activeAssignment.id);
    
    if (matchingAssignmentEntries.length === 1) {
      // Cas nominal : une seule entrée avec la bonne affectation
      return {
        status: 'found',
        entry: matchingAssignmentEntries[0],
        entries: candidates
      };
    }
    
    if (matchingAssignmentEntries.length > 1) {
      // ERREUR : plusieurs entrées avec la même affectation (doublon)
      return {
        status: 'multiple',
        entry: null,
        entries: matchingAssignmentEntries,
        reason: 'MULTIPLE_ASSIGNMENT_ENTRIES'
      };
    }
    
    // ÉTAPE 3 : Aucune entrée avec la bonne affectation
    // Chercher des entrées legacy SANS affectation ET de la MÊME TÂCHE
    const sameTaskLegacyEntries = candidates.filter(e => {
      return e.tache === taskId && (e.affectation === null || e.affectation === 0 || e.affectation === undefined);
    });
    
    if (sameTaskLegacyEntries.length === 1) {
      // Entrée legacy trouvée pour la même tâche, peut être mise à jour
      return {
        status: 'found',
        entry: sameTaskLegacyEntries[0],
        entries: candidates,
        isLegacy: true
      };
    }
    
    if (sameTaskLegacyEntries.length > 1) {
      // Plusieurs entrées legacy pour la même tâche : ambiguïté
      return {
        status: 'multiple',
        entry: null,
        entries: sameTaskLegacyEntries,
        reason: 'MULTIPLE_LEGACY_ENTRIES'
      };
    }
    
    // CRITIQUE : Aucune entrée correspondant à l'affectation active ou à la tâche
    // Ne surtout PAS retourner une entrée d'une autre affectation ou tâche
    return {
      status: 'none',
      entry: null,
      entries: []
    };
  }
  
  // ÉTAPE 4 : Pas d'affectation active, utiliser tache comme fallback
  const taskCandidates = candidates.filter(e => e.tache === taskId);
  
  if (taskCandidates.length === 1) {
    return {
      status: 'found',
      entry: taskCandidates[0],
      entries: candidates
    };
  }
  
  if (taskCandidates.length > 1) {
    // Vérifier s'il y a une entrée sans affectation
    const noAssignmentEntries = taskCandidates.filter(e => e.affectation === null || e.affectation === 0 || e.affectation === undefined);
    
    if (noAssignmentEntries.length === 1) {
      return {
        status: 'found',
        entry: noAssignmentEntries[0],
        entries: candidates,
        isLegacy: true
      };
    }
    
    return {
      status: 'multiple',
      entry: null,
      entries: taskCandidates,
      reason: 'MULTIPLE_TASK_ENTRIES'
    };
  }
  
  // Aucun candidat pour cette tâche
  return {
    status: 'none',
    entry: null,
    entries: []
  };
}

/**
 * Vérifie si une ligne TimeEntry vide peut être supprimée
 * @param {object} entry - Ligne TimeEntry à vérifier
 * @returns {boolean} true si la ligne peut être supprimée
 */
function canDeleteEmptyManualEntry(entry) {
  if (!entry) return false;
  
  // Une ligne avec affectation ne doit jamais être supprimée par le CRA
  if (entry.affectation != null && entry.affectation !== 0) return false;
  
  // Une ligne avec des heures prévues ne doit jamais être supprimée
  if ((Number(entry.heuresPrevues) || 0) > 0) return false;
  
  // Une ligne avec des champs de planning ne doit jamais être supprimée
  if (entry.capaciteJour != null && entry.capaciteJour !== 0) return false;
  if ((Number(entry.revisionPlan) || 0) > 0) return false;
  if ((Number(entry.capaciteTheorique) || 0) > 0) return false;
  if ((Number(entry.capaciteDisponible) || 0) > 0) return false;
  
  // Une ligne liée à une feuille ne doit jamais être supprimée
  if (entry.feuille != null && entry.feuille !== 0) return false;
  
  // Une ligne avec description ou imputation ne doit pas être supprimée
  if ((entry.description && entry.description.trim()) || (entry.imputation && entry.imputation.trim())) return false;
  
  // Ligne manuelle complètement vide : suppression autorisée
  return true;
}

/**
 * Vérifie si une ligne contient des informations de planning
 * @param {object} entry - Ligne TimeEntry à vérifier
 * @returns {boolean} true si la ligne contient des champs de planning
 */
function hasPlanningFields(entry) {
  if (!entry) return false;
  
  return (
    (entry.affectation != null && entry.affectation !== 0) ||
    (Number(entry.heuresPrevues) || 0) > 0 ||
    (entry.capaciteJour != null && entry.capaciteJour !== 0) ||
    (Number(entry.revisionPlan) || 0) > 0 ||
    (Number(entry.capaciteTheorique) || 0) > 0 ||
    (Number(entry.capaciteDisponible) || 0) > 0
  );
}

/**
 * Vérifie si une ligne est liée à une feuille
 * @param {object} entry - Ligne TimeEntry à vérifier
 * @returns {boolean} true si la ligne est liée à une feuille
 */
function hasSheetLink(entry) {
  if (!entry) return false;
  return entry.feuille != null && entry.feuille !== 0;
}

/**
 * Détermine l'action à effectuer sur une TimeEntry lors d'une saisie
 * 
 * CONTRATS DE SAUVEGARDE :
 * - UPDATE : ne renvoyer QUE { heures: nouvelleValeur } (minimaliste)
 * - CREATE : inclure affectation OBLIGATOIRE, heuresPrevues = 0 par défaut
 * - DELETE : uniquement si ligne manuelle vide (pas d'affectation, pas de planning)
 * - JAMAIS modifier heuresPrevues, affectation, capaciteJour, revisionPlan dans un update
 * 
 * PHASE 1.1.4 - INTERDICTION CRÉATION SANS AFFECTATION :
 * - Si aucune affectation et pas de ligne existante : blocage
 * - Les lignes legacy existantes peuvent être éditées
 * - Mais aucune nouvelle ligne sans affectation ne peut être créée
 * 
 * @param {object|null} existingEntry - Ligne existante (ou null)
 * @param {number} actualHours - Heures réelles saisies
 * @param {object|null} activeAssignment - Affectation active (ou null)
 * @param {object|null} currentSheet - Feuille actuelle (ou null)
 * @param {boolean} hasPlanningData - true si la ligne a des champs de planning
 * @returns {{ action: 'update' | 'create' | 'delete' | 'none' | 'blocked', fields: object|null, reason: string }}
 */
function determineEntryAction(existingEntry, actualHours, activeAssignment, currentSheet, hasPlanningData) {
  actualHours = normalizedCraHours(actualHours);

  // ============================================================================
  // CAS 1 : LIGNE EXISTANTE - MISE À JOUR
  // ============================================================================
  if (existingEntry && existingEntry.id) {
    // Remise à zéro
    if (actualHours <= 0) {
      if (hasPlanningData || hasSheetLink(existingEntry)) {
        // CONTRAT : Ligne planifiée ou liée à une feuille
        // → Ne jamais supprimer, mettre heures à 0 uniquement
        // → heuresPrevues, capaciteJour, revisionPlan restent inchangés
        return {
          action: 'update',
          fields: { heures: 0 },
          reason: 'ZERO_PLANNED_OR_SHEET_ENTRY'
        };
      } else if (canDeleteEmptyManualEntry(existingEntry)) {
        // CONTRAT : Ligne manuelle complètement vide
        // → Suppression autorisée (aucune information de planning)
        return {
          action: 'delete',
          fields: null,
          reason: 'DELETE_EMPTY_MANUAL_ENTRY'
        };
      } else {
        // CONTRAT : Ligne manuelle avec description/imputation
        // → Mettre heures à 0, conserver les autres champs
        return {
          action: 'update',
          fields: { heures: 0 },
          reason: 'ZERO_MANUAL_ENTRY_WITH_DATA'
        };
      }
    } else {
      // ========================================================================
      // CAS NOMINAL : SAISIE POSITIVE SUR LIGNE EXISTANTE
      // ========================================================================
      // CONTRAT : Ne modifier QUE le champ 'heures'
      // - heuresPrevues reste inchangé (lecture seule)
      // - affectation reste inchangée
      // - capaciteJour, capaciteTheorique, capaciteDisponible restent inchangés
      // - revisionPlan reste inchangé
      // - description, imputation restent inchangés
      return {
        action: 'update',
        fields: { heures: actualHours },
        reason: 'UPDATE_EXISTING_ENTRY'
      };
    }
  }
  
  // ============================================================================
  // CAS 2 : NOUVELLE LIGNE - CRÉATION
  // ============================================================================
  if (actualHours > 0) {
    // PHASE 1.1.4 : INTERDICTION CRÉATION SANS AFFECTATION
    // Une nouvelle ligne ne peut être créée que si une affectation active existe
    if (!activeAssignment || !activeAssignment.id) {
      return {
        action: 'blocked',
        fields: null,
        reason: 'MISSING_ACTIVE_ASSIGNMENT'
      };
    }
    
    const fields = {
      heures: actualHours
    };
    
    // Rattacher à l'affectation active (OBLIGATOIRE)
    fields.affectation = activeAssignment.id;
    
    // Rattacher à la feuille si elle existe
    if (currentSheet && currentSheet.id) {
      fields.feuille = currentSheet.id;
    }
    
    // NOTE : heuresPrevues n'est PAS initialisé ici
    // Il sera positionné par le moteur de planification si nécessaire
    return {
      action: 'create',
      fields,
      reason: 'CREATE_NEW_ENTRY'
    };
  }
  
  // ============================================================================
  // CAS 3 : AUCUNE ACTION NÉCESSAIRE
  // ============================================================================
  return {
    action: 'none',
    fields: null,
    reason: 'NO_ACTION_NEEDED'
  };
}

/**
 * Vérifie si une semaine est verrouillée pour une personne donnée
 * 
 * CONTRAT DE VERROUILLAGE :
 * - Statuts verrouillés : 'soumis', 'valide', 'correction_manager' et alias anglais
 * - Statuts éditables : 'brouillon', 'rejete', 'draft', 'rejected'
 * - Une feuille soumise ou validée bloque toute saisie
 * - Une feuille rejetée redevient éditable (retour en brouillon)
 * 
 * @param {number} personId - ID de la personne
 * @param {string} weekStart - Date de début de semaine (YYYY-MM-DD)
 * @param {Array} sheets - Toutes les feuilles (Feuilles)
 * @returns {{ locked: boolean, sheet: null | object, reason: string }}
 */
function isPersonWeekLocked(personId, weekStart, sheets) {
  if (!personId || !weekStart) {
    return {
      locked: false,
      sheet: null,
      reason: 'MISSING_PARAMS'
    };
  }
  
  const canonicalWeekStart = weekStartIsoFromDateIso(weekStart);
  if (!canonicalWeekStart) {
    return {
      locked: false,
      sheet: null,
      reason: 'INVALID_WEEK'
    };
  }

  const sheet = (sheets || []).find(s => {
    const sheetDate = weekStartIsoFromDateIso(gristDateKey(s.semaine));
    return s.membre === personId && sheetDate === canonicalWeekStart;
  });
  
  if (!sheet) {
    return {
      locked: false,
      sheet: null,
      reason: 'NO_SHEET'
    };
  }
  
  const status = String(sheet.statut || '').trim().toLowerCase();
  const lockedStatuses = [
    'soumis',
    'valide',
    'submitted',
    'validated',
    'correction_manager',
    'manager_correction'
  ];
  
  if (lockedStatuses.includes(status)) {
    return {
      locked: true,
      sheet,
      reason: 'SHEET_' + status.toUpperCase()
    };
  }
  
  return {
    locked: false,
    sheet,
    reason: 'SHEET_' + status
  };
}

/**
 * Convertit une date locale (ms) vers une clé ISO YYYY-MM-DD
 * Utilise la date locale sans conversion UTC pour éviter les décalages de fuseau
 * @param {number} ms - Timestamp en millisecondes
 * @returns {string} Date ISO YYYY-MM-DD
 */
function localDayKeyFromMs(ms) {
  return getCivilDate().isoDateFromEpochMs(ms, getCivilDate().DEFAULT_TIME_ZONE);
}

/**
 * Parse une date ISO de manière stricte
 * Rejette les dates civiles invalides (2026-02-31, 2026-02-29 non bissextile, etc.)
 * @param {string} dateIso - Date ISO (YYYY-MM-DD)
 * @returns {Temporal.PlainDate|null} Date civile ou null si invalide
 */
function parseStrictIsoDate(dateIso) {
  return getCivilDate().parseIsoDate(dateIso);
}

/**
 * Calcule le lundi de la semaine ISO pour une date donnée
 * @param {string} dateIso - Date ISO (YYYY-MM-DD)
 * @returns {string|null} Lundi de la semaine (YYYY-MM-DD) ou null si invalide
 */
function weekStartIsoFromDateIso(dateIso) {
  return getCivilDate().startOfIsoWeek(dateIso);
}

/**
 * Convertit une date ISO vers un timestamp Grist en secondes
 * @param {string} dateIso - Date ISO (YYYY-MM-DD)
 * @returns {number|null} Timestamp en secondes ou null si invalide
 */
function gristDateFromIso(dateIso) {
  const epochMs = getCivilDate().epochMsAtUtcMidnight(dateIso);
  return epochMs === null ? null : Math.floor(epochMs / 1000);
}

/**
 * Convertit une table Grist colonnaire en lignes sans dépendre du loader UI.
 */
function columnarTableToRows(table) {
  if (!table || !Array.isArray(table.id)) return [];
  const columns = Object.keys(table);
  return table.id.map(function(_, index) {
    const row = {};
    columns.forEach(function(column) {
      row[column] = Array.isArray(table[column]) ? table[column][index] : undefined;
    });
    return row;
  });
}

/**
 * Indique si l'acteur peut saisir directement dans la feuille d'une personne.
 *
 * Ce contrôle concerne uniquement le mode de saisie normal. Les feuilles
 * soumises ou validées restent protégées par isPersonWeekLocked() et passent
 * par le workflow de correction manager.
 */
function canDirectEditPersonSheet(actorMemberId, actorIsAdmin, personId) {
  const actorId = Number(actorMemberId);
  const targetId = Number(personId);

  if (
    !Number.isInteger(actorId) || actorId <= 0 ||
    !Number.isInteger(targetId) || targetId <= 0
  ) {
    return false;
  }

  return Boolean(actorIsAdmin) || actorId === targetId;
}

/**
 * Extrait l'ID d'un enregistrement ajouté depuis le résultat de applyUserActions
 * @param {*} result - Résultat brut de applyUserActions
 * @returns {number|null} ID numérique ou null si extraction échoue
 */
function extractAddedRecordId(result) {
  let value = result;

  if (
    value &&
    Array.isArray(value.retValues) &&
    value.retValues.length > 0
  ) {
    value = value.retValues[0];
  } else if (
    value &&
    Array.isArray(value.id) &&
    value.id.length > 0
  ) {
    value = value.id[0];
  } else if (Array.isArray(value)) {
    value = value[0];
  }

  if (
    value &&
    typeof value === 'object' &&
    value.id !== undefined
  ) {
    value = value.id;
  }

  const id = Number(value);

  return (
    Number.isInteger(id) &&
    id > 0
  )
    ? id
    : null;
}

/**
 * Convertit une date Grist (secondes Unix) vers une clé ISO YYYY-MM-DD
 * Les dates Grist sont stockées en secondes Unix mais représentent un jour civil
 * @param {*} value - Valeur Grist (nombre de secondes ou string ISO)
 * @returns {string|null} Date ISO YYYY-MM-DD ou null
 */
function gristDateKey(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  
  return getCivilDate().isoDateFromGrist(value);
}

/**
 * Helper : vérifie si une valeur est numérique valide (TODO 14)
 */
function hasNumericValue(value) {
  return (
    value !== null &&
    value !== undefined &&
    value !== '' &&
    Number.isFinite(Number(value))
  );
}

// ============================================================================
// PHASE 3 - HELPERS MÉTIER : NULL / 0 / PROPOSITION
// ============================================================================

/**
 * Vérifie si une entrée a un réalisé explicitement renseigné
 * CONTRAT : distingue null (aucun réalisé) de 0 (zéro explicite)
 * 
 * @param {Object} entry - TimeEntry
 * @returns {boolean} true si heures est une valeur numérique valide
 */
function hasExplicitActualHours(entry) {
  return (
    Boolean(entry) &&
    entry.heures !== null &&
    entry.heures !== undefined &&
    entry.heures !== '' &&
    Number.isFinite(Number(entry.heures))
  );
}

// Les micro-charges lissées restent utiles au plan de charge, mais ne doivent
// pas préremplir une feuille de temps. Le seuil ne concerne jamais le réalisé
// explicitement renseigné par la personne.
const MINIMUM_CRA_PREFILL_HOURS = 0.5;

function plannedHoursForCra(entry) {
  const plannedHours = Number(entry && entry.heuresPrevues) || 0;
  return plannedHours >= MINIMUM_CRA_PREFILL_HOURS ? plannedHours : 0;
}

function normalizedCraHours(value) {
  const hours = Number(value) || 0;
  return hours > 0 && hours < MINIMUM_CRA_PREFILL_HOURS ? 0 : hours;
}

/**
 * Capacité hebdomadaire contractuelle du membre. Une valeur 0 est valide
 * (absence totale) ; seule une valeur absente ou invalide utilise le repli
 * historique à 35h.
 */
function weeklyCapacityForPerson(personId, team) {
  const member = (team || []).find(function(candidate) {
    return Number(candidate.id) === Number(personId);
  });
  const capacity = Number(member && member.capaciteHebdo);
  return Number.isFinite(capacity) && capacity >= 0 ? capacity : 35;
}

/**
 * Vérifie la capacité hebdomadaire après remplacement de la cellule en cours.
 * Les lignes seulement planifiées ne participent pas au total : seul `heures`
 * explicitement saisi est du réalisé.
 */
function validateWeeklyActualHours(params) {
  const {
    personId,
    weekStartIso,
    entries,
    team,
    existingEntry,
    candidateHours
  } = params || {};
  const validator = getTimesheetValidator();
  if (!validator || typeof validator.validateWeeklyCapacity !== 'function') {
    return {
      valid: false,
      code: 'TIMESHEET_VALIDATOR_UNAVAILABLE',
      errors: [{ code: 'TIMESHEET_VALIDATOR_UNAVAILABLE' }]
    };
  }

  const targetId = existingEntry && Number(existingEntry.id);
  let targetReplaced = false;
  const weeklyEntries = [];
  for (const entry of entries || []) {
    if (Number(entry.membre) !== Number(personId)) continue;
    if (weekStartIsoFromDateIso(gristDateKey(entry.date)) !== weekStartIso) continue;

    if (Number.isFinite(targetId) && Number(entry.id) === targetId) {
      weeklyEntries.push({ actualHours: candidateHours });
      targetReplaced = true;
    } else if (hasExplicitActualHours(entry)) {
      weeklyEntries.push({ actualHours: Number(entry.heures) });
    }
  }

  if (!targetReplaced && candidateHours > 0) {
    weeklyEntries.push({ actualHours: candidateHours });
  }

  const result = validator.validateWeeklyCapacity(
    weeklyEntries,
    weeklyCapacityForPerson(personId, team)
  );
  return Object.assign({
    code: result.valid ? null : (result.errors[0] && result.errors[0].code)
  }, result);
}

/**
 * Vérifie le total réalisé d'un jour après remplacement de la cellule en
 * cours. La limite est documentaire : une journée vaut toujours au plus
 * `hoursPerDay`, indépendamment de la capacité prévisionnelle restante.
 *
 * Les capacités individuelles (temps partiel, absence…) continuent d'être
 * vérifiées par le workflow de soumission ; ce garde empêche ici toute saisie
 * supérieure à une journée de référence, y compris si elle est répartie sur
 * plusieurs tâches.
 */
function validateDailyActualHours(params) {
  const {
    personId,
    dateIso,
    entries,
    existingEntry,
    candidateHours,
    hoursPerDay
  } = params || {};
  const validator = getTimesheetValidator();
  if (!validator || typeof validator.validateWeeklyCapacity !== 'function') {
    return {
      valid: false,
      code: 'TIMESHEET_VALIDATOR_UNAVAILABLE',
      errors: [{ code: 'TIMESHEET_VALIDATOR_UNAVAILABLE' }]
    };
  }

  const timeSettings = getDocumentTimeSettings();
  const normalizedSettings = timeSettings && typeof timeSettings.normalizeSettings === 'function'
    ? timeSettings.normalizeSettings(hoursPerDay === undefined ? null : { hoursPerDay })
    : { hoursPerDay: Number(hoursPerDay) };
  const dailyLimit = Number(normalizedSettings.hoursPerDay);
  if (!Number.isFinite(dailyLimit) || dailyLimit <= 0) {
    return {
      valid: false,
      code: 'DAILY_CAPACITY_INVALID',
      errors: [{ code: 'DAILY_CAPACITY_INVALID' }]
    };
  }

  const targetId = existingEntry && Number(existingEntry.id);
  let targetReplaced = false;
  const dailyEntries = [];
  for (const entry of entries || []) {
    if (Number(entry.membre) !== Number(personId)) continue;
    if (gristDateKey(entry.date) !== dateIso) continue;

    if (Number.isFinite(targetId) && Number(entry.id) === targetId) {
      dailyEntries.push({ actualHours: candidateHours });
      targetReplaced = true;
    } else if (hasExplicitActualHours(entry)) {
      dailyEntries.push({ actualHours: Number(entry.heures) });
    }
  }

  if (!targetReplaced && candidateHours > 0) {
    dailyEntries.push({ actualHours: candidateHours });
  }

  // Le validateur utilise un calcul en centi-heures, commun au plafond
  // hebdomadaire et donc insensible aux imprécisions des flottants.
  const result = validator.validateWeeklyCapacity(dailyEntries, dailyLimit);
  const error = result.errors && result.errors[0];
  return Object.assign({
    code: result.valid ? null : (error && error.code === 'WEEKLY_CAPACITY_EXCEEDED'
      ? 'DAILY_CAPACITY_EXCEEDED'
      : (error && error.code))
  }, result, {
    dailyTotalHours: result.weeklyTotalHours,
    dailyCapacityHours: result.weeklyCapacityHours
  });
}

function hasSuppressedCraPlannedHours(entry) {
  const plannedHours = Number(entry && entry.heuresPrevues) || 0;
  return plannedHours > 0 && plannedHours < MINIMUM_CRA_PREFILL_HOURS;
}

/**
 * Détermine la valeur affichée pour une entrée
 * CONTRAT :
 *   - si réalisé explicite → affiche réalisé
 *   - sinon si heuresPrevues > 0 → affiche proposition
 *   - sinon → 0
 * 
 * @param {Object|null} entry - TimeEntry
 * @returns {number} Valeur à afficher
 */
function effectiveDisplayedHours(entry) {
  if (!entry) {
    return 0;
  }

  if (hasExplicitActualHours(entry)) {
    return normalizedCraHours(entry.heures);
  }

  return plannedHoursForCra(entry);
}

/**
 * Vérifie si la valeur affichée provient du planning (proposition)
 * CONTRAT : est prérempli si :
 *   - pas de réalisé explicite
 *   - heuresPrevues > 0
 * 
 * @param {Object|null} entry - TimeEntry
 * @returns {boolean} true si la valeur est une proposition du planning
 */
function isPrefilledFromPlanning(entry) {
  return (
    Boolean(entry) &&
    !hasExplicitActualHours(entry) &&
    plannedHoursForCra(entry) > 0
  );
}

/**
 * Construit le patch de soumission pour une entrée
 * CONTRAT :
 *   - ajoute feuille si manquante
 *   - matérialise heures uniquement si pas de réalisé explicite
 *   - ne modifie jamais heuresPrevues, affectation, etc.
 * 
 * @param {Object} entry - TimeEntry
 * @param {number} sheetId - ID de la feuille
 * @returns {Object} Patch à appliquer
 */
function buildSubmissionEntryPatch(entry, sheetId) {
  const fields = {};

  // Rattacher à la feuille si pas encore fait
  if (
    entry.feuille == null ||
    entry.feuille === 0
  ) {
    fields.feuille = sheetId;
  }

  // Matérialiser la proposition si pas de réalisé explicite
  if (!hasExplicitActualHours(entry)) {
    fields.heures = plannedHoursForCra(entry);
  }

  return fields;
}

/**
 * Construit l'état d'affichage pour une cellule (plusieurs entrées possibles)
 * CONTRAT :
 *   - actualHours = somme des heures explicitement renseignées
 *   - plannedHours = somme des heuresPrevues
 *   - displayedHours = pour chaque entrée : heures si explicite, sinon heuresPrevues
 *   - isPrefilled = true si au moins une partie vient du planning sans réalisé
 *   - hasDisplayValue = true si displayedHours > 0 OU s'il y a un réalisé explicite (même 0)
 * 
 * @param {Array} entries - TimeEntries de la cellule
 * @returns {Object} État de cellule
 */
function buildCellDisplayState(entries, options) {
  options = options || {};
  const ignorePlanned = options.ignorePlanned === true;
  const virtualZero = options.virtualZero === true;
  if (!entries || entries.length === 0) {
    return {
      actualHours: 0,
      plannedHours: 0,
      displayedHours: 0,
      hasDisplayValue: virtualZero,
      hasExplicitActual: false,
      isPrefilled: false,
      isVirtualZero: virtualZero
    };
  }

  let actualHours = 0;
  let plannedHours = 0;
  let displayedHours = 0;
  let hasExplicitActual = false;
  let isPrefilled = false;
  let hasSuppressedPlannedHours = false;

  for (const entry of entries) {
    const entryActual = hasExplicitActualHours(entry) ? normalizedCraHours(entry.heures) : 0;
    const entryPlanned = ignorePlanned ? 0 : plannedHoursForCra(entry);
    const entryDisplayed = hasExplicitActualHours(entry) ? normalizedCraHours(entry.heures) : entryPlanned;

    actualHours += entryActual;
    plannedHours += entryPlanned;
    displayedHours += entryDisplayed;

    if (hasExplicitActualHours(entry)) {
      hasExplicitActual = true;
    }

    if (!ignorePlanned && isPrefilledFromPlanning(entry)) {
      isPrefilled = true;
    }

    if (!ignorePlanned && !hasExplicitActualHours(entry) && hasSuppressedCraPlannedHours(entry)) {
      hasSuppressedPlannedHours = true;
    }
  }

  // PHASE 5 : hasDisplayValue = true si displayedHours > 0 OU s'il y a un réalisé explicite (même 0)
  // Cela permet d'afficher "0" dans l'input quand l'utilisateur a explicitement saisi 0
  const hasDisplayValue = displayedHours > 0 || hasExplicitActual || virtualZero || hasSuppressedPlannedHours;

  return {
    actualHours,
    plannedHours,
    displayedHours,
    hasDisplayValue,
    hasExplicitActual,
    isPrefilled,
    isVirtualZero: virtualZero && !hasExplicitActual
  };
}

/**
 * Obtient la capacité quotidienne pour une personne et une date (TODO 14)
 * Priorité :
 * 1. MemberDailyCapacities.capaciteDisponible (même si = 0)
 * 2. MemberDailyCapacities.capaciteTheorique
 * 3. Calcul legacy (capaciteHebdo / 5 + indisponibilités)
 * 
 * PHASE 1.1.2 - CORRECTION FORMAT DISPO :
 * - Si ratio > 1, on divise par 100 (ancien format 0-100)
 * - Si ratio <= 1, on utilise tel quel (nouveau format 0-1)
 * - dispo = 0 signifie indisponibilité totale (capacité = 0)
 * 
 * BUG 5 - RETOURNE CAPACITÉ COMPLÈTE :
 * - capacityRecordId : ID de la ligne MemberDailyCapacities
 * - theoreticalCapacity : capaciteTheorique
 * - availableCapacity : capaciteDisponible
 * - capacityRecord : ligne complète pour référence
 * 
 * @param {number} personId - ID de la personne
 * @param {number} dayMs - Timestamp du jour en millisecondes
 * @param {Array} dailyCapacities - Toutes les capacités quotidiennes
 * @param {Array} team - Équipe avec capaciteHebdo
 * @param {Array} availabilities - Indisponibilités
 * @returns {{ 
 *   capacity: number,
 *   theoreticalCapacity: number,
 *   availableCapacity: number,
 *   capacityRecordId: number|null,
 *   capacityRecord: object|null,
 *   source: string,
 *   warning: string|null
 * }}
 */
function dailyCapacityForPersonAndDate(personId, dayMs, dailyCapacities, team, availabilities) {
  const dayKey = localDayKeyFromMs(dayMs);
  
  const personCapacities = (dailyCapacities || []).filter(cap => {
    if (cap.membre !== personId) return false;
    const capDate = gristDateKey(cap.date);
    return capDate === dayKey;
  });
  
  if (personCapacities.length === 0) {
    const member = (team || []).find(m => m.id === personId);
    if (!member) {
      return {
        capacity: 0,
        theoreticalCapacity: 0,
        availableCapacity: 0,
        capacityRecordId: null,
        capacityRecord: null,
        source: 'none',
        warning: 'Membre non trouvé'
      };
    }
    
    const weeklyCapacity = weeklyCapacityForPerson(personId, team);
    let dailyCapacity = weeklyCapacity / 5;
    
    // BUG 4 : Utiliser des clés de dates civiles pour les indisponibilités
    const indispos = (availabilities || []).filter(a => {
      if (a.membre !== personId) return false;
      
      const startKey = gristDateKey(a.dateDebut);
      const endKey = gristDateKey(a.dateFin);
      
      // Comparaison avec bornes inclusives en dates civiles
      if (startKey && dayKey < startKey) return false;
      if (endKey && dayKey > endKey) return false;
      
      return true;
    });
    
    for (const ind of indispos) {
      const ratio = Number(ind.dispo) || 0;
      
      // PHASE 1.1.2 : Corriger format dispo (0-1 vs 0-100)
      const normalizedRatio = ratio > 1 ? ratio / 100 : ratio;
      
      dailyCapacity = dailyCapacity * normalizedRatio;
    }
    
    return {
      capacity: dailyCapacity,
      theoreticalCapacity: dailyCapacity,
      availableCapacity: dailyCapacity,
      capacityRecordId: null,
      capacityRecord: null,
      source: 'legacy',
      warning: null
    };
  }
  
  if (personCapacities.length > 1) {
    console.warn(
      '[CRA] Doublon de capacité quotidienne pour personne ' + personId + ' le ' + dayKey +
      ' (' + personCapacities.length + ' lignes). Utilisation de la révision la plus élevée.'
    );
    
    personCapacities.sort((a, b) => {
      const revDiff = (Number(b.revision) || 0) - (Number(a.revision) || 0);
      if (revDiff !== 0) return revDiff;
      return (b.id || 0) - (a.id || 0);
    });
  }
  
  const cap = personCapacities[0];
  
  // BUG 5 : Retourner la capacité complète avec toutes les informations
  const result = {
    capacity: 0,
    theoreticalCapacity: 0,
    availableCapacity: 0,
    capacityRecordId: cap.id || null,
    capacityRecord: cap,
    source: '',
    warning: personCapacities.length > 1 ? 'Doublon de capacité détecté' : null
  };
  
  if (hasNumericValue(cap.capaciteDisponible)) {
    result.capacity = Number(cap.capaciteDisponible);
    result.availableCapacity = Number(cap.capaciteDisponible);
    result.theoreticalCapacity = Number(cap.capaciteTheorique) || 0;
    result.source = 'daily_available';
    return result;
  }
  
  if (hasNumericValue(cap.capaciteTheorique)) {
    result.capacity = Number(cap.capaciteTheorique);
    result.theoreticalCapacity = Number(cap.capaciteTheorique);
    result.availableCapacity = Number(cap.capaciteTheorique);
    result.source = 'daily_theoretical';
    return result;
  }
  
  // Fallback legacy
  const member = (team || []).find(m => m.id === personId);
  if (member) {
    const legacyCapacity = weeklyCapacityForPerson(personId, team) / 5;
    result.capacity = legacyCapacity;
    result.theoreticalCapacity = legacyCapacity;
    result.availableCapacity = legacyCapacity;
    result.source = 'legacy_fallback';
    result.warning = 'Capacité quotidienne invalide, repli legacy';
    return result;
  }
  
  result.warning = 'Aucune capacité disponible';
  return result;
}

/**
 * Sauvegarde une saisie CRA en suivant le vrai parcours métier
 * 
 * Fonction testable utilisée par setCell() et les tests stateful.
 * 
 * @param {Object} input - Paramètres de saisie
 * @param {number} input.taskId - ID de la tâche
 * @param {number} input.personId - ID de la personne
 * @param {string} input.dateIso - Date ISO (YYYY-MM-DD)
 * @param {number} input.hours - Heures saisies
 * @param {Object} input.dependencies - Dépendances injectées
 * @param {Array} input.dependencies.tasks - Toutes les tâches
 * @param {Array} input.dependencies.projects - Tous les projets
 * @param {Array} input.dependencies.assignments - Toutes les affectations
 * @param {Array} input.dependencies.entries - Toutes les TimeEntries
 * @param {Array} input.dependencies.sheets - Toutes les feuilles
 * @param {Array} input.dependencies.dailyCapacities - Toutes les capacités quotidiennes
 * @param {Array} input.dependencies.team - Équipe
 * @param {Object} input.grist - API Grist injectée (docApi)
 * @param {boolean} [input.allowWeekends=false] - Autoriser les week-ends
 * @returns {Promise<Object>} Résultat structuré
 */
async function saveCraCellChange(input, dependencies) {
  const key = cellWriteKey(input);
  if (key && pendingCellWrites.has(key)) {
    return {
      ok: false,
      action: 'blocked',
      code: 'CELL_WRITE_PENDING'
    };
  }

  const operation = saveCraCellChangeInternal(input, dependencies);
  if (!key) return operation;

  pendingCellWrites.set(key, operation);
  try {
    return await operation;
  } finally {
    if (pendingCellWrites.get(key) === operation) {
      pendingCellWrites.delete(key);
    }
  }
}

async function saveCraCellChangeInternal(input, dependencies) {
  const { taskId, personId, dateIso, hours } = input;
  const {
    tasks,
    projects,
    assignments,
    entries,
    sheets,
    dailyCapacities,
    team,
    timeSettings,
    grist,
    ensureWeeklySheet
  } = dependencies;
  const allowWeekends = input.allowWeekends || false;
  
  if (
    !grist ||
    !grist.docApi ||
    typeof grist.docApi.applyUserActions !== 'function'
  ) {
    return {
      ok: false,
      action: 'blocked',
      code: 'GRIST_API_UNAVAILABLE'
    };
  }
  
  const task = (tasks || []).find(t => t.id === taskId);
  if (!task) {
    return {
      ok: false,
      action: 'blocked',
      code: 'TASK_NOT_FOUND'
    };
  }
  
  const weekStartIso = weekStartIsoFromDateIso(dateIso);

  if (!weekStartIso) {
    return {
      ok: false,
      action: 'blocked',
      code: 'INVALID_ENTRY_DATE'
    };
  }

  // Une correction historique porte d'abord sur la ligne existante. Son
  // affectation peut depuis avoir été désactivée, raccourcie ou supprimée :
  // cela ne doit pas rendre le réalisé déjà saisi impossible à corriger.
  const entryResult = resolveEditableCellEntry(
    entries, taskId, dateIso, personId, null
  );

  if (entryResult.status === 'multiple') {
    return {
      ok: false,
      action: 'blocked',
      code: 'DUPLICATE_TIME_ENTRY'
    };
  }

  const existingEntry = entryResult.entry;
  const hasPlanningData = hasPlanningFields(existingEntry);
  const project = task.projet ? (projects || []).find(p => p.id === task.projet) : null;
  
  const projectContext = {
    projectStartDate: project ? project.dateDebut : null,
    projectEndDate: project ? project.dateFin : null,
    allowWeekends: allowWeekends
  };
  
  let activeAssignment = null;

  // Une nouvelle saisie, contrairement à une correction, doit toujours être
  // couverte par une affectation active et valide à la date demandée.
  if (!existingEntry && Number(hours) > 0) {
    const assignmentResult = resolveActiveAssignment(
      taskId,
      personId,
      dateIso,
      assignments,
      projectContext
    );

    if (assignmentResult.status === 'invalid') {
      return {
        ok: false,
        action: 'blocked',
        code: assignmentResult.code || 'INVALID_DISTRIBUTION_MODE'
      };
    }

    if (assignmentResult.status === 'ambiguous') {
      return {
        ok: false,
        action: 'blocked',
        code: 'AMBIGUOUS_ACTIVE_ASSIGNMENT'
      };
    }

    if (assignmentResult.status === 'missing') {
      return {
        ok: false,
        action: 'blocked',
        code: 'MISSING_ACTIVE_ASSIGNMENT'
      };
    }

    activeAssignment = assignmentResult.assignment;
  } else if (existingEntry && existingEntry.affectation) {
    activeAssignment = (assignments || []).find(function(assignment) {
      return Number(assignment.id) === Number(existingEntry.affectation);
    }) || null;
  }

  // Effacer une cellule déjà vide ne crée ni feuille ni TimeEntry.
  if (!existingEntry && Number(hours) <= 0) {
    return {
      ok: true,
      action: 'none',
      entryId: null,
      assignmentId: null,
      sheetId: null,
      fields: {},
      actionsExecuted: 0
    };
  }

  // Ce contrôle intervient avant toute création de feuille : une saisie
  // refusée ne doit pas produire d'effet de bord dans Feuilles. Le calcul
  // remplace la valeur de la cellule existante au lieu de l'additionner.
  const dailyValidation = validateDailyActualHours({
    personId,
    dateIso,
    entries,
    existingEntry,
    candidateHours: normalizedCraHours(hours),
    hoursPerDay: timeSettings && timeSettings.hoursPerDay
  });
  if (!dailyValidation.valid) {
    return {
      ok: false,
      action: 'blocked',
      code: dailyValidation.code || 'DAILY_CAPACITY_EXCEEDED',
      dailyTotalHours: dailyValidation.dailyTotalHours,
      dailyCapacityHours: dailyValidation.dailyCapacityHours,
      exceededBy: dailyValidation.exceededBy,
      errors: dailyValidation.errors || []
    };
  }

  const weeklyValidation = validateWeeklyActualHours({
    personId,
    weekStartIso,
    entries,
    team,
    existingEntry,
    candidateHours: normalizedCraHours(hours)
  });
  if (!weeklyValidation.valid) {
    return {
      ok: false,
      action: 'blocked',
      code: weeklyValidation.code || 'WEEKLY_CAPACITY_EXCEEDED',
      weeklyTotalHours: weeklyValidation.weeklyTotalHours,
      weeklyCapacityHours: weeklyValidation.weeklyCapacityHours,
      exceededBy: weeklyValidation.exceededBy,
      errors: weeklyValidation.errors || []
    };
  }
  
  let availableSheets = sheets || [];
  let matchingSheets = availableSheets.filter(function(sheet) {
    return (
      Number(sheet.membre) === Number(personId) &&
      weekStartIsoFromDateIso(gristDateKey(sheet.semaine)) === weekStartIso
    );
  });
  
  let currentSheet = null;

  if (existingEntry && existingEntry.feuille) {
    let linkedSheet = availableSheets.find(function(sheet) {
      return Number(sheet.id) === Number(existingEntry.feuille);
    });

    // Le service de création de feuille et la TimeEntry peuvent avoir été
    // écrits juste avant, alors que le cache du widget porte encore sur le
    // snapshot précédent. Une référence absente du cache doit donc être
    // confirmée par Grist avant d'être déclarée supprimée ou inaccessible.
    if (
      !linkedSheet &&
      grist.docApi &&
      typeof grist.docApi.fetchTable === 'function'
    ) {
      try {
        availableSheets = columnarTableToRows(
          await grist.docApi.fetchTable('Feuilles')
        );
        linkedSheet = availableSheets.find(function(sheet) {
          return Number(sheet.id) === Number(existingEntry.feuille);
        });
        matchingSheets = availableSheets.filter(function(sheet) {
          return Number(sheet.membre) === Number(personId) &&
            weekStartIsoFromDateIso(gristDateKey(sheet.semaine)) === weekStartIso;
        });
      } catch (error) {
        return {
          ok: false,
          action: 'blocked',
          code: 'WEEKLY_SHEET_REFRESH_FAILED',
          error: error.message || String(error)
        };
      }
    }

    if (!linkedSheet) {
      return {
        ok: false,
        action: 'blocked',
        code: 'TIME_ENTRY_SHEET_NOT_FOUND',
        sheetId: existingEntry.feuille
      };
    }

    if (
      Number(linkedSheet.membre) !== Number(personId) ||
        weekStartIsoFromDateIso(gristDateKey(linkedSheet.semaine)) !== weekStartIso
    ) {
      return {
        ok: false,
        action: 'blocked',
        code: 'TIME_ENTRY_SHEET_MISMATCH',
        sheetId: linkedSheet.id
      };
    }
  }

  let sheetCreated = false;
  let sheetReconciliation = null;
  
  if (matchingSheets.length === 1) {
    currentSheet = matchingSheets[0];
  } else if (typeof ensureWeeklySheet === 'function') {
    let ensured;
    try {
      ensured = await ensureWeeklySheet({
        grist,
        memberId: personId,
        weekStartIso,
        sheets: availableSheets,
        entries: entries || [],
        createOnlyWhenEntriesExist: false
      });
    } catch (error) {
      return {
        ok: false,
        action: 'blocked',
        code: 'WEEKLY_SHEET_CREATE_FAILED',
        error: error.message || String(error)
      };
    }

    if (!ensured || !ensured.success || !ensured.sheet || !ensured.sheetId) {
      return {
        ok: false,
        action: 'blocked',
        code: (ensured && ensured.code) || 'WEEKLY_SHEET_CREATE_FAILED',
        error: ensured && (ensured.details || ensured.error || ensured.reason)
      };
    }
    currentSheet = ensured.sheet;
    sheetCreated = Boolean(ensured.created);
    sheetReconciliation = ensured.repaired ? {
      removedSheetIds: ensured.removedSheetIds || [],
      relinkedEntryIds: ensured.relinkedEntryIds || []
    } : null;
  } else {
    return {
      ok: false,
      action: 'blocked',
      code: 'MISSING_WEEKLY_SHEET'
    };
  }

  const sheetStatus = String(currentSheet.statut || '').trim().toLowerCase();
  if ([
    'soumis',
    'valide',
    'submitted',
    'validated',
    'correction_manager',
    'manager_correction'
  ].includes(sheetStatus)) {
    return {
      ok: false,
      action: 'blocked',
      code: 'SHEET_LOCKED',
      sheetId: currentSheet.id,
      sheetStatus
    };
  }
  
  let actionResult = determineEntryAction(
    existingEntry, hours, activeAssignment, currentSheet, hasPlanningData
  );
  
  if (actionResult.action === 'blocked') {
    return {
      ok: false,
      action: 'blocked',
      code: actionResult.reason
    };
  }
  
  if (actionResult.action === 'none') {
    return {
      ok: true,
      action: 'none',
      entryId: existingEntry ? existingEntry.id : null,
      assignmentId: activeAssignment ? activeAssignment.id : (existingEntry && existingEntry.affectation) || null,
      sheetId: currentSheet ? currentSheet.id : null,
      sheet: currentSheet || null,
      sheetCreated,
      sheetReconciliation,
      fields: {},
      actionsExecuted: 0
    };
  }
  
  let entryId = existingEntry ? existingEntry.id : null;
  let actionsExecuted = 0;
  
  if (actionResult.action === 'delete' && existingEntry) {
    try {
      await grist.docApi.applyUserActions([
        ['RemoveRecord', 'TimeEntries', existingEntry.id]
      ]);
      actionsExecuted = 1;
    } catch (error) {
      return {
        ok: false,
        action: 'blocked',
        code: 'TIME_ENTRY_WRITE_FAILED',
        error: error.message || String(error),
        actionsExecuted: 0
      };
    }
  } else if (actionResult.action === 'update' && existingEntry) {
    try {
      const updateActions = [];
      const returnedFields = Object.assign({}, actionResult.fields);
      if (!existingEntry.feuille || (
        sheetReconciliation && Number(existingEntry.feuille) !== Number(currentSheet.id)
      )) {
        // Deux actions distinctes sont intentionnelles : la garde ACL vérifie
        // d'abord le rattachement à la feuille, puis l'édition des heures dans
        // le snapshot mis à jour. Cela reste autorisé au propriétaire et à
        // l'admin, sans ouvrir l'édition directe aux autres rôles.
        updateActions.push(['UpdateRecord', 'TimeEntries', existingEntry.id, {
          feuille: currentSheet.id
        }]);
        returnedFields.feuille = currentSheet.id;
      }
      updateActions.push([
        'UpdateRecord', 'TimeEntries', existingEntry.id, actionResult.fields
      ]);
      await grist.docApi.applyUserActions(updateActions);
      actionResult = Object.assign({}, actionResult, { fields: returnedFields });
      entryId = existingEntry.id;
      actionsExecuted = updateActions.length;
    } catch (error) {
      return {
        ok: false,
        action: 'blocked',
        code: 'TIME_ENTRY_WRITE_FAILED',
        error: error.message || String(error),
        actionsExecuted: 0
      };
    }
  } else if (actionResult.action === 'create') {
    const gristDate = gristDateFromIso(dateIso);
    
    if (gristDate === null) {
      return {
        ok: false,
        action: 'blocked',
        code: 'INVALID_ENTRY_DATE'
      };
    }
    
    const dayMs = getCivilDate().epochMsAtUtcMidnight(dateIso);
    if (dayMs === null) {
      return {
        ok: false,
        action: 'blocked',
        code: 'INVALID_ENTRY_DATE'
      };
    }
    const capacityResult = dailyCapacityForPersonAndDate(
      personId,
      dayMs,
      dailyCapacities || [],
      team || [],
      []
    );
    
    const fieldsToCreate = {
      membre: personId,
      tache: taskId,
      date: gristDate,
      heures: hours,
      heuresPrevues: 0,
      revisionPlan: 0,
      affectation: activeAssignment.id,
      feuille: currentSheet.id,
      capaciteJour: capacityResult.capacityRecordId,
      capaciteTheorique: capacityResult.theoreticalCapacity,
      capaciteDisponible: capacityResult.availableCapacity
    };
    
    try {
      const r = await grist.docApi.applyUserActions([
        ['AddRecord', 'TimeEntries', null, fieldsToCreate]
      ]);
      
      entryId = extractAddedRecordId(r);
      
      if (entryId === null) {
        return {
          ok: false,
          action: 'blocked',
          code: 'TIME_ENTRY_ID_NOT_RETURNED'
        };
      }
      
      actionsExecuted = 1;
      
      return {
        ok: true,
        action: 'create',
        entryId: entryId,
        assignmentId: activeAssignment ? activeAssignment.id : null,
        sheetId: currentSheet.id,
        sheet: currentSheet,
        sheetCreated,
        sheetReconciliation,
        fields: fieldsToCreate,
        actionsExecuted: 1
      };
    } catch (error) {
      return {
        ok: false,
        action: 'blocked',
        code: 'TIME_ENTRY_WRITE_FAILED',
        error: error.message || String(error),
        actionsExecuted: 0
      };
    }
  }
  
  return {
    ok: true,
    action: actionResult.action,
    entryId: entryId,
    assignmentId: activeAssignment ? activeAssignment.id : (existingEntry && existingEntry.affectation) || null,
    sheetId: currentSheet ? currentSheet.id : null,
    sheet: currentSheet || null,
    sheetCreated,
    sheetReconciliation,
    fields: actionResult.fields,
    actionsExecuted: actionsExecuted
  };
}

const CRAController = {
  resolveActiveAssignment,
  resolveEditableCellEntry,
  canDeleteEmptyManualEntry,
  hasPlanningFields,
  hasSheetLink,
  determineEntryAction,
  isPersonWeekLocked,
  localDayKeyFromMs,
  gristDateKey,
  parseStrictIsoDate,
  weekStartIsoFromDateIso,
  gristDateFromIso,
  canDirectEditPersonSheet,
  extractAddedRecordId,
  dailyCapacityForPersonAndDate,
  weeklyCapacityForPerson,
  validateDailyActualHours,
  validateWeeklyActualHours,
  hasExplicitActualHours,
  effectiveDisplayedHours,
  isPrefilledFromPlanning,
  buildSubmissionEntryPatch,
  buildCellDisplayState,
  saveCraCellChange
};

if (typeof globalThis !== 'undefined') {
  globalThis.CRAController = CRAController;
}

if (
  typeof module !== 'undefined' &&
  module.exports
) {
  module.exports = CRAController;
}
