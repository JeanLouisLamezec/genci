/**
 * Member Planning Orchestrator - Orchestration de la planification par membre
 * 
 * Gère le partage de capacité entre toutes les affectations d'un même membre.
 * Contrairement au planning-engine.js qui traite une affectation isolément,
 * cet orchestrateur maintient un registre de capacité quotidien partagé.
 */

'use strict';

// Import des dépendances
var PlanningEngine = require('../planning-engine.js');
var PlanningReconciliation = require('../reconciliation/planning-reconciliation.js');
var CapacityService = require('../../capacity/member-daily-capacity-service.js');

var toCentiHours = PlanningEngine.toCentiHours;
var toHours = PlanningEngine.toHours;
var formatDateUTC = PlanningEngine.formatDateUTC;
var parseDateUTC = PlanningEngine.parseDateUTC;
var addDaysUTC = PlanningEngine.addDaysUTC;
var generateDateRange = PlanningEngine.generateDateRange;
var reconcileDailyEntries = PlanningReconciliation.reconcileDailyEntries;
var buildDesiredMemberDailyCapacities = CapacityService.buildDesiredMemberDailyCapacities;
var reconcileMemberDailyCapacities = CapacityService.reconcileMemberDailyCapacities;
var usesFormulaDrivenCapacity = CapacityService.usesFormulaDrivenCapacity;
  
  /**
   * Helper : convertit une valeur Grist en heures ou null
   * CONTRAT : préserve la nullabilité de heures pour distinguer :
   *   - null = aucun réalisé encore confirmé (proposition à confirmer)
   *   - 0 = l'utilisateur a explicitement déclaré zéro
   *   - >0 = réalisé saisi
   * 
   * @param {*} value - Valeur Grist à convertir
   * @returns {number|null} Nombre ou null
   */
  function nullableHours(value) {
    if (
      value === null ||
      value === undefined ||
      value === ''
    ) {
      return null;
    }

    const parsed = Number(value);

    return Number.isFinite(parsed)
      ? parsed
      : null;
  }
  
  /**
   * Vérifie si une entrée a un réalisé explicitement renseigné
   * CONTRAT : actualHours === 0 retourne true (zéro explicitement saisi, ligne protégée)
   * @param {Object} entry - Entrée TimeEntry
   * @returns {boolean} true si heures est une valeur numérique valide (y compris 0)
   */
  function hasExplicitActual(entry) {
    if (
      entry.actualHours === null ||
      entry.actualHours === undefined ||
      entry.actualHours === ''
    ) {
      return false;
    }
    const val = Number(entry.actualHours);
    return Number.isFinite(val);
  }
  
  // ===========================================================================
  // Helpers de date
  // ===========================================================================
  
  /**
   * Convertit un tableau colonnaire en lignes
   */
  function columnarToRows(data) {
    if (!data || !data.id || data.id.length === 0) {
      return [];
    }
    
    var cols = Object.keys(data);
    var n = data.id.length;
    var rows = [];
    
    for (var i = 0; i < n; i++) {
      var rec = {};
      for (var j = 0; j < cols.length; j++) {
        var col = cols[j];
        rec[col] = data[col][i];
      }
      rows.push(rec);
    }
    
    return rows;
  }

  /**
   * Lit une valeur de table Grist sans présumer de la présence de la colonne.
   * Les documents migrés progressivement peuvent ne pas encore avoir toutes
   * les colonnes techniques récentes : le recalcul ne doit pas être bloqué
   * pour autant lorsque la valeur est facultative.
   */
  function tableValue(table, column, index, fallback) {
    if (!table || !Array.isArray(table[column])) return fallback;
    var value = table[column][index];
    return value === undefined ? fallback : value;
  }
  
  /**
   * Convertit un timestamp Grist (secondes) en date YYYY-MM-DD
   */
  function gristTimestampToDate(timestamp) {
    if (!timestamp) return null;
    var date = new Date(timestamp * 1000);
    return formatDateUTC(date);
  }
  
  /**
   * Convertit une date YYYY-MM-DD en timestamp Grist
   */
  function dateToGristTimestamp(dateStr) {
    if (!dateStr) return null;
    var date = parseDateUTC(dateStr);
    if (!date) return null;
    return Math.floor(date.getTime() / 1000);
  }
  
  /**
   * Convertit une date Grist (timestamp ou string) en ISO UTC (YYYY-MM-DD)
   */
  function gristDateToIso(value) {
    if (value === null || value === undefined || value === '') {
      return null;
    }
    if (typeof value === 'string') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return value;
      }
      var date = new Date(value);
      if (!isNaN(date.getTime())) {
        return formatDateUTC(date);
      }
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
      var date = new Date(value * 1000);
      if (!isNaN(date.getTime())) {
        return formatDateUTC(date);
      }
    }
    if (value instanceof Date) {
      return formatDateUTC(value);
    }
    return null;
  }

  /**
   * Empreinte des seules entrées qui déterminent une distribution prévisionnelle.
   * Les TimeEntries prévues ne sont volontairement pas incluses : elles sont le
   * résultat du plan, les inclure provoquerait une replanification en boucle
   * après chaque commit. Les capacités formulées portent déjà la synthèse des
   * indisponibilités SIRH et prévisionnelles. Les jours fériés sont aussi
   * portés directement par l'empreinte : selon le document, les capacités
   * peuvent être formulées ou matérialisées avec retard. Un jour férié ne
   * doit donc jamais dépendre uniquement de leur rafraîchissement pour
   * invalider une prévision déjà enregistrée.
   */
  function planningInputFingerprint(memberId, assignments, capacities, holidays) {
    var normalizedMemberId = Number(memberId);
    var activeAssignments = (assignments || []).filter(function(assignment) {
      return Number(assignment && (assignment.membre || assignment.memberId)) === normalizedMemberId &&
        assignment.actif !== false &&
        assignment.active !== false;
    }).map(function(assignment) {
      return {
        id: Number(assignment.id),
        heuresAllouees: Number(assignment.heuresAllouees || assignment.allocatedHours || 0),
        dateDebut: gristDateToIso(assignment.dateDebut || assignment.startDate) || '',
        dateFin: gristDateToIso(assignment.dateFin || assignment.endDate) || '',
        modeRepartition: String(assignment.modeRepartition || assignment.distributionMode || '')
      };
    }).filter(function(assignment) {
      return assignment.id && assignment.dateDebut && assignment.dateFin;
    }).sort(function(left, right) { return left.id - right.id; });

    // Seules les capacités couvertes par une affectation active ont une
    // incidence sur le résultat. Cela évite qu'un nettoyage de lignes hors
    // période marque artificiellement le plan comme obsolète.
    function capacityIsRelevant(capacity) {
      var date = gristDateToIso(capacity && capacity.date);
      if (!date) return false;
      return activeAssignments.some(function(assignment) {
        return date >= assignment.dateDebut && date <= assignment.dateFin;
      });
    }

    var relevantCapacities = (capacities || []).filter(function(capacity) {
      return Number(capacity && (capacity.membre || capacity.memberId)) === normalizedMemberId &&
        capacityIsRelevant(capacity);
    }).map(function(capacity) {
      return {
        date: gristDateToIso(capacity.date) || '',
        capaciteTheorique: Number(capacity.capaciteTheorique || capacity.baseCapacityHours || 0),
        capaciteDisponible: Number(capacity.capaciteDisponible || capacity.availableCapacityHours || 0),
        disponibiliteRatio: capacity.disponibiliteRatio == null ? 1 : Number(capacity.disponibiliteRatio)
      };
    }).sort(function(left, right) { return left.date.localeCompare(right.date); });

    var relevantHolidays = (holidays || []).filter(function(holiday) {
      var date = gristDateToIso(holiday && holiday.date);
      var active = holiday && holiday.actif !== false && holiday.actif !== 0 &&
        holiday.actif !== '0' && holiday.actif !== 'false';
      return active && date && activeAssignments.some(function(assignment) {
        return date >= assignment.dateDebut && date <= assignment.dateFin;
      });
    }).map(function(holiday) {
      return {
        date: gristDateToIso(holiday.date) || ''
      };
    }).sort(function(left, right) {
      return left.date.localeCompare(right.date);
    });

    return [
      'v2',
      activeAssignments.map(function(assignment) {
        return ['A', assignment.id, assignment.heuresAllouees, assignment.dateDebut, assignment.dateFin, assignment.modeRepartition].join(':');
      }).join('|'),
      relevantCapacities.map(function(capacity) {
        return ['C', capacity.date, capacity.capaciteTheorique, capacity.capaciteDisponible, capacity.disponibiliteRatio].join(':');
      }).join('|'),
      relevantHolidays.map(function(holiday) {
        return ['H', holiday.date].join(':');
      }).join('|')
    ].join('||');
  }
  
  /**
   * Convertit une date ISO UTC (YYYY-MM-DD) en timestamp Grist
   */
  function isoToGristDate(value) {
    if (!value || typeof value !== 'string') {
      return null;
    }
    var date = parseDateUTC(value);
    if (!date) {
      return null;
    }
    return Math.floor(date.getTime() / 1000);
  }
  
  /**
   * Normalise un statut de feuille Grist vers le statut du domaine
   */
  function normalizeSheetStatus(status) {
    if (status === null || status === undefined || status === '') {
      return null;
    }
    var STATUS_MAPPING = {
      'brouillon': 'draft',
      'soumis': 'submitted',
      'valide': 'validated',
      'rejete': 'draft',
      'draft': 'draft',
      'submitted': 'submitted',
      'validated': 'validated',
      'rejected': 'draft',
      // Une correction manager est une feuille ouverte à une saisie explicite :
      // ses autres cellules doivent rester stables pendant cette correction.
      'correction_manager': 'draft'
    };
    return STATUS_MAPPING[String(status).toLowerCase()] || null;
  }
  
  /**
   * Mappe une affectation Grist vers le format domaine
   */
  function assignmentToDomain(assignment) {
    return {
      id: assignment.id,
      taskId: assignment.tache,
      memberId: assignment.membre,
      allocatedHours: Number(assignment.heuresAllouees || 0),
      startDate: gristDateToIso(assignment.dateDebut),
      endDate: gristDateToIso(assignment.dateFin)
    };
  }
  
  /**
   * Codes de diagnostics bloquants
   */
  var BLOCKING_DIAGNOSTIC_PREFIXES = ['MISSING_', 'INVALID_', 'DUPLICATE_'];
  var BLOCKING_DIAGNOSTIC_CODES = ['PROTECTED_PLAN_EXCEEDS_ALLOCATION'];
  
  /**
   * Vérifie si un diagnostic est bloquant
   */
  function isBlockingDiagnostic(diagnostic) {
    var code = diagnostic.code || '';
    for (var i = 0; i < BLOCKING_DIAGNOSTIC_PREFIXES.length; i++) {
      if (code.startsWith(BLOCKING_DIAGNOSTIC_PREFIXES[i])) {
        return true;
      }
    }
    if (BLOCKING_DIAGNOSTIC_CODES.indexOf(code) >= 0) {
      return true;
    }
    return false;
  }
  
  /**
   * Trie les affectations dans un ordre déterministe
   */
  function sortAssignments(assignments) {
    return assignments.slice().sort(function(a, b) {
      // Date de fin croissante
      if (a.dateFin !== b.dateFin) {
        return (a.dateFin || 0) - (b.dateFin || 0);
      }
      // Date de début croissante
      if (a.dateDebut !== b.dateDebut) {
        return (a.dateDebut || 0) - (b.dateDebut || 0);
      }
      // Tâche croissante
      if (a.tache !== b.tache) {
        return (a.tache || 0) - (b.tache || 0);
      }
      // ID croissant
      return (a.id || 0) - (b.id || 0);
    });
  }

  /**
   * Les affectations ponctuelles sont projetées virtuellement par le plan de
   * charge. Elles ne doivent jamais produire de TimeEntries prévisionnelles.
   */
  function materializedAssignmentsOnly(assignments) {
    return (assignments || []).filter(function(assignment) {
      return (assignment.modeRepartition || 'uniforme') !== 'ponctuel';
    });
  }

  function isPunctualAssignment(assignment) {
    return assignment && (assignment.modeRepartition || 'uniforme') === 'ponctuel';
  }

  /**
   * Retrouve les prévisions qui ne peuvent pas coexister avec une affectation
   * ponctuelle. Une entrée sans affectation n'est rattachée que lorsqu'il n'y
   * a qu'une seule affectation active possible pour la tâche et la date : en
   * cas de doute, elle reste intacte.
   *
   * Cette fonction ne décide pas encore de supprimer une ligne. Les entrées
   * réelles et celles portant une feuille sont écartées par le filtre de
   * nettoyage afin de ne jamais altérer le CRA.
   */
  function resolvePunctualForecastEntries(timeEntries, assignments) {
    var activeAssignments = (assignments || []).filter(function(assignment) {
      return assignment && assignment.actif !== false && assignment.active !== false;
    });
    var punctualById = new Map();
    activeAssignments.filter(isPunctualAssignment).forEach(function(assignment) {
      punctualById.set(Number(assignment.id), assignment);
    });

    return (timeEntries || []).map(function(entry) {
      if (!entry) return entry;
      entry.punctualAssignmentId = null;
      entry.punctualLegacyResolved = false;

      var directAssignment = punctualById.get(Number(entry.assignmentId));
      if (directAssignment) {
        entry.punctualAssignmentId = Number(directAssignment.id);
        return entry;
      }

      // Une ligne déjà rattachée à une autre affectation ne doit jamais être
      // devinée à nouveau comme ponctuelle.
      if (entry.assignmentId || !entry.taskId || !entry.date) return entry;

      var candidates = activeAssignments.filter(function(assignment) {
        if (!isPunctualAssignment(assignment) || Number(assignment.tache) !== Number(entry.taskId)) return false;
        var start = gristDateToIso(assignment.dateDebut);
        var end = gristDateToIso(assignment.dateFin);
        return Boolean(start && end && start <= entry.date && entry.date <= end);
      });

      // La présence d'une affectation uniforme concurrente rend le lien
      // ambigu : ne jamais supprimer une ligne legacy dans ce cas.
      var allCandidates = activeAssignments.filter(function(assignment) {
        if (Number(assignment.tache) !== Number(entry.taskId)) return false;
        var start = gristDateToIso(assignment.dateDebut);
        var end = gristDateToIso(assignment.dateFin);
        return Boolean(start && end && start <= entry.date && entry.date <= end);
      });
      if (candidates.length === 1 && allCandidates.length === 1) {
        entry.punctualAssignmentId = Number(candidates[0].id);
        entry.punctualLegacyResolved = true;
      }
      return entry;
    });
  }

  function findCleanablePunctualForecastEntries(timeEntries, assignments, todayIso) {
    var cutoff = gristDateToIso(todayIso) || formatDateUTC(new Date());
    return resolvePunctualForecastEntries(timeEntries, assignments).filter(function(entry) {
      if (!entry || !entry.punctualAssignmentId || !entry.date || entry.date < cutoff) return false;
      if (hasExplicitActual(entry) || entry.feuille) return false;
      return Number(entry.plannedHours || 0) !== 0;
    });
  }

  /**
   * Rattache seulement en mémoire les anciennes prévisions créées avant la
   * colonne `affectation`, lorsque le rattachement est parfaitement certain.
   */
  function resolveLegacyTimeEntries(timeEntries, assignments) {
    var candidates = materializedAssignmentsOnly(assignments).filter(function(assignment) {
      return assignment && assignment.actif !== false && assignment.active !== false;
    });
    var resolvedCount = 0;
    (timeEntries || []).forEach(function(entry) {
      if (!entry) return;
      entry.persistedAssignmentId = entry.assignmentId || null;
      entry.legacyAssignmentResolved = false;
      if (entry.assignmentId || entry.feuille || hasExplicitActual(entry)) return;
      var entryDate = gristDateToIso(entry.date);
      if (!entryDate || !entry.taskId) return;
      var matches = candidates.filter(function(assignment) {
        var start = gristDateToIso(assignment.dateDebut || assignment.startDate);
        var end = gristDateToIso(assignment.dateFin || assignment.endDate);
        return Number(assignment.tache || assignment.taskId) === Number(entry.taskId) &&
          start && end && entryDate >= start && entryDate <= end;
      });
      if (matches.length !== 1) return;
      entry.assignmentId = matches[0].id;
      entry.legacyAssignmentResolved = true;
      resolvedCount += 1;
    });
    return { entries: timeEntries || [], resolvedCount: resolvedCount };
  }

  function normalizeTargetAssignmentIds(values) {
    if (!Array.isArray(values)) return null;
    var seen = {};
    return values.map(function(value) { return Number(value); }).filter(function(value) {
      if (!Number.isFinite(value) || value <= 0 || seen[value]) return false;
      seen[value] = true;
      return true;
    });
  }

  function createAssignmentIdSet(values) {
    if (values === null) return null;
    var result = new Set();
    values.forEach(function(value) { result.add(value); });
    return result;
  }

  function protectEntriesOutsideTarget(protectedEntries, timeEntries, targetAssignmentIdSet) {
    if (!targetAssignmentIdSet) return protectedEntries;

    var protectedIds = new Set();
    protectedEntries.forEach(function(entry) { protectedIds.add(entry.id); });
    var result = protectedEntries.slice();

    (timeEntries || []).forEach(function(entry) {
      if (!targetAssignmentIdSet.has(entry.assignmentId) && !protectedIds.has(entry.id)) {
        result.push(entry);
        protectedIds.add(entry.id);
      }
    });

    return result;
  }

  /**
   * Construit la capacité distribuable d'une affectation sans laisser une
   * surcharge protégée hors fenêtre devenir une capacité métier invalide.
   */
  function buildPlanningCapacityWindow(registry, startDate, endDate) {
    return registry.dates.filter(function(date) {
      return date >= startDate && date <= endDate;
    }).map(function(date) {
      var regEntry = registry.getRegistry()[date];
      return {
        date: date,
        baseCapacityHours: Math.max(regEntry.baseCapacityHours, 0),
        availableCapacityHours: Math.max(regEntry.remainingCapacityHours, 0),
        // Capacité métier après indisponibilités, utilisée comme poids de
        // lissage lorsque la surcharge est autorisée.
        distributionCapacityHours: Math.max(regEntry.availableCapacityHours, 0)
      };
    });
  }
  
  // ===========================================================================
  // Registre de capacité quotidien
  // ===========================================================================
  
  /**
   * Applique une réconciliation de capacités sans muter les originaux
   * @param {Array} existingCapacities - Capacités existantes
   * @param {Object} reconciliation - Résultat de reconcileMemberDailyCapacities
   * @returns {Array} Capacités effectives triées, une par membre+date
   */
  function applyCapacityReconciliation(existingCapacities, reconciliation) {
    var effectiveCapacities = [];
    var capacityByKey = new Map();
    
    // Cloner les capacités existantes (sauf celles qui seront mises à jour)
    var updatedIds = new Set();
    if (reconciliation.updates) {
      reconciliation.updates.forEach(function(update) {
        updatedIds.add(update.id);
      });
    }
    
    existingCapacities.forEach(function(cap) {
      if (updatedIds.has(cap.id)) {
        // Sera mis à jour, ne pas inclure maintenant
        return;
      }
      var dateKey = typeof cap.date === 'number' ? formatDateUTC(new Date(cap.date * 1000)) : cap.date;
      var key = cap.membre + ':' + dateKey;
      
      // Détecter les doublons
      if (capacityByKey.has(key)) {
        // Conserver le premier, signaler le conflit
        return;
      }
      
      capacityByKey.set(key, {
        id: cap.id,
        membre: cap.membre,
        date: dateKey,
        capaciteTheorique: cap.capaciteTheorique || 0,
        disponibiliteRatio: cap.disponibiliteRatio == null ? 1 : cap.disponibiliteRatio,
        capaciteDisponible: cap.capaciteDisponible || 0,
        absenceHeures: cap.absenceHeures || 0,
        source: cap.source || 'calcul',
        revision: cap.revision || 1
      });
    });
    
    // Appliquer les updates
    if (reconciliation.updates) {
      reconciliation.updates.forEach(function(update) {
        var existingCap = existingCapacities.find(function(c) { return c.id === update.id; });
        if (!existingCap) return;
        
        var dateKey = typeof existingCap.date === 'number' ? formatDateUTC(new Date(existingCap.date * 1000)) : existingCap.date;
        var key = existingCap.membre + ':' + dateKey;
        
        capacityByKey.set(key, {
          id: update.id,
          membre: existingCap.membre,
          date: dateKey,
          capaciteTheorique: update.fields.capaciteTheorique != null ? update.fields.capaciteTheorique : existingCap.capaciteTheorique,
          disponibiliteRatio: update.fields.disponibiliteRatio != null ? update.fields.disponibiliteRatio : (existingCap.disponibiliteRatio == null ? 1 : existingCap.disponibiliteRatio),
          capaciteDisponible: update.fields.capaciteDisponible != null ? update.fields.capaciteDisponible : existingCap.capaciteDisponible,
          absenceHeures: update.fields.absenceHeures != null ? update.fields.absenceHeures : existingCap.absenceHeures,
          source: update.fields.source != null ? update.fields.source : existingCap.source,
          revision: update.fields.revision != null ? update.fields.revision : existingCap.revision
        });
      });
    }
    
    // Appliquer les creates
    if (reconciliation.creates) {
      reconciliation.creates.forEach(function(create) {
        var dateKey = typeof create.date === 'number' ? formatDateUTC(new Date(create.date * 1000)) : create.date;
        var key = create.membre + ':' + dateKey;
        
        // Si doublon, ne pas ajouter (conflit déjà détecté)
        if (capacityByKey.has(key)) {
          return;
        }
        
        capacityByKey.set(key, {
          id: null,
          membre: create.membre,
          date: dateKey,
          capaciteTheorique: create.capaciteTheorique || 0,
          disponibiliteRatio: create.disponibiliteRatio == null ? 1 : create.disponibiliteRatio,
          capaciteDisponible: create.capaciteDisponible || 0,
          absenceHeures: create.absenceHeures || 0,
          source: create.source || 'calcul',
          revision: create.revision || 1
        });
      });
    }
    
    // Convertir en tableau trié par date
    effectiveCapacities = Array.from(capacityByKey.values());
    effectiveCapacities.sort(function(a, b) {
      return a.date.localeCompare(b.date);
    });
    
    return effectiveCapacities;
  }

  /**
   * Les capacités v11 sont des projections Grist : elles sont lues depuis les
   * lignes matérialisées, jamais écrites par le preview. Les jours manquants
   * restent virtuels le temps du preview afin que le commit puisse ensuite les
   * matérialiser via MemberCapacityCoverage, sans écrire de colonne formule.
   */
  function mergeFormulaDrivenPreviewCapacities(existingCapacities, desiredCapacities) {
    var byKey = new Map();

    (existingCapacities || []).forEach(function(capacity) {
      byKey.set(capacity.membre + ':' + capacity.date, capacity);
    });

    (desiredCapacities || []).forEach(function(desired) {
      var key = desired.memberId + ':' + desired.date;
      if (byKey.has(key)) return;
      byKey.set(key, {
        id: null,
        membre: desired.memberId,
        date: desired.date,
        capaciteTheorique: desired.capaciteTheorique || 0,
        disponibiliteRatio: desired.disponibiliteRatio == null ? 1 : desired.disponibiliteRatio,
        capaciteDisponible: desired.capaciteDisponible || 0,
        absenceHeures: desired.absenceHeures || 0,
        source: 'formule',
        revision: 0
      });
    });

    return Array.from(byKey.values()).sort(function(left, right) {
      return left.date.localeCompare(right.date);
    });
  }

  function formulaCapacityCoverageIsMissing(existingCapacities, desiredCapacities) {
    var existingByKey = new Set((existingCapacities || []).map(function(capacity) {
      return capacity.membre + ':' + capacity.date;
    }));

    return (desiredCapacities || []).some(function(desired) {
      return desired.capaciteTheorique > 0 &&
        !existingByKey.has(desired.memberId + ':' + desired.date);
    });
  }
  
  /**
   * Crée un registre de capacité pour un membre
   * @param {Object} params - Paramètres
   * @returns {Object} Registre de capacité
   */
  function createCapacityRegistry(params) {
    var memberId = params.memberId;
    var capacities = params.capacities || [];
    var protectedHoursByDate = params.protectedHoursByDate || {};
    var dateFrom = params.dateFrom;
    var dateTo = params.dateTo;
    
    var registry = {};
    var dates = generateDateRange(dateFrom, dateTo);
    
    var capacityByDate = {};
    capacities.forEach(function(cap) {
      var dateKey = cap.date;
      if (!capacityByDate[dateKey]) {
        capacityByDate[dateKey] = [];
      }
      capacityByDate[dateKey].push(cap);
    });
    
    dates.forEach(function(date) {
      var capsForDate = capacityByDate[date] || [];
      
      // Capacité théorique (somme de toutes les capacités théoriques du jour)
      var baseCapacity = 0;
      capsForDate.forEach(function(cap) {
        baseCapacity += (cap.capaciteTheorique || 0);
      });
      
      // Capacité disponible (somme de toutes les capacités disponibles du jour)
      var availableCapacity = 0;
      capsForDate.forEach(function(cap) {
        availableCapacity += (cap.capaciteDisponible || 0);
      });
      
      var protectedHours = protectedHoursByDate[date] || 0;
      
      registry[date] = {
        memberId: memberId,
        date: date,
        baseCapacityHours: baseCapacity,
        availableCapacityHours: availableCapacity,
        protectedHours: protectedHours,
        remainingCapacityHours: availableCapacity - protectedHours,
        plannedHours: 0
      };
    });
    
    return {
      registry: registry,
      dates: dates,
      
      /**
       * Réserve des heures pour une affectation
       */
      reserveHours: function(date, hours, allowOverload) {
        if (!registry[date]) return false;
        
        var remaining = registry[date].remainingCapacityHours;
        if (!allowOverload && remaining < hours) {
          return false;
        }
        
        registry[date].plannedHours += hours;
        registry[date].remainingCapacityHours -= hours;
        return true;
      },
      
      /**
       * Obtient la capacité restante pour une date
       */
      getRemainingCapacity: function(date) {
        if (!registry[date]) return 0;
        return registry[date].remainingCapacityHours;
      },
      
      /**
       * Obtient le registre complet
       */
      getRegistry: function() {
        return registry;
      },
      
      /**
       * Vérifie que le nouveau planning n'aggrave pas une surcharge protégée.
       * Une feuille déjà saisie/validée peut dépasser la capacité historique :
       * ce constat reste visible mais ne doit ni être réécrit ni bloquer le futur.
       */
      verifyPostcondition: function(tolerance) {
        tolerance = tolerance || 0.01;
        var violations = [];
        
        dates.forEach(function(date) {
          var entry = registry[date];
          var total = entry.protectedHours + entry.plannedHours;
          var protectedExcess = Math.max(entry.protectedHours - entry.availableCapacityHours, 0);
          var combinedExcess = Math.max(total - entry.availableCapacityHours, 0);
          var introducedExcess = Math.max(combinedExcess - protectedExcess, 0);

          if (introducedExcess > tolerance) {
            violations.push({
              date: date,
              protected: entry.protectedHours,
              planned: entry.plannedHours,
              available: entry.availableCapacityHours,
              protectedExcess: protectedExcess,
              excess: introducedExcess
            });
          }
        });
        
        return {
          valid: violations.length === 0,
          violations: violations
        };
      }
    };
  }
  
  // ===========================================================================
  // Orchestrateur principal
  // ===========================================================================
  
  /**
   * Crée un orchestrateur de planification par membre
   * @param {Object} grist - Grist API
   * @param {Object} options - Options
   * @returns {Object} API de l'orchestrateur
   */
  function createMemberPlanningOrchestrator(grist, options) {
    options = options || {};
    var logEnabled = options.logEnabled || false;
    
    function log(message) {
      if (logEnabled && console) {
        console.log('[MemberPlanningOrchestrator]', message);
      }
    }

    function planningStateRows(table) {
      return columnarToRows(table || {}).filter(function(row) {
        return row && Number(row.membre) > 0;
      });
    }

    async function loadPlanningSyncStatus(memberIds, statusOptions) {
      statusOptions = statusOptions || {};
      var uniqueMemberIds = Array.from(new Set((memberIds || []).map(Number).filter(function(id) {
        return Number.isInteger(id) && id > 0;
      })));
      if (!uniqueMemberIds.length) return [];

      var tables;
      try {
        tables = await Promise.all([
          grist.docApi.fetchTable('TaskAssignments'),
          grist.docApi.fetchTable('MemberDailyCapacities'),
          grist.docApi.fetchTable('MemberPlanningState'),
          grist.docApi.fetchTable('TimeEntries').catch(function() { return null; }),
          grist.docApi.fetchTable('Feuilles').catch(function() { return null; }),
          grist.docApi.fetchTable('JoursFeries').catch(function() { return null; })
        ]);
      } catch (error) {
        // Un document pas encore migré ne doit jamais déclencher un recalcul
        // aveugle : il sera pris en charge à la prochaine ouverture après v14.
        log('État de synchronisation indisponible: ' + error.message);
        return uniqueMemberIds.map(function(memberId) {
          return { memberId: memberId, available: false, stale: false, reason: 'STATE_UNAVAILABLE' };
        });
      }

      var assignments = columnarToRows(tables[0]);
      var capacities = columnarToRows(tables[1]);
      var timeEntries = columnarToRows(tables[3]);
      var holidays = columnarToRows(tables[5]);
      var sheetsById = new Map();
      columnarToRows(tables[4]).forEach(function(sheet) {
        sheetsById.set(Number(sheet.id), normalizeSheetStatus(sheet.statut));
      });
      var todayIso = gristDateToIso(statusOptions.todayIso) || formatDateUTC(new Date());
      var statesByMember = new Map();
      planningStateRows(tables[2]).forEach(function(row) {
        statesByMember.set(Number(row.membre), row);
      });

      return uniqueMemberIds.map(function(memberId) {
        var fingerprint = planningInputFingerprint(memberId, assignments, capacities, holidays);
        var state = statesByMember.get(memberId) || null;
        var memberAssignments = assignments.filter(function(assignment) {
          return Number(assignment && assignment.membre) === memberId && assignment.actif !== false;
        });
        var activeAssignments = materializedAssignmentsOnly(memberAssignments).length > 0;
        var memberEntries = timeEntries.filter(function(entry) {
          return Number(entry && entry.membre) === memberId;
        }).map(function(entry) {
          var sheetId = entry.feuille || null;
          var actualHours = nullableHours(entry.heures);
          return {
            id: entry.id,
            assignmentId: entry.affectation || null,
            taskId: entry.tache || null,
            date: gristDateToIso(entry.date),
            plannedHours: Number(entry.heuresPrevues) || 0,
            feuille: sheetId,
            sheetStatus: sheetId ? sheetsById.get(Number(sheetId)) || null : null,
            actualHours: actualHours,
            hasExplicitActual: hasExplicitActual({ actualHours: actualHours })
          };
        });
        resolveLegacyTimeEntries(memberEntries, memberAssignments);
        var legacyReconciliationCount = memberEntries.filter(function(entry) {
          return entry.legacyAssignmentResolved && entry.date && entry.date >= todayIso;
        }).length;
        var punctualForecastCleanupCount = findCleanablePunctualForecastEntries(
          memberEntries,
          memberAssignments,
          todayIso
        ).length;
        return {
          memberId: memberId,
          available: true,
          hasActiveAssignments: activeAssignments,
          fingerprint: fingerprint,
          state: state,
          legacyReconciliationCount: legacyReconciliationCount,
          punctualForecastCleanupCount: punctualForecastCleanupCount,
          needsPunctualForecastCleanup: punctualForecastCleanupCount > 0,
          stale: (activeAssignments || punctualForecastCleanupCount > 0) &&
            (!state || state.inputFingerprint !== fingerprint || legacyReconciliationCount > 0 || punctualForecastCleanupCount > 0)
        };
      });
    }

    async function persistPlanningState(memberId, data, period, options) {
      options = options || {};
      var stateTable = await grist.docApi.fetchTable('MemberPlanningState');
      // Compatibilité avec les documents et doubles de test encore en v13 :
      // l’absence de colonne signifie que la migration v14 n’est pas active.
      if (!stateTable || !Array.isArray(stateTable.membre)) {
        return { success: true, skipped: true, reason: 'STATE_TABLE_UNAVAILABLE' };
      }
      var rows = planningStateRows(stateTable);
      var existing = rows.find(function(row) { return Number(row.membre) === Number(memberId); }) || null;
      var fingerprint = planningInputFingerprint(memberId, data.assignments, data.capacities, data.holidays);
      var now = Number(options.nowUnixSeconds);
      if (!Number.isFinite(now)) now = Math.floor(Date.now() / 1000);
      var fields = {
        membre: Number(memberId),
        inputFingerprint: fingerprint,
        plannedAt: now,
        plannedFrom: isoToGristDate(period && period.dateFrom),
        plannedTo: isoToGristDate(period && period.dateTo),
        status: 'idle',
        lockToken: null,
        lockExpiresAt: null,
        lastError: null,
        revision: Number(existing && existing.revision || 0) + 1
      };

      if (existing && existing.inputFingerprint === fingerprint && existing.status === 'idle') {
        return { success: true, skipped: true, fingerprint: fingerprint };
      }

      await grist.docApi.applyUserActions([existing
        ? ['UpdateRecord', 'MemberPlanningState', existing.id, fields]
        : ['AddRecord', 'MemberPlanningState', null, fields]
      ]);
      return { success: true, fingerprint: fingerprint, stateId: existing && existing.id || null };
    }
    
    /**
     * Charge toutes les données nécessaires pour un membre
     */
    async function loadMemberData(memberId) {
      var tables = await Promise.all([
        grist.docApi.fetchTable('Team'),
        grist.docApi.fetchTable('TaskAssignments'),
        grist.docApi.fetchTable('Tasks'),
        grist.docApi.fetchTable('TimeEntries'),
        grist.docApi.fetchTable('Feuilles'),
        grist.docApi.fetchTable('Disponibilites'),
        grist.docApi.fetchTable('MemberDailyCapacities'),
        grist.docApi.fetchTable('JoursFeries').catch(function() { return null; }),
        usesFormulaDrivenCapacity(grist.docApi),
        grist.docApi.fetchTable('TaskFlowSettings').catch(function() { return null; })
      ]);
      
      var teamTable = tables[0];
      var assignmentsTable = tables[1];
      var tasksTable = tables[2];
      var timeEntriesTable = tables[3];
      var feuillesTable = tables[4];
      var disponibilitesTable = tables[5];
      var capacitiesTable = tables[6];
      var holidaysTable = tables[7];
      var formulaDrivenCapacities = tables[8] === true;
      var settingsTable = tables[9];
      var hoursPerDay = Number(tableValue(settingsTable, 'heuresParJour', 0, null));
      var defaultWeeklyCapacity = Number.isFinite(hoursPerDay) && hoursPerDay > 0 ? hoursPerDay * 5 : 35;
      
      var member = null;
      if (teamTable.id) {
        for (var i = 0; i < teamTable.id.length; i++) {
          if (teamTable.id[i] === memberId) {
            member = {
              id: teamTable.id[i],
              nom: tableValue(teamTable, 'nom', i, ''),
              capaciteHebdo: tableValue(teamTable, 'capaciteHebdo', i, null) !== null && tableValue(teamTable, 'capaciteHebdo', i, null) !== ''
                ? tableValue(teamTable, 'capaciteHebdo', i, null)
                : defaultWeeklyCapacity
            };
            break;
          }
        }
      }
      
      if (!member) {
        throw new Error('Membre ' + memberId + ' non trouvé');
      }
      
      // Charger les affectations actives du membre
      var assignments = [];
      if (assignmentsTable.id) {
        for (var j = 0; j < assignmentsTable.id.length; j++) {
          if (tableValue(assignmentsTable, 'membre', j, null) === memberId && tableValue(assignmentsTable, 'actif', j, true) !== false) {
            assignments.push({
              id: assignmentsTable.id[j],
              tache: tableValue(assignmentsTable, 'tache', j, null),
              membre: tableValue(assignmentsTable, 'membre', j, null),
              heuresAllouees: tableValue(assignmentsTable, 'heuresAllouees', j, 0) || 0,
              dateDebut: tableValue(assignmentsTable, 'dateDebut', j, null),
              dateFin: tableValue(assignmentsTable, 'dateFin', j, null),
              modeRepartition: tableValue(assignmentsTable, 'modeRepartition', j, 'uniforme') || 'uniforme'
            });
          }
        }
      }
      
      // Trier les affectations
      assignments = sortAssignments(assignments);
      
      // Charger les tâches liées
      var tasks = {};
      if (tasksTable.id) {
        for (var k = 0; k < tasksTable.id.length; k++) {
          tasks[tasksTable.id[k]] = {
            id: tasksTable.id[k],
            titre: tableValue(tasksTable, 'titre', k, ''),
            dateDebut: tableValue(tasksTable, 'dateDebut', k, null),
            dateEcheance: tableValue(tasksTable, 'dateEcheance', k, null)
          };
        }
      }
      
      // Indexer les feuilles par ID
      var feuillesById = {};
      if (feuillesTable.id) {
        for (var p = 0; p < feuillesTable.id.length; p++) {
          feuillesById[feuillesTable.id[p]] = {
            id: feuillesTable.id[p],
            membre: tableValue(feuillesTable, 'membre', p, null),
            semaine: tableValue(feuillesTable, 'semaine', p, null),
            statut: tableValue(feuillesTable, 'statut', p, null)
          };
        }
      }
      
      // Charger les TimeEntries du membre - rattachés par affectation
      var timeEntries = [];
      if (timeEntriesTable.id) {
        for (var l = 0; l < timeEntriesTable.id.length; l++) {
          if (tableValue(timeEntriesTable, 'membre', l, null) === memberId) {
            var feuilleId = tableValue(timeEntriesTable, 'feuille', l, null);
            var feuille = feuilleId ? feuillesById[feuilleId] : null;
            var sheetStatus = feuille ? normalizeSheetStatus(feuille.statut) : null;

            // PHASE 1 : Utiliser nullableHours pour préserver null
            var rawActualHours = tableValue(timeEntriesTable, 'heures', l, null);
            var actualHours = nullableHours(rawActualHours);

            // Normaliser au format domaine avec TOUS les champs nécessaires
            timeEntries.push({
              id: timeEntriesTable.id[l],
              assignmentId: tableValue(timeEntriesTable, 'affectation', l, null) || null,
              taskId: tableValue(timeEntriesTable, 'tache', l, null),
              memberId: tableValue(timeEntriesTable, 'membre', l, null),
              date: gristDateToIso(tableValue(timeEntriesTable, 'date', l, null)),
              plannedHours: Number(tableValue(timeEntriesTable, 'heuresPrevues', l, 0) || 0),
              actualHours: actualHours,  // PHASE 1 : null ≠ 0
              hasExplicitActual: hasExplicitActual({ actualHours: actualHours }),  // PHASE 1 : indicateur explicite
              feuille: feuilleId || null,
              sheetStatus: sheetStatus,
              baseCapacityHours: Number(tableValue(timeEntriesTable, 'capaciteTheorique', l, 0) || 0),
              availableCapacityHours: Number(tableValue(timeEntriesTable, 'capaciteDisponible', l, 0) || 0),
              capacityRecordId: tableValue(timeEntriesTable, 'capaciteJour', l, null) || null,
              revisionPlan: Number(tableValue(timeEntriesTable, 'revisionPlan', l, 0) || 0),
              description: tableValue(timeEntriesTable, 'description', l, null),
              imputation: tableValue(timeEntriesTable, 'imputation', l, null)
            });
          }
        }
      }
      // Les lignes non rattachées ne sont prises en charge que si une unique
      // affectation active, matérialisable et couvrant la date les explique.
      resolveLegacyTimeEntries(timeEntries, assignments);
      
      // Charger les capacités du membre
      var capacities = [];
      if (capacitiesTable.id) {
        for (var m = 0; m < capacitiesTable.id.length; m++) {
          if (tableValue(capacitiesTable, 'membre', m, null) === memberId) {
            capacities.push({
              id: capacitiesTable.id[m],
              membre: tableValue(capacitiesTable, 'membre', m, null),
              date: gristDateToIso(tableValue(capacitiesTable, 'date', m, null)),
              capaciteTheorique: Number(tableValue(capacitiesTable, 'capaciteTheorique', m, 0) || 0),
              disponibiliteRatio: tableValue(capacitiesTable, 'disponibiliteRatio', m, null) == null ? 1 : Number(tableValue(capacitiesTable, 'disponibiliteRatio', m, null)),
              capaciteDisponible: Number(tableValue(capacitiesTable, 'capaciteDisponible', m, 0) || 0),
              absenceHeures: Number(tableValue(capacitiesTable, 'absenceHeures', m, 0) || 0),
              source: tableValue(capacitiesTable, 'source', m, 'calcul') || 'calcul',
              revision: Number(tableValue(capacitiesTable, 'revision', m, 1) || 1)
            });
          }
        }
      }
      
      // Charger les indisponibilités
      var disponibilites = [];
      if (disponibilitesTable.id) {
        for (var n = 0; n < disponibilitesTable.id.length; n++) {
          var availabilityIsActive = tableValue(disponibilitesTable, 'actif', n, true);
          if (tableValue(disponibilitesTable, 'membre', n, null) === memberId &&
              availabilityIsActive !== false && availabilityIsActive !== 0 &&
              availabilityIsActive !== '0' && availabilityIsActive !== 'false') {
            // Depuis v10, les intégrations SIRH écrivent un fait par jour dans
            // `date`. Les plages dateDebut/dateFin restent uniquement pour la
            // compatibilité avec les documents antérieurs. Le moteur de
            // capacité attend une plage : un fait journalier est donc une
            // plage d'un seul jour.
            var dailyDate = tableValue(disponibilitesTable, 'date', n, null);
            disponibilites.push({
              id: disponibilitesTable.id[n],
              membre: tableValue(disponibilitesTable, 'membre', n, null),
              type: tableValue(disponibilitesTable, 'type', n, null),
              dateDebut: dailyDate !== null && dailyDate !== '' ? dailyDate : tableValue(disponibilitesTable, 'dateDebut', n, null),
              dateFin: dailyDate !== null && dailyDate !== '' ? dailyDate : tableValue(disponibilitesTable, 'dateFin', n, null),
              dispo: tableValue(disponibilitesTable, 'dispo', n, null)
            });
          }
        }
      }

      // Les jours fériés sont un calendrier collectif. Ils ne portent pas de
      // membre et sont appliqués au calcul de capacité de chaque personne.
      var holidays = [];
      if (holidaysTable && holidaysTable.id) {
        for (var o = 0; o < holidaysTable.id.length; o++) {
          var holidayIsActive = tableValue(holidaysTable, 'actif', o, true);
          if (holidayIsActive === false || holidayIsActive === 0 ||
              holidayIsActive === '0' || holidayIsActive === 'false') continue;
          var holidayDate = gristDateToIso(tableValue(holidaysTable, 'date', o, null));
          if (!holidayDate) continue;
          holidays.push({
            id: holidaysTable.id[o],
            date: holidayDate,
            libelle: tableValue(holidaysTable, 'libelle', o, 'Jour férié') || 'Jour férié',
            actif: true
          });
        }
      }
      
      return {
        member: member,
        assignments: assignments,
        tasks: tasks,
        timeEntries: timeEntries,
        capacities: capacities,
        disponibilites: disponibilites,
        holidays: holidays,
        feuilles: Object.keys(feuillesById).map(function(k) { return feuillesById[k]; }),
        formulaDrivenCapacities: formulaDrivenCapacities,
        defaultWeeklyCapacity: defaultWeeklyCapacity
      };
    }
    
    /**
     * Identifie les entrées protégées (verrouillées)
     * Critères :
     * - feuille soumise ou validée
     * - heures réalisées > 0 OU === 0 (explicitement saisi)
     * - feuille brouillon en cours d'édition
     */
    function identifyProtectedEntries(timeEntries, feuillesById, options) {
      options = options || {};
      return timeEntries.filter(function(entry) {
        var isSubmitted = entry.sheetStatus === 'submitted';
        var isValidated = entry.sheetStatus === 'validated';
        var isDraft = entry.sheetStatus === 'draft' && entry.feuille;
        var hasActualHours = hasExplicitActual(entry);
        
        // Feuille soumise, validée ou brouillon en cours d'édition
        if (isSubmitted || isValidated || isDraft) {
          return true;
        }
        
        // Heures réalisées explicites (null ≠ 0, et 0 est protégé)
        if (hasActualHours) {
          return true;
        }
        
        return false;
      });
    }
    
    /**
     * Calcule la période de capacité utile
     * N'inclut QUE :
     * - les affectations actives actuelles
     * - les TimeEntries protégées (réalisé, soumis, validé, historique)
     * - la date de coupure historique (pour permettre la replanification future)
     * Exclut les TimeEntries mutables qui vont être supprimées
     */
    function calculateCapacityPeriod(assignments, protectedEntries, historyCutoffDate) {
      if (!assignments || assignments.length === 0) {
        return null;
      }
      
      var minDate = null;
      var maxDate = null;
      
      // Bornes des affectations actives
      assignments.forEach(function(a) {
        if (a.dateDebut) {
          var start = gristDateToIso(a.dateDebut);
          if (start && (!minDate || start < minDate)) minDate = start;
        }
        if (a.dateFin) {
          var end = gristDateToIso(a.dateFin);
          if (end && (!maxDate || end > maxDate)) maxDate = end;
        }
      });
      
      // Extension pour les entrées protégées uniquement
      if (protectedEntries && protectedEntries.length > 0) {
        protectedEntries.forEach(function(e) {
          if (e.date) {
            var date = typeof e.date === 'string' ? e.date : gristDateToIso(e.date);
            if (date && (!minDate || date < minDate)) minDate = date;
            if (date && (!maxDate || date > maxDate)) maxDate = date;
          }
        });
      }
      
      // Extension pour inclure historyCutoffDate si nécessaire
      // Cela permet de replanifier les affectations passées sur des dates futures
      if (historyCutoffDate) {
        if (!minDate || historyCutoffDate < minDate) {
          // minDate reste la date de début la plus ancienne
        }
        if (!maxDate || historyCutoffDate > maxDate) {
          maxDate = historyCutoffDate;
        }
      }
      
      if (!minDate || !maxDate) {
        return null;
      }
      
      return {
        dateFrom: minDate,
        dateTo: maxDate
      };
    }
    
    /**
     * Détermine la date de coupure historique (historyCutoffDate)
     * Par défaut : date du jour
     * Peut être injectée via options.todayIso pour les tests
     */
    function determineHistoryCutoffDate(options) {
      if (options && options.todayIso) {
        return options.todayIso;
      }
      var today = new Date();
      return formatDateUTC(today);
    }
    
    /**
     * Détermine la date de début de distribution pour une affectation
     * Toute la durée de l'affectation est planifiable. Une date passée n'est
     * pas protégée par elle-même ; seules les saisies et feuilles le sont.
     */
    function determineDistributionStartDate(assignment, historyCutoffDate) {
      var assignmentStartDate = gristDateToIso(assignment.dateDebut);
      return assignmentStartDate || historyCutoffDate;
    }
    
    /**
     * Calcule les heures protégées par date selon le statut
     */
    function calculateProtectedHoursByDate(protectedEntries) {
      var protectedHoursByDate = {};
      
      protectedEntries.forEach(function(entry) {
        if (!protectedHoursByDate[entry.date]) {
          protectedHoursByDate[entry.date] = 0;
        }
        
        // PHASE 1 : Utiliser hasExplicitActual pour détecter le réalisé
        var hasRealise = hasExplicitActual(entry);
        
        // Une valeur explicite est la réalité, y compris zéro. Elle remplace
        // la proposition dans le calcul de charge.
        if (hasRealise) {
          protectedHoursByDate[entry.date] += Number(entry.actualHours);
        }
        // Feuille soumise/validée/brouillon sans réalisé explicite.
        else {
          protectedHoursByDate[entry.date] += entry.plannedHours;
        }
      });
      
      return protectedHoursByDate;
    }
    
    /**
     * Preview de la planification pour un membre
     */
    async function previewMember(memberId, options) {
      options = options || {};
      
      try {
        log('Preview planification membre ' + memberId);
        
        var data;
        try {
          data = await loadMemberData(memberId);
        } catch (loadError) {
          log('Erreur loadMemberData: ' + loadError.message);
          throw loadError;
        }
        
        var sourceAssignmentCount = data.assignments.length;
        data.assignments = materializedAssignmentsOnly(data.assignments);
        var virtualAssignmentCount = sourceAssignmentCount - data.assignments.length;
        var targetAssignmentIds = normalizeTargetAssignmentIds(options.targetAssignmentIds);
        var targetAssignmentIdSet = createAssignmentIdSet(targetAssignmentIds);

        if (targetAssignmentIdSet) {
          data.assignments = data.assignments.filter(function(assignment) {
            return targetAssignmentIdSet.has(assignment.id);
          });
          log('Planification ciblée sur les affectations: ' + targetAssignmentIds.join(', '));
        }

        log('Données chargées: ' + sourceAssignmentCount + ' affectations, ' + Object.keys(data.tasks).length + ' tâches');
        if (virtualAssignmentCount > 0) {
          log(virtualAssignmentCount + ' affectation(s) ponctuelle(s) exclue(s) de la planification matérielle');
        }
        
        if (data.assignments.length === 0) {
          log('Aucune affectation pour le membre ' + memberId);
          return {
            success: true,
            memberId: memberId,
            assignmentResults: [],
            capacities: [],
            capacityActions: [],
            timeEntryActions: [],
            reconciliation: {
              creates: [],
              updates: [],
              deletes: [],
              conflicts: []
            },
            diagnostics: [],
            totals: {
              totalAllocatedHours: 0,
              totalPlannedHours: 0,
              totalUnplannedHours: 0,
              protectedHours: 0
            },
            canCommit: false,
            code: 'NO_ASSIGNMENTS',
            fingerprint: ''
          };
        }
        
        // 1. Déterminer historyCutoffDate (date du jour par défaut)
        var historyCutoffDate = determineHistoryCutoffDate(options);
        log('historyCutoffDate: ' + historyCutoffDate);
        
        // 2. Identifier les entrées protégées
        var feuillesById = {};
        data.feuilles.forEach(function(f) {
          feuillesById[f.id] = f;
        });
        
        var protectedEntries = identifyProtectedEntries(data.timeEntries, feuillesById, {
          historyCutoffDate: historyCutoffDate
        });

        protectedEntries = protectEntriesOutsideTarget(
          protectedEntries,
          data.timeEntries,
          targetAssignmentIdSet
        );
        
        log('Entrées protégées: ' + protectedEntries.length + ' sur ' + data.timeEntries.length + ' totales');
        
        // 3. Calculer la période de capacité utile (affectations actives + entrées protégées + historyCutoffDate)
        var period = calculateCapacityPeriod(data.assignments, protectedEntries, historyCutoffDate);
        
        if (!period) {
          log('Période invalide');
          return {
            success: false,
            code: 'INVALID_PERIOD'
          };
        }
        
        log('Période capacité: ' + period.dateFrom + ' → ' + period.dateTo);
        
        // 4. Générer les capacités désirées sur la période utile
        var capacityResult = null;
        if (period) {
          capacityResult = buildDesiredMemberDailyCapacities({
            memberId: memberId,
            weeklyCapacity: data.member.capaciteHebdo,
            availabilities: data.disponibilites,
            holidays: data.holidays,
            startDate: period.dateFrom,
            endDate: period.dateTo,
            defaultWeeklyCapacity: data.defaultWeeklyCapacity,
            source: 'calcul',
            revision: 1
          });
        }
        
        // 5. Réconcilier avec les capacités existantes
        var capacityActions = [];
        var capacitiesToUse = [];
        var formulaCapacityCoverageRequired = false;
        if (capacityResult && capacityResult.capacities) {
          if (data.formulaDrivenCapacities) {
            capacitiesToUse = mergeFormulaDrivenPreviewCapacities(data.capacities, capacityResult.capacities);
            formulaCapacityCoverageRequired = formulaCapacityCoverageIsMissing(
              data.capacities,
              capacityResult.capacities
            );
          } else {
            var nowUnixSeconds = Math.floor(Date.now() / 1000);
            var capReconciliation = reconcileMemberDailyCapacities(
              data.capacities,
              capacityResult.capacities,
              {
                nowUnixSeconds: nowUnixSeconds,
                todayIso: historyCutoffDate,
                forceHistoricalRebuild: true
              }
            );

            // Vérifier les conflits
            if (capReconciliation.conflicts && capReconciliation.conflicts.length > 0) {
              log('Conflits de capacité détectés: ' + capReconciliation.conflicts.length);
              return {
                success: false,
                code: 'CAPACITY_CONFLICTS',
                conflicts: capReconciliation.conflicts,
                diagnostics: capacityResult.diagnostics || []
              };
            }

            for (var capI = 0; capI < capReconciliation.creates.length; capI++) {
              var capCreate = capReconciliation.creates[capI];
              capacityActions.push(['AddRecord', 'MemberDailyCapacities', null, capCreate]);
            }
            for (var capJ = 0; capJ < capReconciliation.updates.length; capJ++) {
              var capUpdate = capReconciliation.updates[capJ];
              capacityActions.push(['UpdateRecord', 'MemberDailyCapacities', capUpdate.id, capUpdate.fields]);
            }

            // Utiliser le helper pour appliquer la réconciliation
            capacitiesToUse = applyCapacityReconciliation(data.capacities, capReconciliation);
          }
        }
        
        // 6. Calculer les heures protégées par date selon le statut
        var protectedHoursByDate = calculateProtectedHoursByDate(protectedEntries);
        
        // 7. Créer le registre de capacité avec les heures protégées correctes
        var registry = createCapacityRegistry({
          memberId: memberId,
          capacities: capacitiesToUse,
          protectedHoursByDate: protectedHoursByDate,
          dateFrom: period.dateFrom,
          dateTo: period.dateTo
        });
        
        log('Registre créé: ' + registry.dates.length + ' jours');
        
        // 6. Traiter chaque affectation dans l'ordre
        var assignmentResults = [];
        var allDiagnostics = [];
        var totalAllocated = 0;
        var totalPlanned = 0;
        var totalUnplanned = 0;
        var hasAssignmentFailure = false;
        
        log('Début traitement de ' + data.assignments.length + ' affectations...');
        
        for (var i = 0; i < data.assignments.length; i++) {
          var assignment = data.assignments[i];
          totalAllocated += assignment.heuresAllouees || 0;
          
          var task = data.tasks[assignment.tache];
          
          if (!task) {
            log('Tâche ' + assignment.tache + ' non trouvée, affectation échouée');
            assignmentResults.push({
              assignmentId: assignment.id,
              success: false,
              error: 'Tâche non trouvée',
              diagnostics: [{ code: 'TASK_NOT_FOUND', taskId: assignment.tache }],
              plannedEntries: [],
              summary: {
                allocatedHours: assignment.heuresAllouees || 0,
                unplannedHours: assignment.heuresAllouees || 0
              }
            });
            totalUnplanned += assignment.heuresAllouees || 0;
            allDiagnostics.push({ code: 'TASK_NOT_FOUND', taskId: assignment.tache, assignmentId: assignment.id });
            hasAssignmentFailure = true;
            continue;
          }
          
          log('Traitement affectation ' + assignment.id + ' (tâche ' + assignment.tache + ')');
          
          // Convertir l'affectation au format domaine
          var domainAssignment = assignmentToDomain(assignment);
          
          // Déterminer la date de début de distribution pour cette affectation
          var distributionStartDate = determineDistributionStartDate(assignment, historyCutoffDate);
          log('distributionStartDate pour affectation ' + assignment.id + ': ' + distributionStartDate);
          
          // Construire uniquement la fenêtre utile à cette affectation. Une
          // surcharge protégée antérieure peut rendre la capacité restante
          // négative : elle reste visible dans le registre, mais ne doit pas
          // invalider la redistribution future d'une autre affectation.
          var capacitiesArray = buildPlanningCapacityWindow(
            registry,
            distributionStartDate,
            domainAssignment.endDate
          );
          
          // Filtrer les TimeEntries pour cette affectation uniquement
          var entriesForAssignment = data.timeEntries.filter(function(e) {
            return e.assignmentId === assignment.id;
          });
          
          // Appeler le moteur de planification avec distributionStartDate
          var planningResult = PlanningEngine.buildAssignmentPlan({
            assignment: domainAssignment,
            capacities: capacitiesArray,
            existingEntries: entriesForAssignment,
            replanFromDate: distributionStartDate,
            precisionHours: 0.01,
            capacityPolicy: 'allow-overload'
          });
          
          // Vérifier les diagnostics bloquants
          var hasBlockingDiagnostic = false;
          var blockingDiagnostics = [];
          for (var j = 0; j < planningResult.diagnostics.length; j++) {
            if (isBlockingDiagnostic(planningResult.diagnostics[j])) {
              hasBlockingDiagnostic = true;
              blockingDiagnostics.push(planningResult.diagnostics[j]);
            }
          }
          
          if (hasBlockingDiagnostic) {
            log('Diagnostic bloquant pour affectation ' + assignment.id + ': ' + JSON.stringify(blockingDiagnostics));
            assignmentResults.push({
              assignmentId: assignment.id,
              success: false,
              error: 'Diagnostic bloquant',
              diagnostics: planningResult.diagnostics,
              plannedEntries: [],
              summary: planningResult.summary
            });
            totalUnplanned += planningResult.summary.unplannedHours || 0;
            allDiagnostics = allDiagnostics.concat(planningResult.diagnostics);
            hasAssignmentFailure = true;
            continue;
          }
          
          // Réserver les heures dans le registre
          var plannedEntries = planningResult.desiredPlan || [];
          var reservationFailed = false;
          for (var k = 0; k < plannedEntries.length; k++) {
            var entry = plannedEntries[k];
            if (!registry.reserveHours(entry.date, entry.plannedHours, true)) {
              reservationFailed = true;
              break;
            }
          }
          
          if (reservationFailed) {
            log('Échec réservation pour affectation ' + assignment.id);
            assignmentResults.push({
              assignmentId: assignment.id,
              success: false,
              error: 'Capacité insuffisante',
              diagnostics: [{ code: 'INSUFFICIENT_CAPACITY', assignmentId: assignment.id }],
              plannedEntries: [],
              summary: planningResult.summary
            });
            totalUnplanned += planningResult.summary.unplannedHours || 0;
            allDiagnostics = allDiagnostics.concat(planningResult.diagnostics);
            hasAssignmentFailure = true;
            continue;
          }
          
          assignmentResults.push({
            assignmentId: assignment.id,
            success: true,
            plannedEntries: plannedEntries,
            diagnostics: planningResult.diagnostics || [],
            summary: planningResult.summary
          });
          
          allDiagnostics = allDiagnostics.concat(planningResult.diagnostics || []);
          totalUnplanned += planningResult.summary.unplannedHours || 0;
        }
        
        // 7. Vérifier la postcondition
        var postconditionCheck = registry.verifyPostcondition();
        
        if (!postconditionCheck.valid) {
          log('Surcharge autorisée: ' + JSON.stringify(postconditionCheck.violations));
          allDiagnostics.push({
            code: 'CAPACITY_OVERCOMMITMENT_ALLOWED',
            violations: postconditionCheck.violations
          });
        }
        
        // 8. Réconciliation globale
        // Créer un index des capacités par date pour le lien capaciteJour
        var capacityIdByDate = {};
        capacitiesToUse.forEach(function(cap) {
          if (cap.id) {
            capacityIdByDate[cap.date] = cap.id;
          }
        });
        
        // Filtrer les entrées existantes pour la réconciliation
        // Inclure TOUTES les entrées mutables
        // Exclure uniquement les lignes vraiment protégées
        var entriesForReconciliation = data.timeEntries.filter(function(e) {
          if (targetAssignmentIdSet && !targetAssignmentIdSet.has(e.assignmentId)) {
            return false;
          }

          // PHASE 1 : Utiliser hasExplicitActual au lieu de actualHours > 0
          var hasRealise = hasExplicitActual(e);
          var isSubmitted = e.sheetStatus === 'submitted';
          var isValidated = e.sheetStatus === 'validated';
          var hasFeuille = e.feuille != null && e.feuille !== '';
          
          // Lignes protégées (exclues de la réconciliation)
          if (isSubmitted || isValidated) {
            return false;
          }
          
          // Lignes avec réalisé explicite (protégées, y compris 0)
          if (hasRealise) {
            return false;
          }
          
          // Lignes avec feuille brouillon : à exclure car l'utilisateur travaille dessus
          if (hasFeuille && e.sheetStatus === 'draft') {
            return false;
          }
          
          // Toutes les autres lignes sont mutables et doivent être réconciliées
          return true;
        });
        
        log('Réconciliation: ' + entriesForReconciliation.length + ' entrées mutables sur ' + data.timeEntries.length + ' totales');
        
        var allDesiredEntries = [];
        assignmentResults.forEach(function(result) {
          if (result.plannedEntries && result.success) {
            result.plannedEntries.forEach(function(entry) {
              allDesiredEntries.push({
                assignmentId: result.assignmentId,
                taskId: entry.taskId,
                memberId: memberId,
                date: entry.date,
                plannedHours: entry.plannedHours,
                baseCapacityHours: entry.baseCapacityHours,
                availableCapacityHours: entry.availableCapacityHours,
                capacityRecordId: capacityIdByDate[entry.date] || null
              });
            });
          }
        });
        
        var reconciliation = reconcileDailyEntries(entriesForReconciliation, allDesiredEntries, {
          precisionHours: 0.01
        });
        
        // 9. Convertir la réconciliation en actions Grist
        var existingEntriesMap = new Map();
        data.timeEntries.forEach(function(e) {
          existingEntriesMap.set(e.id, e);
        });
        var actions = reconciliationToActions(reconciliation, memberId, existingEntriesMap);
        
        // 10. Calculer les totaux depuis le registre
        totalPlanned = 0;
        var totalProtectedHours = 0;
        Object.keys(registry.getRegistry()).forEach(function(date) {
          var regEntry = registry.getRegistry()[date];
          totalPlanned += regEntry.plannedHours;
          totalProtectedHours += regEntry.protectedHours;
        });
        
        // 11. Générer le fingerprint
        var fingerprint = generateFingerprint(data, registry);
        
        log('Preview terminé: ' + totalPlanned + 'h planifiées sur ' + totalAllocated + 'h allouées');
        
        var hasUnplanned = totalUnplanned > 0;
        var hasFailure = hasAssignmentFailure || hasUnplanned;
        
        // Log détaillé pour débogage
        if (hasUnplanned) {
          log('Heures non planifiées: ' + totalUnplanned + 'h');
          assignmentResults.forEach(function(result) {
            if (result.summary && result.summary.unplannedHours > 0) {
              log('  Affectation ' + result.assignmentId + ': ' + result.summary.unplannedHours + 'h non planifiées');
            }
          });
        }
        
        log('Détails du preview: ' + JSON.stringify({
          timeEntryActions: (actions.timeEntryActions || []).length,
          capacityActions: capacityActions.length,
          totalAllocated: totalAllocated,
          totalPlanned: totalPlanned,
          totalUnplanned: totalUnplanned,
          canCommit: !hasFailure || options.allowPartialPlanning === true
        }));
        
        return {
          success: !hasAssignmentFailure,
          memberId: memberId,
          assignmentResults: assignmentResults,
          capacities: Object.keys(registry.getRegistry()).map(function(date) {
            return registry.getRegistry()[date];
          }),
          capacityActions: capacityActions,
          timeEntryActions: actions.timeEntryActions,
          reconciliation: reconciliation,
          diagnostics: allDiagnostics,
          totals: {
            totalAllocatedHours: totalAllocated,
            totalPlannedHours: totalPlanned,
            totalUnplannedHours: totalUnplanned,
            protectedHours: totalProtectedHours
          },
          fingerprint: fingerprint,
          canCommit: !hasFailure || options.allowPartialPlanning === true,
          code: hasAssignmentFailure ? 'ASSIGNMENT_PLANNING_FAILED' : (hasUnplanned ? 'INSUFFICIENT_SHARED_CAPACITY' : 'SUCCESS'),
          targetAssignmentIds: targetAssignmentIds,
          historyCutoffDate: historyCutoffDate,
          capacityPeriod: period,
          formulaDrivenCapacities: data.formulaDrivenCapacities,
          formulaCapacityCoverageRequired: formulaCapacityCoverageRequired,
          memberWeeklyCapacity: data.member.capaciteHebdo,
          defaultWeeklyCapacity: data.defaultWeeklyCapacity,
          memberAvailabilities: data.disponibilites
        };
        
      } catch (e) {
        log('Erreur preview: ' + e.message);
        return {
          success: false,
          code: 'PREVIEW_ERROR',
          message: e.message
        };
      }
    }
    
    /**
     * Génère un fingerprint pour détecter les changements
     * Version améliorée : inclut les champs du domaine réellement chargés
     * - Affectations : ID, heuresAllouees, dates
     * - TimeEntries : ID, affectation, date, prévu, réalisé, statut, révision
     * - Capacités : ID, date, capacité, ratio, source, révision
     * - Disponibilités : ID, dates, ratio
     */
    function generateFingerprint(data, registry) {
      var parts = [];
      
      // Trier pour ordre déterministe
      var sortedAssignments = data.assignments.slice().sort(function(a, b) {
        return a.id - b.id;
      });
      
      // Affectations : ID, heuresAllouees, dates
      sortedAssignments.forEach(function(a) {
        parts.push('A:' + a.id + ':' + a.heuresAllouees + ':' + (a.dateDebut || 'null') + ':' + (a.dateFin || 'null'));
      });
      
      // TimeEntries : trier par ID pour ordre déterministe
      var sortedEntries = data.timeEntries.slice().sort(function(a, b) {
        return a.id - b.id;
      });
      
      sortedEntries.forEach(function(e) {
        var actual = e.actualHours === null || e.actualHours === undefined || e.actualHours === '' ? 'null' : e.actualHours;
        var sheet = e.sheetStatus || 'none';
        var feuille = e.feuille || 'none';
        parts.push('E:' + e.id + ':' + (e.assignmentId || 'null') + ':' + e.date + ':' + e.plannedHours + ':' + actual + ':' + sheet + ':' + feuille + ':' + e.revisionPlan);
      });
      
      // Capacités : trier par date
      var sortedCapacities = data.capacities.slice().sort(function(a, b) {
        return a.date.localeCompare(b.date);
      });
      
      sortedCapacities.forEach(function(c) {
        parts.push('C:' + c.id + ':' + c.date + ':' + c.capaciteTheorique + ':' + c.capaciteDisponible + ':' + c.disponibiliteRatio + ':' + c.source + ':' + c.revision);
      });
      
      // Disponibilités : trier par ID
      var sortedDisponibilites = data.disponibilites.slice().sort(function(a, b) {
        return a.id - b.id;
      });
      
      sortedDisponibilites.forEach(function(d) {
        parts.push('D:' + d.id + ':' + (d.dateDebut || 'null') + ':' + (d.dateFin || 'null') + ':' + (d.dispo || 'null'));
      });

      // Calendrier collectif : une modification de jour férié doit invalider
      // l'état de planification au même titre qu'une absence individuelle.
      var sortedHolidays = (data.holidays || []).slice().sort(function(a, b) {
        return String(a.date).localeCompare(String(b.date)) || Number(a.id) - Number(b.id);
      });
      sortedHolidays.forEach(function(holiday) {
        parts.push('H:' + holiday.id + ':' + holiday.date + ':' + holiday.libelle);
      });
      
      return parts.join('|');
    }
    
    /**
     * Convertit un diff de réconciliation en actions Grist
     */
    function reconciliationToActions(reconciliation, memberId, existingEntriesMap) {
      var capacityActions = [];
      var timeEntryActions = [];
      var updatedEntryIds = new Set();
      var deletedEntryIds = new Set((reconciliation.deletes || []).map(function(entry) { return entry.id; }));
      
      // Créations de TimeEntries
      if (reconciliation.creates && reconciliation.creates.length > 0) {
        for (var i = 0; i < reconciliation.creates.length; i++) {
          var create = reconciliation.creates[i];
          timeEntryActions.push([
            'AddRecord',
            'TimeEntries',
            null,
            {
              affectation: create.assignmentId,
              tache: create.taskId,
              membre: create.memberId,
              date: isoToGristDate(create.date),
              heuresPrevues: create.plannedHours,
              heures: null,  // PHASE 1 : null = proposition, pas encore de réalisé
              capaciteTheorique: create.baseCapacityHours || 0,
              capaciteDisponible: create.availableCapacityHours || 0,
              capaciteJour: create.capacityRecordId,
              revisionPlan: 1,
              description: null,
              imputation: null
            }
          ]);
        }
      }
      
      // Mises à jour de TimeEntries
      if (reconciliation.updates && reconciliation.updates.length > 0) {
        for (var j = 0; j < reconciliation.updates.length; j++) {
          var update = reconciliation.updates[j];
          var fields = {};
          
          if (update.fields.plannedHours !== undefined) {
            fields.heuresPrevues = update.fields.plannedHours;
          }
          if (update.fields.baseCapacityHours !== undefined) {
            fields.capaciteTheorique = update.fields.baseCapacityHours;
          }
          if (update.fields.availableCapacityHours !== undefined) {
            fields.capaciteDisponible = update.fields.availableCapacityHours;
          }
          if (update.fields.capacityRecordId !== undefined) {
            fields.capaciteJour = update.fields.capacityRecordId;
          }
          var existingEntry = existingEntriesMap && existingEntriesMap.get(update.id);
          if (existingEntry && existingEntry.legacyAssignmentResolved && !existingEntry.persistedAssignmentId) {
            fields.affectation = existingEntry.assignmentId;
          }
          
          if (Object.keys(fields).length > 0) {
            // Utiliser la revisionPlan déjà calculée par la réconciliation
            if (update.fields.revisionPlan !== undefined) {
              fields.revisionPlan = update.fields.revisionPlan;
            }
            timeEntryActions.push([
              'UpdateRecord',
              'TimeEntries',
              update.id,
              fields
            ]);
            updatedEntryIds.add(update.id);
          }
        }
      }

      // Une ligne legacy peut déjà être égale au plan désiré : dans ce cas la
      // réconciliation n'a aucune autre colonne à modifier. On persiste quand
      // même son rattachement, sinon le contrôle d'empreinte la considérerait
      // indéfiniment comme une anomalie à replanifier.
      if (existingEntriesMap && typeof existingEntriesMap.forEach === 'function') {
        existingEntriesMap.forEach(function(entry) {
          if (!entry || !entry.legacyAssignmentResolved || entry.persistedAssignmentId ||
              !entry.assignmentId || updatedEntryIds.has(entry.id) || deletedEntryIds.has(entry.id)) {
            return;
          }
          timeEntryActions.push([
            'UpdateRecord',
            'TimeEntries',
            entry.id,
            { affectation: entry.assignmentId }
          ]);
        });
      }
      
      // Suppressions de TimeEntries
      if (reconciliation.deletes && reconciliation.deletes.length > 0) {
        for (var k = 0; k < reconciliation.deletes.length; k++) {
          var del = reconciliation.deletes[k];
          timeEntryActions.push([
            'RemoveRecord',
            'TimeEntries',
            del.id
          ]);
        }
      }
      
      return {
        capacityActions: capacityActions,
        timeEntryActions: timeEntryActions
      };
    }
    
    /**
     * Commit de la planification pour un membre - Version multi-phase
     * Phase 1 : Upsert des capacités
     * Phase 2 : Rechargement et nouveau preview
     * Phase 3 : Mutation des TimeEntries avec vrais IDs de capacité
     * Phase 4 : Nettoyage sûr des capacités (optionnel)
     */
    async function commitMember(memberId, preview, options) {
      options = options || {};
      
      try {
        log('Commit planification membre ' + memberId + ' (multi-phase)');
        
        if (!preview || !preview.success) {
          return {
            success: false,
            code: 'INVALID_PREVIEW'
          };
        }
        
        // Récupérer historyCutoffDate du preview ou le recalculer
        var historyCutoffDate = preview.historyCutoffDate || determineHistoryCutoffDate(options);
        var targetAssignmentIds = normalizeTargetAssignmentIds(
          preview.targetAssignmentIds !== undefined
            ? preview.targetAssignmentIds
            : options.targetAssignmentIds
        );
        var targetAssignmentIdSet = createAssignmentIdSet(targetAssignmentIds);
        
        // Vérifier canCommit
        if (!preview.canCommit) {
          return {
            success: false,
            code: preview.code || 'CANNOT_COMMIT',
            message: 'Le preview indique que le commit n\'est pas autorisé'
          };
        }
        
        // Vérifier le fingerprint (optionnel)
        if (options.expectedFingerprint && preview.fingerprint !== options.expectedFingerprint) {
          return {
            success: false,
            code: 'STALE_PREVIEW',
            message: 'Le preview est obsolète'
          };
        }
        
        var phases = {
          capacityUpsert: { actionsExecuted: 0 },
          timeEntryReconciliation: { actionsExecuted: 0 },
          capacityCleanup: { actionsExecuted: 0 }
        };
        
        // =========================================================================
        // PHASE 1 : Upsert des capacités
        // =========================================================================
        log('PHASE 1 : Upsert des capacités (' + preview.capacityActions.length + ' actions)');

        if (preview.formulaDrivenCapacities && preview.formulaCapacityCoverageRequired) {
          var formulaCoverage = await CapacityService.ensureMemberDailyCapacities(
            grist,
            memberId,
            preview.capacityPeriod.dateFrom,
            preview.capacityPeriod.dateTo,
            {
              weeklyCapacity: preview.memberWeeklyCapacity,
              availabilities: preview.memberAvailabilities || [],
              defaultWeeklyCapacity: preview.defaultWeeklyCapacity || 35,
              source: 'calcul',
              forceHistoricalRebuild: true
            }
          );
          if (!formulaCoverage.success) {
            return {
              success: false,
              code: formulaCoverage.error && formulaCoverage.error.code || 'FORMULA_CAPACITY_COVERAGE_FAILED',
              message: formulaCoverage.error && formulaCoverage.error.message || 'Impossible de matérialiser les capacités formulées.',
              phases: phases
            };
          }
          phases.capacityUpsert.actionsExecuted += formulaCoverage.actionsExecuted || 0;
          log('Phase 1 formulée : ' + (formulaCoverage.actionsExecuted || 0) + ' lignes de couverture matérialisées');
        }
        
        if (preview.capacityActions.length > 0) {
          var capacityResult = await grist.docApi.applyUserActions(preview.capacityActions);
          phases.capacityUpsert.actionsExecuted = preview.capacityActions.length;
          log('Phase 1 terminée : ' + preview.capacityActions.length + ' capacités créées/mises à jour');
        } else {
          log('Phase 1 : aucune action de capacité');
        }
        
        // =========================================================================
        // PHASE 2 : Rechargement et NOUVEAU CALCUL INTÉGRAL avec les données fraîches
        // =========================================================================
        log('PHASE 2 : Rechargement des données et NOUVEAU CALCUL');
        
        // Recharger TOUTES les données fraîches après écriture des capacités
        var refreshedData = await loadMemberData(memberId);
        var refreshedSourceAssignmentCount = refreshedData.assignments.length;
        refreshedData.assignments = materializedAssignmentsOnly(refreshedData.assignments);
        var refreshedVirtualAssignmentCount = refreshedSourceAssignmentCount - refreshedData.assignments.length;

        if (targetAssignmentIdSet) {
          refreshedData.assignments = refreshedData.assignments.filter(function(assignment) {
            return targetAssignmentIdSet.has(assignment.id);
          });
          log('Recalcul ciblé sur les affectations: ' + targetAssignmentIds.join(', '));
        }

        if (refreshedVirtualAssignmentCount > 0) {
          log(refreshedVirtualAssignmentCount + ' affectation(s) ponctuelle(s) exclue(s) du recalcul matériel');
        }
        
        // Filtrer les entrées protégées avec les nouvelles données
        var refreshedFeuillesById = {};
        refreshedData.feuilles.forEach(function(f) {
          refreshedFeuillesById[f.id] = f;
        });
        
        var refreshedProtectedEntries = identifyProtectedEntries(refreshedData.timeEntries, refreshedFeuillesById, {
          historyCutoffDate: historyCutoffDate
        });

        refreshedProtectedEntries = protectEntriesOutsideTarget(
          refreshedProtectedEntries,
          refreshedData.timeEntries,
          targetAssignmentIdSet
        );
        
        log('Données rechargées : ' + refreshedData.assignments.length + ' affectations, ' + refreshedData.timeEntries.length + ' TimeEntries, ' + refreshedProtectedEntries.length + ' protégées');
        
        // loadMemberData vient de relire MemberDailyCapacities après la phase 1.
        // Réutiliser cette vue fraîche évite un troisième transfert complet de la
        // table sans affaiblir le recalcul post-écriture ni sa protection contre
        // les previews devenus obsolètes.
        var refreshedCapacities = refreshedData.capacities || [];
        var capacityIdByDate = {};

        for (var capI = 0; capI < refreshedCapacities.length; capI++) {
          capacityIdByDate[refreshedCapacities[capI].date] = refreshedCapacities[capI].id;
        }

        log('Capacités rechargées : ' + Object.keys(capacityIdByDate).length + ' dates indexées');
        
        // Recalculer la période de capacité avec les données fraîches
        var refreshedPeriod = calculateCapacityPeriod(refreshedData.assignments, refreshedProtectedEntries, historyCutoffDate);
        
        if (!refreshedPeriod || !refreshedPeriod.dateFrom || !refreshedPeriod.dateTo) {
          log('Erreur : période de capacité invalide après rechargement');
          return {
            success: false,
            code: 'INVALID_PERIOD_AFTER_RELOAD',
            message: 'La période de capacité est invalide après rechargement',
            phases: phases
          };
        }
        
        log('Période recalculée : ' + refreshedPeriod.dateFrom + ' → ' + refreshedPeriod.dateTo);
        
        // Calculer les heures protégées par date
        var refreshedProtectedHoursByDate = calculateProtectedHoursByDate(refreshedProtectedEntries);
        
        // Créer le registre de capacité avec les données fraîches
        var refreshedRegistry = createCapacityRegistry({
          memberId: memberId,
          capacities: refreshedCapacities,
          protectedHoursByDate: refreshedProtectedHoursByDate,
          dateFrom: refreshedPeriod.dateFrom,
          dateTo: refreshedPeriod.dateTo
        });
        
        log('Registre recréé : ' + refreshedRegistry.dates.length + ' jours');
        
        // =========================================================================
        // NOUVEAU CALCUL INTÉGRAL DE TOUTES LES AFFECTATIONS
        // =========================================================================
        log('NOUVEAU CALCUL : ' + refreshedData.assignments.length + ' affectations');
        
        var refreshedAssignmentResults = [];
        var allDiagnostics = [];
        var totalAllocated = 0;
        var totalPlanned = 0;
        var totalUnplanned = 0;
        var hasAssignmentFailure = false;
        
        for (var i = 0; i < refreshedData.assignments.length; i++) {
          var assignment = refreshedData.assignments[i];
          totalAllocated += assignment.heuresAllouees || 0;
          
          var task = refreshedData.tasks[assignment.tache];
          
          if (!task) {
            log('Tâche ' + assignment.tache + ' non trouvée après rechargement');
            refreshedAssignmentResults.push({
              assignmentId: assignment.id,
              success: false,
              error: 'Tâche non trouvée',
              diagnostics: [{ code: 'TASK_NOT_FOUND', taskId: assignment.tache }],
              plannedEntries: [],
              summary: {
                allocatedHours: assignment.heuresAllouees || 0,
                unplannedHours: assignment.heuresAllouees || 0
              }
            });
            totalUnplanned += assignment.heuresAllouees || 0;
            allDiagnostics.push({ code: 'TASK_NOT_FOUND', taskId: assignment.tache, assignmentId: assignment.id });
            hasAssignmentFailure = true;
            continue;
          }
          
          // Convertir l'affectation au format domaine
          var domainAssignment = assignmentToDomain(assignment);
          
          // Déterminer la date de début de distribution
          var distributionStartDate = determineDistributionStartDate(assignment, historyCutoffDate);
          
          // Construire la même fenêtre bornée et non négative que lors du preview.
          var capacitiesArray = buildPlanningCapacityWindow(
            refreshedRegistry,
            distributionStartDate,
            domainAssignment.endDate
          );
          
          // Filtrer les TimeEntries pour cette affectation uniquement
          var entriesForAssignment = refreshedData.timeEntries.filter(function(e) {
            return e.assignmentId === assignment.id;
          });
          
          // Appeler le moteur de planification AVEC LES DONNÉES FRAÎCHES
          var planningResult = PlanningEngine.buildAssignmentPlan({
            assignment: domainAssignment,
            capacities: capacitiesArray,
            existingEntries: entriesForAssignment,
            replanFromDate: distributionStartDate,
            precisionHours: 0.01,
            capacityPolicy: 'allow-overload'
          });
          
          // Vérifier les diagnostics bloquants
          var hasBlockingDiagnostic = false;
          var blockingDiagnostics = [];
          for (var j = 0; j < planningResult.diagnostics.length; j++) {
            if (isBlockingDiagnostic(planningResult.diagnostics[j])) {
              hasBlockingDiagnostic = true;
              blockingDiagnostics.push(planningResult.diagnostics[j]);
            }
          }
          
          if (hasBlockingDiagnostic) {
            log('Diagnostic bloquant pour affectation ' + assignment.id + ' après rechargement: ' + JSON.stringify(blockingDiagnostics));
            refreshedAssignmentResults.push({
              assignmentId: assignment.id,
              success: false,
              error: 'Diagnostic bloquant',
              diagnostics: planningResult.diagnostics,
              plannedEntries: [],
              summary: planningResult.summary
            });
            totalUnplanned += planningResult.summary.unplannedHours || 0;
            allDiagnostics = allDiagnostics.concat(planningResult.diagnostics);
            hasAssignmentFailure = true;
            continue;
          }
          
          // Réserver les heures dans le registre
          var plannedEntries = planningResult.desiredPlan || [];
          var reservationFailed = false;
          for (var k = 0; k < plannedEntries.length; k++) {
            var entry = plannedEntries[k];
            if (!refreshedRegistry.reserveHours(entry.date, entry.plannedHours, true)) {
              reservationFailed = true;
              break;
            }
          }
          
          if (reservationFailed) {
            log('Échec réservation pour affectation ' + assignment.id + ' après rechargement');
            refreshedAssignmentResults.push({
              assignmentId: assignment.id,
              success: false,
              error: 'Capacité insuffisante',
              diagnostics: [{ code: 'INSUFFICIENT_CAPACITY', assignmentId: assignment.id }],
              plannedEntries: [],
              summary: planningResult.summary
            });
            totalUnplanned += planningResult.summary.unplannedHours || 0;
            allDiagnostics = allDiagnostics.concat(planningResult.diagnostics);
            hasAssignmentFailure = true;
            continue;
          }
          
          refreshedAssignmentResults.push({
            assignmentId: assignment.id,
            success: true,
            plannedEntries: plannedEntries,
            diagnostics: planningResult.diagnostics || [],
            summary: planningResult.summary
          });
          
          allDiagnostics = allDiagnostics.concat(planningResult.diagnostics || []);
          totalUnplanned += planningResult.summary.unplannedHours || 0;
        }

        if (hasAssignmentFailure) {
          log('Échec du recalcul après rechargement: ' + JSON.stringify(allDiagnostics));
          return {
            success: false,
            code: 'ASSIGNMENT_PLANNING_FAILED_AFTER_RELOAD',
            diagnostics: allDiagnostics,
            phases: phases,
            capacitiesWritten: phases.capacityUpsert.actionsExecuted > 0,
            timeEntriesWritten: false
          };
        }

        if (totalUnplanned > 0 && !options.allowPartialPlanning) {
          log('Capacité insuffisante après rechargement: ' + totalUnplanned + 'h non planifiées');
          return {
            success: false,
            code: 'INSUFFICIENT_SHARED_CAPACITY_AFTER_RELOAD',
            diagnostics: allDiagnostics,
            unplannedHours: totalUnplanned,
            phases: phases,
            capacitiesWritten: phases.capacityUpsert.actionsExecuted > 0,
            timeEntriesWritten: false
          };
        }
        if (totalUnplanned > 0) {
          allDiagnostics.push({
            code: 'PARTIAL_PLANNING_COMMITTED',
            unplannedHours: totalUnplanned,
            message: 'Les prévisions incompatibles avec la capacité ont été retirées ; le reliquat reste non planifié.'
          });
        }
        
        // Vérifier la postcondition
        var postconditionCheck = refreshedRegistry.verifyPostcondition();
        
        if (!postconditionCheck.valid) {
          log('Surcharge autorisée après rechargement: ' + JSON.stringify(postconditionCheck.violations));
          allDiagnostics.push({
            code: 'CAPACITY_OVERCOMMITMENT_ALLOWED',
            violations: postconditionCheck.violations
          });
        }
        
        // =========================================================================
        // RÉCONCILIATION TIMEENTRIES AVEC LE NOUVEAU PLAN
        // =========================================================================
        log('Réconciliation avec nouveau plan calculé');
        
        // Filtrer les entrées mutables pour la réconciliation
        var refreshedEntriesForReconciliation = refreshedData.timeEntries.filter(function(e) {
          if (targetAssignmentIdSet && !targetAssignmentIdSet.has(e.assignmentId)) {
            return false;
          }

          var hasRealise = hasExplicitActual(e);
          var isSubmitted = e.sheetStatus === 'submitted';
          var isValidated = e.sheetStatus === 'validated';
          var hasFeuille = e.feuille != null && e.feuille !== '';
          
          if (isSubmitted || isValidated) {
            return false;
          }
          
          if (hasRealise) {
            return false;
          }
          
          if (hasFeuille && e.sheetStatus === 'draft') {
            return false;
          }
          
          return true;
        });
        
        log('Entrées mutables pour réconciliation : ' + refreshedEntriesForReconciliation.length);
        
        // Construire le plan désiré avec les vrais IDs de capacité
        var refreshedDesiredEntries = [];
        refreshedAssignmentResults.forEach(function(result) {
          if (result.plannedEntries && result.success) {
            result.plannedEntries.forEach(function(entry) {
              refreshedDesiredEntries.push({
                assignmentId: result.assignmentId,
                taskId: entry.taskId,
                memberId: memberId,
                date: entry.date,
                plannedHours: entry.plannedHours,
                baseCapacityHours: entry.baseCapacityHours,
                availableCapacityHours: entry.availableCapacityHours,
                capacityRecordId: capacityIdByDate[entry.date] || null
              });
            });
          }
        });
        
        // Réconciliation
        var refreshedReconciliation = reconcileDailyEntries(refreshedEntriesForReconciliation, refreshedDesiredEntries, {
          precisionHours: 0.01
        });
        
        log('Nouvelle réconciliation : ' + refreshedReconciliation.creates.length + ' créations, ' + 
            refreshedReconciliation.updates.length + ' updates, ' + refreshedReconciliation.deletes.length + ' suppressions');
        
        // 0.1 - Vérifier les conflits après rechargement
        if (refreshedReconciliation.conflicts && refreshedReconciliation.conflicts.length > 0) {
          log('Conflits détectés après rechargement : ' + refreshedReconciliation.conflicts.length);
          return {
            success: false,
            code: 'TIME_ENTRY_CONFLICT_AFTER_RELOAD',
            conflicts: refreshedReconciliation.conflicts,
            phases: phases,
            capacitiesWritten: true,
            timeEntriesWritten: false
          };
        }
        
        // Convertir en actions Grist
        var existingEntriesMap = new Map();
        refreshedData.timeEntries.forEach(function(e) {
          existingEntriesMap.set(e.id, e);
        });
        
        var refreshedActions = reconciliationToActions(refreshedReconciliation, memberId, existingEntriesMap);
        var correctedTimeEntryActions = refreshedActions.timeEntryActions;
        
        // =========================================================================
        // PHASE 3 : Mutation des TimeEntries
        // =========================================================================
        log('PHASE 3 : Mutation des TimeEntries (' + correctedTimeEntryActions.length + ' actions)');
        
        if (correctedTimeEntryActions.length > 0) {
          var timeEntryResult = await grist.docApi.applyUserActions(correctedTimeEntryActions);
          phases.timeEntryReconciliation.actionsExecuted = correctedTimeEntryActions.length;
          log('Phase 3 terminée : ' + correctedTimeEntryActions.length + ' TimeEntries créées/mises à jour/supprimées');
        } else {
          log('Phase 3 : aucune action TimeEntry');
        }
        
        // =========================================================================
        // PHASE 4 : Nettoyage sûr des capacités obsolètes
        // =========================================================================
        log('PHASE 4 : Nettoyage des capacités obsolètes');
        
        var cleanupActions = targetAssignmentIdSet
          ? []
          : await buildCapacityCleanupActions(memberId, historyCutoffDate);

        if (targetAssignmentIdSet) {
          log('Phase 4 : nettoyage global ignoré pour un recalcul ciblé');
        }
        
        if (cleanupActions.length > 0) {
          log('Nettoyage de ' + cleanupActions.length + ' capacités obsolètes');
          await grist.docApi.applyUserActions(cleanupActions);
          phases.capacityCleanup.actionsExecuted = cleanupActions.length;
          log('Phase 4 terminée : ' + cleanupActions.length + ' capacités supprimées');
        } else {
          log('Phase 4 : aucune capacité à nettoyer');
        }
        
        // =========================================================================
        // Résultat final
        // =========================================================================
        var totalActions = phases.capacityUpsert.actionsExecuted + 
                          phases.timeEntryReconciliation.actionsExecuted + 
                          phases.capacityCleanup.actionsExecuted;

        // L’état persistant est écrit seulement après le commit intégral. Il
        // sert à détecter au prochain affichage du Plan qu’une disponibilité
        // (SIRH ou prévisionnelle) a modifié les capacités. Son échec ne remet
        // pas en cause les écritures métier déjà réalisées ; il provoquera au
        // pire une nouvelle vérification à la prochaine ouverture.
        var planningStateWarning = null;
        if (!targetAssignmentIdSet) {
          try {
            await persistPlanningState(memberId, refreshedData, refreshedPeriod, options);
          } catch (stateError) {
            planningStateWarning = stateError.message || String(stateError);
            log('État de planification non enregistré: ' + planningStateWarning);
          }
        } else {
          // Une replanification déclenchée depuis le Gantt peut ne couvrir que
          // certaines affectations. Elle ne peut donc pas certifier que le
          // plan global du membre est cohérent avec ses disponibilités.
          log('État de planification global conservé après recalcul ciblé');
        }
        
        log('Commit terminé : ' + totalActions + ' actions totales');
        
        return {
          success: true,
          memberId: memberId,
          phases: phases,
          totalActionsExecuted: totalActions,
          code: 'SUCCESS',
          planningStateWarning: planningStateWarning
        };
        
      } catch (e) {
        log('Erreur commit: ' + e.message);
        return {
          success: false,
          code: 'COMMIT_ERROR',
          message: e.message,
          phases: phases
        };
      }
    }
    
    /**
     * Construit les actions de nettoyage des capacités obsolètes
     * @param {number} memberId - ID du membre
     * @param {string} historyCutoffDate - Date de coupure historique
     * @returns {Promise<Array>} Actions de suppression
     */
    async function buildCapacityCleanupActions(memberId, historyCutoffDate) {
      // Charger les données nécessaires
      var tables = await Promise.all([
        grist.docApi.fetchTable('TaskAssignments'),
        grist.docApi.fetchTable('TimeEntries'),
        grist.docApi.fetchTable('MemberDailyCapacities')
      ]);
      
      var assignmentsTable = tables[0];
      var timeEntriesTable = tables[1];
      var capacitiesTable = tables[2];
      
      // Filtrer les affectations actives du membre
      var assignments = [];
      if (assignmentsTable.id) {
        for (var i = 0; i < assignmentsTable.id.length; i++) {
          if (assignmentsTable.membre[i] === memberId && assignmentsTable.actif[i] !== false) {
            assignments.push({
              id: assignmentsTable.id[i],
              tache: assignmentsTable.tache[i],
              membre: assignmentsTable.membre[i],
              dateDebut: assignmentsTable.dateDebut[i],
              dateFin: assignmentsTable.dateFin[i]
            });
          }
        }
      }
      
      // Filtrer les TimeEntries du membre
      var timeEntries = [];
      if (timeEntriesTable.id) {
        for (var j = 0; j < timeEntriesTable.id.length; j++) {
          if (timeEntriesTable.membre[j] === memberId) {
            timeEntries.push({
              id: timeEntriesTable.id[j],
              affectation: timeEntriesTable.affectation[j],
              date: timeEntriesTable.date[j],
              capaciteJour: timeEntriesTable.capaciteJour[j]
            });
          }
        }
      }
      
      // Filtrer les capacités du membre
      var capacities = [];
      if (capacitiesTable.id) {
        for (var k = 0; k < capacitiesTable.id.length; k++) {
          if (capacitiesTable.membre[k] === memberId) {
            capacities.push({
              id: capacitiesTable.id[k],
              membre: capacitiesTable.membre[k],
              date: capacitiesTable.date[k],
              source: capacitiesTable.source[k]
            });
          }
        }
      }
      
      // Construire l'ensemble des dates utiles
      var usefulDates = new Set();
      
      // Dates des affectations actives
      assignments.forEach(function(assignment) {
        var start = gristDateToIso(assignment.dateDebut);
        var end = gristDateToIso(assignment.dateFin);
        
        if (start && end) {
          var dates = generateDateRange(start, end);
          dates.forEach(function(date) {
            usefulDates.add(date);
          });
        }
      });
      
      // Dates des TimeEntries
      timeEntries.forEach(function(entry) {
        var date = gristDateToIso(entry.date);
        if (date) {
          usefulDates.add(date);
        }
      });
      
      // IDs de capacité référencés par les TimeEntries
      var referencedCapacityIds = new Set();
      timeEntries.forEach(function(entry) {
        var capId = Number(entry.capaciteJour);
        if (capId) {
          referencedCapacityIds.add(capId);
        }
      });
      
      // Filtrer les capacités supprimables
      var cleanupActions = [];
      
      capacities.forEach(function(capacity) {
        var date = gristDateToIso(capacity.date);
        var source = String(capacity.source || '').toLowerCase();
        
        // Critères de suppression :
        // 1. source = 'calcul' (pas manuel, pas Lucca)
        // 2. date >= historyCutoffDate (pas historique)
        // 3. date absente des dates utiles
        // 4. ID absent des capacités référencées
        var isCalculated = source === 'calcul';
        var isNotHistorical = date && date >= historyCutoffDate;
        var isNotUseful = date && !usefulDates.has(date);
        var isNotReferenced = !referencedCapacityIds.has(Number(capacity.id));
        
        if (isCalculated && isNotHistorical && isNotUseful && isNotReferenced) {
          cleanupActions.push([
            'RemoveRecord',
            'MemberDailyCapacities',
            capacity.id
          ]);
        }
      });
      
      return cleanupActions;
    }
    
    /**
     * Commit des actions de capacité uniquement (sans le planning)
     * Utile lorsque le planning est bloqué mais qu'on veut quand même enregistrer les capacités
     */
    async function commitCapacityActions(preview) {
      var actions = preview && preview.capacityActions ? preview.capacityActions : [];
      
      if (!actions.length) {
        log('Aucune action de capacité à appliquer');
        return {
          success: true,
          actionsExecuted: 0
        };
      }
      
      log('Application de ' + actions.length + ' actions de capacité...');
      
      try {
        var result = await grist.docApi.applyUserActions(actions);
        log('Commit capacité terminé: ' + actions.length + ' actions');
        
        return {
          success: true,
          actionsExecuted: actions.length,
          result: result
        };
      } catch (e) {
        log('Erreur commit capacité: ' + e.message);
        return {
          success: false,
          code: 'CAPACITY_COMMIT_ERROR',
          message: e.message
        };
      }
    }
    
    /**
     * Replanifie plusieurs membres
     */
    async function replanMembers(memberIds, options) {
      options = options || {};
      
      log('Replanification de ' + memberIds.length + ' membres');
      
      var results = [];
      
      for (var i = 0; i < memberIds.length; i++) {
        var memberId = memberIds[i];
        
        var preview = await previewMember(memberId, options);
        
        if (!preview.success || !preview.canCommit) {
          results.push({
            memberId: memberId,
            success: false,
            code: preview.code
          });
          continue;
        }
        
        var commitResult = await commitMember(memberId, preview, options);
        
        results.push({
          memberId: memberId,
          success: commitResult.success,
          actionsExecuted: commitResult.totalActionsExecuted || 0
        });
      }
      
      return {
        success: results.every(function(r) { return r.success; }),
        results: results
      };
    }
    
    /**
     * Replanifie une tâche (tous ses assignés)
     */
    async function replanTask(taskId, options) {
      options = options || {};
      
      log('Replanification tâche ' + taskId);
      
      var assignmentsData = await grist.docApi.fetchTable('TaskAssignments');
      var taskAssignments = [];
      
      if (assignmentsData.id) {
        for (var i = 0; i < assignmentsData.id.length; i++) {
          if (assignmentsData.tache[i] === taskId && assignmentsData.actif[i] !== false) {
            taskAssignments.push({
              id: assignmentsData.id[i],
              tache: assignmentsData.tache[i],
              membre: assignmentsData.membre[i]
            });
          }
        }
      }
      
      var memberIds = [];
      taskAssignments.forEach(function(a) {
        if (memberIds.indexOf(a.membre) < 0) {
          memberIds.push(a.membre);
        }
      });
      
      return await replanMembers(memberIds, options);
    }
    
    /**
     * Replanifie plusieurs tâches
     */
    async function replanTasks(taskIds, options) {
      options = options || {};
      
      log('Replanification de ' + taskIds.length + ' tâches');
      
      var assignmentsData = await grist.docApi.fetchTable('TaskAssignments');
      var taskAssignments = [];
      
      if (assignmentsData.id) {
        for (var i = 0; i < assignmentsData.id.length; i++) {
          if (taskIds.indexOf(assignmentsData.tache[i]) >= 0 && assignmentsData.actif[i] !== false) {
            taskAssignments.push({
              id: assignmentsData.id[i],
              tache: assignmentsData.tache[i],
              membre: assignmentsData.membre[i]
            });
          }
        }
      }
      
      var memberIds = [];
      taskAssignments.forEach(function(a) {
        if (memberIds.indexOf(a.membre) < 0) {
          memberIds.push(a.membre);
        }
      });
      
      return await replanMembers(memberIds, options);
    }

    /**
     * Supprime les prévisions matérialisées devenues incompatibles avec le
     * mode `ponctuel`. Les charges ponctuelles sont rendues virtuellement par
     * le Plan : conserver ces TimeEntries les compterait une seconde fois.
     *
     * Le nettoyage est volontairement étroit : jamais de réel, jamais de
     * feuille, jamais de passé, jamais de rattachement legacy ambigu.
     */
    async function reconcilePunctualForecastEntries(memberId, options) {
      options = options || {};
      if (!memberId) {
        return { success: false, code: 'MISSING_MEMBER_ID', message: 'memberId est requis' };
      }

      try {
        var data = await loadMemberData(memberId);
        var todayIso = gristDateToIso(options.todayIso) || determineHistoryCutoffDate(options);
        var resolvedEntries = resolvePunctualForecastEntries(data.timeEntries, data.assignments);
        var cleanableEntries = resolvedEntries.filter(function(entry) {
          if (!entry || !entry.punctualAssignmentId || !entry.date || entry.date < todayIso) return false;
          if (hasExplicitActual(entry) || entry.feuille) return false;
          return Number(entry.plannedHours || 0) !== 0;
        });
        var protectedOrHistoricalCount = resolvedEntries.filter(function(entry) {
          if (!entry || !entry.punctualAssignmentId) return false;
          return !cleanableEntries.some(function(candidate) { return candidate.id === entry.id; });
        }).length;
        var actions = cleanableEntries.map(function(entry) {
          return ['RemoveRecord', 'TimeEntries', entry.id];
        });

        var result = {
          success: true,
          memberId: Number(memberId),
          todayIso: todayIso,
          dryRun: options.dryRun === true,
          actions: actions,
          cleanedEntryIds: cleanableEntries.map(function(entry) { return entry.id; }),
          cleanedAssignmentIds: Array.from(new Set(cleanableEntries.map(function(entry) {
            return entry.punctualAssignmentId;
          }))),
          protectedOrHistoricalCount: protectedOrHistoricalCount
        };
        if (!options.dryRun && actions.length) {
          await grist.docApi.applyUserActions(actions);
        }
        return result;
      } catch (error) {
        log('Erreur réconciliation ponctuelle: ' + error.message);
        return {
          success: false,
          memberId: Number(memberId),
          code: 'PUNCTUAL_FORECAST_RECONCILIATION_ERROR',
          message: error.message,
          canRetry: true
        };
      }
    }

    /**
     * Corrige les marqueurs techniques laissés par les anciennes versions du
     * planificateur. Elles écrivaient parfois `heures = 0` pour une ligne de
     * prévision vide dans une feuille encore brouillon. Un zéro déclaré reste
     * bien du réalisé : cette réconciliation n'agit que si tous les indices
     * techniques concordent (prévu 0, révision 0, pas de métadonnée, brouillon).
     */
    async function reconcileLegacyTechnicalZeroActuals(memberId, options) {
      options = options || {};
      if (!memberId) {
        return { success: false, code: 'MISSING_MEMBER_ID', message: 'memberId est requis' };
      }

      try {
        var data = await loadMemberData(memberId);
        var candidates = data.timeEntries.filter(function(entry) {
          if (!entry || Number(entry.actualHours) !== 0 || Number(entry.plannedHours || 0) !== 0) {
            return false;
          }
          if (Number(entry.revisionPlan || 0) !== 0 || !entry.feuille || entry.sheetStatus !== 'draft') {
            return false;
          }
          return !(entry.description && String(entry.description).trim()) &&
            !(entry.imputation && String(entry.imputation).trim());
        });
        var actions = candidates.map(function(entry) {
          return ['UpdateRecord', 'TimeEntries', entry.id, { heures: null }];
        });
        var result = {
          success: true,
          memberId: Number(memberId),
          dryRun: options.dryRun === true,
          actions: actions,
          normalizedEntryIds: candidates.map(function(entry) { return entry.id; })
        };
        if (!result.dryRun && actions.length) {
          await grist.docApi.applyUserActions(actions);
        }
        return result;
      } catch (error) {
        log('Erreur normalisation des zéros techniques: ' + error.message);
        return {
          success: false,
          memberId: Number(memberId),
          code: 'TECHNICAL_ZERO_RECONCILIATION_ERROR',
          message: error.message,
          canRetry: true
        };
      }
    }
    
    /**
     * API PUBLIQUE LOT 2 : Replanifie un membre après un changement de disponibilité
     * 
     * @param {number} memberId - ID du membre à replanifier
     * @param {string} affectedStartDate - Date de début de la période affectée (YYYY-MM-DD)
     * @param {string} affectedEndDate - Date de fin de la période affectée (YYYY-MM-DD)
     * @param {Object} options - Options de replanification
     * @param {string} [options.todayIso] - Date de référence pour les tests (YYYY-MM-DD)
     * @param {boolean} [options.dryRun=false] - Si true, ne fait qu'un preview sans écrire
     * @param {boolean} [options.forceHistoricalRebuild=false] - Si true, autorise la modification du passé
     * @param {boolean} [options.forceSourceOverride=false] - Si true, ignore la priorité des sources
     * @returns {Promise<Object>} Résultat avec success, memberId, capacityActions, timeEntryActions, etc.
     */
    async function replanMemberAfterAvailabilityChange(memberId, affectedStartDate, affectedEndDate, options) {
      options = options || {};
      
      log('Replanification membre ' + memberId + ' après changement disponibilité [' + affectedStartDate + ' → ' + affectedEndDate + ']');
      
      try {
        // Validation des paramètres
        if (!memberId) {
          return {
            success: false,
            code: 'MISSING_MEMBER_ID',
            message: 'memberId est requis'
          };
        }
        
        if (!affectedStartDate || !affectedEndDate) {
          return {
            success: false,
            code: 'MISSING_DATES',
            message: 'affectedStartDate et affectedEndDate sont requis'
          };
        }
        
        // Phase A — PREVIEW
        log('PHASE A : Preview de la replanification');
        
        var previewOptions = {
          todayIso: options.todayIso,
          forceHistoricalRebuild: options.forceHistoricalRebuild || false,
          forceSourceOverride: options.forceSourceOverride || false,
          allowPartialPlanning: true
        };
        
        var preview = await previewMember(memberId, previewOptions);
        
        if (!preview.success) {
          log('Preview échoué : ' + preview.code);
          return {
            success: false,
            memberId: memberId,
            affectedStartDate: affectedStartDate,
            affectedEndDate: affectedEndDate,
            code: preview.code,
            message: preview.message,
            diagnostics: preview.diagnostics || [],
            canCommit: false
          };
        }
        
        // Calculer les totaux depuis le registre
        var totals = {
          totalAllocatedHours: preview.totals.totalAllocatedHours || 0,
          totalProtectedHours: preview.totals.protectedHours || 0,
          totalPlannedHours: preview.totals.totalPlannedHours || 0,
          totalUnplannedHours: preview.totals.totalUnplannedHours || 0
        };
        
        var result = {
          success: true,
          memberId: memberId,
          affectedStartDate: affectedStartDate,
          affectedEndDate: affectedEndDate,
          capacityActions: preview.capacityActions || [],
          timeEntryActions: preview.timeEntryActions || [],
          assignmentResults: preview.assignmentResults || [],
          totals: totals,
          diagnostics: preview.diagnostics || [],
          canCommit: preview.canCommit !== false,
          fingerprint: preview.fingerprint,
          historyCutoffDate: preview.historyCutoffDate,
          capacityPeriod: preview.capacityPeriod
        };
        
        // Si dryRun, retourner le preview sans commit
        if (options.dryRun) {
          log('Mode dryRun, retour du preview sans commit');
          return result;
        }
        
        // Phase B — COMMIT
        log('PHASE B : Commit de la replanification');
        
        if (!result.canCommit) {
          log('Commit non autorisé selon le preview');
          return {
            success: false,
            memberId: memberId,
            affectedStartDate: affectedStartDate,
            affectedEndDate: affectedEndDate,
            code: preview.code || 'CANNOT_COMMIT',
            message: 'Le preview indique que le commit n\'est pas autorisé',
            capacityActions: preview.capacityActions || [],
            timeEntryActions: preview.timeEntryActions || [],
            assignmentResults: preview.assignmentResults || [],
            totals: totals,
            diagnostics: preview.diagnostics || [],
            canCommit: false
          };
        }
        
        // Exécuter le commit
        var commitResult = await commitMember(memberId, preview, {
          todayIso: options.todayIso,
          expectedFingerprint: preview.fingerprint,
          allowPartialPlanning: true
        });
        
        if (!commitResult.success) {
          log('Commit échoué : ' + commitResult.code);
          
          // Déterminer le type d'échec partiel
          var phasesExecuted = [];
          var phasesRemaining = [];
          var actionsApplied = 0;
          
          if (commitResult.phases) {
            if (commitResult.phases.capacityUpsert && commitResult.phases.capacityUpsert.actionsExecuted > 0) {
              phasesExecuted.push('capacityUpsert');
              actionsApplied += commitResult.phases.capacityUpsert.actionsExecuted;
            } else {
              phasesRemaining.push('capacityUpsert');
            }
            if (commitResult.phases.timeEntryReconciliation && commitResult.phases.timeEntryReconciliation.actionsExecuted > 0) {
              phasesExecuted.push('timeEntryReconciliation');
              actionsApplied += commitResult.phases.timeEntryReconciliation.actionsExecuted;
            } else {
              phasesRemaining.push('timeEntryReconciliation');
            }
            if (commitResult.phases.capacityCleanup && commitResult.phases.capacityCleanup.actionsExecuted > 0) {
              phasesExecuted.push('capacityCleanup');
              actionsApplied += commitResult.phases.capacityCleanup.actionsExecuted;
            } else {
              phasesRemaining.push('capacityCleanup');
            }
          }
          
          return {
            success: false,
            memberId: memberId,
            affectedStartDate: affectedStartDate,
            affectedEndDate: affectedEndDate,
            code: actionsApplied > 0 ? 'PARTIAL_REPLAN_FAILURE' : (commitResult.code || 'COMMIT_FAILED'),
            message: commitResult.message || 'Échec du commit',
            capacityActions: preview.capacityActions || [],
            timeEntryActions: preview.timeEntryActions || [],
            assignmentResults: preview.assignmentResults || [],
            totals: totals,
            diagnostics: preview.diagnostics || [],
            canCommit: false,
            partialFailure: actionsApplied > 0,
            phasesExecuted: phasesExecuted,
            phasesRemaining: phasesRemaining,
            actionsApplied: actionsApplied,
            canRetry: true
          };
        }
        
        log('Replanification terminée avec succès');
        
        return {
          success: true,
          memberId: memberId,
          affectedStartDate: affectedStartDate,
          affectedEndDate: affectedEndDate,
          capacityActions: preview.capacityActions || [],
          timeEntryActions: preview.timeEntryActions || [],
          assignmentResults: preview.assignmentResults || [],
          totals: totals,
          diagnostics: preview.diagnostics || [],
          canCommit: true,
          commitResult: commitResult
        };
        
      } catch (e) {
        log('Erreur replanMemberAfterAvailabilityChange: ' + e.message);
        return {
          success: false,
          memberId: memberId,
          affectedStartDate: affectedStartDate,
          affectedEndDate: affectedEndDate,
          code: 'REPLAN_ERROR',
          message: e.message,
          canCommit: false,
          error: e,
          canRetry: true
        };
      }
    }
    
    // API publique
    return {
      previewMember: previewMember,
      commitMember: commitMember,
      commitCapacityActions: commitCapacityActions,
      replanMembers: replanMembers,
      replanTask: replanTask,
      replanTasks: replanTasks,
      replanMemberAfterAvailabilityChange: replanMemberAfterAvailabilityChange,
      reconcilePunctualForecastEntries: reconcilePunctualForecastEntries,
      reconcileLegacyTechnicalZeroActuals: reconcileLegacyTechnicalZeroActuals,
      loadMemberData: loadMemberData,
      loadPlanningSyncStatus: loadPlanningSyncStatus,
      createCapacityRegistry: createCapacityRegistry
    };
  }
  
  // Export CommonJS
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      createMemberPlanningOrchestrator: createMemberPlanningOrchestrator,
      createCapacityRegistry: createCapacityRegistry,
      planningInputFingerprint: planningInputFingerprint,
      sortAssignments: sortAssignments,
      materializedAssignmentsOnly: materializedAssignmentsOnly,
      resolveLegacyTimeEntries: resolveLegacyTimeEntries,
      resolvePunctualForecastEntries: resolvePunctualForecastEntries,
      findCleanablePunctualForecastEntries: findCleanablePunctualForecastEntries
    };
  }
  
  // Export pour le navigateur
  if (typeof window !== 'undefined') {
    window.createMemberPlanningOrchestrator = createMemberPlanningOrchestrator;
    window.createCapacityRegistry = createCapacityRegistry;
    window.sortAssignments = sortAssignments;
    window.materializedAssignmentsOnly = materializedAssignmentsOnly;
    window.resolveLegacyTimeEntries = resolveLegacyTimeEntries;
    window.resolvePunctualForecastEntries = resolvePunctualForecastEntries;
  }
  
  // Export Lot 2 : API publique pour replanification après changement de disponibilité
  if (typeof window !== 'undefined') {
    window.replanMemberAfterAvailabilityChange = function(grist, memberId, affectedStartDate, affectedEndDate, options) {
      var orchestrator = createMemberPlanningOrchestrator(grist);
      return orchestrator.replanMemberAfterAvailabilityChange(memberId, affectedStartDate, affectedEndDate, options);
    };
    window.reconcilePunctualForecastEntries = function(grist, memberId, options) {
      var orchestrator = createMemberPlanningOrchestrator(grist);
      return orchestrator.reconcilePunctualForecastEntries(memberId, options);
    };
    window.reconcileLegacyTechnicalZeroActuals = function(grist, memberId, options) {
      var orchestrator = createMemberPlanningOrchestrator(grist);
      return orchestrator.reconcileLegacyTechnicalZeroActuals(memberId, options);
    };
  }
