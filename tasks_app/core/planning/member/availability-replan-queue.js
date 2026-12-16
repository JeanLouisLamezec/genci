/* ============================================================================
 * availability-replan-queue.js — Invalidation des sources de capacité
 * ----------------------------------------------------------------------------
 * Transforme les changements Disponibilites / IndisponibilitesPrevisionnelles
 * / JoursFeries en une file de replanification dédupliquée par membre.
 * ========================================================================== */

'use strict';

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

if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.TaskFlowAvailabilityReplan = api;
