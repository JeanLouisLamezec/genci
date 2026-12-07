/* ============================================================================
 * taskflow-time-settings.js — Configuration documentaire des unités de temps
 * ----------------------------------------------------------------------------
 * Les durées métier restent stockées en heures. Ce module ne fait que fournir
 * une convention unique pour la capacité standard et son affichage.
 * ========================================================================== */
(function (global) {
    'use strict';

    var DEFAULT_HOURS_PER_DAY = 7;
    var WORKING_DAYS_PER_WEEK = 5;
    var DEFAULT_DISPLAY_UNIT = 'heures';

    function finitePositiveNumber(value, fallback) {
        var numeric = Number(value);
        return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
    }

    function normalizeHoursPerDay(value) {
        return finitePositiveNumber(value, DEFAULT_HOURS_PER_DAY);
    }

    function normalizeDisplayUnit(value) {
        return value === 'jours' ? 'jours' : DEFAULT_DISPLAY_UNIT;
    }

    function normalizeSettings(record) {
        record = record || {};
        return {
            // Accepte la forme Grist et la forme déjà normalisée afin que les
            // consommateurs puissent transmettre l'objet sans le reconvertir.
            hoursPerDay: normalizeHoursPerDay(record.heuresParJour !== undefined ? record.heuresParJour : record.hoursPerDay),
            displayUnit: normalizeDisplayUnit(record.uniteAffichageDefaut !== undefined ? record.uniteAffichageDefaut : record.displayUnit),
            revision: Number.isInteger(Number(record.revision)) ? Number(record.revision) : 1
        };
    }

    function defaultWeeklyCapacity(settings) {
        return normalizeSettings(settings).hoursPerDay * WORKING_DAYS_PER_WEEK;
    }

    // Une valeur absente signifie temps plein selon le réglage documentaire.
    // Zéro est une dérogation explicite et valide (pas de capacité planifiable).
    function weeklyCapacityForMember(member, settings) {
        var configured = member && member.capaciteHebdo;
        if (configured === null || configured === undefined || configured === '') {
            return defaultWeeklyCapacity(settings);
        }
        var numeric = Number(configured);
        return Number.isFinite(numeric) && numeric >= 0
            ? numeric
            : defaultWeeklyCapacity(settings);
    }

    function dayCapacityForMember(member, settings) {
        return weeklyCapacityForMember(member, settings) / WORKING_DAYS_PER_WEEK;
    }

    function inputStep(displayUnit) {
        return normalizeDisplayUnit(displayUnit) === 'jours' ? 0.25 : 0.5;
    }

    // La saisie des temps réels (CRA) accepte des quarts de journée, mais la
    // charge d'une tâche est une estimation de planification : en jours, elle
    // progresse donc par journées entières. Le stockage reste toujours en h.
    function taskInputStep(displayUnit) {
        return normalizeDisplayUnit(displayUnit) === 'jours' ? 1 : inputStep(displayUnit);
    }

    // Les colonnes métier continuent de stocker des heures. Ces helpers sont
    // le seul endroit où la convention documentaire est appliquée aux widgets
    // afin d'éviter qu'un écran affiche par erreur des heures avec un libellé
    // « jours » (ou l'inverse).
    function displayUnitSymbol(settings) {
        return normalizeSettings(settings).displayUnit === 'jours' ? 'j' : 'h';
    }

    function hoursToDisplayValue(hours, settings) {
        var numeric = Number(hours);
        if (!Number.isFinite(numeric)) return 0;
        var normalized = normalizeSettings(settings);
        return normalized.displayUnit === 'jours'
            ? numeric / normalized.hoursPerDay
            : numeric;
    }

    function displayValueToHours(value, settings) {
        var numeric = Number(value);
        if (!Number.isFinite(numeric)) return 0;
        var normalized = normalizeSettings(settings);
        return normalized.displayUnit === 'jours'
            ? numeric * normalized.hoursPerDay
            : numeric;
    }

    async function load(grist) {
        var docApi = grist && (grist.docApi || grist);
        if (!docApi || typeof docApi.fetchTable !== 'function') {
            throw new Error('INVALID_GRIST_DOC_API: lecture de TaskFlowSettings impossible');
        }
        try {
            var table = await docApi.fetchTable('TaskFlowSettings');
            if (!table || !Array.isArray(table.id) || table.id.length === 0) return normalizeSettings();
            return normalizeSettings({
                heuresParJour: table.heuresParJour && table.heuresParJour[0],
                uniteAffichageDefaut: table.uniteAffichageDefaut && table.uniteAffichageDefaut[0],
                revision: table.revision && table.revision[0]
            });
        } catch (error) {
            // Avant la migration v13, le comportement historique reste 7 h/j.
            return normalizeSettings();
        }
    }

    var api = {
        DEFAULT_HOURS_PER_DAY: DEFAULT_HOURS_PER_DAY,
        WORKING_DAYS_PER_WEEK: WORKING_DAYS_PER_WEEK,
        DEFAULT_DISPLAY_UNIT: DEFAULT_DISPLAY_UNIT,
        normalizeHoursPerDay: normalizeHoursPerDay,
        normalizeDisplayUnit: normalizeDisplayUnit,
        normalizeSettings: normalizeSettings,
        defaultWeeklyCapacity: defaultWeeklyCapacity,
        weeklyCapacityForMember: weeklyCapacityForMember,
        dayCapacityForMember: dayCapacityForMember,
        inputStep: inputStep,
        taskInputStep: taskInputStep,
        displayUnitSymbol: displayUnitSymbol,
        hoursToDisplayValue: hoursToDisplayValue,
        displayValueToHours: displayValueToHours,
        load: load
    };

    global.TaskFlowTimeSettings = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
