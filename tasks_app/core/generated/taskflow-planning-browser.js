/* ============================================================================
 * taskflow-planning-browser.js — Bundle navigateur pour le moteur de planification
 * ----------------------------------------------------------------------------
 * Fichier généré automatiquement par scripts/build-planning-browser.js
 * NE PAS EDITER MANUELLEMENT
 * 
 * Usage:
 *   <script src="core/generated/taskflow-planning-browser.js"></script>
 *   const service = window.TaskFlowPlanning.createWidgetPlanningService(grist);
 * ========================================================================== */

(function(global) {
  'use strict';
  
  // Registry des modules (remplie ci-dessous)
  var moduleRegistry = new Map();
  
  // Fonction require interne
  function __require(id) {
    if (!moduleRegistry.has(id)) {
      throw new Error('Module non résolu: ' + id);
    }
    return moduleRegistry.get(id)();
  }


  // Module: time/time-periods
  moduleRegistry.set('time/time-periods', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /* ==========================================================================
 * time-periods.js — Contrat temporel partagé entre Plan et Gantt
 * ========================================================================== */
var TaskFlowTimePeriods = (function() {
var GRANULARITIES = ['week', 'month', 'quarter', 'semester', 'year'];
  var DEFAULT_HORIZONS = {
    week: 12,
    month: 12,
    quarter: 8,
    semester: 6,
    year: 5
  };
  var MONTHS_SHORT = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];

  function normalizeGranularity(value) {
    return GRANULARITIES.indexOf(value) >= 0 ? value : 'week';
  }

  function utcDate(value) {
    var date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return null;
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  }

  function startOf(date, granularity) {
    var result = utcDate(date);
    if (!result) return null;
    var mode = normalizeGranularity(granularity);
    if (mode === 'week') {
      var day = result.getUTCDay() || 7;
      result.setUTCDate(result.getUTCDate() - day + 1);
    } else if (mode === 'month') {
      result = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth(), 1));
    } else if (mode === 'quarter') {
      result = new Date(Date.UTC(result.getUTCFullYear(), Math.floor(result.getUTCMonth() / 3) * 3, 1));
    } else if (mode === 'semester') {
      result = new Date(Date.UTC(result.getUTCFullYear(), Math.floor(result.getUTCMonth() / 6) * 6, 1));
    } else {
      result = new Date(Date.UTC(result.getUTCFullYear(), 0, 1));
    }
    return result;
  }

  function shift(date, granularity, count) {
    var result = startOf(date, granularity);
    if (!result) return null;
    var amount = Number(count) || 0;
    var mode = normalizeGranularity(granularity);
    if (mode === 'week') result.setUTCDate(result.getUTCDate() + amount * 7);
    else if (mode === 'month') result.setUTCMonth(result.getUTCMonth() + amount);
    else if (mode === 'quarter') result.setUTCMonth(result.getUTCMonth() + amount * 3);
    else if (mode === 'semester') result.setUTCMonth(result.getUTCMonth() + amount * 6);
    else result.setUTCFullYear(result.getUTCFullYear() + amount);
    return result;
  }

  function key(date, granularity) {
    var result = utcDate(date);
    if (!result) return null;
    var mode = normalizeGranularity(granularity);
    var year = result.getUTCFullYear();
    var month = result.getUTCMonth();
    if (mode === 'month') return year + '-' + String(month + 1).padStart(2, '0');
    if (mode === 'quarter') return year + '-Q' + (Math.floor(month / 3) + 1);
    if (mode === 'semester') return year + '-H' + (Math.floor(month / 6) + 1);
    if (mode === 'year') return String(year);

    var target = utcDate(result);
    var day = target.getUTCDay() || 7;
    target.setUTCDate(target.getUTCDate() + 4 - day);
    var yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
    var week = Math.ceil((((target - yearStart) / 86400000) + 1) / 7);
    return target.getUTCFullYear() + '-W' + String(week).padStart(2, '0');
  }

  function bounds(periodKey, granularity) {
    var mode = normalizeGranularity(granularity);
    var match;
    var start;

    if (mode === 'week') {
      match = String(periodKey || '').match(/^(\d{4})-W(\d{2})$/);
      if (!match) return null;
      var jan4 = new Date(Date.UTC(Number(match[1]), 0, 4));
      var jan4Day = jan4.getUTCDay() || 7;
      start = new Date(jan4.getTime());
      start.setUTCDate(start.getUTCDate() - jan4Day + 1 + (Number(match[2]) - 1) * 7);
    } else if (mode === 'month') {
      match = String(periodKey || '').match(/^(\d{4})-(0[1-9]|1[0-2])$/);
      if (!match) return null;
      start = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
    } else if (mode === 'quarter') {
      match = String(periodKey || '').match(/^(\d{4})-Q([1-4])$/);
      if (!match) return null;
      start = new Date(Date.UTC(Number(match[1]), (Number(match[2]) - 1) * 3, 1));
    } else if (mode === 'semester') {
      match = String(periodKey || '').match(/^(\d{4})-H([1-2])$/);
      if (!match) return null;
      start = new Date(Date.UTC(Number(match[1]), (Number(match[2]) - 1) * 6, 1));
    } else {
      match = String(periodKey || '').match(/^(\d{4})$/);
      if (!match) return null;
      start = new Date(Date.UTC(Number(match[1]), 0, 1));
    }

    return { start: start, end: shift(start, mode, 1) };
  }

  function range(startDate, granularity, count) {
    var mode = normalizeGranularity(granularity);
    var cursor = startOf(startDate, mode);
    var result = [];
    if (!cursor) return result;
    for (var index = 0; index < Math.max(Number(count) || 0, 0); index++) {
      result.push(key(cursor, mode));
      cursor = shift(cursor, mode, 1);
    }
    return result;
  }

  function starts(startDate, granularity, count) {
    return range(startDate, granularity, count).map(function(periodKey) {
      return bounds(periodKey, granularity).start;
    });
  }

  function formatLabel(periodKey, granularity) {
    var mode = normalizeGranularity(granularity);
    var value = String(periodKey || '');
    if (mode === 'week') return 'S' + value.slice(6);
    if (mode === 'month') return value.slice(5) + '/' + value.slice(2, 4);
    if (mode === 'quarter') return 'T' + value.slice(-1) + ' ' + value.slice(0, 4);
    if (mode === 'semester') return 'S' + value.slice(-1) + ' ' + value.slice(0, 4);
    return value;
  }

  function formatSubLabel(date, granularity) {
    var start = startOf(date, granularity);
    if (!start) return '';
    var mode = normalizeGranularity(granularity);
    if (mode === 'week') return start.getUTCDate() + ' ' + MONTHS_SHORT[start.getUTCMonth()];
    if (mode === 'quarter') return MONTHS_SHORT[start.getUTCMonth()] + '–' + MONTHS_SHORT[start.getUTCMonth() + 2];
    if (mode === 'semester') return MONTHS_SHORT[start.getUTCMonth()] + '–' + MONTHS_SHORT[start.getUTCMonth() + 5];
    return '';
  }

  function defaultHorizon(granularity) {
    return DEFAULT_HORIZONS[normalizeGranularity(granularity)];
  }

  return {
    GRANULARITIES: GRANULARITIES.slice(),
    DEFAULT_HORIZONS: Object.assign({}, DEFAULT_HORIZONS),
    normalizeGranularity: normalizeGranularity,
    startOf: startOf,
    shift: shift,
    key: key,
    bounds: bounds,
    range: range,
    starts: starts,
    formatLabel: formatLabel,
    formatSubLabel: formatSubLabel,
    defaultHorizon: defaultHorizon
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  return TaskFlowTimePeriods;
}
if (typeof globalThis !== 'undefined') {
  globalThis.TaskFlowTimePeriods = TaskFlowTimePeriods;
}

  }));

  // Module: planning/forecast/rolling-load
  moduleRegistry.set('planning/forecast/rolling-load', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /**
 * Rolling Load Forecast
 *
 * Calcule une demande glissante non plafonnée depuis TaskAssignments.
 * Aucune écriture Grist : le résultat est un index virtuel destiné au Plan.
 */
var RollingTimePeriods = typeof TaskFlowTimePeriods !== 'undefined'
  ? TaskFlowTimePeriods
  : __require('time/time-periods');

var TaskFlowRollingLoad = (function () {
  var DAY_MS = 24 * 60 * 60 * 1000;

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function dateToIso(value) {
    if (value == null || value === '') return null;
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    var date = value instanceof Date
      ? new Date(value.getTime())
      : new Date(typeof value === 'number' ? value * 1000 : value);
    if (isNaN(date.getTime())) return null;
    return date.getUTCFullYear() + '-' + pad2(date.getUTCMonth() + 1) + '-' + pad2(date.getUTCDate());
  }

  function isoToDate(value) {
    var iso = dateToIso(value);
    if (!iso) return null;
    var date = new Date(iso + 'T00:00:00Z');
    return isNaN(date.getTime()) ? null : date;
  }

  function addIsoDays(iso, count) {
    var date = isoToDate(iso);
    if (!date) return null;
    date.setUTCDate(date.getUTCDate() + count);
    return dateToIso(date);
  }

  function isWeekday(iso) {
    var date = isoToDate(iso);
    if (!date) return false;
    var day = date.getUTCDay();
    return day >= 1 && day <= 5;
  }

  function isoWeekKey(iso) {
    var date = isoToDate(iso);
    if (!date) return null;
    var target = new Date(date.getTime());
    var day = target.getUTCDay() || 7;
    target.setUTCDate(target.getUTCDate() + 4 - day);
    var yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
    var week = Math.ceil((((target - yearStart) / DAY_MS) + 1) / 7);
    return target.getUTCFullYear() + '-W' + pad2(week);
  }

  function periodKey(iso, granularity) {
    return RollingTimePeriods.key(isoToDate(iso), granularity);
  }

  function finiteNonNegative(value) {
    var number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }

  function pairKey(taskId, memberId) {
    return String(taskId) + '|' + String(memberId);
  }

  function buildEntryIndexes(entries, assignments) {
    var byAssignment = new Map();
    var legacyByPair = new Map();
    var activePairCounts = new Map();

    for (var i = 0; i < assignments.length; i++) {
      var assignment = assignments[i];
      if (assignment.actif === false) continue;
      var key = pairKey(assignment.tache, assignment.membre);
      activePairCounts.set(key, (activePairCounts.get(key) || 0) + 1);
    }

    for (var j = 0; j < entries.length; j++) {
      var entry = entries[j];
      if (entry.assignmentId != null && Number(entry.assignmentId) > 0) {
        var assignmentId = Number(entry.assignmentId);
        if (!byAssignment.has(assignmentId)) byAssignment.set(assignmentId, []);
        byAssignment.get(assignmentId).push(entry);
      } else if (entry.taskId != null && entry.memberId != null) {
        var legacyKey = pairKey(entry.taskId, entry.memberId);
        if (!legacyByPair.has(legacyKey)) legacyByPair.set(legacyKey, []);
        legacyByPair.get(legacyKey).push(entry);
      }
    }

    return {
      forAssignment: function (assignment) {
        var exact = byAssignment.get(Number(assignment.id)) || [];
        var key = pairKey(assignment.tache, assignment.membre);
        if ((activePairCounts.get(key) || 0) !== 1) return exact;
        return exact.concat(legacyByPair.get(key) || []);
      }
    };
  }

  function buildRollingLoadIndex(input) {
    input = input || {};
    var assignments = (input.assignments || []).filter(function (assignment) {
      return assignment && assignment.actif !== false;
    });
    var entries = input.timeEntries || [];
    var capacities = input.dailyCapacities || [];
    var team = input.team || [];
    var tasks = input.tasks || [];
    var periods = input.periods || {};
    var granularity = RollingTimePeriods.normalizeGranularity(periods.granularity);
    var visiblePeriods = new Set(periods.keys || []);
    var today = dateToIso(input.today || new Date());

    var taskById = new Map(tasks.map(function (task) { return [Number(task.id), task]; }));
    var memberById = new Map(team.map(function (member) { return [Number(member.id), member]; }));
    var capacityByMemberDate = new Map();
    var entriesIndex = buildEntryIndexes(entries, assignments);

    capacities.forEach(function (capacity) {
      var date = dateToIso(capacity.date);
      if (!date || capacity.membre == null) return;
      var value = finiteNonNegative(capacity.capaciteDisponible);
      if (value == null) value = 0;
      capacityByMemberDate.set(String(Number(capacity.membre)) + '|' + date, value);
    });

    var contributions = [];
    var assignmentSummaries = {};
    var diagnostics = [];

    assignments.forEach(function (assignment) {
      var assignmentId = Number(assignment.id);
      var taskId = Number(assignment.tache);
      var memberId = Number(assignment.membre);
      var task = taskById.get(taskId) || {};
      var member = memberById.get(memberId) || {};
      var allocatedHours = finiteNonNegative(assignment.heuresAllouees);
      if (allocatedHours == null || allocatedHours <= 0 || !memberId || !taskId) return;

      var actualHours = 0;
      entriesIndex.forAssignment(assignment).forEach(function (entry) {
        var actual = finiteNonNegative(entry.actualHours);
        if (actual != null) actualHours += actual;
      });

      var remainingHours = Math.max(allocatedHours - actualHours, 0);
      var overconsumedHours = Math.max(actualHours - allocatedHours, 0);
      var start = dateToIso(assignment.dateDebut) || dateToIso(task.dateDebut);
      var end = dateToIso(assignment.dateFin) || dateToIso(task.dateEcheance);
      var effectiveStart = start && today && start > today ? start : today;
      var summary = {
        assignmentId: assignmentId,
        taskId: taskId,
        memberId: memberId,
        mode: assignment.modeRepartition || 'uniforme',
        allocatedHours: allocatedHours,
        actualHours: actualHours,
        remainingHours: remainingHours,
        overconsumedHours: overconsumedHours,
        startDate: start,
        endDate: end,
        effectiveStartDate: effectiveStart,
        overdue: Boolean(end && today && end < today),
        totalFutureCapacityHours: 0
      };
      assignmentSummaries[assignmentId] = summary;

      if (overconsumedHours > 0) {
        diagnostics.push({
          code: 'OVERCONSUMED_ASSIGNMENT',
          assignmentId: assignmentId,
          hours: overconsumedHours
        });
      }
      if (remainingHours <= 0) return;
      if (!effectiveStart || !end) {
        diagnostics.push({ code: 'MISSING_ASSIGNMENT_DATES', assignmentId: assignmentId });
        return;
      }

      if (end < effectiveStart) {
        var overduePeriod = periodKey(today, granularity);
        summary.overdue = true;
        diagnostics.push({ code: 'OVERDUE_REMAINING_LOAD', assignmentId: assignmentId, hours: remainingHours });
        if (visiblePeriods.has(overduePeriod)) {
          contributions.push({
            assignmentId: assignmentId,
            taskId: taskId,
            memberId: memberId,
            periodKey: overduePeriod,
            hours: remainingHours,
            capacityHours: 0,
            loadRatio: null,
            mode: summary.mode,
            overdue: true
          });
        }
        return;
      }

      // 0 est une capacité explicite et valide : ne pas employer `|| 35`.
      var weeklyCapacity = finiteNonNegative(member.capaciteHebdo);
      var nominalDailyCapacity = (weeklyCapacity === null ? 35 : weeklyCapacity) / 5;
      var capacityByPeriod = new Map();
      var totalFutureCapacity = 0;
      for (var date = effectiveStart; date <= end; date = addIsoDays(date, 1)) {
        if (!isWeekday(date)) continue;
        var capacityKey = String(memberId) + '|' + date;
        var dailyCapacity = capacityByMemberDate.has(capacityKey)
          ? capacityByMemberDate.get(capacityKey)
          : nominalDailyCapacity;
        if (!(dailyCapacity > 0)) continue;
        var key = periodKey(date, granularity);
        capacityByPeriod.set(key, (capacityByPeriod.get(key) || 0) + dailyCapacity);
        totalFutureCapacity += dailyCapacity;
      }
      summary.totalFutureCapacityHours = totalFutureCapacity;

      if (!(totalFutureCapacity > 0)) {
        var fallbackPeriod = periodKey(effectiveStart, granularity);
        diagnostics.push({ code: 'NO_FUTURE_CAPACITY', assignmentId: assignmentId, hours: remainingHours });
        if (visiblePeriods.has(fallbackPeriod)) {
          contributions.push({
            assignmentId: assignmentId,
            taskId: taskId,
            memberId: memberId,
            periodKey: fallbackPeriod,
            hours: remainingHours,
            capacityHours: 0,
            loadRatio: null,
            mode: summary.mode,
            overdue: false
          });
        }
        return;
      }

      capacityByPeriod.forEach(function (periodCapacity, key) {
        if (!visiblePeriods.has(key)) return;
        var hours = remainingHours * periodCapacity / totalFutureCapacity;
        contributions.push({
          assignmentId: assignmentId,
          taskId: taskId,
          memberId: memberId,
          periodKey: key,
          hours: hours,
          capacityHours: periodCapacity,
          loadRatio: periodCapacity > 0 ? hours / periodCapacity : null,
          mode: summary.mode,
          overdue: false
        });
      });
    });

    return {
      today: today,
      granularity: granularity,
      contributions: contributions,
      assignments: assignmentSummaries,
      diagnostics: diagnostics
    };
  }

  return {
    buildRollingLoadIndex: buildRollingLoadIndex,
    dateToIso: dateToIso,
    periodKey: periodKey,
    isWeekday: isWeekday
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  return TaskFlowRollingLoad;
}
if (typeof globalThis !== 'undefined') {
  globalThis.TaskFlowRollingLoad = TaskFlowRollingLoad;
}

  }));

  // Module: planning/planning-engine
  moduleRegistry.set('planning/planning-engine', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /**
 * Planning Engine - Moteur de planification pur (indépendant de Grist et du DOM)
 * 
 * Gère la répartition des heures allouées sur les dates disponibles,
 * en tenant compte des capacités et des entrées existantes.
 */
const PRECISION_CENTIHOURS = 1;

/**
 * Valide qu'une valeur est un nombre fini
 * @param {*} value - Valeur à valider
 * @param {string} fieldName - Nom du champ pour les messages d'erreur
 * @param {Object} options - Options de validation
 * @param {boolean} [options allowNull=false] - Autoriser null/undefined comme zéro
 * @param {boolean} [options allowNegative=false] - Autoriser les nombres négatifs
 * @returns {{ valid: boolean, value: number, error: string|null }}
 */
function validateNumber(value, fieldName, options = {}) {
  const { allowNull = false, allowNegative = false } = options;
  
  if (value === null || value === undefined || value === '') {
    if (allowNull) {
      return { valid: true, value: 0, error: null };
    }
    return { 
      valid: false, 
      value: 0, 
      error: `INVALID_${fieldName.toUpperCase()}: ${fieldName} est requis` 
    };
  }
  
  if (typeof value !== 'number') {
    return { 
      valid: false, 
      value: 0, 
      error: `INVALID_${fieldName.toUpperCase()}: ${fieldName} doit être un nombre, reçu ${typeof value}` 
    };
  }
  
  if (!Number.isFinite(value)) {
    return { 
      valid: false, 
      value: 0, 
      error: `INVALID_${fieldName.toUpperCase()}: ${fieldName} doit être fini, reçu ${value}` 
    };
  }
  
  if (Number.isNaN(value)) {
    return { 
      valid: false, 
      value: 0, 
      error: `INVALID_${fieldName.toUpperCase()}: ${fieldName} ne peut pas être NaN` 
    };
  }
  
  if (!allowNegative && value < 0) {
    return { 
      valid: false, 
      value: 0, 
      error: `INVALID_${fieldName.toUpperCase()}: ${fieldName} ne peut pas être négatif, reçu ${value}` 
    };
  }
  
  return { valid: true, value, error: null };
}

/**
 * Indique si une valeur réalisée a été explicitement saisie.
 * Le zéro est une valeur métier : il ne doit pas être confondu avec null.
 */
function hasExplicitActualHours(entry) {
  return entry &&
    entry.actualHours !== null &&
    entry.actualHours !== undefined &&
    entry.actualHours !== '' &&
    Number.isFinite(Number(entry.actualHours));
}

/**
 * Convertit des heures (float) en centièmes d'heure (entier)
 * @param {number} hours - Heures à convertir
 * @returns {number} Centièmes d'heure
 */
function toCentiHours(hours) {
  const validated = validateNumber(hours, 'hours', { allowNull: true, allowNegative: true });
  return Math.round(validated.value * 100);
}

/**
 * Convertit des centièmes d'heure en heures (float)
 * @param {number} centiHours - Centièmes d'heure
 * @returns {number} Heures
 */
function toHours(centiHours) {
  return centiHours / 100;
}

/**
 * Parse une date YYYY-MM-DD en objet Date UTC
 * @param {string} dateStr - Date au format YYYY-MM-DD
 * @returns {Date|null} Date UTC ou null si invalide
 */
function parseDateUTC(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return null;
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (formatDateUTC(date) !== dateStr) {
    return null;
  }
  return date;
}

/**
 * Formate une Date en YYYY-MM-DD UTC
 * @param {Date} date - Date à formater
 * @returns {string} Date au format YYYY-MM-DD
 */
function formatDateUTC(date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Ajoute un jour à une date UTC
 * @param {Date} date - Date de départ
 * @param {number} days - Nombre de jours à ajouter
 * @returns {Date} Nouvelle date
 */
function addDaysUTC(date, days) {
  const result = new Date(date.getTime());
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

/**
 * Compare deux dates (format YYYY-MM-DD)
 * @param {string} a - Première date
 * @param {string} b - Deuxième date
 * @returns {number} -1 si a < b, 0 si égal, 1 si a > b
 */
function compareDates(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Vérifie si une date civile (YYYY-MM-DD) est un jour ouvré (lundi-vendredi)
 * @param {string} dateIso - Date au format YYYY-MM-DD
 * @returns {boolean} true si lundi-vendredi, false si samedi-dimanche
 */
function isWeekdayIso(dateIso) {
  const date = parseDateUTC(dateIso);
  if (!date) return false;
  const dayOfWeek = date.getUTCDay();
  return dayOfWeek !== 0 && dayOfWeek !== 6;
}

/**
 * Vérifie si une date est dans un intervalle
 * @param {string} date - Date à tester
 * @param {string} startDate - Date de début (inclusive)
 * @param {string} endDate - Date de fin (inclusive)
 * @returns {boolean}
 */
function isDateInRange(date, startDate, endDate) {
  return compareDates(date, startDate) >= 0 && compareDates(date, endDate) <= 0;
}

/**
 * Génère la liste des dates entre startDate et endDate (inclus)
 * @param {string|Date} startDate - Date de début (YYYY-MM-DD ou Date)
 * @param {string|Date} endDate - Date de fin (YYYY-MM-DD ou Date)
 * @returns {string[]} Tableau de dates YYYY-MM-DD (vide si dates invalides ou plage inversée)
 */
function generateDateRange(startDate, endDate) {
  const dates = [];
  
  let current, end;
  
  // Convertir startDate
  if (startDate instanceof Date) {
    if (!Number.isFinite(startDate.getTime())) {
      return dates;
    }
    current = new Date(startDate.getTime());
  } else if (typeof startDate === 'string') {
    current = parseDateUTC(startDate);
    if (!current) {
      return dates;
    }
  } else {
    return dates;
  }
  
  // Convertir endDate
  if (endDate instanceof Date) {
    if (!Number.isFinite(endDate.getTime())) {
      return dates;
    }
    end = new Date(endDate.getTime());
  } else if (typeof endDate === 'string') {
    end = parseDateUTC(endDate);
    if (!end) {
      return dates;
    }
  } else {
    return dates;
  }
  
  // Vérifier que startDate <= endDate
  if (compareDates(formatDateUTC(current), formatDateUTC(end)) > 0) {
    return dates;
  }
  
  while (compareDates(formatDateUTC(current), formatDateUTC(end)) <= 0) {
    dates.push(formatDateUTC(current));
    current = addDaysUTC(current, 1);
  }
  
  return dates;
}

/**
 * Détecte les doublons dans un tableau d'entrées
 * @param {Array} entries - Entrées à vérifier
 * @param {string} idField - Champ à utiliser pour l'ID
 * @returns {{ duplicates: Array, hasDuplicates: boolean }}
 */
function findDuplicates(entries, idField = 'id') {
  const seen = new Map();
  const duplicates = [];
  
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const key = `${entry.assignmentId}:${entry.date}`;
    
    if (seen.has(key)) {
      duplicates.push({
        index: i,
        entry,
        key,
        firstIndex: seen.get(key),
        firstEntry: entries[seen.get(key)]
      });
    } else {
      seen.set(key, i);
    }
  }
  
  return {
    duplicates,
    hasDuplicates: duplicates.length > 0
  };
}

/**
 * Construit un plan d'affectation en répartissant les heures allouées
 * sur les dates disponibles, en tenant compte des capacités et des entrées existantes.
 * 
 * @param {Object} input - Paramètres d'entrée
 * @param {Object} input.assignment - Affectation avec id, taskId, memberId, allocatedHours, startDate, endDate
 * @param {Array} input.capacities - Tableau de capacités avec date, baseCapacityHours, availableCapacityHours
 * @param {Array} input.existingEntries - Entrées existantes avec id, assignmentId, date, plannedHours, actualHours, sheetStatus, description, imputation
 * @param {string} [input.replanFromDate] - Date à partir de laquelle recalculer le plan (YYYY-MM-DD)
 * @param {number} [input.precisionHours=0.01] - Précision en heures
 * @param {string} [input.capacityPolicy="cap"] - Politique de capacité : "cap" ou "allow-overload"
 * @returns {Object} Résultat avec desiredPlan, summary, diagnostics
 */
function buildAssignmentPlan(input) {
  const diagnostics = [];
  const errors = [];
  
  const {
    assignment,
    capacities,
    existingEntries,
    replanFromDate,
    precisionHours = 0.01,
    capacityPolicy = "cap"
  } = input;
  
  if (!assignment) {
    return {
      desiredPlan: [],
      summary: {
        allocatedHours: 0,
        validatedActualHours: 0,
        protectedPlannedHours: 0,
        remainingHours: 0,
        newlyPlannedHours: 0,
        unplannedHours: 0,
        overconsumedHours: 0,
        overprotectedHours: 0
      },
      diagnostics: [{ code: "MISSING_ASSIGNMENT", message: "Aucune affectation fournie" }]
    };
  }
  
  const allocatedValidation = validateNumber(assignment.allocatedHours, 'allocatedHours');
  if (!allocatedValidation.valid) {
    return {
      desiredPlan: [],
      summary: {
        allocatedHours: 0,
        validatedActualHours: 0,
        protectedPlannedHours: 0,
        remainingHours: 0,
        newlyPlannedHours: 0,
        unplannedHours: 0,
        overconsumedHours: 0,
        overprotectedHours: 0
      },
      diagnostics: [{ code: allocatedValidation.error.split(':')[0], message: allocatedValidation.error }]
    };
  }
  
  const allocatedCentiHours = toCentiHours(assignment.allocatedHours);
  const startDate = assignment.startDate;
  const endDate = assignment.endDate;
  const assignmentId = assignment.id;
  
  const effectiveReplanFromDate = replanFromDate || startDate;
  
  const capacityMap = new Map();
  for (const cap of capacities || []) {
    const baseCapValidation = validateNumber(cap.baseCapacityHours, 'baseCapacityHours');
    const availCapValidation = validateNumber(cap.availableCapacityHours, 'availableCapacityHours');
    
    if (!baseCapValidation.valid || !availCapValidation.valid) {
      errors.push(baseCapValidation.error || availCapValidation.error);
      continue;
    }
    
    capacityMap.set(cap.date, {
      baseCapacityHours: cap.baseCapacityHours,
      availableCapacityHours: cap.availableCapacityHours,
      distributionCapacityHours: cap.distributionCapacityHours
    });
  }
  
  if (errors.length > 0) {
    diagnostics.push({
      code: "INVALID_CAPACITY",
      message: `Erreurs de capacité : ${errors.join(', ')}`
    });
  }
  
  // Séparer explicitement :
  // 1. entriesForAccounting : toutes les lignes de l'affectation (pour le calcul comptable)
  // 2. entriesInAssignmentRange : lignes entre startDate et endDate (pour la réconciliation)
  
  // Calcul comptable : toutes les entrées de l'affectation, peu importe la date
  let effectiveActualCentiHours = 0;
  let hasInvalidActualHours = false;
  
  for (const entry of existingEntries || []) {
    if (entry.assignmentId !== assignmentId) continue;
    
    // Refuser strictement les heures réalisées négatives
    const actualValidation = validateNumber(entry.actualHours, 'actualHours', { allowNull: true, allowNegative: false });
    if (!actualValidation.valid) {
      diagnostics.push({
        code: "INVALID_ACTUAL_HOURS",
        entryId: entry.id,
        date: entry.date,
        actualHours: entry.actualHours,
        message: `actualHours invalide : ${actualValidation.error}`
      });
      hasInvalidActualHours = true;
      continue;
    }
    
    // Une saisie explicite, même en brouillon et même égale à zéro, devient
    // immédiatement la réalité de la journée. La validation verrouille la
    // ligne, mais ne change pas sa valeur comptable.
    if (hasExplicitActualHours(entry)) {
      effectiveActualCentiHours += toCentiHours(Number(entry.actualHours));
    }
  }
  
  // Si des heures réalisées négatives ont été détectées, bloquer immédiatement
  if (hasInvalidActualHours) {
    return {
      desiredPlan: [],
      summary: {
        allocatedHours: toHours(allocatedCentiHours),
        validatedActualHours: 0,
        protectedPlannedHours: 0,
        remainingHours: 0,
        newlyPlannedHours: 0,
        unplannedHours: 0,
        overconsumedHours: 0,
        overprotectedHours: 0
      },
      diagnostics
    };
  }
  
  const validatedActualHours = toHours(effectiveActualCentiHours);
  const overconsumedCentiHours = Math.max(0, effectiveActualCentiHours - allocatedCentiHours);
  const overconsumedHours = toHours(overconsumedCentiHours);
  
  // Si surconsommation, retourner immédiatement sans plan
  if (overconsumedCentiHours > 0) {
    diagnostics.push({
      code: "OVERCONSUMPTION",
      message: `Le réalisé renseigné (${validatedActualHours}h) dépasse l'allocation (${toHours(allocatedCentiHours)}h) de ${overconsumedHours}h`
    });
    
    return {
      desiredPlan: [],
      summary: {
        allocatedHours: toHours(allocatedCentiHours),
        validatedActualHours,
        protectedPlannedHours: 0,
        remainingHours: 0,
        newlyPlannedHours: 0,
        unplannedHours: 0,
        overconsumedHours,
        overprotectedHours: 0
      },
      diagnostics
    };
  }
  
  // Réconciliation quotidienne : uniquement les entrées dans la période
  const existingByDate = new Map();
  for (const entry of existingEntries || []) {
    if (entry.assignmentId !== assignmentId) continue;
    if (!isDateInRange(entry.date, startDate, endDate)) continue;
    
    const plannedValidation = validateNumber(entry.plannedHours, 'plannedHours', { allowNull: true });
    if (!plannedValidation.valid) {
      diagnostics.push({
        code: "INVALID_PLANNED_HOURS",
        entryId: entry.id,
        date: entry.date,
        plannedHours: entry.plannedHours,
        message: `plannedHours invalide : ${plannedValidation.error}`
      });
    }
    
    // Vérification actualHours déjà faite ci-dessus pour le calcul comptable
    // mais on garde la vérification pour les entrées dans la période
    
    const existing = existingByDate.get(entry.date);
    if (existing) {
      existing.push(entry);
    } else {
      existingByDate.set(entry.date, [entry]);
    }
  }
  
  // Détecter les doublons sur TOUTES les entrées de l'affectation (y compris hors période)
  // car les entrées hors période participent au calcul comptable du réalisé validé
  const duplicateCheck = findDuplicates(existingEntries || []);
  if (duplicateCheck.hasDuplicates) {
    for (const dup of duplicateCheck.duplicates) {
      const duplicateEntries = [dup.firstEntry, dup.entry];
      const isProtectedHistoricalDuplicate = duplicateEntries.every(entry => {
        const protectedSheet = entry.sheetStatus === 'submitted' || entry.sheetStatus === 'validated';
        const beforeReplan = entry.date && compareDates(entry.date, effectiveReplanFromDate) < 0;
        return protectedSheet || beforeReplan;
      });

      diagnostics.push({
        code: "DUPLICATE_EXISTING_ENTRY",
        key: dup.key,
        assignmentId: dup.entry.assignmentId,
        date: dup.entry.date,
        entryIds: [dup.firstEntry.id, dup.entry.id],
        protected: isProtectedHistoricalDuplicate,
        message: isProtectedHistoricalDuplicate
          ? `Doublon historique protégé détecté : entrées ${dup.firstEntry.id} et ${dup.entry.id} pour ${dup.key}. Le recalcul est bloqué jusqu'à régularisation.`
          : `Doublon détecté : entrées ${dup.firstEntry.id} et ${dup.entry.id} pour ${dup.key}`
      });
    }

    return {
      desiredPlan: [],
      summary: {
        allocatedHours: toHours(allocatedCentiHours),
        validatedActualHours,
        protectedPlannedHours: 0,
        remainingHours: 0,
        newlyPlannedHours: 0,
        unplannedHours: 0,
        overconsumedHours: 0,
        overprotectedHours: 0
      },
      diagnostics
    };
  }
  
  let protectedPlannedCentiHours = 0;
  const entriesToRespect = new Map();
  const distributableEntries = new Map();
  
  for (const [date, entries] of existingByDate) {
    const isBeforeReplan = compareDates(date, effectiveReplanFromDate) < 0;
    
    let validatedEntry = null;
    let submittedEntry = null;
    let explicitActualEntry = null;
    let draftEntry = null;
    let mutableEntries = [];
    
    for (const entry of entries) {
      if (hasExplicitActualHours(entry)) {
        explicitActualEntry = entry;
      } else if (entry.sheetStatus === 'validated') {
        validatedEntry = entry;
      } else if (entry.sheetStatus === 'submitted') {
        submittedEntry = entry;
      } else if (entry.sheetStatus === 'draft') {
        draftEntry = entry;
      } else {
        mutableEntries.push(entry);
      }
    }
    
    if (explicitActualEntry) {
      entriesToRespect.set(date, explicitActualEntry);
    } else if (validatedEntry) {
      entriesToRespect.set(date, validatedEntry);
      // Compatibilité avec les anciennes feuilles validées qui n'auraient pas
      // matérialisé heures : leur proposition reste malgré tout verrouillée.
      protectedPlannedCentiHours += toCentiHours(validatedEntry.plannedHours || 0);
    } else if (submittedEntry) {
      entriesToRespect.set(date, submittedEntry);
      protectedPlannedCentiHours += toCentiHours(submittedEntry.plannedHours || 0);
    } else if (draftEntry) {
      // Une semaine brouillon peut être en cours d'édition. Sa proposition
      // reste stable jusqu'à une action explicite de l'utilisateur.
      entriesToRespect.set(date, draftEntry);
      protectedPlannedCentiHours += toCentiHours(draftEntry.plannedHours || 0);
    } else if (isBeforeReplan && mutableEntries.length > 0) {
      const entryToProtect = mutableEntries[0];
      entriesToRespect.set(date, entryToProtect);
      protectedPlannedCentiHours += toCentiHours(entryToProtect.plannedHours || 0);
    } else if (!isBeforeReplan && mutableEntries.length > 0) {
      distributableEntries.set(date, mutableEntries[0]);
    }
  }
  
  // validatedActualHours et overconsumedCentiHours déjà calculés plus haut
  // À ce stade, overconsumedCentiHours === 0 (sinon retour immédiat)
  // Donc overconsumedHours === 0 également
  
  const remainingAfterValidated = allocatedCentiHours - effectiveActualCentiHours;
  const overprotectedCentiHours = Math.max(0, protectedPlannedCentiHours - remainingAfterValidated);
  const overprotectedHours = toHours(overprotectedCentiHours);
  
  if (overprotectedCentiHours > 0) {
    diagnostics.push({
      code: "PROTECTED_PLAN_EXCEEDS_ALLOCATION",
      message: `Le prévu protégé (${toHours(protectedPlannedCentiHours)}h) dépasse l'allocation restante (${toHours(remainingAfterValidated)}h) de ${overprotectedHours}h`
    });
    
    return {
      desiredPlan: [],
      summary: {
        allocatedHours: toHours(allocatedCentiHours),
        validatedActualHours,
        protectedPlannedHours: toHours(protectedPlannedCentiHours),
        remainingHours: toHours(remainingAfterValidated),
        newlyPlannedHours: 0,
        unplannedHours: 0,
        overconsumedHours: 0,
        overprotectedHours
      },
      diagnostics
    };
  }
  
  const remainingCentiHours = remainingAfterValidated - protectedPlannedCentiHours;
  
  if (remainingCentiHours <= 0) {
    diagnostics.push({
      code: "FULLY_CONSUMED",
      message: "L'allocation est entièrement consommée (réalisé validé + prévu protégé)"
    });
    
    return {
      desiredPlan: [],
      summary: {
        allocatedHours: toHours(allocatedCentiHours),
        validatedActualHours,
        protectedPlannedHours: toHours(protectedPlannedCentiHours),
        remainingHours: 0,
        newlyPlannedHours: 0,
        unplannedHours: 0,
        overconsumedHours: 0,
        overprotectedHours: 0
      },
      diagnostics
    };
  }
  
  const allDates = generateDateRange(startDate, endDate);
  const distributableDates = [];
  const capacityForDistribution = new Map();
  
  for (const date of allDates) {
    // Règle de jour ouvré : s'applique en premier, indépendamment du reste
    if (!isWeekdayIso(date)) {
      continue;
    }
    
    const isBeforeReplan = compareDates(date, effectiveReplanFromDate) < 0;
    if (isBeforeReplan) continue;
    
    const existingEntry = entriesToRespect.get(date);
    if (existingEntry && existingEntry.sheetStatus === 'submitted') {
      continue;
    }
    
    const distributableEntry = distributableEntries.get(date);
    if (distributableEntry) {
      distributableDates.push(date);
      const cap = capacityMap.get(date);
      const availableCapacity = cap
        ? toCentiHours(
            capacityPolicy === 'allow-overload' && cap.distributionCapacityHours != null
              ? cap.distributionCapacityHours
              : cap.availableCapacityHours
          )
        : 0;
      capacityForDistribution.set(date, availableCapacity);
      continue;
    }
    
    if (existingEntry && (existingEntry.sheetStatus === 'validated' || existingEntry.sheetStatus === null || existingEntry.sheetStatus === 'draft')) {
      continue;
    }
    
    const cap = capacityMap.get(date);
    const availableCapacity = cap
      ? toCentiHours(
          capacityPolicy === 'allow-overload' && cap.distributionCapacityHours != null
            ? cap.distributionCapacityHours
            : cap.availableCapacityHours
        )
      : 0;
    
    if (availableCapacity <= 0) {
      continue;
    }
    
    distributableDates.push(date);
    capacityForDistribution.set(date, availableCapacity);
  }
  
  if (distributableDates.length === 0) {
    const unplannedHours = toHours(remainingCentiHours);
    
    diagnostics.push({
      code: "NO_DISTRIBUTABLE_DATES",
      message: "Aucune date disponible pour la redistribution"
    });
    
    return {
      desiredPlan: [],
      summary: {
        allocatedHours: toHours(allocatedCentiHours),
        validatedActualHours,
        protectedPlannedHours: toHours(protectedPlannedCentiHours),
        remainingHours: toHours(remainingCentiHours),
        newlyPlannedHours: 0,
        unplannedHours,
        overconsumedHours: 0,
        overprotectedHours: 0
      },
      diagnostics
    };
  }
  
  // Algorithme de distribution : plus forts restes sous contrainte de capacité
  // Travailler en centièmes d'heure entiers pour éviter la dérive flottante
  const totalCapacityCentiHours = distributableDates.reduce((sum, date) => {
    return sum + capacityForDistribution.get(date);
  }, 0);
  
  const desiredPlan = [];
  let newlyPlannedCentiHours = 0;
  let remainingToDistribute = remainingCentiHours;
  
  if (totalCapacityCentiHours > 0 && remainingToDistribute > 0) {
    // En mode surcharge autorisée, la capacité sert de poids de lissage mais
    // ne plafonne pas la demande. Les dépassements restent visibles dans le Plan.
    const toDistribute = capacityPolicy === 'allow-overload'
      ? remainingToDistribute
      : Math.min(remainingToDistribute, totalCapacityCentiHours);
    
    // Étape 1: Calculer la part théorique de chaque date et prendre la partie entière
    const distribution = distributableDates.map(date => {
      const cap = capacityForDistribution.get(date);
      const ratio = cap / totalCapacityCentiHours;
      const rawCentiHours = Math.floor(ratio * toDistribute);
      const remainder = (ratio * toDistribute) - rawCentiHours;
      return { 
        date, 
        rawCentiHours, 
        remainder,
        capacity: cap,
        assigned: rawCentiHours
      };
    });
    
    // Étape 2: Sommer les parties entières
    let assignedSum = distribution.reduce((sum, item) => sum + item.rawCentiHours, 0);
    
    // Étape 3: Distribuer les centièmes restants aux plus forts restes
    let centiHoursToAssign = toDistribute - assignedSum;
    
    if (centiHoursToAssign > 0) {
      // Créer un tableau indexé pour trier sans perdre l'ordre original
      const indexed = distribution.map((item, index) => ({ ...item, originalIndex: index }));
      
      // Trier par reste décroissant, puis par date croissante pour déterminisme
      indexed.sort((a, b) => {
        const remainderDiff = b.remainder - a.remainder;
        if (Math.abs(remainderDiff) > 0.0001) return remainderDiff;
        return a.date.localeCompare(b.date);
      });
      
      // Distribuer un centième à la fois, sans dépasser la capacité
      for (let i = 0; i < indexed.length && centiHoursToAssign > 0; i++) {
        const item = indexed[i];
        const currentAssigned = item.assigned;
        const maxAssignable = Math.min(item.capacity - currentAssigned, centiHoursToAssign);
        
        if (maxAssignable > 0) {
          item.assigned = currentAssigned + 1;
          centiHoursToAssign--;
        }
      }
      
      // Remettre dans l'ordre original pour la construction du plan
      indexed.sort((a, b) => a.originalIndex - b.originalIndex);
      
      // Copier les valeurs assignées dans le tableau original
      for (let i = 0; i < indexed.length; i++) {
        distribution[i].assigned = indexed[i].assigned;
      }
    }
    
    // Étape 4: Construire le plan final en respectant les capacités
    for (const item of distribution) {
      let plannedCentiHours = item.assigned;
      
      // Plafonner uniquement avec la politique historique "cap".
      if (capacityPolicy === "cap") {
        plannedCentiHours = Math.min(plannedCentiHours, item.capacity);
      }
      
      if (plannedCentiHours > 0) {
        const cap = capacityMap.get(item.date);
        desiredPlan.push({
          assignmentId,
          taskId: assignment.taskId,
          memberId: assignment.memberId,
          date: item.date,
          plannedHours: toHours(plannedCentiHours),
          baseCapacityHours: cap ? cap.baseCapacityHours : 0,
          availableCapacityHours: cap ? cap.availableCapacityHours : 0
        });
        newlyPlannedCentiHours += plannedCentiHours;
        remainingToDistribute -= plannedCentiHours;
      }
    }
  }
  
  const unplannedCentiHours = remainingToDistribute;

  if (capacityPolicy === 'allow-overload') {
    const overloadedDates = desiredPlan.filter(item => {
      const cap = capacityMap.get(item.date);
      return cap && item.plannedHours > Number(cap.availableCapacityHours || 0) + 0.01;
    });
    if (overloadedDates.length > 0) {
      diagnostics.push({
        code: 'CAPACITY_OVERLOAD_ALLOWED',
        dates: overloadedDates.map(item => item.date),
        message: `${overloadedDates.length} jour(s) dépassent la capacité disponible`
      });
    }
  }
  
  if (unplannedCentiHours > 0) {
    diagnostics.push({
      code: "UNPLANNED_HOURS",
      message: `${toHours(unplannedCentiHours)}h n'ont pas pu être planifiées (capacité insuffisante)`
    });
  }
  
  return {
    desiredPlan,
    summary: {
      allocatedHours: toHours(allocatedCentiHours),
      validatedActualHours,
      protectedPlannedHours: toHours(protectedPlannedCentiHours),
      remainingHours: toHours(remainingCentiHours),
      newlyPlannedHours: toHours(newlyPlannedCentiHours),
      unplannedHours: toHours(unplannedCentiHours),
      overconsumedHours: 0,
      overprotectedHours: 0
    },
    diagnostics
  };
}

return {
  buildAssignmentPlan,
  toCentiHours,
  toHours,
  parseDateUTC,
  formatDateUTC,
  addDaysUTC,
  compareDates,
  isDateInRange,
  generateDateRange,
  findDuplicates,
  validateNumber,
  isWeekdayIso
};

  }));

  // Module: planning/reconciliation/planning-reconciliation
  moduleRegistry.set('planning/reconciliation/planning-reconciliation', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /**
 * Planning Reconciliation - Réconciliation entre plan désiré et entrées existantes
 * 
 * Compare le plan généré avec les entrées existantes et produit
 * les opérations de création, mise à jour et suppression nécessaires.
 */
const { toCentiHours, toHours, validateNumber } = __require('planning/planning-engine');

const PRECISION_CENTIHOURS = 1;

/**
 * Vérifie si deux valeurs en centièmes d'heure sont différentes
 * @param {number} a - Première valeur en centièmes d'heure
 * @param {number} b - Deuxième valeur en centièmes d'heure
 * @returns {boolean} true si différentes
 */
function areDifferent(a, b) {
  return a !== b;
}

/**
 * Clé logique pour une entrée : assignmentId + date
 * @param {string|number} assignmentId - ID de l'affectation
 * @param {string} date - Date YYYY-MM-DD
 * @returns {string} Clé composite
 */
function makeEntryKey(assignmentId, date) {
  return `${assignmentId}:${date}`;
}

/**
 * Détecte les doublons dans un tableau
 * @param {Array} items - Items à vérifier
 * @param {Function} keyFn - Fonction pour extraire la clé
 * @returns {{ duplicates: Array, hasDuplicates: boolean }}
 */
function findDuplicatesInArray(items, keyFn) {
  const seen = new Map();
  const duplicates = [];
  
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const key = keyFn(item);
    
    if (seen.has(key)) {
      duplicates.push({
        index: i,
        item,
        key,
        firstIndex: seen.get(key),
        firstItem: items[seen.get(key)]
      });
    } else {
      seen.set(key, i);
    }
  }
  
  return {
    duplicates,
    hasDuplicates: duplicates.length > 0
  };
}

/**
 * Réconcilie les entrées existantes avec le plan désiré.
 * 
 * @param {Array} existingEntries - Entrées existantes avec id, assignmentId, date, plannedHours, actualHours, sheetStatus, description, imputation, feuille, baseCapacityHours, availableCapacityHours, capaciteJour, revisionPlan
 * @param {Array} desiredPlan - Plan désiré avec assignmentId, taskId, memberId, date, plannedHours, baseCapacityHours, availableCapacityHours, capacityRecordId
 * @param {Object} [options] - Options de réconciliation
 * @param {number} [options.precisionHours=0.01] - Précision en heures
 * @param {Map} [options.existingEntriesMap] - Map id -> entrée existante pour revisionPlan
 * @returns {Object} Résultat avec creates, updates, deletes, conflicts
 */
function reconcileDailyEntries(existingEntries, desiredPlan, options = {}) {
  const precisionCentiHours = toCentiHours(options.precisionHours || 0.01);
  const existingEntriesMap = options.existingEntriesMap || new Map();
  
  const creates = [];
  const updates = [];
  const deletes = [];
  const conflicts = [];
  const conflictingKeys = new Set();
  
  const existingByKey = new Map();
  const existingDuplicateCheck = findDuplicatesInArray(
    existingEntries || [], 
    e => makeEntryKey(e.assignmentId, e.date)
  );
  
  if (existingDuplicateCheck.hasDuplicates) {
    for (const dup of existingDuplicateCheck.duplicates) {
      conflicts.push({
        code: "DUPLICATE_EXISTING_ENTRY",
        key: dup.key,
        assignmentId: dup.item.assignmentId,
        date: dup.item.date,
        entryIds: [dup.firstItem.id, dup.item.id],
        message: `Doublon existant : entrées ${dup.firstItem.id} et ${dup.item.id} pour ${dup.key}`
      });
      conflictingKeys.add(dup.key);
    }
  }
  
  for (const entry of existingEntries || []) {
    const key = makeEntryKey(entry.assignmentId, entry.date);
    
    if (existingByKey.has(key)) {
      existingByKey.get(key).push(entry);
    } else {
      existingByKey.set(key, [entry]);
    }
  }
  
  const desiredByKey = new Map();
  const desiredDuplicateCheck = findDuplicatesInArray(
    desiredPlan || [],
    d => makeEntryKey(d.assignmentId, d.date)
  );
  
  if (desiredDuplicateCheck.hasDuplicates) {
    for (const dup of desiredDuplicateCheck.duplicates) {
      conflicts.push({
        code: "DUPLICATE_DESIRED_ENTRY",
        key: dup.key,
        assignmentId: dup.item.assignmentId,
        date: dup.item.date,
        plannedHours: [dup.firstItem.plannedHours, dup.item.plannedHours],
        message: `Doublon dans le plan désiré : ${dup.key} apparaît ${dup.index + 1} fois`
      });
      conflictingKeys.add(dup.key);
    }
  }
  
  for (const item of desiredPlan || []) {
    const key = makeEntryKey(item.assignmentId, item.date);
    
    if (desiredByKey.has(key)) {
      desiredByKey.get(key).push(item);
    } else {
      desiredByKey.set(key, [item]);
    }
  }
  
  const processedKeys = new Set();
  
  for (const entry of existingEntries || []) {
    const key = makeEntryKey(entry.assignmentId, entry.date);
    
    if (processedKeys.has(key)) {
      continue;
    }
    processedKeys.add(key);
    
    if (conflictingKeys.has(key)) {
      continue;
    }
    
    const entriesForKey = existingByKey.get(key) || [];
    const primaryEntry = entriesForKey[0];
    
    const isSubmitted = primaryEntry.sheetStatus === 'submitted';
    const isValidated = primaryEntry.sheetStatus === 'validated';
    const isLocked = isSubmitted || isValidated;
    
    const desiredItems = desiredByKey.get(key);
    
    if (!desiredItems || desiredItems.length === 0) {
      // Aucune entrée désirée pour cette clé
      const plannedCentiHours = toCentiHours(primaryEntry.plannedHours || 0);
      const actualCentiHours = primaryEntry.actualHours === null || primaryEntry.actualHours === undefined || primaryEntry.actualHours === '' ? 0 : toCentiHours(primaryEntry.actualHours);
      const hasDescription = !!(primaryEntry.description && primaryEntry.description.trim());
      const hasImputation = !!(primaryEntry.imputation && primaryEntry.imputation.trim());
      const hasFeuille = !!(primaryEntry.feuille && primaryEntry.feuille !== null && primaryEntry.feuille !== undefined);
      
      const isEmpty = (
        plannedCentiHours === 0 &&
        actualCentiHours === 0 &&
        !hasDescription &&
        !hasImputation &&
        !hasFeuille
      );
      
      // Une ligne verrouillée (soumise ou validée) absente de desiredPlan est simplement conservée
      // sans action ni conflit
      if (isLocked) {
        // Ne rien faire - la ligne est préservée telle quelle
        continue;
      }
      
      // Ligne avec réalisé : ne pas supprimer, mais possiblement mettre à zéro le prévu
      if (actualCentiHours > 0) {
        if (plannedCentiHours !== 0) {
          updates.push({
            id: primaryEntry.id,
            fields: {
              plannedHours: 0
            },
            reason: "ACTUAL_HOURS_PRESENT_ZERO_PLANNED"
          });
        }
        continue;
      }
      
      // Ligne avec description/imputation/feuille : mettre à zéro le prévu
      if (hasDescription || hasImputation || hasFeuille) {
        if (plannedCentiHours !== 0) {
          updates.push({
            id: primaryEntry.id,
            fields: {
              plannedHours: 0
            },
            reason: "HAS_METADATA_ZERO_PLANNED"
          });
        }
        continue;
      }
      
      // Ligne vide ou avec juste du prévu : supprimer
      deletes.push({
        id: primaryEntry.id,
        reason: "ENTRY_EMPTY_OR_PLANNED_ONLY"
      });
      
      continue;
    }
    
    const desiredItem = desiredItems[0];
    const existingPlannedCentiHours = toCentiHours(primaryEntry.plannedHours || 0);
    const desiredPlannedCentiHours = toCentiHours(desiredItem.plannedHours || 0);
    const existingBaseCapCentiHours = toCentiHours(primaryEntry.baseCapacityHours || 0);
    const desiredBaseCapCentiHours = toCentiHours(desiredItem.baseCapacityHours || 0);
    const existingAvailCapCentiHours = toCentiHours(primaryEntry.availableCapacityHours || 0);
    const desiredAvailCapCentiHours = toCentiHours(desiredItem.availableCapacityHours || 0);
    const existingCapacityRecordId = primaryEntry.capacityRecordId ?? primaryEntry.capaciteJour ?? null;
    const desiredCapacityRecordId = desiredItem.capacityRecordId ?? null;
    
    const fieldsToUpdate = {};
    
    if (areDifferent(existingPlannedCentiHours, desiredPlannedCentiHours)) {
      fieldsToUpdate.plannedHours = desiredItem.plannedHours;
    }
    
    if (areDifferent(existingBaseCapCentiHours, desiredBaseCapCentiHours)) {
      fieldsToUpdate.baseCapacityHours = desiredItem.baseCapacityHours;
    }
    
    if (areDifferent(existingAvailCapCentiHours, desiredAvailCapCentiHours)) {
      fieldsToUpdate.availableCapacityHours = desiredItem.availableCapacityHours;
    }
    
    // Correction 3 : Ne jamais effacer automatiquement une référence existante
    // lorsque le desired capacityRecordId est nul (capacité simulée sans ID)
    if (desiredCapacityRecordId !== null && desiredCapacityRecordId !== undefined) {
      if (areDifferent(existingCapacityRecordId, desiredCapacityRecordId)) {
        fieldsToUpdate.capacityRecordId = desiredCapacityRecordId;
      }
    }
    
    if (Object.keys(fieldsToUpdate).length > 0) {
      if (!isLocked) {
        // Incrémenter revisionPlan si un champ de planification change
        const existingRevision = Number(primaryEntry.revisionPlan || 0);
        fieldsToUpdate.revisionPlan = existingRevision + 1;
        
        updates.push({
          id: primaryEntry.id,
          fields: fieldsToUpdate,
          reason: "FIELDS_UPDATED"
        });
      } else {
        conflicts.push({
          code: "LOCKED_ENTRY_MISMATCH",
          key,
          date: primaryEntry.date,
          entryId: primaryEntry.id,
          sheetStatus: primaryEntry.sheetStatus,
          existingPlannedHours: primaryEntry.plannedHours,
          desiredPlannedHours: desiredItem.plannedHours,
          message: `Entrée ${primaryEntry.sheetStatus} : écart entre prévu existant (${primaryEntry.plannedHours}h) et désiré (${desiredItem.plannedHours}h)`
        });
      }
    }
  }
  
  for (const item of desiredPlan || []) {
    const key = makeEntryKey(item.assignmentId, item.date);
    
    if (conflictingKeys.has(key)) {
      continue;
    }
    
    const entriesForKey = existingByKey.get(key);
    
    if (!entriesForKey || entriesForKey.length === 0) {
      creates.push({
        assignmentId: item.assignmentId,
        taskId: item.taskId,
        memberId: item.memberId,
        date: item.date,
        plannedHours: item.plannedHours,
        baseCapacityHours: item.baseCapacityHours,
        availableCapacityHours: item.availableCapacityHours,
        capacityRecordId: item.capacityRecordId !== undefined ? item.capacityRecordId : null,
        revisionPlan: 1,
        reason: "NEW_PLAN_ENTRY"
      });
    }
  }
  
  return {
    creates,
    updates,
    deletes,
    conflicts
  };
}

return {
  reconcileDailyEntries,
  areDifferent,
  makeEntryKey,
  findDuplicatesInArray
};

  }));

  // Module: grist/grist-api-helper
  moduleRegistry.set('grist/grist-api-helper', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /**
 * Grist API Helper - Helper commun pour l'accès à grist.docApi
 * 
 * Normalise l'accès à l'API Grist pour éviter les erreurs
 * et garantir la cohérence entre les différents modules.
 */
/**
 * Normalise l'accès à grist.docApi
 * @param {Object} grist - Objet Grist ou grist.docApi
 * @returns {Object} L'API docApi validée
 * @throws {Error} Si l'API n'est pas valide
 */
function getDocApi(grist) {
  const docApi = grist && (grist.docApi || grist);

  if (
    !docApi ||
    typeof docApi.fetchTable !== 'function' ||
    typeof docApi.applyUserActions !== 'function'
  ) {
    throw new Error('INVALID_GRIST_DOC_API: grist.docApi doit exposer fetchTable et applyUserActions');
  }

  return docApi;
}

/**
 * Charge les métadonnées de migration depuis Grist
 * @param {Object} grist - Objet Grist
 * @returns {Promise<Array>} Tableau de {tableId, colId, type, isFormula}
 */
async function loadMigrationMetadata(grist) {
  const docApi = getDocApi(grist);
  
  // Charger les tables et colonnes
  const [tablesData, columnsData] = await Promise.all([
    docApi.fetchTable('_grist_Tables'),
    docApi.fetchTable('_grist_Tables_column')
  ]);
  
  // Convertir en lignes
  const tables = columnarToRows(tablesData);
  const columns = columnarToRows(columnsData);
  
  // Créer un map tableId par parentId
  const tableById = new Map();
  for (const table of tables) {
    tableById.set(table.id, table.tableId);
  }
  
  // Reconstruire les métadonnées avec tableId
  const result = [];
  for (const col of columns) {
    const tableId = tableById.get(col.parentId);
    if (tableId) {
      result.push({
        tableId,
        colId: col.colId,
        type: col.type,
        isFormula: col.isFormula
      });
    }
  }
  
  return result;
}

/**
 * Helper: convertir tableau colonnaire en lignes
 * @param {Object} data - Données colonnaires
 * @returns {Array} Tableau de lignes
 */
function columnarToRows(data) {
  if (!data || Array.isArray(data)) return data || [];
  
  const cols = Object.keys(data);
  if (!cols.length) return [];
  
  const n = (data[cols[0]] && data[cols[0]].length) || 0;
  const rows = [];
  
  for (let i = 0; i < n; i++) {
    const rec = {};
    for (const col of cols) {
      rec[col] = data[col][i];
    }
    rows.push(rec);
  }
  
  return rows;
}

return {
  getDocApi,
  loadMigrationMetadata,
  columnarToRows
};

  }));

  // Module: capacity/daily-unavailability-normalizer
  moduleRegistry.set('capacity/daily-unavailability-normalizer', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /**
 * Daily Unavailability Normalizer
 *
 * Converts availability data into the source-independent daily facts used by
 * TaskFlow. It deliberately does not call Grist: the same deterministic rules
 * can be used by a migration, an n8n workflow specification, or a widget.
 */
const {
  parseDateUTC,
  formatDateUTC,
  addDaysUTC,
  compareDates
} = __require('planning/planning-engine');

const DEFAULT_MANUAL_INTEGRATION = 'manuel';
const TYPE_PRIORITY = ['maladie', 'conge', 'formation', 'ferie', 'temps_partiel', 'autre'];

function normalizeCivilDate(value) {
  if (value === null || value === undefined || value === '') return null;

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const date = new Date(value * 1000);
    return Number.isFinite(date.getTime()) ? formatDateUTC(date) : null;
  }

  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? formatDateUTC(value) : null;
  }

  if (typeof value === 'string') {
    const date = parseDateUTC(value);
    return date ? formatDateUTC(date) : null;
  }

  return null;
}

function toUnixSeconds(isoDate) {
  return Math.floor(new Date(isoDate + 'T00:00:00Z').getTime() / 1000);
}

function unwrapRef(value) {
  if (Array.isArray(value) && value.length >= 2) return unwrapRef(value[1]);
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function isActive(value) {
  return value !== false && value !== 0 && value !== '0' && value !== 'false';
}

function uniqueStrings(values) {
  const unique = new Set();
  (values || []).forEach(function(value) {
    if (value === null || value === undefined) return;
    const text = String(value).trim();
    if (text) unique.add(text);
  });
  return Array.from(unique).sort();
}

function parseExternalRefs(value) {
  if (Array.isArray(value)) return uniqueStrings(value);
  if (value === null || value === undefined || value === '') return [];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return uniqueStrings(parsed);
    } catch (error) {
      // Une ancienne valeur texte est une référence opaque parfaitement valide.
    }
  }
  return uniqueStrings([value]);
}

function normalizeRatio(value) {
  const ratio = Number(value);
  return Number.isFinite(ratio) && ratio >= 0 && ratio <= 1 ? ratio : null;
}

function normalizeTimestamp(value) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : null;
}

function normalizeIntegration(row, defaultIntegration) {
  const origin = row.origine === 'logiciel_metier' ? 'logiciel_metier' : 'manuel';
  const explicit = row.integration === null || row.integration === undefined
    ? ''
    : String(row.integration).trim();
  if (explicit) return { origin, integration: explicit };
  if (origin === 'manuel') return { origin, integration: DEFAULT_MANUAL_INTEGRATION };
  return { origin, integration: defaultIntegration || '' };
}

function canonicalKey(memberId, date, integration) {
  return String(memberId) + '|' + date + '|' + integration;
}

function chooseType(types) {
  const choices = uniqueStrings(types);
  if (!choices.length) return 'autre';
  choices.sort(function(left, right) {
    const leftRank = TYPE_PRIORITY.indexOf(left);
    const rightRank = TYPE_PRIORITY.indexOf(right);
    return (leftRank === -1 ? TYPE_PRIORITY.length : leftRank) -
      (rightRank === -1 ? TYPE_PRIORITY.length : rightRank) || left.localeCompare(right);
  });
  return choices[0];
}

function normalizeHorizon(options, diagnostics) {
  const hasStart = options.horizonStart !== null && options.horizonStart !== undefined;
  const hasEnd = options.horizonEnd !== null && options.horizonEnd !== undefined;
  if (!hasStart && !hasEnd) return { start: null, end: null };

  const start = normalizeCivilDate(options.horizonStart);
  const end = normalizeCivilDate(options.horizonEnd);
  if (!start || !end || compareDates(start, end) > 0) {
    diagnostics.push({
      code: 'INVALID_HORIZON',
      message: 'horizonStart et horizonEnd doivent former un intervalle civil valide.'
    });
    return null;
  }
  return { start, end };
}

/**
 * Normalise des lignes quotidiennes ou historiques en faits quotidiens.
 * Une plage héritée requiert obligatoirement un horizon explicite : cela évite
 * une expansion accidentelle de plusieurs années de données historiques.
 */
function normalizeDailyUnavailabilityRows(rows, options = {}) {
  const diagnostics = [];
  const rejected = [];
  const horizon = normalizeHorizon(options, diagnostics);
  if (!horizon) return { facts: [], diagnostics, rejected };

  const defaultIntegration = String(options.defaultIntegration || '').trim();
  const byKey = new Map();

  (rows || []).forEach(function(row, index) {
    if (!row || !isActive(row.actif)) return;

    const memberId = unwrapRef(row.membre);
    const ratio = normalizeRatio(row.dispo);
    const source = normalizeIntegration(row, defaultIntegration);
    const dailyDate = normalizeCivilDate(row.date);
    let start = dailyDate || normalizeCivilDate(row.dateDebut);
    let end = dailyDate || normalizeCivilDate(row.dateFin);
    const legacyRange = !dailyDate;

    if (!memberId) {
      rejected.push({ index, code: 'INVALID_MEMBER', message: 'membre doit référencer une ligne Team.' });
      return;
    }
    if (ratio === null) {
      rejected.push({ index, code: 'INVALID_RATIO', message: 'dispo doit être comprise entre 0 et 1.' });
      return;
    }
    if (!source.integration) {
      rejected.push({ index, code: 'MISSING_INTEGRATION', message: 'Une ligne logiciel_metier requiert integration.' });
      return;
    }
    if (!start || !end || compareDates(start, end) > 0) {
      rejected.push({ index, code: 'INVALID_DATE_RANGE', message: 'date ou dateDebut/dateFin est invalide.' });
      return;
    }
    if (legacyRange && !horizon.start) {
      rejected.push({
        index,
        code: 'HORIZON_REQUIRED_FOR_LEGACY_RANGE',
        message: 'Une plage historique ne peut être développée sans horizon explicite.'
      });
      return;
    }

    if (horizon.start && compareDates(start, horizon.start) < 0) start = horizon.start;
    if (horizon.end && compareDates(end, horizon.end) > 0) end = horizon.end;
    if (compareDates(start, end) > 0) return;

    const refs = parseExternalRefs(row.externalRefs);
    if (row.externalKey) refs.push(String(row.externalKey));
    if (legacyRange && row.id) refs.push('legacy:' + row.id);
    const timestamp = normalizeTimestamp(row.sourceUpdatedAt);
    let current = parseDateUTC(start);
    const last = parseDateUTC(end);

    while (current && last && current <= last) {
      const date = formatDateUTC(current);
      const key = canonicalKey(memberId, date, source.integration);
      let bucket = byKey.get(key);
      if (!bucket) {
        bucket = {
          membre: memberId,
          date,
          integration: source.integration,
          dispo: ratio,
          origins: new Set([source.origin]),
          types: new Set(),
          comments: new Set(),
          refs: new Set(),
          sourceUpdatedAt: timestamp
        };
        byKey.set(key, bucket);
      } else {
        bucket.dispo = Math.min(bucket.dispo, ratio);
        bucket.origins.add(source.origin);
        if (timestamp !== null && (bucket.sourceUpdatedAt === null || timestamp > bucket.sourceUpdatedAt)) {
          bucket.sourceUpdatedAt = timestamp;
        }
      }

      if (row.type) bucket.types.add(String(row.type).trim());
      if (row.commentaire) bucket.comments.add(String(row.commentaire).trim());
      refs.forEach(function(ref) { bucket.refs.add(ref); });
      current = addDaysUTC(current, 1);
    }
  });

  const facts = Array.from(byKey.values()).map(function(bucket) {
    const origins = Array.from(bucket.origins);
    const origin = origins.indexOf('logiciel_metier') !== -1 ? 'logiciel_metier' : 'manuel';
    const refs = uniqueStrings(Array.from(bucket.refs));
    const comments = uniqueStrings(Array.from(bucket.comments));
    return {
      membre: bucket.membre,
      date: bucket.date,
      dispo: bucket.dispo,
      type: chooseType(Array.from(bucket.types)),
      commentaire: comments.join(' — '),
      origine: origin,
      integration: bucket.integration,
      externalKey: 'daily:' + bucket.integration + ':' + bucket.membre + ':' + bucket.date,
      externalRefs: JSON.stringify(refs),
      actif: true,
      sourceUpdatedAt: bucket.sourceUpdatedAt
    };
  });

  facts.sort(function(left, right) {
    return left.integration.localeCompare(right.integration) ||
      left.membre - right.membre || left.date.localeCompare(right.date);
  });

  return { facts, diagnostics, rejected };
}

function sameValue(left, right) {
  return (left === null || left === undefined ? '' : String(left)) ===
    (right === null || right === undefined ? '' : String(right));
}

function sameFact(current, desired) {
  return Number(current.dispo) === desired.dispo &&
    sameValue(current.type, desired.type) &&
    sameValue(current.commentaire, desired.commentaire) &&
    sameValue(current.origine, desired.origine) &&
    sameValue(current.integration, desired.integration) &&
    sameValue(current.externalKey, desired.externalKey) &&
    sameValue(current.externalRefs, desired.externalRefs) &&
    isActive(current.actif) &&
    (desired.sourceUpdatedAt === null || desired.sourceUpdatedAt === undefined ||
      Number(current.sourceUpdatedAt) === desired.sourceUpdatedAt);
}

/**
 * Produit un diff idempotent pour une intégration donnée sur une fenêtre
 * explicite. Les lignes d'une autre intégration, et les lignes historiques de
 * plage, restent hors de portée.
 */
function reconcileDailyUnavailabilities(currentRows, desiredFacts, options = {}) {
  const integration = String(options.integration || '').trim();
  const scopeStart = normalizeCivilDate(options.scopeStart);
  const scopeEnd = normalizeCivilDate(options.scopeEnd);
  const nowUnixSeconds = normalizeTimestamp(options.nowUnixSeconds) || Math.floor(Date.now() / 1000);
  const conflicts = [];

  if (!integration || !scopeStart || !scopeEnd || compareDates(scopeStart, scopeEnd) > 0) {
    return {
      success: false,
      error: { code: 'INVALID_RECONCILIATION_SCOPE', message: 'integration et une fenêtre valide sont requises.' },
      creates: [], updates: [], deactivations: [], unchanged: [], conflicts
    };
  }

  const currentByKey = new Map();
  (currentRows || []).forEach(function(row) {
    const memberId = unwrapRef(row && row.membre);
    const date = normalizeCivilDate(row && row.date);
    if (!memberId || !date || row.integration !== integration ||
      compareDates(date, scopeStart) < 0 || compareDates(date, scopeEnd) > 0) return;
    const key = canonicalKey(memberId, date, integration);
    if (currentByKey.has(key)) {
      conflicts.push({ code: 'DUPLICATE_CURRENT_DAILY_FACT', key, ids: [currentByKey.get(key).id, row.id] });
      return;
    }
    currentByKey.set(key, row);
  });

  const desiredByKey = new Map();
  (desiredFacts || []).forEach(function(fact) {
    if (!fact || fact.integration !== integration) return;
    const memberId = unwrapRef(fact.membre);
    const date = normalizeCivilDate(fact.date);
    if (!memberId || !date || compareDates(date, scopeStart) < 0 || compareDates(date, scopeEnd) > 0) {
      conflicts.push({ code: 'INVALID_DESIRED_DAILY_FACT', fact });
      return;
    }
    const key = canonicalKey(memberId, date, integration);
    if (desiredByKey.has(key)) {
      conflicts.push({ code: 'DUPLICATE_DESIRED_DAILY_FACT', key });
      return;
    }
    desiredByKey.set(key, Object.assign({}, fact, { membre: memberId, date }));
  });

  if (conflicts.length) {
    return { success: false, error: { code: 'DAILY_UNAVAILABILITY_CONFLICTS' }, creates: [], updates: [], deactivations: [], unchanged: [], conflicts };
  }

  const creates = [];
  const updates = [];
  const deactivations = [];
  const unchanged = [];

  desiredByKey.forEach(function(desired, key) {
    const current = currentByKey.get(key);
    const fields = {
      membre: desired.membre,
      date: toUnixSeconds(desired.date),
      dispo: desired.dispo,
      type: desired.type,
      commentaire: desired.commentaire,
      origine: desired.origine,
      integration: desired.integration,
      externalKey: desired.externalKey,
      externalRefs: desired.externalRefs,
      actif: true
    };

    if (!current) {
      fields.sourceUpdatedAt = desired.sourceUpdatedAt === null || desired.sourceUpdatedAt === undefined
        ? nowUnixSeconds
        : desired.sourceUpdatedAt;
      creates.push(fields);
    } else if (sameFact(current, fields)) {
      unchanged.push(current.id);
    } else {
      fields.sourceUpdatedAt = desired.sourceUpdatedAt === null || desired.sourceUpdatedAt === undefined
        ? nowUnixSeconds
        : desired.sourceUpdatedAt;
      updates.push({ id: current.id, fields });
    }
  });

  currentByKey.forEach(function(current, key) {
    if (!desiredByKey.has(key) && isActive(current.actif)) {
      deactivations.push({ id: current.id, fields: { actif: false, sourceUpdatedAt: nowUnixSeconds } });
    }
  });

  return { success: true, creates, updates, deactivations, unchanged, conflicts: [] };
}

return {
  DEFAULT_MANUAL_INTEGRATION,
  canonicalKey,
  normalizeCivilDate,
  normalizeDailyUnavailabilityRows,
  reconcileDailyUnavailabilities
};

  }));

  // Module: capacity/member-capacity-coverage-service
  moduleRegistry.set('capacity/member-capacity-coverage-service', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /**
 * Member Capacity Coverage Service
 *
 * Materializes only the working days needed by an assignment or a CRA week.
 * It uses MemberCapacityCoverage as a compact index and deliberately never
 * reads MemberDailyCapacities to determine whether a range is already ready.
 */
const { getDocApi, columnarToRows } = __require('grist/grist-api-helper');
const {
  parseDateUTC,
  formatDateUTC,
  addDaysUTC,
  isWeekdayIso
} = __require('planning/planning-engine');
const { normalizeCivilDate } = __require('capacity/daily-unavailability-normalizer');

function unwrapRef(value) {
  if (Array.isArray(value) && value.length >= 2) return unwrapRef(value[1]);
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function toUnixSeconds(isoDate) {
  return Math.floor(new Date(isoDate + 'T00:00:00Z').getTime() / 1000);
}

function touchesOrOverlaps(left, right) {
  const dayAfterLeft = formatDateUTC(addDaysUTC(parseDateUTC(left.end), 1));
  return right.start <= dayAfterLeft;
}

function mergeCoverageIntervals(intervals) {
  const sorted = (intervals || []).map(function(interval) {
    return { start: interval.start, end: interval.end };
  }).sort(function(left, right) {
    return left.start.localeCompare(right.start) || left.end.localeCompare(right.end);
  });
  const merged = [];

  sorted.forEach(function(interval) {
    const previous = merged[merged.length - 1];
    if (!previous || !touchesOrOverlaps(previous, interval)) {
      merged.push(interval);
      return;
    }
    if (interval.end > previous.end) previous.end = interval.end;
  });

  return merged;
}

function findMissingCoverageIntervals(coveredIntervals, requestedInterval) {
  const missing = [];
  let cursor = requestedInterval.start;

  (coveredIntervals || []).forEach(function(interval) {
    if (interval.end < cursor || interval.start > requestedInterval.end) return;
    if (interval.start > cursor) {
      const beforeCovered = formatDateUTC(addDaysUTC(parseDateUTC(interval.start), -1));
      missing.push({ start: cursor, end: beforeCovered < requestedInterval.end ? beforeCovered : requestedInterval.end });
    }
    const afterCovered = formatDateUTC(addDaysUTC(parseDateUTC(interval.end), 1));
    if (afterCovered > cursor) cursor = afterCovered;
  });

  if (cursor <= requestedInterval.end) missing.push({ start: cursor, end: requestedInterval.end });
  return missing.filter(function(interval) { return interval.start <= interval.end; });
}

function intersects(interval, target) {
  return interval.start <= target.end && interval.end >= target.start;
}

function buildWorkingDayRecords(memberId, intervals) {
  const records = [];
  (intervals || []).forEach(function(interval) {
    let current = parseDateUTC(interval.start);
    const end = parseDateUTC(interval.end);
    while (current && end && current <= end) {
      const date = formatDateUTC(current);
      if (isWeekdayIso(date)) records.push({ membre: memberId, date: toUnixSeconds(date) });
      current = addDaysUTC(current, 1);
    }
  });
  return records;
}

function planMemberCapacityCoverage(coverageRows, memberId, startDate, endDate, options = {}) {
  const member = unwrapRef(memberId);
  const start = normalizeCivilDate(startDate);
  const end = normalizeCivilDate(endDate);
  const nowUnixSeconds = Number.isFinite(Number(options.nowUnixSeconds))
    ? Number(options.nowUnixSeconds)
    : Math.floor(Date.now() / 1000);

  if (!member || !start || !end || start > end) {
    return {
      success: false,
      error: { code: 'INVALID_CAPACITY_COVERAGE_RANGE', message: 'membre et intervalle civil valide sont requis.' },
      capacityRecords: [], coverageActions: [], missingIntervals: []
    };
  }

  const invalidRows = [];
  const existing = [];
  (coverageRows || []).forEach(function(row) {
    if (unwrapRef(row && row.membre) !== member) return;
    const rowStart = normalizeCivilDate(row.dateDebut);
    const rowEnd = normalizeCivilDate(row.dateFin);
    if (!rowStart || !rowEnd || rowStart > rowEnd) {
      invalidRows.push(row && row.id);
      return;
    }
    existing.push({ id: row.id, start: rowStart, end: rowEnd, row });
  });
  if (invalidRows.length) {
    return {
      success: false,
      error: { code: 'INVALID_EXISTING_CAPACITY_COVERAGE', ids: invalidRows },
      capacityRecords: [], coverageActions: [], missingIntervals: []
    };
  }

  const requested = { start, end };
  const mergedExisting = mergeCoverageIntervals(existing);
  const missingIntervals = findMissingCoverageIntervals(mergedExisting, requested);
  const capacityRecords = buildWorkingDayRecords(member, missingIntervals);
  const mergedTarget = mergeCoverageIntervals(existing.concat([requested]));
  const coverageActions = [];

  mergedTarget.forEach(function(target) {
    const representedBy = existing.filter(function(interval) { return intersects(interval, target); });
    if (!representedBy.length) {
      coverageActions.push(['AddRecord', 'MemberCapacityCoverage', null, {
        membre: member,
        dateDebut: toUnixSeconds(target.start),
        dateFin: toUnixSeconds(target.end),
        createdAt: nowUnixSeconds,
        updatedAt: nowUnixSeconds
      }]);
      return;
    }

    representedBy.sort(function(left, right) { return left.id - right.id; });
    const primary = representedBy[0];
    if (primary.start !== target.start || primary.end !== target.end) {
      coverageActions.push(['UpdateRecord', 'MemberCapacityCoverage', primary.id, {
        dateDebut: toUnixSeconds(target.start),
        dateFin: toUnixSeconds(target.end),
        updatedAt: nowUnixSeconds
      }]);
    }
    representedBy.slice(1).forEach(function(redundant) {
      coverageActions.push(['RemoveRecord', 'MemberCapacityCoverage', redundant.id]);
    });
  });

  return { success: true, capacityRecords, coverageActions, missingIntervals, requested };
}

async function ensureMemberCapacityCoverage(grist, memberId, startDate, endDate, options = {}) {
  const docApi = getDocApi(grist);
  const dryRun = options.dryRun === true;
  const coverageRows = columnarToRows(await docApi.fetchTable('MemberCapacityCoverage'));
  const plan = planMemberCapacityCoverage(coverageRows, memberId, startDate, endDate, options);
  if (!plan.success) return Object.assign({}, plan, { dryRun, actionsExecuted: 0 });

  const actions = plan.capacityRecords.map(function(record) {
    return ['AddRecord', 'MemberDailyCapacities', null, record];
  }).concat(plan.coverageActions);
  if (dryRun || !actions.length) {
    return Object.assign({}, plan, { dryRun, actions, actionsExecuted: 0 });
  }

  try {
    await docApi.applyUserActions(actions);

    // Second contrôle uniquement sur le petit index : il fusionne des
    // intervalles concurrents sans recharger les capacités quotidiennes.
    const afterRows = columnarToRows(await docApi.fetchTable('MemberCapacityCoverage'));
    const afterPlan = planMemberCapacityCoverage(afterRows, memberId, startDate, endDate, options);
    const compactionActions = afterPlan.success ? afterPlan.coverageActions : [];
    if (compactionActions.length) await docApi.applyUserActions(compactionActions);

    return Object.assign({}, plan, {
      dryRun: false,
      actions,
      actionsExecuted: actions.length + compactionActions.length,
      compactionActions
    });
  } catch (error) {
    return Object.assign({}, plan, {
      success: false,
      error: { code: 'GRIST_ACTION_FAILED', message: error.message || String(error) },
      actions,
      actionsExecuted: 0
    });
  }
}

return {
  mergeCoverageIntervals,
  findMissingCoverageIntervals,
  planMemberCapacityCoverage,
  ensureMemberCapacityCoverage
};

  }));

  // Module: capacity/member-daily-capacity-service
  moduleRegistry.set('capacity/member-daily-capacity-service', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /**
 * Member Daily Capacity Service - Gestion des capacités quotidiennes
 * 
 * Service dédié pour créer, réconcilier et assurer les capacités quotidiennes
 * des membres dans la table MemberDailyCapacities.
 */
const { parseDateUTC, formatDateUTC, addDaysUTC, compareDates, toCentiHours, toHours, validateNumber, isWeekdayIso } = __require('planning/planning-engine');
const { getDocApi } = __require('grist/grist-api-helper');
const { ensureMemberCapacityCoverage } = __require('capacity/member-capacity-coverage-service');

// ============================================================================
// CONSTANTES
// ============================================================================

const DEFAULT_WEEKLY_CAPACITY = 35;
const DAYS_PER_WEEK = 5;
const formulaDrivenDocApis = new WeakSet();
const capacitySchemaProbeCache = new WeakMap();
const CAPACITY_SCHEMA_PROBE_TTL_MS = 60 * 1000;
const FORMULA_DRIVEN_CAPACITY_COLUMNS = new Set([
  'capaciteTheorique',
  'disponibiliteRatio',
  'capaciteDisponible',
  'absenceHeures',
  'motifIndisponibilite'
]);

function unwrapMetadataRef(value) {
  if (Array.isArray(value) && value.length >= 2) return unwrapMetadataRef(value[1]);
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function cacheCapacitySchemaProbe(docApi, formulaDriven) {
  if (formulaDriven) {
    formulaDrivenDocApis.add(docApi);
    capacitySchemaProbeCache.delete(docApi);
    return;
  }
  capacitySchemaProbeCache.set(docApi, { checkedAt: Date.now() });
}

async function usesFormulaDrivenCapacity(docApi) {
  if (formulaDrivenDocApis.has(docApi)) return true;

  const cached = capacitySchemaProbeCache.get(docApi);
  if (cached && Date.now() - cached.checkedAt < CAPACITY_SCHEMA_PROBE_TTL_MS) return false;

  try {
    const rows = columnarToRows(await docApi.fetchTable('TaskFlow_Meta'));
    const version = rows.length ? Number(rows[0].schemaVersion) : 0;
    if (version >= 11) {
      cacheCapacitySchemaProbe(docApi, true);
      return true;
    }
  } catch (error) {
    // Les documents pré-TaskFlow_Meta conservent le chemin historique v10.
  }

  // Le marqueur de migration peut être temporairement en retard sur les
  // colonnes (migration interrompue, document restauré, ou bascule manuelle).
  // La métadonnée Grist est alors la source de vérité : dès qu'une projection
  // de capacité est une formule, aucune valeur de capacité ne doit être écrite.
  try {
    const [tables, columns] = await Promise.all([
      docApi.fetchTable('_grist_Tables'),
      docApi.fetchTable('_grist_Tables_column')
    ]);
    const capacityTable = columnarToRows(tables)
      .find(function(table) { return table.tableId === 'MemberDailyCapacities'; });
    const capacityTableId = capacityTable && unwrapMetadataRef(capacityTable.id);
    const hasFormulaProjection = capacityTableId && columnarToRows(columns).some(function(column) {
      return unwrapMetadataRef(column.parentId) === capacityTableId &&
        FORMULA_DRIVEN_CAPACITY_COLUMNS.has(column.colId) &&
        (column.isFormula === true || (typeof column.formula === 'string' && column.formula.trim() !== ''));
    });
    if (hasFormulaProjection) {
      cacheCapacitySchemaProbe(docApi, true);
      return true;
    }
  } catch (error) {
    // La compatibilité v10 reste disponible quand les métadonnées ne sont pas
    // lisibles (ancien Grist ou permission de métadonnées restreinte).
  }

  cacheCapacitySchemaProbe(docApi, false);
  return false;
}

function isFormulaColumnWriteError(error) {
  return /can't save value to formula column/i.test(String(error && error.message || error || ''));
}

async function ensureFormulaDrivenCapacityCoverage(grist, memberId, startDate, endDate, options = {}) {
  const coverage = await ensureMemberCapacityCoverage(grist, memberId, startDate, endDate, options);
  return Object.assign({}, coverage, {
    formulaDriven: true,
    diagnostics: [{
      code: 'FORMULA_DRIVEN_CAPACITY_V11',
      message: 'Capacités calculées par les formules Grist ; seule la couverture a été matérialisée.'
    }]
  });
}

// ============================================================================
// HELPERS DE NORMALISATION
// ============================================================================

/**
 * Normalise une valeur en date civile YYYY-MM-DD ou null si invalide
 * @param {*} value - Valeur à normaliser (string ISO, timestamp Grist, Date)
 * @returns {string|null} Date YYYY-MM-DD ou null
 */
function normalizeCivilDate(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  
  // Timestamp Grist (secondes)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return null;
    }
    const date = new Date(value * 1000);
    if (!Number.isFinite(date.getTime())) {
      return null;
    }
    return formatDateUTC(date);
  }
  
  // String ISO
  if (typeof value === 'string') {
    const date = parseDateUTC(value);
    if (!date) {
      return null;
    }
    return formatDateUTC(date);
  }
  
  // Objet Date
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) {
      return null;
    }
    return formatDateUTC(value);
  }
  
  return null;
}

// Les intégrations SIRH récentes fournissent un fait journalier dans `date`.
// Les anciens écrans et le calculateur de capacité manipulent des intervalles :
// ce helper est volontairement ici, à la frontière commune, afin qu'aucun
// appelant ne doive réimplémenter (ou oublier) la conversion date -> [date, date].
function normalizeAvailabilityDateRange(availability) {
  const row = availability || {};
  const hasDailyDate = row.date !== null && row.date !== undefined && row.date !== '';
  const sourceDate = hasDailyDate ? row.date : null;
  return {
    startDate: normalizeCivilDate(hasDailyDate ? sourceDate : row.dateDebut),
    endDate: normalizeCivilDate(hasDailyDate ? sourceDate : row.dateFin),
    dateField: hasDailyDate ? 'date' : null
  };
}

// Les jours fériés sont un calendrier collectif : une seule ligne par date,
// jamais une indisponibilité dupliquée pour chaque membre. Ce helper tolère
// les données partielles pendant la migration et ignore les lignes inactives.
function buildHolidayLabelsByDate(holidays) {
  const labelsByDate = new Map();
  for (const holiday of holidays || []) {
    if (!holiday || holiday.actif === false || holiday.actif === 0 || holiday.actif === '0' || holiday.actif === 'false') continue;
    const date = normalizeCivilDate(holiday.date);
    if (!date) continue;
    const label = String(holiday.libelle || holiday.label || 'Jour férié').trim() || 'Jour férié';
    const labels = labelsByDate.get(date) || [];
    if (!labels.includes(label)) labels.push(label);
    labelsByDate.set(date, labels);
  }
  return labelsByDate;
}

// ============================================================================
// VALIDATION
// ============================================================================

/**
 * Valide strictement les capacités et disponibilités
 * @param {Object} input - Paramètres à valider
 * @returns {Object} Résultat avec valid, errors, diagnostics
 */
function validateCapacityInput(input) {
  const errors = [];
  const diagnostics = [];
  
  // Valider capaciteHebdo (optionnel si defaultWeeklyCapacity est fourni)
  const hasWeeklyCapacity = input.weeklyCapacity !== null && input.weeklyCapacity !== undefined && input.weeklyCapacity !== '';
  const hasDefaultCapacity = input.defaultWeeklyCapacity !== null && input.defaultWeeklyCapacity !== undefined && input.defaultWeeklyCapacity !== '';
  
  if (hasWeeklyCapacity) {
    const weeklyCapValidation = validateNumber(input.weeklyCapacity, 'capaciteHebdo');
    if (!weeklyCapValidation.valid) {
      errors.push({
        code: 'INVALID_WEEKLY_CAPACITY',
        message: weeklyCapValidation.error
      });
    } else if (input.weeklyCapacity < 0) {
      errors.push({
        code: 'INVALID_WEEKLY_CAPACITY',
        message: 'capaciteHebdo doit être >= 0'
      });
    }
  } else if (!hasDefaultCapacity) {
    // Ni weeklyCapacity ni defaultWeeklyCapacity n'est fourni
    errors.push({
      code: 'INVALID_WEEKLY_CAPACITY',
      message: 'capaciteHebdo est requis ou defaultWeeklyCapacity doit être fourni'
    });
  }
  
  // Valider defaultWeeklyCapacity
  const defaultCapValidation = validateNumber(input.defaultWeeklyCapacity, 'defaultWeeklyCapacity');
  if (!defaultCapValidation.valid) {
    errors.push({
      code: 'INVALID_DEFAULT_CAPACITY',
      message: defaultCapValidation.error
    });
  } else if (input.defaultWeeklyCapacity < 0) {
    errors.push({
      code: 'INVALID_DEFAULT_CAPACITY',
      message: 'defaultWeeklyCapacity doit être >= 0'
    });
  }
  
  // Valider les disponibilités
  if (input.availabilities && Array.isArray(input.availabilities)) {
    for (let i = 0; i < input.availabilities.length; i++) {
      const avail = input.availabilities[i];
      
      // Valider le ratio de disponibilité
      if (typeof avail.dispo !== 'number' || !Number.isFinite(avail.dispo)) {
        errors.push({
          code: 'INVALID_AVAILABILITY_RATIO',
          index: i,
          message: `dispo doit être un nombre fini, reçu ${avail.dispo}`
        });
      } else if (avail.dispo < 0 || avail.dispo > 1) {
        errors.push({
          code: 'INVALID_AVAILABILITY_RATIO',
          index: i,
          dispo: avail.dispo,
          message: `dispo doit être compris entre 0 et 1, reçu ${avail.dispo}`
        });
      }
      
      // Accepte un fait quotidien `date` ou une plage historique.
      const dateRange = normalizeAvailabilityDateRange(avail);
      const startDate = dateRange.startDate;
      const endDate = dateRange.endDate;
      
      if (!startDate) {
        errors.push({
          code: 'INVALID_AVAILABILITY_DATE',
          index: i,
          field: dateRange.dateField || 'dateDebut',
          value: dateRange.dateField ? avail.date : avail.dateDebut,
          message: `${dateRange.dateField || 'dateDebut'} est invalide ou manquante`
        });
      }
      
      if (!endDate) {
        errors.push({
          code: 'INVALID_AVAILABILITY_DATE',
          index: i,
          field: dateRange.dateField || 'dateFin',
          value: dateRange.dateField ? avail.date : avail.dateFin,
          message: `${dateRange.dateField || 'dateFin'} est invalide ou manquante`
        });
      }
      
      // Valider startDate <= endDate
      if (startDate && endDate && compareDates(startDate, endDate) > 0) {
        errors.push({
          code: 'INVALID_AVAILABILITY_DATE_RANGE',
          index: i,
          message: `dateDebut (${startDate}) doit être <= dateFin (${endDate})`
        });
      }
    }
  }
  
  return {
    valid: errors.length === 0,
    errors,
    diagnostics
  };
}

// ============================================================================
// CONSTRUCTION DES CAPACITÉS DÉSIRÉES
// ============================================================================

/**
 * Construit les capacités quotidiennes désirées pour un membre sur une période
 * @param {Object} input - Paramètres d'entrée
 * @param {number} input.memberId - ID du membre
 * @param {number|string} [input.weeklyCapacity] - Capacité hebdomadaire du membre
 * @param {Array} [input.availabilities] - Disponibilités du membre
 * @param {string} input.startDate - Date de début (YYYY-MM-DD)
 * @param {string} input.endDate - Date de fin (YYYY-MM-DD)
 * @param {number} [input.defaultWeeklyCapacity=35] - Capacité par défaut
 * @param {string} [input.source='calcul'] - Source de la capacité
 * @param {number} [input.revision=1] - Numéro de révision
 * @returns {Object} Résultat avec capacities, diagnostics, errors
 */
function buildDesiredMemberDailyCapacities(input) {
  const diagnostics = [];
  const errors = [];
  
  const {
    memberId,
    weeklyCapacity,
    availabilities = [],
    holidays = [],
    startDate,
    endDate,
    defaultWeeklyCapacity = DEFAULT_WEEKLY_CAPACITY,
    source = 'calcul',
    revision = 1
  } = input;
  
  // Validation stricte
  const validation = validateCapacityInput({
    weeklyCapacity,
    defaultWeeklyCapacity,
    availabilities
  });
  
  if (!validation.valid) {
    return {
      capacities: [],
      diagnostics: validation.errors,
      errors: validation.errors
    };
  }
  
  // Déterminer la capacité hebdomadaire effective
  let effectiveWeeklyCapacity = weeklyCapacity;
  
  if (effectiveWeeklyCapacity === null || effectiveWeeklyCapacity === undefined || effectiveWeeklyCapacity === '') {
    effectiveWeeklyCapacity = defaultWeeklyCapacity;
    diagnostics.push({
      code: 'DEFAULT_CAPACITY_USED',
      message: `Capacité hebdomadaire par défaut utilisée : ${effectiveWeeklyCapacity}h`
    });
  }
  
  // Capacité quotidienne de base (lundi-vendredi)
  const dailyBaseCapacity = toHours(Math.round((effectiveWeeklyCapacity / DAYS_PER_WEEK) * 100));
  
  // Traiter les disponibilités - construire un map par date
  const availabilityMap = new Map();
  const holidayLabelsByDate = buildHolidayLabelsByDate(holidays);
  
  for (const avail of availabilities) {
    // Le service accepte directement les faits SIRH journaliers et les
    // anciennes plages, sans dépendre du widget qui l'appelle.
    const dateRange = normalizeAvailabilityDateRange(avail);
    const availStart = dateRange.startDate;
    const availEnd = dateRange.endDate;
    const dispoRatio = typeof avail.dispo === 'number' ? avail.dispo : 1;
    
    if (!availStart || !availEnd) continue;
    
    // Marquer les dates couvertes par cette disponibilité
    let current = parseDateUTC(availStart);
    const end = parseDateUTC(availEnd);
    
    if (!current || !end) continue;
    
    while (current <= end) {
      const dateStr = formatDateUTC(current);
      const existingRatio = availabilityMap.get(dateStr);
      
      // Prendre le ratio le plus restrictif (minimum)
      if (existingRatio === undefined || dispoRatio < existingRatio) {
        availabilityMap.set(dateStr, dispoRatio);
      }
      
      current = addDaysUTC(current, 1);
    }
  }
  
  // Générer les capacités quotidiennes
  const capacities = [];
  let currentDate = parseDateUTC(startDate);
  const endDateObj = parseDateUTC(endDate);
  
  if (!currentDate || !endDateObj) {
    return {
      capacities: [],
      diagnostics: [{ code: 'INVALID_DATE_RANGE', message: 'Intervalle de dates invalide' }],
      errors: [{ code: 'INVALID_DATE_RANGE', message: 'Intervalle de dates invalide' }]
    };
  }
  
  while (currentDate <= endDateObj) {
    const dateStr = formatDateUTC(currentDate);
    
    // Week-end = 0 (utilisation du helper partagé)
    const isWeekend = !isWeekdayIso(dateStr);
    
    let capaciteTheorique = 0;
    let disponibiliteRatio = 1;
    let capaciteDisponible = 0;
    let absenceHeures = 0;
    const holidayLabels = holidayLabelsByDate.get(dateStr);
    
    if (!isWeekend) {
      capaciteTheorique = dailyBaseCapacity;
      
      // Appliquer le ratio de disponibilité
      const dispoRatio = holidayLabels && holidayLabels.length ? 0 : availabilityMap.get(dateStr);
      
      if (dispoRatio !== undefined) {
        disponibiliteRatio = dispoRatio;
      }
      
      capaciteDisponible = toHours(Math.round(capaciteTheorique * disponibiliteRatio * 100));
      absenceHeures = toHours(Math.round((capaciteTheorique - capaciteDisponible) * 100));
      
      // S'assurer que absenceHeures >= 0
      if (absenceHeures < 0) {
        absenceHeures = 0;
      }
    }
    
    capacities.push({
      memberId,
      date: dateStr,
      capaciteTheorique,
      disponibiliteRatio,
      capaciteDisponible,
      absenceHeures,
      source,
      revision,
      commentaire: holidayLabels && holidayLabels.length ? 'Jour férié : ' + holidayLabels.join(' / ') : null
    });
    
    currentDate = addDaysUTC(currentDate, 1);
  }
  
  return {
    capacities,
    diagnostics,
    errors
  };
}

// ============================================================================
// RÉCONCILIATION DES CAPACITÉS
// ============================================================================

// Priorité des sources (ordre décroissant)
const SOURCE_PRIORITY = {
  'manuel': 3,
  'Lucca': 2,
  'calcul': 1
};

/**
 * Vérifie si une source peut remplacer une autre source
 * @param {string} existingSource - Source existante
 * @param {string} desiredSource - Source désirée
 * @param {boolean} forceSourceOverride - Si true, ignore la priorité
 * @returns {boolean} true si la mise à jour est autorisée
 */
function canUpdateSource(existingSource, desiredSource, forceSourceOverride = false) {
  if (forceSourceOverride) {
    return true;
  }
  
  const existingPriority = SOURCE_PRIORITY[existingSource] || 0;
  const desiredPriority = SOURCE_PRIORITY[desiredSource] || 0;
  
  // La source désirée doit avoir une priorité supérieure ou égale
  return desiredPriority >= existingPriority;
}

/**
 * Réconcilie les capacités existantes avec les capacités désirées
 * @param {Array} existingRows - Capacités existantes (lignes Grist)
 * @param {Array} desiredRows - Capacités désirées (format domaine)
 * @param {Object} options - Options de réconciliation
 * @param {string} [options.todayIso] - Date de référence pour la protection historique
 * @param {boolean} [options.forceHistoricalRebuild=false] - Si true, autorise la modification du passé
 * @param {boolean} [options.forceSourceOverride=false] - Si true, ignore la priorité des sources
 * @param {number} [options.nowUnixSeconds] - Timestamp pour sourceUpdatedAt
 * @returns {Object} Résultat avec creates, updates, deletes, conflicts
 */
function reconcileMemberDailyCapacities(existingRows, desiredRows, options = {}) {
  const {
    nowUnixSeconds = Math.floor(Date.now() / 1000),
    todayIso,
    forceHistoricalRebuild = false,
    forceSourceOverride = false
  } = options;
  
  const creates = [];
  const updates = [];
  const deletes = [];
  const conflicts = [];
  
  // Indexer les capacités existantes par memberId + date
  const existingByKey = new Map();
  const duplicateExistingKeys = new Set();
  
  for (const row of existingRows || []) {
    // Convertir la date en string YYYY-MM-DD pour la clé
    let dateStr;
    if (typeof row.date === 'number') {
      dateStr = formatDateUTC(new Date(row.date * 1000));
    } else if (typeof row.date === 'string') {
      dateStr = row.date;
    } else {
      continue;
    }
    const key = `${row.membre}:${dateStr}`;
    
    // Détecter les doublons
    if (existingByKey.has(key)) {
      // Doublon détecté - ajouter un conflit
      const existingRow = existingByKey.get(key);
      conflicts.push({
        code: 'DUPLICATE_MEMBER_DAILY_CAPACITY',
        key,
        memberId: row.membre,
        date: dateStr,
        entryIds: [existingRow.id, row.id],
        message: `Doublon de capacité existante pour ${key} (IDs: ${existingRow.id}, ${row.id})`
      });
      duplicateExistingKeys.add(key);
    } else {
      existingByKey.set(key, row);
    }
  }
  
  // Indexer les capacités désirées par memberId + date
  const desiredByKey = new Map();
  const duplicateDesiredKeys = new Set();
  
  for (const desired of desiredRows || []) {
    const key = `${desired.memberId}:${desired.date}`;
    
    // Vérifier les doublons dans desiredRows
    if (desiredByKey.has(key)) {
      // Doublon détecté
      const existingDesired = desiredByKey.get(key);
      conflicts.push({
        code: 'DUPLICATE_MEMBER_DAILY_CAPACITY',
        key,
        memberId: desired.memberId,
        date: desired.date,
        message: `Doublon de capacité désirée pour ${key}`
      });
      duplicateDesiredKeys.add(key);
      continue;
    }
    
    desiredByKey.set(key, desired);
  }
  
  // Traiter les créations et mises à jour
  for (const [key, desired] of desiredByKey) {
    // Ignorer les clés avec des doublons désirés
    if (duplicateDesiredKeys.has(key)) {
      continue;
    }
    
    // Ignorer les clés avec des doublons existants
    if (duplicateExistingKeys.has(key)) {
      continue;
    }
    
    const existing = existingByKey.get(key);
    
    if (!existing) {
      // Création
      creates.push({
        membre: desired.memberId,
        date: Math.floor(new Date(desired.date + 'T00:00:00Z').getTime() / 1000),
        capaciteTheorique: desired.capaciteTheorique,
        disponibiliteRatio: desired.disponibiliteRatio,
        capaciteDisponible: desired.capaciteDisponible,
        absenceHeures: desired.absenceHeures,
        source: desired.source,
        revision: desired.revision,
        sourceUpdatedAt: nowUnixSeconds,
        commentaire: desired.commentaire
      });
    } else {
      // Vérifier la protection historique
      const isHistorical = todayIso && desired.date < todayIso;
      if (isHistorical && !forceHistoricalRebuild) {
        // Protéger l'historique : aucune mise à jour automatique
        continue;
      }
      
      // Vérifier la priorité des sources
      const existingSource = existing.source || 'calcul';
      const desiredSource = desired.source || 'calcul';
      
      if (!canUpdateSource(existingSource, desiredSource, forceSourceOverride)) {
        // La source désirée ne peut pas remplacer la source existante
        continue;
      }
      
      // Vérifier si mise à jour nécessaire
      const needsUpdate = (
        Math.abs((existing.capaciteTheorique || 0) - desired.capaciteTheorique) > 0.005 ||
        Math.abs((existing.disponibiliteRatio ?? 1) - desired.disponibiliteRatio) > 0.005 ||
        Math.abs((existing.capaciteDisponible || 0) - desired.capaciteDisponible) > 0.005 ||
        Math.abs((existing.absenceHeures || 0) - desired.absenceHeures) > 0.005 ||
        (existingSource !== desiredSource && desiredSource !== null)
      );
      
      if (needsUpdate) {
        updates.push({
          id: existing.id,
          fields: {
            capaciteTheorique: desired.capaciteTheorique,
            disponibiliteRatio: desired.disponibiliteRatio,
            capaciteDisponible: desired.capaciteDisponible,
            absenceHeures: desired.absenceHeures,
            source: desired.source,
            revision: (existing.revision || 0) + 1,
            sourceUpdatedAt: nowUnixSeconds,
            commentaire: desired.commentaire
          }
        });
      }
    }
  }
  
  // Note: On ne supprime pas automatiquement les anciennes capacités
  // car elles pourraient être historiques
  
  return {
    creates,
    updates,
    deletes,
    conflicts
  };
}

// ============================================================================
// ASSURANCE DES CAPACITÉS DANS GRIST
// ============================================================================

/**
 * Assure les capacités quotidiennes pour un membre sur une période dans Grist
 * @param {Object} grist - API Grist
 * @param {number} memberId - ID du membre
 * @param {string} startDate - Date de début (YYYY-MM-DD)
 * @param {string} endDate - Date de fin (YYYY-MM-DD)
 * @param {Object} options - Options
 * @returns {Promise<Object>} Résultat avec success, actionsExecuted, etc.
 */
async function ensureMemberDailyCapacities(grist, memberId, startDate, endDate, options = {}) {
  const docApi = getDocApi(grist);

  // v11 : les quatre valeurs de capacité sont des formules Grist. Il ne faut
  // donc plus les écrire depuis un widget ; seules les lignes date+membre et
  // leur index de couverture doivent être matérialisés.
  if (await usesFormulaDrivenCapacity(docApi)) {
    return ensureFormulaDrivenCapacityCoverage(grist, memberId, startDate, endDate, options);
  }
  
  const {
    weeklyCapacity,
    availabilities = [],
    holidays = [],
    defaultWeeklyCapacity = DEFAULT_WEEKLY_CAPACITY,
    source = 'calcul',
    dryRun = false,
    nowUnixSeconds = Math.floor(Date.now() / 1000),
    todayIso,
    forceHistoricalRebuild = false,
    forceSourceOverride = false
  } = options;
  
  // Charger les capacités existantes
  const existingData = await docApi.fetchTable('MemberDailyCapacities');
  const existingRows = columnarToRows(existingData)
    .filter(row => row.membre === memberId);
  
  // Filtrer pour ne garder que celles dans la période
  const startDateObj = parseDateUTC(startDate);
  const endDateObj = parseDateUTC(endDate);
  
  const existingInRange = existingRows.filter(row => {
    const rowDate = typeof row.date === 'number' 
      ? formatDateUTC(new Date(row.date * 1000))
      : row.date;
    const dateObj = parseDateUTC(rowDate);
    return dateObj && startDateObj && endDateObj && 
           dateObj >= startDateObj && dateObj <= endDateObj;
  });
  
  // Construire les capacités désirées
  const desiredResult = buildDesiredMemberDailyCapacities({
    memberId,
    weeklyCapacity,
    availabilities,
    holidays,
    startDate,
    endDate,
    defaultWeeklyCapacity,
    source,
    revision: 1
  });
  
  if (desiredResult.errors && desiredResult.errors.length > 0) {
    return {
      success: false,
      error: {
        code: 'INVALID_CAPACITY_INPUT',
        errors: desiredResult.errors
      },
      diagnostics: desiredResult.diagnostics
    };
  }
  
  // Réconcilier avec les options de protection
  const reconciliation = reconcileMemberDailyCapacities(
    existingInRange,
    desiredResult.capacities,
    { nowUnixSeconds, todayIso, forceHistoricalRebuild, forceSourceOverride }
  );
  
  if (reconciliation.conflicts && reconciliation.conflicts.length > 0) {
    return {
      success: false,
      error: {
        code: 'CAPACITY_CONFLICTS',
        conflicts: reconciliation.conflicts
      },
      diagnostics: desiredResult.diagnostics
    };
  }
  
  // Transformer en actions Grist
  const actions = [];
  
  for (const create of reconciliation.creates) {
    actions.push(['AddRecord', 'MemberDailyCapacities', null, create]);
  }
  
  for (const update of reconciliation.updates) {
    actions.push(['UpdateRecord', 'MemberDailyCapacities', update.id, update.fields]);
  }
  
  if (dryRun || actions.length === 0) {
    return {
      success: true,
      dryRun,
      actionsExecuted: 0,
      actions,
      creates: reconciliation.creates.length,
      updates: reconciliation.updates.length,
      diagnostics: desiredResult.diagnostics
    };
  }
  
  // Appliquer les actions
  try {
    await docApi.applyUserActions(actions);
    
    return {
      success: true,
      actionsExecuted: actions.length,
      actions,
      creates: reconciliation.creates.length,
      updates: reconciliation.updates.length,
      diagnostics: desiredResult.diagnostics
    };
  } catch (e) {
    // Filet de sûreté pour les documents dont le marqueur de version ou les
    // métadonnées n'étaient pas accessibles lors de la détection. Grist
    // annule le lot en erreur : le repli ne laisse donc aucune demi-écriture.
    if (isFormulaColumnWriteError(e)) {
      cacheCapacitySchemaProbe(docApi, true);
      return ensureFormulaDrivenCapacityCoverage(grist, memberId, startDate, endDate, options);
    }
    return {
      success: false,
      error: {
        code: 'GRIST_ACTION_FAILED',
        message: e.message || String(e)
      },
      actions,
      diagnostics: desiredResult.diagnostics
    };
  }
}

// Helper: convertir tableau colonnaire en lignes
function columnarToRows(data) {
  if (!data || Array.isArray(data)) return data || [];
  
  const cols = Object.keys(data);
  if (!cols.length) return [];
  
  const n = (data[cols[0]] && data[cols[0]].length) || 0;
  const rows = [];
  
  for (let i = 0; i < n; i++) {
    const rec = {};
    for (const col of cols) {
      rec[col] = data[col][i];
    }
    rows.push(rec);
  }
  
  return rows;
}

// ============================================================================
// EXPORT PUBLIC
// ============================================================================

return {
  // Construction
  buildDesiredMemberDailyCapacities,
  
  // Réconciliation
  reconcileMemberDailyCapacities,
  
  // Assurance dans Grist
  ensureMemberDailyCapacities,
  usesFormulaDrivenCapacity,
  
  // Validation
  validateCapacityInput,
  
  // Utilitaires
  canUpdateSource,
  SOURCE_PRIORITY,
  
  // Constantes
  DEFAULT_WEEKLY_CAPACITY
};

  }));

  // Module: grist/grist-planning-adapter
  moduleRegistry.set('grist/grist-planning-adapter', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /**
 * Grist Planning Adapter - Adaptateur entre le moteur métier et Grist
 * 
 * Fournit une couche d'abstraction pour :
 * - La conversion des dates Grist ↔ ISO UTC
 * - La normalisation des statuts
 * - La construction des capacités quotidiennes
 * - La réconciliation des plans avec Grist
 */
const { buildAssignmentPlan, toCentiHours, toHours, parseDateUTC, formatDateUTC, addDaysUTC } = __require('planning/planning-engine');
const { reconcileDailyEntries } = __require('planning/reconciliation/planning-reconciliation');
const { getDocApi } = __require('grist/grist-api-helper');
const { ensureMemberDailyCapacities } = __require('capacity/member-daily-capacity-service');

// ============================================================================
// CONSTANTES
// ============================================================================

const PRECISION_CENTIHOURS = 1;
const DEFAULT_WEEKLY_CAPACITY = 35;
const DAYS_PER_WEEK = 5;

// Mapping des statuts Grist (français) vers statuts du domaine (anglais)
const STATUS_MAPPING = {
  // Français
  'brouillon': 'draft',
  'soumis': 'submitted',
  'valide': 'validated',
  'rejete': 'draft',
  // Anglais (pour robustesse)
  'draft': 'draft',
  'submitted': 'submitted',
  'validated': 'validated',
  'rejected': 'draft'
};

// Codes de diagnostics bloquants
const BLOCKING_DIAGNOSTIC_PREFIXES = [
  'MISSING_',
  'INVALID_',
  'DUPLICATE_'
];

const BLOCKING_DIAGNOSTIC_CODES = [
  'PROTECTED_PLAN_EXCEEDS_ALLOCATION'
];

// ============================================================================
// RESOLUTION DE replanFromDate
// ============================================================================

/**
 * Détermine la date de replanification à utiliser
 * @param {Object} options - Options avec replanFromDate, todayIso
 * @returns {string} Date YYYY-MM-DD UTC
 */
function resolveReplanFromDate(options = {}) {
  const { replanFromDate, todayIso } = options;
  
  // Priorité 1: options.replanFromDate explicite
  if (replanFromDate) {
    return replanFromDate;
  }
  
  // Priorité 2: options.todayIso (pour les tests)
  if (todayIso) {
    return todayIso;
  }
  
  // Priorité 3: Date UTC du jour
  return formatDateUTC(new Date());
}

// ============================================================================
// DETECTION DES DOUBLONS ACTIFS
// ============================================================================

/**
 * Détecte les doublons d'affectations actives (même tâche + même membre)
 * @param {Array} assignments - Toutes les affectations
 * @returns {Object} Résultat avec hasDuplicates, duplicates, blockedAssignments
 */
function detectActiveAssignmentDuplicates(assignments) {
  const activeByTaskMember = new Map();
  const duplicates = [];
  const blockedAssignments = new Set();
  
  for (const assignment of assignments || []) {
    // Ignorer les affectations inactives
    if (assignment.actif === false) continue;
    
    const key = `${assignment.tache}:${assignment.membre}`;
    
    if (activeByTaskMember.has(key)) {
      // Doublon détecté
      const first = activeByTaskMember.get(key);
      duplicates.push({
        key,
        task: assignment.tache,
        member: assignment.membre,
        assignments: [first.id, assignment.id]
      });
      blockedAssignments.add(first.id);
      blockedAssignments.add(assignment.id);
    } else {
      activeByTaskMember.set(key, assignment);
    }
  }
  
  return {
    hasDuplicates: duplicates.length > 0,
    duplicates,
    blockedAssignments
  };
}

// ============================================================================
// CONVERSION DES DATES
// ============================================================================

/**
 * Convertit une date Grist (secondes Unix) en ISO UTC (YYYY-MM-DD)
 * @param {*} value - Valeur Grist (nombre de secondes ou string ISO)
 * @returns {string|null} Date ISO UTC ou null
 */
function gristDateToIso(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  
  // Si c'est déjà une chaîne ISO
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return value;
    }
    // Tenter de parser une date ISO complète
    const date = new Date(value);
    if (!isNaN(date.getTime())) {
      return formatDateUTC(date);
    }
  }
  
  // Si c'est un nombre (secondes Unix Grist)
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(value * 1000);
    if (!isNaN(date.getTime())) {
      return formatDateUTC(date);
    }
  }
  
  // Si c'est un objet Date
  if (value instanceof Date) {
    return formatDateUTC(value);
  }
  
  return null;
}

/**
 * Convertit une date ISO UTC (YYYY-MM-DD) en date Grist (secondes Unix)
 * @param {string} value - Date ISO UTC
 * @returns {number|null} Secondes Unix ou null
 */
function isoToGristDate(value) {
  if (!value || typeof value !== 'string') {
    return null;
  }
  
  const date = parseDateUTC(value);
  if (!date) {
    return null;
  }
  
  // Retourner les secondes Unix (Grist utilise des secondes, pas des millisecondes)
  return Math.floor(date.getTime() / 1000);
}

// ============================================================================
// NORMALISATION DES STATUTS
// ============================================================================

/**
 * Normalise un statut de feuille Grist vers le statut du domaine
 * @param {*} status - Statut brut venant de Grist
 * @returns {string|null} Statut normalisé ou null
 */
function normalizeSheetStatus(status) {
  if (status === null || status === undefined || status === '') {
    return null;
  }
  
  const normalized = STATUS_MAPPING[String(status).toLowerCase()];
  return normalized || null;
}

// ============================================================================
// CONSTRUCTION DES CAPACITÉS QUOTIDIENNES
// ============================================================================

/**
 * Construit les capacités quotidiennes pour le moteur de planification à partir des capacités Grist
 * @param {Array} memberDailyCapacities - Capacités depuis Grist
 * @returns {Array} Capacités formatées pour le moteur
 */
function buildCapacitiesFromGrist(memberDailyCapacities) {
  const capacities = [];
  
  for (const cap of memberDailyCapacities || []) {
    const dateStr = typeof cap.date === 'number' 
      ? formatDateUTC(new Date(cap.date * 1000))
      : cap.date;
    
    capacities.push({
      date: dateStr,
      baseCapacityHours: cap.capaciteTheorique || 0,
      availableCapacityHours: cap.capaciteDisponible || 0
    });
  }
  
  return capacities;
}

// ============================================================================
// ÉTAT EFFECTIF DES CAPACITÉS (HELPER COMMUN)
// ============================================================================

/**
 * Construit l'état effectif des capacités pour un membre sur une période
 * en réconciliant les capacités existantes avec les capacités désirées.
 * 
 * Ce helper est utilisé par :
 * - planAssignment (lecture seule)
 * - reconcileAssignmentPlan en mode dryRun
 * 
 * @param {Object} grist - API Grist
 * @param {number} memberId - ID du membre
 * @param {string} startDate - Date de début (YYYY-MM-DD)
 * @param {string} endDate - Date de fin (YYYY-MM-DD)
 * @param {Object} options - Options
 * @param {number} [options.weeklyCapacity] - Capacité hebdomadaire
 * @param {Array} [options.availabilities] - Disponibilités du membre
 * @param {Array} [options.holidays] - Jours fériés collectifs applicables
 * @param {number} [options.defaultWeeklyCapacity=35] - Capacité par défaut
 * @param {string} [options.todayIso] - Date de référence pour protéger l'historique
 * @param {boolean} [options.forceHistoricalRebuild] - Si true, autorise la modification de l'historique
 * @param {boolean} [options.forceSourceOverride] - Si true, ignore la priorité des sources
 * @returns {Promise<Object>} Résultat avec capacities, capacityByDate, diff, conflicts, diagnostics
 */
async function buildEffectiveMemberDailyCapacityState(grist, memberId, startDate, endDate, options = {}) {
  const docApi = getDocApi(grist);
  const {
    weeklyCapacity,
    availabilities = [],
    holidays = [],
    defaultWeeklyCapacity = DEFAULT_WEEKLY_CAPACITY,
    todayIso,
    forceHistoricalRebuild = false,
    forceSourceOverride = false
  } = options;
  
  // Charger les capacités existantes
  const existingData = await docApi.fetchTable('MemberDailyCapacities');
  const existingCapacities = columnarToRows(existingData)
    .filter(cap => cap.membre === memberId);
  
  // Construire les capacités désirées
  const { buildDesiredMemberDailyCapacities, reconcileMemberDailyCapacities } = __require('capacity/member-daily-capacity-service');
  
  const desiredResult = buildDesiredMemberDailyCapacities({
    memberId,
    weeklyCapacity,
    availabilities,
    holidays,
    startDate,
    endDate,
    defaultWeeklyCapacity,
    source: 'calcul',
    revision: 1
  });
  
  if (desiredResult.errors && desiredResult.errors.length > 0) {
    return {
      success: false,
      error: {
        code: 'INVALID_CAPACITY_INPUT',
        errors: desiredResult.errors
      },
      diagnostics: desiredResult.diagnostics
    };
  }
  
  // Réconcilier avec les options de protection
  const capacityReconciliation = reconcileMemberDailyCapacities(
    existingCapacities,
    desiredResult.capacities,
    {
      todayIso,
      forceHistoricalRebuild,
      forceSourceOverride
    }
  );
  
  // Vérifier les conflits immédiatement
  if (capacityReconciliation.conflicts && capacityReconciliation.conflicts.length > 0) {
    return {
      success: false,
      error: {
        code: 'CAPACITY_CONFLICTS',
        conflicts: capacityReconciliation.conflicts
      },
      diagnostics: desiredResult.diagnostics,
      desiredPlan: [],
      summary: null
    };
  }
  
  // Construire un état simulé des capacités après application virtuelle du diff
  const existingCapacitiesMap = new Map();
  for (const cap of existingCapacities) {
    const dateStr = typeof cap.date === 'number'
      ? formatDateUTC(new Date(cap.date * 1000))
      : cap.date;
    existingCapacitiesMap.set(dateStr, { ...cap });
  }
  
  // Appliquer virtuellement les créations
  for (const create of capacityReconciliation.creates) {
    const dateStr = formatDateUTC(new Date(create.date * 1000));
    existingCapacitiesMap.set(dateStr, {
      id: null, // Pas d'ID car simulé
      membre: create.membre,
      date: create.date,
      capaciteTheorique: create.capaciteTheorique,
      disponibiliteRatio: create.disponibiliteRatio,
      capaciteDisponible: create.capaciteDisponible,
      absenceHeures: create.absenceHeures,
      source: create.source,
      revision: create.revision
    });
  }
  
  // Appliquer virtuellement les mises à jour
  for (const update of capacityReconciliation.updates) {
    // Trouver la capacité existante par ID
    let foundDate = null;
    for (const [dateStr, cap] of existingCapacitiesMap) {
      if (cap.id === update.id) {
        foundDate = dateStr;
        break;
      }
    }
    if (foundDate) {
      const existing = existingCapacitiesMap.get(foundDate);
      existingCapacitiesMap.set(foundDate, {
        ...existing,
        capaciteTheorique: update.fields.capaciteTheorique,
        disponibiliteRatio: update.fields.disponibiliteRatio,
        capaciteDisponible: update.fields.capaciteDisponible,
        absenceHeures: update.fields.absenceHeures,
        source: update.fields.source,
        revision: update.fields.revision
      });
    }
  }
  
  // Reconstruire les capacités pour le moteur à partir de l'état simulé
  const simulatedCapacities = [];
  const simulatedCapacityByDate = new Map();
  
  for (const [dateStr, cap] of existingCapacitiesMap) {
    if (dateStr >= startDate && dateStr <= endDate) {
      simulatedCapacities.push({
        date: dateStr,
        baseCapacityHours: cap.capaciteTheorique || 0,
        availableCapacityHours: cap.capaciteDisponible || 0
      });
      simulatedCapacityByDate.set(dateStr, {
        id: cap.id,
        capaciteTheorique: cap.capaciteTheorique || 0,
        capaciteDisponible: cap.capaciteDisponible || 0,
        disponibiliteRatio: cap.disponibiliteRatio ?? 1
      });
    }
  }
  
  // Trier par date
  simulatedCapacities.sort((a, b) => a.date.localeCompare(b.date));
  
  // Construire les actions simulées de capacité
  const simulatedCapacityActions = [];
  for (const create of capacityReconciliation.creates) {
    simulatedCapacityActions.push(['AddRecord', 'MemberDailyCapacities', null, create]);
  }
  for (const update of capacityReconciliation.updates) {
    simulatedCapacityActions.push(['UpdateRecord', 'MemberDailyCapacities', update.id, update.fields]);
  }
  
  return {
    success: true,
    capacities: simulatedCapacities,
    capacityByDate: simulatedCapacityByDate,
    creates: capacityReconciliation.creates,
    updates: capacityReconciliation.updates,
    conflicts: capacityReconciliation.conflicts,
    capacityActions: simulatedCapacityActions,
    diagnostics: desiredResult.diagnostics
  };
}

// ============================================================================
// CHARGEMENT DU CONTEXTE D'UNE AFFECTATION
// ============================================================================

/**
 * Charge le contexte complet d'une affectation
 * @param {Object} grist - API Grist
 * @param {number} assignmentId - ID de l'affectation
 * @param {Object} options - Options
 * @param {boolean} [options.ensureCapacities=true] - Si true, assure les capacités dans Grist. Si false, construit en mémoire seulement.
 * @param {string} [options.todayIso] - Date de référence pour protéger l'historique des capacités
 * @param {boolean} [options.forceHistoricalRebuild] - Si true, autorise la modification de l'historique
 * @param {boolean} [options.forceSourceOverride] - Si true, ignore la priorité des sources
 * @returns {Promise<Object>} Contexte adapté pour buildAssignmentPlan
 */
async function loadAssignmentContext(grist, assignmentId, options = {}) {
  const docApi = getDocApi(grist);
  const {
    includeAllEntries = true,
    ensureCapacities = true,
    todayIso,
    forceHistoricalRebuild,
    forceSourceOverride
  } = options;
  
  // Charger toutes les tables nécessaires en parallèle
  const [
    assignmentsData,
    tasksData,
    teamData,
    entriesData,
    sheetsData,
    availabilitiesData
  ] = await Promise.all([
    docApi.fetchTable('TaskAssignments'),
    docApi.fetchTable('Tasks'),
    docApi.fetchTable('Team'),
    includeAllEntries ? docApi.fetchTable('TimeEntries') : Promise.resolve({ id: [] }),
    docApi.fetchTable('Feuilles'),
    docApi.fetchTable('Disponibilites')
  ]);
  
  // Convertir en lignes
  const assignments = columnarToRows(assignmentsData);
  const tasks = columnarToRows(tasksData);
  const team = columnarToRows(teamData);
  const entries = columnarToRows(entriesData);
  const sheets = columnarToRows(sheetsData);
  const availabilities = columnarToRows(availabilitiesData);
  
  // Trouver l'affectation
  const assignment = assignments.find(a => a.id === assignmentId);
  
  if (!assignment) {
    return {
      error: {
        code: 'ASSIGNMENT_NOT_FOUND',
        assignmentId
      }
    };
  }
  
  // Mapper les données de base (nécessaire même pour les affectations inactives)
  const task = tasks.find(t => t.id === assignment.tache);
  const member = team.find(m => m.id === assignment.membre);
  
  // Vérifier si l'affectation est inactive
  if (assignment.actif === false) {
    // Pour une affectation inactive, charger quand même les entrées existantes
    // pour permettre un nettoyage contrôlé
    const existingEntriesForInactive = entries
      .filter(e => e.affectation === assignmentId)
      .map(e => {
        const sheet = e.feuille ? sheets.find(s => s.id === e.feuille) : null;
        const sheetStatus = sheet ? normalizeSheetStatus(sheet.statut) : null;
        
        return {
          id: e.id,
          assignmentId: e.affectation,
          taskId: e.tache,
          memberId: e.membre,
          date: gristDateToIso(e.date),
          plannedHours: Number(e.heuresPrevues) || 0,
          actualHours: e.heures === null || e.heures === undefined || e.heures === '' ? null : Number(e.heures),
          sheetStatus,
          description: e.description || null,
          imputation: e.imputation || null,
          feuille: e.feuille || null,
          revisionPlan: Number(e.revisionPlan || 0)
        };
      });
    
    // Retourner le contexte pour permettre le nettoyage
    return {
      assignment: {
        id: assignment.id,
        taskId: task ? task.id : assignment.tache,
        memberId: member ? member.id : assignment.membre,
        allocatedHours: assignment.heuresAllouees || 0,
        startDate: gristDateToIso(assignment.dateDebut),
        endDate: gristDateToIso(assignment.dateFin),
        actif: false
      },
      existingEntries: existingEntriesForInactive,
      diagnostics: [{
        code: 'ASSIGNMENT_INACTIVE_CLEANUP',
        message: 'Une affectation inactive nécessite un nettoyage contrôlé'
      }],
      isInactive: true
    };
  }
  
  if (!task || !member) {
    return {
      error: {
        code: 'RELATED_DATA_NOT_FOUND',
        taskId: assignment.tache,
        memberId: assignment.membre
      }
    };
  }
  
  // Assurer les capacités quotidiennes dans Grist avant de planifier
  const startDate = gristDateToIso(assignment.dateDebut);
  const endDate = gristDateToIso(assignment.dateFin);
  
  let capacityEnsureResult = { success: true, diagnostics: [] };
  let memberDailyCapacitiesInRange = [];
  let capacityByDate = new Map();
  let capacityActions = [];
  
  if (ensureCapacities) {
    // Mode écriture : assurer les capacités dans Grist
    capacityEnsureResult = await ensureMemberDailyCapacities(grist, member.id, startDate, endDate, {
      weeklyCapacity: member.capaciteHebdo,
      availabilities: availabilities.filter(a => a.membre === assignment.membre),
      defaultWeeklyCapacity: DEFAULT_WEEKLY_CAPACITY,
      source: 'calcul',
      dryRun: false,
      todayIso,
      forceHistoricalRebuild: forceHistoricalRebuild === true,
      forceSourceOverride: forceSourceOverride === true
    });
    
    // Vérifier les erreurs ou conflits bloquants
    if (!capacityEnsureResult.success) {
      return {
        error: {
          code: capacityEnsureResult.error.code,
          errors: capacityEnsureResult.error.errors || capacityEnsureResult.error.conflicts,
          message: capacityEnsureResult.error.message || 'Erreur lors de l\'assurance des capacités'
        }
      };
    }
    
    // Recharger les capacités quotidiennes depuis Grist (source de vérité unique)
    const memberDailyCapacitiesData = await docApi.fetchTable('MemberDailyCapacities');
    const memberDailyCapacities = columnarToRows(memberDailyCapacitiesData)
      .filter(cap => cap.membre === assignment.membre);
    
    // Filtrer pour ne garder que celles dans la période de l'affectation
    memberDailyCapacitiesInRange = memberDailyCapacities.filter(cap => {
      const capDate = typeof cap.date === 'number' 
        ? formatDateUTC(new Date(cap.date * 1000))
        : cap.date;
      return capDate >= startDate && capDate <= endDate;
    });
  } else {
    // Mode lecture : utiliser le helper commun pour construire l'état effectif des capacités
    // en respectant les capacités existantes (manuel, Lucca) et les options de protection
    const effectiveCapacityResult = await buildEffectiveMemberDailyCapacityState(grist, member.id, startDate, endDate, {
      weeklyCapacity: member.capaciteHebdo,
      availabilities: availabilities.filter(a => a.membre === assignment.membre),
      defaultWeeklyCapacity: DEFAULT_WEEKLY_CAPACITY,
      todayIso,
      forceHistoricalRebuild: forceHistoricalRebuild === true,
      forceSourceOverride: forceSourceOverride === true
    });
    
    if (!effectiveCapacityResult.success) {
      return {
        error: {
          code: effectiveCapacityResult.error.code,
          errors: effectiveCapacityResult.error.errors || effectiveCapacityResult.error.conflicts,
          message: 'Erreur lors de la construction des capacités effectives'
        }
      };
    }
    
    // Utiliser les capacités effectives simulées avec leurs IDs
    // effectiveCapacityResult.capacityByDate contient les IDs des capacités existantes
    memberDailyCapacitiesInRange = effectiveCapacityResult.capacities.map(cap => {
      const existingCap = effectiveCapacityResult.capacityByDate.get(cap.date);
      return {
        id: existingCap ? existingCap.id : null,
        membre: member.id,
        date: cap.date,
        capaciteTheorique: cap.baseCapacityHours,
        disponibiliteRatio: cap.baseCapacityHours > 0 ? cap.availableCapacityHours / cap.baseCapacityHours : 1,
        capaciteDisponible: cap.availableCapacityHours,
        absenceHeures: (cap.baseCapacityHours || 0) - cap.availableCapacityHours,
        source: 'calcul',
        revision: 1
      };
    });
    
    // Mettre à jour capacityByDate avec les capacités effectives et leurs IDs
    for (const [dateStr, cap] of effectiveCapacityResult.capacityByDate) {
      if (dateStr >= startDate && dateStr <= endDate) {
        capacityByDate.set(dateStr, {
          id: cap.id,
          capaciteTheorique: cap.capaciteTheorique || 0,
          capaciteDisponible: cap.capaciteDisponible || 0,
        disponibiliteRatio: cap.disponibiliteRatio ?? 1
        });
      }
    }
    
    capacityEnsureResult.diagnostics = effectiveCapacityResult.diagnostics;
    
    // Conserver les actions de capacité simulées pour le dryRun
    capacityActions = effectiveCapacityResult.capacityActions || [];
  }
  
  // Construire un map des capacités par date
  for (const cap of memberDailyCapacitiesInRange) {
    const dateStr = typeof cap.date === 'number' 
      ? formatDateUTC(new Date(cap.date * 1000))
      : cap.date;
    capacityByDate.set(dateStr, {
      id: cap.id,
      capaciteTheorique: cap.capaciteTheorique || 0,
      capaciteDisponible: cap.capaciteDisponible || 0,
      disponibiliteRatio: cap.disponibiliteRatio ?? 1
    });
  }
  
  // Construire les capacités pour le moteur de planification à partir des données
  const capacities = buildCapacitiesFromGrist(memberDailyCapacitiesInRange);
  
  // Mapper les entrées existantes et détecter les entrées orphelines
  const diagnostics = [...(capacityEnsureResult.diagnostics || [])];
  const existingEntries = entries
    .filter(e => {
      // Inclure UNIQUEMENT les entrées de cette affectation
      if (e.affectation === assignmentId) {
        return true;
      }
      // Signaler les entrées orphelines (sans affectation) comme diagnostic non bloquant
      if (!e.affectation && e.tache === assignment.tache && e.membre === assignment.membre) {
        diagnostics.push({
          code: 'UNASSIGNED_LEGACY_TIME_ENTRY',
          entryId: e.id,
          taskId: e.tache,
          memberId: e.membre,
          date: gristDateToIso(e.date),
          message: `Entrée ${e.id} sans affectation détectée pour la tâche ${e.tache} et le membre ${e.membre}. Un backfill explicite sera nécessaire.`
        });
        return false; // Ne pas inclure dans le calcul
      }
      return false;
    })
    .map(e => {
      // Trouver la feuille associée
      const sheet = e.feuille ? sheets.find(s => s.id === e.feuille) : null;
      const sheetStatus = sheet ? normalizeSheetStatus(sheet.statut) : null;
      
      // Conserver les valeurs réellement stockées (snapshots persistés)
      // La capacité effective est disponible séparément dans capacityByDate
      const dateStr = gristDateToIso(e.date);
      
      return {
        id: e.id,
        assignmentId: e.affectation,
        taskId: e.tache,
        memberId: e.membre,
        date: dateStr,
        plannedHours: Number(e.heuresPrevues) || 0,
        actualHours: e.heures === null || e.heures === undefined || e.heures === '' ? null : Number(e.heures),
        sheetStatus,
        description: e.description || null,
        imputation: e.imputation || null,
        feuille: e.feuille || null,
        capaciteJour: e.capaciteJour || null,
        capacityRecordId: e.capaciteJour || null,
        baseCapacityHours: Number(e.capaciteTheorique) || 0,
        availableCapacityHours: Number(e.capaciteDisponible) || 0,
        revisionPlan: Number(e.revisionPlan || 0)
      };
    });
  
  return {
    assignment: {
      id: assignment.id,
      taskId: task.id,
      memberId: member.id,
      allocatedHours: assignment.heuresAllouees || 0,
      startDate: gristDateToIso(assignment.dateDebut),
      endDate: gristDateToIso(assignment.dateFin)
    },
    capacities,
    existingEntries,
    capacityByDate,
    diagnostics,
    capacityActions,
    memberWeeklyCapacity: member.capaciteHebdo,
    memberAvailabilities:
      availabilities.filter(a => a.membre === assignment.membre)
  };
}

// Helper: convertir tableau colonnaire en lignes
function columnarToRows(data) {
  if (!data || Array.isArray(data)) return data || [];
  
  const cols = Object.keys(data);
  if (!cols.length) return [];
  
  const n = (data[cols[0]] && data[cols[0]].length) || 0;
  const rows = [];
  
  for (let i = 0; i < n; i++) {
    const rec = {};
    for (const col of cols) {
      rec[col] = data[col][i];
    }
    rows.push(rec);
  }
  
  return rows;
}

// ============================================================================
// SERVICE DE PLANIFICATION GRIST
// ============================================================================

/**
 * Planifie une affectation (lecture seule, dry-run)
 * @param {Object} grist - API Grist
 * @param {number} assignmentId - ID de l'affectation
 * @param {Object} options - Options
 * @returns {Promise<Object>} Résultat avec plan, diff, diagnostics
 */
async function planAssignment(grist, assignmentId, options = {}) {
  const {
    precisionHours = 0.01,
    capacityPolicy = 'cap'
  } = options;
  
  // Utiliser le helper de prévalidation
  const preview = await prepareAssignmentReconciliation(grist, assignmentId, {
    ...options,
    precisionHours,
    capacityPolicy
  });
  
  if (!preview.success) {
    return {
      success: false,
      error: preview.error,
      assignmentId,
      desiredPlan: [],
      summary: null,
      diagnostics: preview.diagnostics || [],
      diff: null
    };
  }
  
  return {
    success: true,
    assignmentId,
    desiredPlan: preview.desiredPlan,
    summary: preview.summary,
    diagnostics: preview.diagnostics,
    diff: preview.diff,
    context: preview.context
  };
}

/**
 * Helper de prévalidation en lecture seule
 * Construit un état simulé complet sans aucune écriture
 * Utilisé par planAssignment, reconcileAssignmentPlan dryRun, et la prévalidation du mode réel
 */
async function prepareAssignmentReconciliation(grist, assignmentId, options = {}) {
  const {
    precisionHours = 0.01,
    capacityPolicy = 'cap'
  } = options;
  
  const effectiveReplanFromDate = resolveReplanFromDate(options);
  
  // Charger le contexte en mode lecture seule (sans écrire les capacités)
  const context = await loadAssignmentContext(grist, assignmentId, {
    ...options,
    ensureCapacities: false
  });
  
  if (context.error) {
    return {
      success: false,
      error: context.error,
      context: null,
      assignment: null,
      desiredPlan: [],
      summary: null,
      diagnostics: [],
      diff: null,
      capacityActions: [],
      timeEntryActions: []
    };
  }
  
  const { assignment, capacities, existingEntries, diagnostics, capacityByDate, capacityActions } = context;
  
  // Appeler le moteur de planification
  const planResult = buildAssignmentPlan({
    assignment,
    capacities,
    existingEntries,
    replanFromDate: effectiveReplanFromDate,
    precisionHours,
    capacityPolicy
  });
  
  // Fusionner les diagnostics
  const allDiagnostics = [...(diagnostics || []), ...planResult.diagnostics];
  
  // Vérifier les diagnostics bloquants
  const blockingDiagnostics = allDiagnostics.filter(isBlockingDiagnostic);
  
  if (blockingDiagnostics.length > 0) {
    return {
      success: false,
      error: {
        code: 'BLOCKING_DIAGNOSTICS',
        diagnostics: blockingDiagnostics
      },
      context,
      assignment,
      desiredPlan: [],
      summary: null,
      diagnostics: allDiagnostics,
      diff: null,
      capacityActions: [],
      timeEntryActions: []
    };
  }
  
  // Enrichir le plan désiré avec la référence de capacité
  const desiredPlanWithCapacityRefs = planResult.desiredPlan.map(item => {
    const dailyCapacity = capacityByDate.get(item.date);
    return {
      ...item,
      capacityRecordId: (dailyCapacity && dailyCapacity.id) ? dailyCapacity.id : null
    };
  });
  
  // Réconcilier
  const diff = reconcileDailyEntries(existingEntries, desiredPlanWithCapacityRefs, {
    precisionHours
  });
  
  // Vérifier les conflits
  if (diff.conflicts && diff.conflicts.length > 0) {
    return {
      success: false,
      error: {
        code: 'CONFLICTS_DETECTED',
        conflicts: diff.conflicts
      },
      context,
      assignment,
      desiredPlan: [],
      summary: null,
      diagnostics: allDiagnostics,
      diff,
      capacityActions: [],
      timeEntryActions: []
    };
  }
  
  // Construire les actions simulées
  const existingEntriesMap = new Map();
  for (const entry of existingEntries) {
    existingEntriesMap.set(entry.id, entry);
  }
  
  const timeEntryActions = diffToGristActions(diff, assignment, capacities, existingEntriesMap, capacityByDate);
  
  // Utiliser les actions de capacité simulées du contexte (pour le dryRun)
  const effectiveCapacityActions = capacityActions || [];
  
  return {
    success: true,
    context,
    assignment,
    desiredPlan: desiredPlanWithCapacityRefs,
    summary: planResult.summary,
    diagnostics: allDiagnostics,
    diff,
    capacityActions: effectiveCapacityActions,
    timeEntryActions,
    effectiveReplanFromDate
  };
}

/**
 * Vérifie si un diagnostic est bloquant
 * @param {Object} diagnostic - Diagnostic à vérifier
 * @returns {boolean}
 */
function isBlockingDiagnostic(diagnostic) {
  const code = diagnostic.code || '';
  
  // Vérifier les préfixes bloquants
  for (const prefix of BLOCKING_DIAGNOSTIC_PREFIXES) {
    if (code.startsWith(prefix)) {
      return true;
    }
  }
  
  // Vérifier les codes bloquants explicites
  if (BLOCKING_DIAGNOSTIC_CODES.includes(code)) {
    return true;
  }
  
  return false;
}

/**
 * Réconcilie le plan d'une affectation avec Grist
 * @param {Object} grist - API Grist
 * @param {number} assignmentId - ID de l'affectation
 * @param {Object} options - Options
 * @returns {Promise<Object>} Résultat détaillé
 */
async function reconcileAssignmentPlan(grist, assignmentId, options = {}) {
  const {
    dryRun = false,
    precisionHours = 0.01,
    capacityPolicy = 'cap'
  } = options;
  
  const docApi = getDocApi(grist);
  
  // Phase 1 : Prévalidation complète sans écriture
  const preview = await prepareAssignmentReconciliation(grist, assignmentId, {
    ...options,
    precisionHours,
    capacityPolicy
  });
  
  if (!preview.success) {
    return {
      success: false,
      error: preview.error,
      dryRun,
      actionsExecuted: 0,
      actions: [],
      capacityActions: [],
      timeEntryActions: [],
      desiredPlan: [],
      summary: null,
      diagnostics: preview.diagnostics || [],
      actionsArePreviewOnly: dryRun,
      canApplyActionsDirectly: false,
      commitMethod: 'reconcileAssignmentPlan'
    };
  }
  
  const { context, assignment, desiredPlan, summary, diagnostics, timeEntryActions, capacityActions, effectiveReplanFromDate } = preview;
  
  // Si l'affectation est inactive, effectuer un nettoyage contrôlé
  if (context.isInactive) {
    const allDiagnostics = [...(diagnostics || [])];
    const existingEntries = context.existingEntries;
    
    // Générer les actions de nettoyage pour les entrées futures
    const cleanupActions = [];
    const existingEntriesMap = new Map();
    
    for (const entry of existingEntries) {
      existingEntriesMap.set(entry.id, entry);
      
      const isBeforeReplan = entry.date < effectiveReplanFromDate;
      const isSubmitted = entry.sheetStatus === 'submitted';
      const isValidated = entry.sheetStatus === 'validated';
      const isLocked = isSubmitted || isValidated;
      
      // Conserver toutes les lignes antérieures à replanFromDate
      if (isBeforeReplan) {
        continue;
      }
      
      // Conserver toutes les lignes soumises ou validées
      if (isLocked) {
        continue;
      }
      
      // Pour les lignes futures mutables
      const hasPlannedHours = entry.plannedHours > 0;
      const hasActualHours = entry.actualHours !== null && entry.actualHours !== undefined && entry.actualHours !== '' && Number.isFinite(Number(entry.actualHours));
      const hasDescription = !!(entry.description && entry.description.trim());
      const hasImputation = !!(entry.imputation && entry.imputation.trim());
      const hasFeuille = !!(entry.feuille && entry.feuille !== null && entry.feuille !== undefined);
      
      const isEmpty = (
        !hasPlannedHours &&
        !hasActualHours &&
        !hasDescription &&
        !hasImputation &&
        !hasFeuille
      );
      
      if (isEmpty) {
        // Supprimer la ligne vide
        cleanupActions.push([
          'RemoveRecord',
          'TimeEntries',
          entry.id
        ]);
      } else if (hasPlannedHours) {
        // Mettre heuresPrevues à zéro tout en conservant le reste
        const currentRevision = Number(entry.revisionPlan || 0);
        cleanupActions.push([
          'UpdateRecord',
          'TimeEntries',
          entry.id,
          {
            heuresPrevues: 0,
            revisionPlan: currentRevision + 1
          }
        ]);
      }
    }
    
    if (dryRun || cleanupActions.length === 0) {
      return {
        success: true,
        dryRun,
        actionsExecuted: 0,
        actions: cleanupActions,
        capacityActions: [],
        timeEntryActions: cleanupActions,
        diagnostics: allDiagnostics,
        isInactive: true,
        desiredPlan,
        summary,
        actionsArePreviewOnly: dryRun,
        canApplyActionsDirectly: false,
        commitMethod: 'reconcileAssignmentPlan'
      };
    }
    
    // Appliquer les actions de nettoyage
    try {
      await docApi.applyUserActions(cleanupActions);
      
      return {
        success: true,
        dryRun,
        actionsExecuted: cleanupActions.length,
        actions: cleanupActions,
        capacityActions: [],
        timeEntryActions: cleanupActions,
        diagnostics: allDiagnostics,
        isInactive: true,
        desiredPlan,
        summary,
        actionsArePreviewOnly: false,
        canApplyActionsDirectly: false,
        commitMethod: 'reconcileAssignmentPlan'
      };
    } catch (e) {
      return {
        success: false,
        error: {
          code: 'GRIST_ACTION_FAILED',
          message: e.message || String(e)
        },
        actionsExecuted: 0,
        actions: cleanupActions,
        capacityActions: [],
        timeEntryActions: cleanupActions,
        diagnostics: allDiagnostics,
        isInactive: true,
        desiredPlan,
        summary,
        actionsArePreviewOnly: false,
        canApplyActionsDirectly: false,
        commitMethod: 'reconcileAssignmentPlan'
      };
    }
  }
  
  // Mode dryRun : retourner la prévisualisation
  if (dryRun) {
    return {
      success: true,
      dryRun: true,
      desiredPlan,
      summary,
      diagnostics,
      diff: preview.diff,
      capacityActions,
      timeEntryActions,
      actions: timeEntryActions,
      actionsExecuted: 0,
      actionsArePreviewOnly: true,
      canApplyActionsDirectly: false,
      commitMethod: 'reconcileAssignmentPlan'
    };
  }
  
  // Phase 2 : Exécution réelle
  // Assurer réellement les capacités une seule fois avec les vraies données
  const capacityEnsureResult = await ensureMemberDailyCapacities(grist, assignment.memberId, assignment.startDate, assignment.endDate, {
    weeklyCapacity: context.memberWeeklyCapacity,
    availabilities: context.memberAvailabilities,
    defaultWeeklyCapacity: DEFAULT_WEEKLY_CAPACITY,
    source: 'calcul',
    dryRun: false,
    todayIso: options.todayIso,
    forceHistoricalRebuild: options.forceHistoricalRebuild === true,
    forceSourceOverride: options.forceSourceOverride === true
  });
  
  if (!capacityEnsureResult.success) {
    return {
      success: false,
      error: capacityEnsureResult.error,
      dryRun: false,
      actionsExecuted: 0,
      actions: [],
      capacityActions: [],
      timeEntryActions: [],
      desiredPlan: [],
      summary: null,
      diagnostics: diagnostics,
      actionsArePreviewOnly: false,
      canApplyActionsDirectly: false,
      commitMethod: 'reconcileAssignmentPlan'
    };
  }
  
  // Recharger le contexte réel avec les vrais IDs de capacités (sans réécrire les capacités)
  const realContext = await loadAssignmentContext(grist, assignmentId, {
    ...options,
    ensureCapacities: false
  });
  
  if (realContext.error) {
    return {
      success: false,
      error: realContext.error,
      dryRun: false,
      actionsExecuted: 0,
      actions: [],
      capacityActions: [],
      timeEntryActions: [],
      desiredPlan: [],
      summary: null,
      diagnostics: diagnostics,
      actionsArePreviewOnly: false,
      canApplyActionsDirectly: false,
      commitMethod: 'reconcileAssignmentPlan'
    };
  }
  
  // Recalculer le plan avec l'état réel
  const realPlanResult = buildAssignmentPlan({
    assignment: realContext.assignment,
    capacities: realContext.capacities,
    existingEntries: realContext.existingEntries,
    replanFromDate: effectiveReplanFromDate,
    precisionHours,
    capacityPolicy
  });
  
  // Vérifier à nouveau les diagnostics
  const realAllDiagnostics = [...(realContext.diagnostics || []), ...realPlanResult.diagnostics];
  const realBlockingDiagnostics = realAllDiagnostics.filter(isBlockingDiagnostic);
  
  if (realBlockingDiagnostics.length > 0) {
    return {
      success: false,
      error: {
        code: 'BLOCKING_DIAGNOSTICS',
        diagnostics: realBlockingDiagnostics
      },
      dryRun: false,
      actionsExecuted: 0,
      actions: [],
      capacityActions: [],
      timeEntryActions: [],
      desiredPlan: [],
      summary: null,
      diagnostics: realAllDiagnostics,
      actionsArePreviewOnly: false,
      canApplyActionsDirectly: false,
      commitMethod: 'reconcileAssignmentPlan'
    };
  }
  
  // Enrichir le plan réel avec les références de capacité
  const realDesiredPlan = realPlanResult.desiredPlan.map(item => {
    const dailyCapacity = realContext.capacityByDate.get(item.date);
    return {
      ...item,
      capacityRecordId: (dailyCapacity && dailyCapacity.id) ? dailyCapacity.id : null
    };
  });
  
  // Réconcilier avec l'état réel
  const realDiff = reconcileDailyEntries(realContext.existingEntries, realDesiredPlan, {
    precisionHours
  });
  
  // Vérifier les conflits
  if (realDiff.conflicts && realDiff.conflicts.length > 0) {
    return {
      success: false,
      error: {
        code: 'CONFLICTS_DETECTED',
        conflicts: realDiff.conflicts
      },
      dryRun: false,
      actionsExecuted: 0,
      actions: [],
      capacityActions: [],
      timeEntryActions: [],
      desiredPlan: [],
      summary: null,
      diagnostics: realAllDiagnostics,
      actionsArePreviewOnly: false,
      canApplyActionsDirectly: false,
      commitMethod: 'reconcileAssignmentPlan'
    };
  }
  
  // Construire les actions réelles
  const realExistingEntriesMap = new Map();
  for (const entry of realContext.existingEntries) {
    realExistingEntriesMap.set(entry.id, entry);
  }
  
  const realTimeEntryActions = diffToGristActions(realDiff, realContext.assignment, realContext.capacities, realExistingEntriesMap, realContext.capacityByDate);
  
  if (realTimeEntryActions.length === 0) {
    return {
      success: true,
      dryRun: false,
      desiredPlan: realDesiredPlan,
      summary: realPlanResult.summary,
      diagnostics: realAllDiagnostics,
      diff: realDiff,
      capacityActions: capacityEnsureResult.actions || [],
      timeEntryActions: realTimeEntryActions,
      actions: realTimeEntryActions,
      actionsExecuted: capacityEnsureResult.actionsExecuted || 0,
      actionsArePreviewOnly: false,
      canApplyActionsDirectly: false,
      commitMethod: 'reconcileAssignmentPlan'
    };
  }
  
  // Appliquer les actions TimeEntries
  try {
    await docApi.applyUserActions(realTimeEntryActions);
    
    return {
      success: true,
      dryRun: false,
      desiredPlan: realDesiredPlan,
      summary: realPlanResult.summary,
      diagnostics: realAllDiagnostics,
      diff: realDiff,
      capacityActions: capacityEnsureResult.actions || [],
      timeEntryActions: realTimeEntryActions,
      actions: realTimeEntryActions,
      actionsExecuted: (capacityEnsureResult.actionsExecuted || 0) + realTimeEntryActions.length,
      actionsArePreviewOnly: false,
      canApplyActionsDirectly: false,
      commitMethod: 'reconcileAssignmentPlan'
    };
  } catch (e) {
    return {
      success: false,
      error: {
        code: 'GRIST_ACTION_FAILED',
        message: e.message || String(e)
      },
      dryRun: false,
      actionsExecuted: 0,
      actions: [],
      capacityActions: capacityEnsureResult.actions || [],
      timeEntryActions: realTimeEntryActions,
      desiredPlan: realDesiredPlan,
      summary: realPlanResult.summary,
      diagnostics: realAllDiagnostics,
      actionsArePreviewOnly: false,
      canApplyActionsDirectly: false,
      commitMethod: 'reconcileAssignmentPlan'
    };
  }
}

/**
 * Transforme un diff en actions Grist
 * @param {Object} diff - Résultat de reconcileDailyEntries
 * @param {Object} assignment - Affectation de référence
 * @param {Array} capacities - Capacités par date
 * @param {Map} existingEntriesMap - Map id -> entrée existante pour revisionPlan
 * @param {Map} capacityByDate - Map date -> capacité effective avec id
 * @returns {Array} Actions Grist
 */
function diffToGristActions(diff, assignment, capacities = [], existingEntriesMap = new Map(), capacityByDate = new Map()) {
  const actions = [];
  const capacityMap = new Map();
  
  for (const cap of capacities || []) {
    capacityMap.set(cap.date, cap);
  }
  
  // Créations
  for (const create of diff.creates || []) {
    const date = create.date;
    const cap = capacityMap.get(date) || {};
    
    actions.push([
      'AddRecord',
      'TimeEntries',
      null,
      {
        affectation: assignment.id,
        tache: assignment.taskId,
        membre: assignment.memberId,
        date: isoToGristDate(date),
        heuresPrevues: create.plannedHours,
        heures: null,
        capaciteTheorique: create.baseCapacityHours || cap.baseCapacityHours || 0,
        capaciteDisponible: create.availableCapacityHours || cap.availableCapacityHours || 0,
        capaciteJour: create.capacityRecordId || null,
        revisionPlan: 1,
        description: null,
        imputation: null
      }
    ]);
  }
  
  // Mises à jour
  for (const update of diff.updates || []) {
    const fields = {};
    
    // Mapper uniquement les champs de planification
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
    
    // Incrémenter revisionPlan si un champ de planification change
    if (Object.keys(fields).length > 0) {
      const existingEntry = existingEntriesMap.get(update.id);
      const currentRevision = existingEntry ? Number(existingEntry.revisionPlan || 0) : 0;
      fields.revisionPlan = currentRevision + 1;
      
      actions.push([
        'UpdateRecord',
        'TimeEntries',
        update.id,
        fields
      ]);
    }
  }
  
  // Suppressions
  for (const del of diff.deletes || []) {
    actions.push([
      'RemoveRecord',
      'TimeEntries',
      del.id
    ]);
  }
  
  return actions;
}

/**
 * Réconcilie le plan de toutes les affectations d'une tâche
 * @param {Object} grist - API Grist
 * @param {number} taskId - ID de la tâche
 * @param {Object} options - Options
 * @returns {Promise<Object>} Résultats par affectation
 */
async function reconcileTaskPlan(grist, taskId, options = {}) {
  const docApi = getDocApi(grist);
  
  const {
    dryRun = false,
    activeOnly = true
  } = options;
  
  // Charger les affectations de la tâche
  const assignmentsData = await docApi.fetchTable('TaskAssignments');
  const assignments = columnarToRows(assignmentsData);
  
  const taskAssignments = assignments.filter(a => {
    if (a.tache !== taskId) return false;
    if (activeOnly && a.actif === false) return false;
    return true;
  });
  
  // Détecter les doublons d'affectations actives (même tâche + même membre)
  const activeByTaskMember = new Map();
  const duplicates = [];
  const blockedAssignments = new Set();
  
  for (const assignment of taskAssignments) {
    const key = `${assignment.tache}:${assignment.membre}`;
    
    if (activeByTaskMember.has(key)) {
      // Doublon détecté
      const first = activeByTaskMember.get(key);
      duplicates.push({
        key,
        task: assignment.tache,
        member: assignment.membre,
        assignments: [first.id, assignment.id]
      });
      blockedAssignments.add(first.id);
      blockedAssignments.add(assignment.id);
    } else {
      activeByTaskMember.set(key, assignment);
    }
  }
  
  // Réconcilier chaque affectation non bloquée
  const results = [];
  
  for (const assignment of taskAssignments) {
    // Si cette affectation est un doublon actif, la bloquer
    if (blockedAssignments.has(assignment.id)) {
      results.push({
        assignmentId: assignment.id,
        memberId: assignment.membre,
        success: false,
        error: {
          code: 'DUPLICATE_ACTIVE_ASSIGNMENT',
          key: `${assignment.tache}:${assignment.membre}`,
          message: `Doublon d'affectation active détecté pour la tâche ${assignment.tache} et le membre ${assignment.membre}`
        },
        actionsExecuted: 0,
        actions: []
      });
      continue;
    }
    
    const result = await reconcileAssignmentPlan(grist, assignment.id, {
      ...options,
      dryRun
    });
    
    results.push({
      assignmentId: assignment.id,
      memberId: assignment.membre,
      ...result
    });
  }
  
  return {
    taskId,
    assignmentCount: results.length,
    duplicates: duplicates.length > 0 ? duplicates : undefined,
    results
  };
}

// ============================================================================
// EXPORT PUBLIC
// ============================================================================

return {
  // Conversion des dates
  gristDateToIso,
  isoToGristDate,
  
  // Normalisation des statuts
  normalizeSheetStatus,
  
  // Construction des capacités
  buildCapacitiesFromGrist,
  
  // Chargement du contexte
  loadAssignmentContext,
  
  // Services de planification
  planAssignment,
  reconcileAssignmentPlan,
  reconcileTaskPlan,
  
  // Utilitaires
  isBlockingDiagnostic,
  diffToGristActions,
  resolveReplanFromDate,
  detectActiveAssignmentDuplicates,
  
  // Constantes exportées pour les tests
  STATUS_MAPPING,
  DEFAULT_WEEKLY_CAPACITY,
  BLOCKING_DIAGNOSTIC_PREFIXES,
  BLOCKING_DIAGNOSTIC_CODES
};

  }));

  // Module: planning/member/member-planning-orchestrator
  moduleRegistry.set('planning/member/member-planning-orchestrator', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /**
 * Member Planning Orchestrator - Orchestration de la planification par membre
 * 
 * Gère le partage de capacité entre toutes les affectations d'un même membre.
 * Contrairement au planning-engine.js qui traite une affectation isolément,
 * cet orchestrateur maintient un registre de capacité quotidien partagé.
 */
// Import des dépendances
var PlanningEngine = __require('planning/planning-engine');
var PlanningReconciliation = __require('planning/reconciliation/planning-reconciliation');
var CapacityService = __require('capacity/member-daily-capacity-service');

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
    return {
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

  }));

  // Module: planning/member/availability-replan-queue
  moduleRegistry.set('planning/member/availability-replan-queue', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /* ============================================================================
 * availability-replan-queue.js — Invalidation des sources de capacité
 * ----------------------------------------------------------------------------
 * Transforme les changements Disponibilites / IndisponibilitesPrevisionnelles
 * / JoursFeries en une file de replanification dédupliquée par membre.
 * ========================================================================== */
var root = typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this);
  function toIso(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    var date = typeof value === 'number' ? new Date(value * 1000) : new Date(value);
    if (isNaN(date.getTime())) return null;
    return date.toISOString().slice(0, 10);
  }

  function sourceRow(table, row) {
    row = row || {};
    var isHoliday = table === 'JoursFeries';
    var dailyDate = toIso(row.date);
    return {
      id: row.id,
      table: table,
      memberId: isHoliday ? null : Number(row.membre) || null,
      startDate: dailyDate || toIso(row.dateDebut),
      endDate: dailyDate || toIso(row.dateFin),
      active: row.actif !== false && row.actif !== 0 && row.actif !== '0' && row.actif !== 'false',
      availability: row.dispo == null || row.dispo === '' ? null : Number(row.dispo)
    };
  }

  function rowSignature(row) {
    return [row.memberId || '', row.startDate || '', row.endDate || '', row.active, row.availability == null ? '' : row.availability].join('|');
  }

  function buildAvailabilitySourceSnapshot(sources) {
    sources = sources || {};
    var tables = {
      Disponibilites: sources.Disponibilites || sources.disponibilites || [],
      IndisponibilitesPrevisionnelles: sources.IndisponibilitesPrevisionnelles || sources.indisponibilitesPrevisionnelles || [],
      JoursFeries: sources.JoursFeries || sources.joursFeries || []
    };
    var snapshot = {};
    Object.keys(tables).forEach(function(table) {
      snapshot[table] = new Map();
      (tables[table] || []).forEach(function(raw) {
        var row = sourceRow(table, raw);
        if (row.id !== null && row.id !== undefined) snapshot[table].set(String(row.id), row);
      });
    });
    return snapshot;
  }

  function deriveAvailabilitySourceImpacts(previous, next) {
    if (!previous || !next) return [];
    var impacts = [];
    ['Disponibilites', 'IndisponibilitesPrevisionnelles', 'JoursFeries'].forEach(function(table) {
      var before = previous[table] || new Map();
      var after = next[table] || new Map();
      var keys = new Set();
      before.forEach(function(_, id) { keys.add(id); });
      after.forEach(function(_, id) { keys.add(id); });
      keys.forEach(function(id) {
        var oldRow = before.get(id) || null;
        var newRow = after.get(id) || null;
        if (oldRow && newRow && rowSignature(oldRow) === rowSignature(newRow)) return;
        [oldRow, newRow].forEach(function(row) {
          if (!row || !row.startDate || !row.endDate) return;
          impacts.push({
            source: table,
            memberId: row.memberId,
            startDate: row.startDate,
            endDate: row.endDate
          });
        });
      });
    });
    return impacts;
  }

  function minDate(left, right) {
    if (!left) return right || null;
    if (!right) return left;
    return left < right ? left : right;
  }

  function maxDate(left, right) {
    if (!left) return right || null;
    if (!right) return left;
    return left > right ? left : right;
  }

  function createAvailabilityReplanQueue(grist, options) {
    options = options || {};
    var debounceMs = Number.isFinite(Number(options.debounceMs)) ? Number(options.debounceMs) : 350;
    var pending = new Map();
    var timer = null;
    var running = false;
    var scheduleTimeout = options.setTimeout || setTimeout;
    var cancelTimeout = options.clearTimeout || clearTimeout;
    var getTodayIso = options.getTodayIso || function() { return new Date().toISOString().slice(0, 10); };
    var canReplanMember = options.canReplanMember || function() { return true; };
    var getCollectiveMemberIds = options.getCollectiveMemberIds || function() { return []; };
    var onStatus = options.onStatus || function() {};
    var orchestratorFactory = options.orchestratorFactory || function() {
      return root.TaskFlowPlanning && root.TaskFlowPlanning.createMemberPlanningOrchestrator;
    };

    function enqueueMember(memberId, impact) {
      memberId = Number(memberId);
      if (!Number.isInteger(memberId) || memberId <= 0 || !canReplanMember(memberId)) return;
      var previous = pending.get(memberId) || { memberId: memberId, startDate: null, endDate: null, sources: new Set() };
      previous.startDate = minDate(previous.startDate, impact.startDate);
      previous.endDate = maxDate(previous.endDate, impact.endDate);
      if (impact.source) previous.sources.add(impact.source);
      pending.set(memberId, previous);
    }

    function scheduleFlush() {
      if (!pending.size || timer || running) return;
      timer = scheduleTimeout(function() {
        timer = null;
        flush().catch(function(error) { onStatus({ phase: 'error', error: error }); });
      }, debounceMs);
    }

    function enqueueImpacts(impacts) {
      (impacts || []).forEach(function(impact) {
        if (!impact || !impact.startDate || !impact.endDate) return;
        if (impact.memberId) {
          enqueueMember(impact.memberId, impact);
        } else {
          getCollectiveMemberIds().forEach(function(memberId) { enqueueMember(memberId, impact); });
        }
      });
      scheduleFlush();
      return pending.size;
    }

    async function flush() {
      if (timer) { cancelTimeout(timer); timer = null; }
      if (running || !pending.size) return { success: true, results: [], code: 'NO_PENDING_REPLAN' };
      var batch = Array.from(pending.values());
      pending.clear();
      var factory = orchestratorFactory();
      if (typeof factory !== 'function') return { success: false, results: [], code: 'ORCHESTRATOR_NOT_AVAILABLE' };
      running = true;
      var results = [];
      try {
        var orchestrator = factory(grist, { logEnabled: false });
        for (var i = 0; i < batch.length; i++) {
          var item = batch[i];
          onStatus({ phase: 'replan-start', memberId: item.memberId, sources: Array.from(item.sources) });
          try {
            var result = await orchestrator.replanMemberAfterAvailabilityChange(
              item.memberId, item.startDate, item.endDate,
              { dryRun: false, todayIso: getTodayIso() }
            );
            results.push({ memberId: item.memberId, sources: Array.from(item.sources), result: result });
            onStatus({ phase: 'replan-end', memberId: item.memberId, result: result });
          } catch (error) {
            results.push({ memberId: item.memberId, sources: Array.from(item.sources), result: { success: false, code: 'REPLAN_ERROR', message: error.message } });
            onStatus({ phase: 'replan-error', memberId: item.memberId, error: error });
          }
        }
      } finally {
        running = false;
        scheduleFlush();
      }
      return { success: results.every(function(item) { return item.result && item.result.success; }), results: results };
    }

    return {
      enqueueImpacts: enqueueImpacts,
      flush: flush,
      pendingCount: function() { return pending.size; },
      isRunning: function() { return running; }
    };
  }

  var api = {
    buildAvailabilitySourceSnapshot: buildAvailabilitySourceSnapshot,
    deriveAvailabilitySourceImpacts: deriveAvailabilitySourceImpacts,
    createAvailabilityReplanQueue: createAvailabilityReplanQueue
  };

if (typeof module !== 'undefined' && module.exports) return api;
if (typeof window !== 'undefined') window.TaskFlowAvailabilityReplan = api;

  }));

  // Module: planning/gantt/gantt-auto-planning-integration
  moduleRegistry.set('planning/gantt/gantt-auto-planning-integration', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /* ============================================================================
 * gantt-auto-planning-integration.js — Planification automatique après synchro
 * ----------------------------------------------------------------------------
 * Ce module déclenche la planification automatique après la synchronisation
 * des TaskAssignments depuis le Gantt.
 * 
 * API :
 *   createGanttAutoPlanningIntegration(grist, options)
 * 
 * Retourne un objet avec :
 *   - autoPlanMembersAfterTaskSync(options) : planifie les membres après synchro
 * ============================================================================ */

(function (global) {
/**
     * Crée l'intégration de planification automatique pour le Gantt
     */
    function createGanttAutoPlanningIntegration(grist, options) {
        options = options || {};
        var logEnabled = options.logEnabled || false;
        var planningApi = options.planningApi || null;
        var todayIso = options.todayIso || null;

        function log(message) {
            if (logEnabled && typeof console !== 'undefined') {
                console.log('[GanttAutoPlanning]', message);
            }
        }

        /**
         * Normalise une affectation (accepte les deux formats : Grist et domaine)
         * @param {Object} a - Affectation
         * @returns {Object} Affectation normalisée
         */
        function normalizeAssignment(a) {
            return {
                id: a.id || null,
                membre: Number(a.membre ?? a.memberId) || null,
                actif: (a.actif ?? a.active) !== false,
                dateDebut: a.dateDebut ?? a.startDate ?? null,
                dateFin: a.dateFin ?? a.endDate ?? null,
                heuresAllouees: a.heuresAllouees ?? a.allocatedHours ?? 0,
                modeRepartition: a.modeRepartition ?? a.distributionMode ?? 'uniforme'
            };
        }

        /**
         * Détermine la date de début de replanification
         * @param {Object} assignment - Affectation (format Grist ou domaine)
         * @param {string} operation - 'create' | 'update'
         * @returns {string} Date YYYY-MM-DD
         */
        function determineReplanFromDate(assignment, operation) {
            var todayStr = todayIso || formatDateUTC(new Date());
            
            // Normaliser la date de début (accepte les deux formats)
            var rawStartDate = assignment.dateDebut ?? assignment.startDate;
            var startDate = rawStartDate ? formatDateUTC(new Date(rawStartDate * 1000)) : null;
            
            // Création comme modification : la même affectation doit produire
            // le même lissage passé/futur. Les saisies explicites et les
            // feuilles verrouillées sont protégées plus bas par l'orchestrateur.
            return startDate || todayStr;
        }

        /**
         * Formate une date UTC en YYYY-MM-DD
         */
        function formatDateUTC(date) {
            var year = date.getUTCFullYear();
            var month = String(date.getUTCMonth() + 1).padStart(2, '0');
            var day = String(date.getUTCDate()).padStart(2, '0');
            return year + '-' + month + '-' + day;
        }

        /**
         * Planifie automatiquement les membres après une synchronisation TaskAssignments
         * @param {Object} params - Paramètres
         * @param {number} params.taskId - ID de la tâche
         * @param {Array} params.assignments - Affectations synchronisées
         * @param {string} params.operation - 'create' | 'update' | 'delete'
         * @param {Function} [params.onStatus] - Callback de statut optionnel
         * @returns {Promise<Object>} Résultat de la planification
         */
        async function autoPlanMembersAfterTaskSync(params) {
            var taskId = params.taskId;
            var assignments = params.assignments || [];
            var operation = params.operation || 'update';
            var onStatus = params.onStatus || null;

            log('autoPlanMembersAfterTaskSync pour tâche ' + taskId + ' (' + operation + ')');

            // 1. Normaliser et filtrer les affectations actives
            var normalizedAssignments = assignments.map(normalizeAssignment);
            var activeAssignments = normalizedAssignments.filter(function(a) {
                return a.actif !== false && a.membre != null && a.membre > 0;
            });

            if (activeAssignments.length === 0) {
                log('Aucune affectation active à planifier');
                return {
                    success: true,
                    taskId: taskId,
                    members: [],
                    committedMemberIds: [],
                    blockedMemberIds: [],
                    failedMemberIds: [],
                    code: 'NO_ACTIVE_ASSIGNMENTS'
                };
            }

            // 2. Dédupliquer les membres
            var memberIds = [];
            var memberAssignments = {};
            activeAssignments.forEach(function(a) {
                var memberId = Number(a.membre);
                if (memberIds.indexOf(memberId) < 0) {
                    memberIds.push(memberId);
                    memberAssignments[memberId] = [];
                }
                memberAssignments[memberId].push(a);
            });

            log('Membres concernés : ' + memberIds.join(', '));

            // 3. Vérifier si l'orchestrateur est disponible
            var orchestratorFactory = null;
            
            // Essayer planningApi en premier, puis global.TaskFlowPlanning, puis global
            if (planningApi && planningApi.createMemberPlanningOrchestrator) {
                orchestratorFactory = planningApi.createMemberPlanningOrchestrator;
            } else if (global.TaskFlowPlanning && global.TaskFlowPlanning.createMemberPlanningOrchestrator) {
                orchestratorFactory = global.TaskFlowPlanning.createMemberPlanningOrchestrator;
            } else if (global.createMemberPlanningOrchestrator) {
                orchestratorFactory = global.createMemberPlanningOrchestrator;
            }

            if (!orchestratorFactory) {
                log('Orchestrateur non disponible');
                return {
                    success: false,
                    taskId: taskId,
                    members: [],
                    committedMemberIds: [],
                    blockedMemberIds: [],
                    failedMemberIds: [],
                    code: 'ORCHESTRATOR_NOT_AVAILABLE'
                };
            }

            // 4. Créer l'orchestrateur
            var orchestrator = orchestratorFactory(grist, {
                logEnabled: logEnabled
            });

            // 5. Planifier chaque membre
            var results = [];
            var committedMemberIds = [];
            var blockedMemberIds = [];
            var failedMemberIds = [];

            for (var i = 0; i < memberIds.length; i++) {
                var memberId = memberIds[i];
                var memberAssigns = memberAssignments[memberId];

                log('Traitement membre ' + memberId + ' (' + memberAssigns.length + ' affectations)');

                try {
                    // Les anciennes projections pouvaient contenir un zéro
                    // technique assimilé à tort à du réalisé. Le normaliser
                    // avant le moindre preview évite de conserver une ligne
                    // protégée qui n'a jamais été saisie par l'agent.
                    if (typeof orchestrator.reconcileLegacyTechnicalZeroActuals === 'function') {
                        var technicalZeroCleanup = await orchestrator.reconcileLegacyTechnicalZeroActuals(memberId);
                        if (!technicalZeroCleanup || !technicalZeroCleanup.success) {
                            log('Normalisation des zéros techniques échouée pour membre ' + memberId);
                            results.push({
                                memberId: memberId,
                                status: 'failed',
                                code: technicalZeroCleanup && technicalZeroCleanup.code || 'TECHNICAL_ZERO_RECONCILIATION_ERROR',
                                diagnostics: []
                            });
                            failedMemberIds.push(memberId);
                            continue;
                        }
                    }

                    // Le Plan projette les affectations ponctuelles à la
                    // volée. Lorsqu'une affectation passe d'un mode uniforme
                    // à ponctuel, les anciennes prévisions matérialisées
                    // doivent disparaître avant tout nouveau calcul, sinon
                    // elles s'ajoutent à la projection ponctuelle.
                    var hasPunctualAssignment = memberAssigns.some(function(assignment) {
                        return assignment.modeRepartition === 'ponctuel';
                    });
                    var punctualCleanup = null;
                    if (hasPunctualAssignment && typeof orchestrator.reconcilePunctualForecastEntries === 'function') {
                        punctualCleanup = await orchestrator.reconcilePunctualForecastEntries(memberId, {
                            todayIso: todayIso || formatDateUTC(new Date())
                        });
                        if (!punctualCleanup || !punctualCleanup.success) {
                            log('Nettoyage ponctuel échoué pour membre ' + memberId);
                            results.push({
                                memberId: memberId,
                                status: 'failed',
                                code: punctualCleanup && punctualCleanup.code || 'PUNCTUAL_FORECAST_RECONCILIATION_ERROR',
                                diagnostics: []
                            });
                            failedMemberIds.push(memberId);
                            continue;
                        }
                    }

                    // Une synchronisation ne concernant que des affectations
                    // ponctuelles n'a aucun TimeEntry prévisionnel à créer :
                    // le nettoyage ciblé ci-dessus est toute l'opération.
                    var hasMaterializedAssignment = memberAssigns.some(function(assignment) {
                        return assignment.modeRepartition !== 'ponctuel';
                    });
                    if (!hasMaterializedAssignment) {
                        var cleanupCount = punctualCleanup && punctualCleanup.cleanedEntryIds
                            ? punctualCleanup.cleanedEntryIds.length
                            : 0;
                        results.push({
                            memberId: memberId,
                            status: cleanupCount ? 'committed' : 'already-conformant',
                            code: cleanupCount ? 'PUNCTUAL_FORECAST_CLEANED' : 'ALREADY_CONFORMANT',
                            actionCount: cleanupCount
                        });
                        if (cleanupCount) committedMemberIds.push(memberId);
                        continue;
                    }

                    // Déterminer la date de replanification
                    // Pour une modification, utiliser la date la plus proche parmi les affectations modifiées
                    var replanFromDate = null;
                    if (operation === 'update') {
                        // Pour chaque affectation du membre, prendre la plus ancienne date de début
                        for (var j = 0; j < memberAssigns.length; j++) {
                            var assignReplan = determineReplanFromDate(memberAssigns[j], operation);
                            if (!replanFromDate || assignReplan < replanFromDate) {
                                replanFromDate = assignReplan;
                            }
                        }
                    } else {
                        // Pour une création, utiliser la date de début de la première affectation
                        replanFromDate = determineReplanFromDate(memberAssigns[0], operation);
                    }

                    log('replanFromDate pour membre ' + memberId + ' : ' + replanFromDate);

                    var targetAssignmentIds = memberAssigns.map(function(assignment) {
                        return assignment.id;
                    }).filter(function(assignmentId) {
                        return assignmentId != null && Number(assignmentId) > 0;
                    }).map(Number);

                    log('Affectations ciblées pour membre ' + memberId + ' : ' + targetAssignmentIds.join(', '));

                    // Preview de la planification
                    if (onStatus) {
                        onStatus({
                            phase: 'preview',
                            memberId: memberId,
                            replanFromDate: replanFromDate
                        });
                    }

                    var previewOptions = {
                        replanFromDate: replanFromDate,
                        targetAssignmentIds: targetAssignmentIds
                    };
                    if (todayIso) {
                        previewOptions.todayIso = todayIso;
                    }

                    var preview = await orchestrator.previewMember(memberId, previewOptions);

                    log('Preview membre ' + memberId + ' : ' + JSON.stringify({
                        success: preview.success,
                        canCommit: preview.canCommit,
                        code: preview.code,
                        actionCount: (preview.timeEntryActions || []).length
                    }));

                    // Examiner le résultat
                    if (!preview.success) {
                        log('Preview échoué pour membre ' + memberId + ' : ' + preview.code);
                        results.push({
                            memberId: memberId,
                            status: 'failed',
                            code: preview.code,
                            diagnostics: preview.diagnostics || []
                        });
                        failedMemberIds.push(memberId);
                        continue;
                    }

                    if (!preview.canCommit) {
                        log('Preview non committable pour membre ' + memberId + ' : ' + preview.code);
                        
                        // IMPORTANT : Ne PAS committer les capacités quand le preview est bloqué
                        // Les capacités seront créées lors d'un futur preview committable
                        log('Aucune capacité écrite pour membre ' + memberId + ' (preview bloqué)');
                        
                        results.push({
                            memberId: memberId,
                            status: 'blocked',
                            code: preview.code,
                            diagnostics: preview.diagnostics || [],
                            unplannedHours: Number(preview.totals && preview.totals.totalUnplannedHours) || 0,
                            historyCutoffDate: preview.historyCutoffDate || null,
                            actionCount: 0
                        });
                        blockedMemberIds.push(memberId);
                        continue;
                    }

                    // Vérifier si des actions sont nécessaires
                    var actionCount = (preview.timeEntryActions || []).length + (preview.capacityActions || []).length;
                    
                    // Même avec actionCount === 0, on commit pour permettre le nettoyage des capacités obsolètes
                    // La phase 4 sera exécutée et peut supprimer des capacités même sans autres actions
                    if (actionCount === 0) {
                        log('Planning apparemment conforme pour membre ' + memberId + ', mais commit pour nettoyage éventuel');
                    }

                    // Commit de la planification
                    if (onStatus) {
                        onStatus({
                            phase: 'commit',
                            memberId: memberId,
                            actionCount: actionCount
                        });
                    }

                    var commitResult = await orchestrator.commitMember(memberId, preview);
                    var executedActions = commitResult.totalActionsExecuted || 0;

                    if (commitResult.success) {
                        if (executedActions === 0) {
                            log('Planning déjà conforme pour membre ' + memberId + ' (0 action)');
                            results.push({
                                memberId: memberId,
                                status: 'already-conformant',
                                code: preview.code,
                                actionCount: 0
                            });
                        } else {
                            log('Commit réussi pour membre ' + memberId + ' : ' + executedActions + ' actions');
                            results.push({
                                memberId: memberId,
                                status: 'committed',
                                actionCount: executedActions
                            });
                            committedMemberIds.push(memberId);
                        }
                    } else {
                        log('Commit échoué pour membre ' + memberId + ' : ' + commitResult.code);
                        results.push({
                            memberId: memberId,
                            status: 'failed',
                            code: commitResult.code,
                            diagnostics: []
                        });
                        failedMemberIds.push(memberId);
                    }

                } catch (e) {
                    log('Erreur traitement membre ' + memberId + ' : ' + e.message);
                    results.push({
                        memberId: memberId,
                        status: 'failed',
                        error: e.message,
                        diagnostics: []
                    });
                    failedMemberIds.push(memberId);
                }
            }

            // 6. Retourner le résultat global
            var allSuccess = failedMemberIds.length === 0 && blockedMemberIds.length === 0;
            var hasCommitted = committedMemberIds.length > 0;
            var hasBlocked = blockedMemberIds.length > 0;
            var hasFailed = failedMemberIds.length > 0;
            var hasAlreadyConformant = results.some(function(r) { return r.status === 'already-conformant'; });

            log('Résultat global : ' + JSON.stringify({
                success: allSuccess,
                committed: committedMemberIds.length,
                blocked: blockedMemberIds.length,
                failed: failedMemberIds.length,
                alreadyConformant: results.filter(function(r) { return r.status === 'already-conformant'; }).length
            }));

            // Déterminer le code de statut correct
            var code;
            if (hasFailed) {
                code = hasCommitted ? 'PARTIAL_FAILURE' : 'COMMIT_FAILED';
            } else if (hasBlocked) {
                code = hasCommitted ? 'PARTIAL_BLOCKED' : 'BLOCKED';
            } else if (hasCommitted) {
                code = 'SUCCESS';
            } else if (hasAlreadyConformant) {
                code = 'ALREADY_CONFORMANT';
            } else {
                code = 'NO_ACTIVE_ASSIGNMENTS';
            }

            return {
                success: allSuccess,
                taskId: taskId,
                members: results,
                committedMemberIds: committedMemberIds,
                blockedMemberIds: blockedMemberIds,
                failedMemberIds: failedMemberIds,
                code: code,
                summary: {
                    totalMembers: memberIds.length,
                    committed: committedMemberIds.length,
                    blocked: blockedMemberIds.length,
                    failed: failedMemberIds.length,
                    alreadyConformant: results.filter(function(r) { return r.status === 'already-conformant'; }).length
                }
            };
        }

        // API publique
        return {
            autoPlanMembersAfterTaskSync: autoPlanMembersAfterTaskSync,
            determineReplanFromDate: determineReplanFromDate
        };
    }

    // Export pour le navigateur
    global.createGanttAutoPlanningIntegration = createGanttAutoPlanningIntegration;

})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));

// Export CommonJS pour tests et bundle (DOIT ÊTRE APRÈS l'IIFE)
if (typeof module !== 'undefined' && module.exports) {
    return {
        createGanttAutoPlanningIntegration: globalThis.createGanttAutoPlanningIntegration
    };
}

  }));

  // Module: widget-planning-service
  moduleRegistry.set('widget-planning-service', (function() {
    var exports = {};
    var module = { exports: exports };
    var __require = function(id) {
      if (!moduleRegistry.has(id)) {
        throw new Error('Module non résolu: ' + id);
      }
      return moduleRegistry.get(id)();
    };

    /**
 * Widget Planning Service - Façade pour la planification des widgets
 * 
 * Fournit une interface simplifiée et sécurisée pour :
 * - Prévisualiser une planification (dryRun)
 * - Appliquer une planification (commit)
 * 
 * Garanties :
 * - Aucun widget ne peut appliquer directement les actions brutes d'un dryRun
 * - Le noyau recalcule toujours avant d'écrire
 * - Gestion des doubles commits via verrou par instance
 */
const { reconcileAssignmentPlan, isBlockingDiagnostic } = __require('grist/grist-planning-adapter');

// ============================================================================
// HELPERS INTERNES
// ============================================================================

/**
 * Résume les actions Grist en comptant les créations, mises à jour et suppressions
 * @param {Array} actions - Actions Grist
 * @returns {Object} Résumé avec creates, updates, deletes, total
 */
function summarizeGristActions(actions) {
  const summary = {
    creates: 0,
    updates: 0,
    deletes: 0,
    total: 0,
    unknown: 0
  };
  
  if (!Array.isArray(actions)) {
    return summary;
  }
  
  for (const action of actions) {
    if (!Array.isArray(action) || action.length < 1) {
      summary.unknown++;
      summary.total++;
      continue;
    }
    
    const actionType = action[0];
    
    switch (actionType) {
      case 'AddRecord':
        summary.creates++;
        break;
      case 'UpdateRecord':
        summary.updates++;
        break;
      case 'RemoveRecord':
        summary.deletes++;
        break;
      default:
        summary.unknown++;
    }
    
    summary.total++;
  }
  
  return summary;
}

/**
 * Normalise les erreurs pour la façade
 * @param {Error|Object} error - Erreur à normaliser
 * @returns {Object} Erreur normalisée
 */
function normalizeError(error) {
  if (!error) {
    return null;
  }
  
  if (error.code) {
    return {
      code: error.code,
      message: error.message || 'Erreur inconnue',
      diagnostics: error.diagnostics || null,
      conflicts: error.conflicts || null
    };
  }
  
  return {
    code: 'WIDGET_PLANNING_SERVICE_ERROR',
    message: error.message || String(error)
  };
}

/**
 * Exécute le commit d'une affectation
 * @param {Object} grist - API Grist
 * @param {number} assignmentId - ID de l'affectation
 * @param {Object} options - Options
 * @returns {Promise<Object>} Résultat normalisé
 */
async function executeCommit(grist, assignmentId, options = {}) {
  try {
    const result = await reconcileAssignmentPlan(grist, assignmentId, {
      ...options,
      dryRun: false
    });
    
    if (!result.success) {
      return {
        success: false,
        mode: 'commit',
        assignmentId,
        desiredPlan: result.desiredPlan || [],
        summary: result.summary || null,
        diagnostics: result.diagnostics || [],
        capacityActions: result.capacityActions || [],
        timeEntryActions: result.timeEntryActions || [],
        actionsExecuted: result.actionsExecuted || 0,
        error: normalizeError(result.error)
      };
    }
    
    return {
      success: true,
      mode: 'commit',
      assignmentId,
      desiredPlan: result.desiredPlan || [],
      summary: result.summary || null,
      diagnostics: result.diagnostics || [],
      capacityActions: result.capacityActions || [],
      timeEntryActions: result.timeEntryActions || [],
      actionsExecuted: result.actionsExecuted || 0,
      error: null
    };
  } catch (error) {
    return {
      success: false,
      mode: 'commit',
      assignmentId,
      desiredPlan: [],
      summary: null,
      diagnostics: [],
      capacityActions: [],
      timeEntryActions: [],
      actionsExecuted: 0,
      error: normalizeError(error)
    };
  }
}

// ============================================================================
// CRÉATION DU SERVICE
// ============================================================================

/**
 * Crée une instance du service de planification pour widgets
 * @param {Object} grist - API Grist
 * @returns {Object} Service avec previewAssignment et commitAssignment
 */
function createWidgetPlanningService(grist) {
  const pendingCommits = new Map();
  
  /**
   * Prévisualise la planification d'une affectation
   * @param {number} assignmentId - ID de l'affectation
   * @param {Object} options - Options (replanFromDate, todayIso, etc.)
   * @returns {Promise<Object>} Résultat normalisé
   */
  async function previewAssignment(assignmentId, options = {}) {
    try {
      const result = await reconcileAssignmentPlan(grist, assignmentId, {
        ...options,
        dryRun: true
      });
      
      if (!result.success) {
        return {
          success: false,
          mode: 'preview',
          assignmentId,
          desiredPlan: result.desiredPlan || [],
          summary: result.summary || null,
          diagnostics: result.diagnostics || [],
          capacityActions: result.capacityActions || [],
          timeEntryActions: result.timeEntryActions || [],
          changeSummary: {
            capacities: summarizeGristActions(result.capacityActions || []),
            timeEntries: summarizeGristActions(result.timeEntryActions || [])
          },
          canCommit: false,
          error: normalizeError(result.error)
        };
      }
      
      const hasBlockingDiagnostics = (result.diagnostics || []).some(isBlockingDiagnostic);
      
      return {
        success: true,
        mode: 'preview',
        assignmentId,
        desiredPlan: result.desiredPlan || [],
        summary: result.summary || null,
        diagnostics: result.diagnostics || [],
        capacityActions: result.capacityActions || [],
        timeEntryActions: result.timeEntryActions || [],
        changeSummary: {
          capacities: summarizeGristActions(result.capacityActions || []),
          timeEntries: summarizeGristActions(result.timeEntryActions || [])
        },
        canCommit: !hasBlockingDiagnostics,
        error: null
      };
    } catch (error) {
      return {
        success: false,
        mode: 'preview',
        assignmentId,
        desiredPlan: [],
        summary: null,
        diagnostics: [],
        capacityActions: [],
        timeEntryActions: [],
        changeSummary: {
          capacities: { creates: 0, updates: 0, deletes: 0, total: 0 },
          timeEntries: { creates: 0, updates: 0, deletes: 0, total: 0 }
        },
        canCommit: false,
        error: normalizeError(error)
      };
    }
  }
  
  /**
   * Applique la planification d'une affectation
   * Retourne exactement la même Promise pour des appels simultanés sur la même affectation
   * @param {number} assignmentId - ID de l'affectation
   * @param {Object} options - Options (replanFromDate, todayIso, etc.)
   * @returns {Promise<Object>} Résultat normalisé
   */
  function commitAssignment(assignmentId, options = {}) {
    const commitKey = String(assignmentId);
    
    const existingPromise = pendingCommits.get(commitKey);
    if (existingPromise) {
      return existingPromise;
    }
    
    const commitPromise = executeCommit(grist, assignmentId, options).finally(() => {
      if (pendingCommits.get(commitKey) === commitPromise) {
        pendingCommits.delete(commitKey);
      }
    });
    
    pendingCommits.set(commitKey, commitPromise);
    
    return commitPromise;
  }
  
  return {
    previewAssignment,
    commitAssignment
  };
}

// ============================================================================
// EXPORT PUBLIC
// ============================================================================

return {
  createWidgetPlanningService,
  summarizeGristActions
};

  }));

  
  // Exposer l'API publique
  var adapter = __require('grist/grist-planning-adapter');
  var widgetPlanningService = __require('widget-planning-service');
  var orchestrator = __require('planning/member/member-planning-orchestrator');
  var availabilityReplan = __require('planning/member/availability-replan-queue');
  var ganttAutoPlanning = __require('planning/gantt/gantt-auto-planning-integration');
  var rollingLoad = __require('planning/forecast/rolling-load');
  
  global.TaskFlowPlanning = {
    createWidgetPlanningService: widgetPlanningService.createWidgetPlanningService,
    summarizeGristActions: widgetPlanningService.summarizeGristActions,
    createMemberPlanningOrchestrator: orchestrator.createMemberPlanningOrchestrator,
    createAvailabilityReplanQueue: availabilityReplan.createAvailabilityReplanQueue,
    buildAvailabilitySourceSnapshot: availabilityReplan.buildAvailabilitySourceSnapshot,
    deriveAvailabilitySourceImpacts: availabilityReplan.deriveAvailabilitySourceImpacts,
    isBlockingDiagnostic: adapter.isBlockingDiagnostic,
    createGanttAutoPlanningIntegration: ganttAutoPlanning.createGanttAutoPlanningIntegration,
    rollingLoad: rollingLoad
  };
  
  // Exposer aussi directement pour compatibilité avec le code existant
  global.createMemberPlanningOrchestrator = orchestrator.createMemberPlanningOrchestrator;
  global.createGanttAutoPlanningIntegration = ganttAutoPlanning.createGanttAutoPlanningIntegration;
  global.TaskFlowRollingLoad = rollingLoad;
  
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));

/* ============================================================================
 * Fin du bundle taskflow-planning-browser.js
 * ========================================================================== */
