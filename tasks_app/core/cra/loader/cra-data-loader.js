/**
 * CRA Data Loader - Chargeur de données optimisé pour le CRA
 * 
 * Fournit un chargement parallèle des données, une validation du schéma,
 * et un scheduler de rechargement pour éviter les appels concurrents.
 * 
 * @module core/cra/cra-data-loader
 */

'use strict';

// ============================================================================
// INSTRUMENTATION
// ============================================================================

const CRA_PERF_DEBUG = (function() {
  try {
    return typeof location !== 'undefined' &&
      new URLSearchParams(location.search).get('debugPerf') === '1';
  } catch (e) {
    return false;
  }
})();

let loadIdCounter = 0;

function perfLog(label, details) {
  if (!CRA_PERF_DEBUG) return;
  
  console.info(
    '[CRA perf] ' + label,
    details || ''
  );
}

function createLoadId() {
  return ++loadIdCounter;
}

// ============================================================================
// CONFIGURATION (TODO 2)
// ============================================================================

const loaderConfig = {
  grist: null,
  bootstrap: null,
  isReadOnly: () => false,
  // Contexte de la grille visible. Le chargeur l'utilise pour borner les deux
  // tables volumineuses avant leur transfert depuis Grist.
  getWindowContext: null,
  applySnapshot: null,
  showLoading: null,
  showError: null,
  onSchemaUpgrade: null
};

/**
 * Configure le loader avec les dépendances injectées
 * @param {Object} options
 */
function configure(options) {
  if (!options) {
    throw new Error('CraDataLoader.configure: options requises');
  }
  
  Object.assign(loaderConfig, options || {});
  
  if (!loaderConfig.grist || !loaderConfig.grist.docApi) {
    throw new Error('CraDataLoader.configure: grist.docApi requis');
  }
  
  if (!loaderConfig.applySnapshot || typeof loaderConfig.applySnapshot !== 'function') {
    throw new Error('CraDataLoader.configure: applySnapshot requis');
  }
  
  if (typeof loaderConfig.isReadOnly !== 'function') {
    loaderConfig.isReadOnly = () => false;
  }

  if (typeof loaderConfig.getWindowContext !== 'function') {
    loaderConfig.getWindowContext = () => ({});
  }
}

// ============================================================================
// CHARGEMENT PARALLÈLE (TODO 2, 4, 16)
// ============================================================================

/**
 * Helper : préserve null et 0 pour les capacités
 * CONTRAT : null reste null, 0 reste 0
 */
function normalizeCapacityValue(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) {
    return null;
  }
  return number;
}

/**
 * Helper : normalise un ID de membre (délégation vers workflow)
 */
function workflowNormalizeMemberId(value) {
  if (
    value === null ||
    value === undefined ||
    value === ''
  ) {
    return null;
  }

  if (
    typeof value === 'string' &&
    !/^[1-9]\d*$/.test(value)
  ) {
    return null;
  }

  const numeric = Number(value);

  return (
    Number.isInteger(numeric) &&
    numeric > 0
  )
    ? numeric
    : null;
}

/**
 * Helper : normalise une révision (délégation vers workflow)
 */
function workflowNormalizeRevision(value) {
  const numeric = Number(value);
  return (
    Number.isInteger(numeric) &&
    numeric >= 0
  ) ? numeric : 0;
}

/**
 * Helper : décoder base64 URL-safe (TODO 16)
 */
function decodeBase64Url(value) {
  if (typeof atob === 'function') {
    return atob(
      value
        .replace(/-/g, '+')
        .replace(/_/g, '/')
    );
  }
  
  if (typeof Buffer !== 'undefined') {
    return Buffer
      .from(value, 'base64url')
      .toString('utf8');
  }
  
  throw new Error('Décodage base64 indisponible');
}

/**
 * Décoder le payload d'un JWT de manière défensive
 * @param {string} token - JWT token
 * @returns {Object|null} Payload décodé ou null
 */
function tryDecodeJwtPayload(token) {
  const parts = String(token || '').split('.');
  
  if (parts.length !== 3) {
    return null;
  }
  
  try {
    let payload = parts[1]
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    
    // Ajouter le padding si nécessaire
    payload += '='.repeat((4 - payload.length % 4) % 4);
    
    return JSON.parse(atob(payload));
  } catch (error) {
    console.error('[CRA identity] Échec décodage JWT', error);
    return null;
  }
}

/**
 * Helper : normaliser un email pour comparaison
 */
function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

/**
 * Helper : importer le domaine d'identité commun TaskFlow
 */
function getIdentityAssociationModule() {
  try {
    if (typeof globalThis.TaskFlowIdentity !== 'undefined') {
      return globalThis.TaskFlowIdentity;
    }
    if (typeof module !== 'undefined' && module.exports) {
      return require('../../identity/taskflow-identity.js');
    }
  } catch (e) {
    // Module non chargé
  }
  return null;
}

/**
 * Obtient l'utilisateur Grist actuel (TODO 16)
 * Retourne userId ET email pour l'identification
 * LOGS EXPLICITES : affiche les claims disponibles pour diagnostic
 */
async function getCurrentGristUser(grist) {
  const sharedRuntime = typeof globalThis !== 'undefined' && globalThis.TaskFlowIdentityRuntime;
  if (sharedRuntime && typeof sharedRuntime.getCurrentGristUser === 'function') {
    const cachedCurrentUser = typeof sharedRuntime.getLastResolvedCurrentUser === 'function'
      ? sharedRuntime.getLastResolvedCurrentUser()
      : null;
    const currentUser = cachedCurrentUser && cachedCurrentUser.userId
      ? cachedCurrentUser
      : await sharedRuntime.getCurrentGristUser(grist);
    console.info('[CRA identity]', {
      source: currentUser?.source || 'taskflow-identity-runtime',
      userId: currentUser?.userId || null,
      hasEmail: !!currentUser?.email,
      availableClaims: currentUser?.availableClaims || []
    });
    return currentUser;
  }
  try {
    const tokenResult = await grist.docApi.getAccessToken({ readOnly: true });
    
    if (!tokenResult || !tokenResult.token) {
      console.error('[CRA identity] Token vide ou manquant');
      return null;
    }
    
    const payload = tryDecodeJwtPayload(tokenResult.token);
    
    if (!payload) {
      console.error('[CRA identity] Jeton non décodable', {
        segmentCount: String(tokenResult.token || '').split('.').length
      });
      return null;
    }
    
    // Extraire userId depuis plusieurs sources possibles
    const userId = (
      payload.userId ??
      payload.user?.id ??
      payload.sub ??
      null
    );
    
    // Extraire email depuis plusieurs sources possibles
    const email = (
      payload.email ??
      payload.user?.email ??
      payload.loginEmail ??
      null
    );
    
    // Log de diagnostic (NE PAS logger le token lui-même)
    console.info('[CRA identity]', {
      source: 'access-token',
      userId,
      email: normalizeEmail(email),
      availableClaims: Object.keys(payload)
    });
    
    return { userId, email };
  } catch (error) {
    console.error('[CRA identity] Identification impossible', error);
    return null;
  }
}

/**
 * Classification des erreurs (TODO 4)
 */
function classifyFetchError(error, tableName) {
  const message = String(
    error?.message ||
    error ||
    ''
  );
  
  if (
    /table.*not found|no such table|unknown table/i
      .test(message)
  ) {
    return {
      type: 'TABLE_MISSING',
      tableName,
      error
    };
  }
  
  if (
    /column.*not found|unknown column/i
      .test(message)
  ) {
    return {
      type: 'COLUMN_MISSING',
      tableName,
      error
    };
  }
  
  if (
    /access denied|permission|forbidden|read.only/i
      .test(message)
  ) {
    return {
      type: 'ACCESS_DENIED',
      tableName,
      error
    };
  }
  
  return {
    type: 'RPC_OR_NETWORK',
    tableName,
    error
  };
}

/**
 * Charge une table optionnelle, retourne null si elle n'existe pas
 */
async function fetchOptionalTable(grist, tableName) {
  try {
    return await grist.docApi.fetchTable(tableName);
  } catch (error) {
    const classified = classifyFetchError(error, tableName);
    
    if (
      classified.type === 'TABLE_MISSING' ||
      classified.type === 'COLUMN_MISSING'
    ) {
      return null;
    }
    
    throw error;
  }
}

/**
 * Charge une table obligatoire, propage l'erreur
 */
async function fetchRequiredTable(grist, tableName) {
  return await grist.docApi.fetchTable(tableName);
}

// ============================================================================
// FENETRE CRA : LECTURE REST FILTREE ET CACHEE
// ============================================================================

const CRA_WINDOW_WEEKS_BEFORE = 2;
const CRA_WINDOW_WEEKS_AFTER = 2;

// Cache volontairement en mémoire du widget : aucune donnée de CRA n'est
// persistée dans le navigateur. Une navigation d'une semaine ne télécharge
// ainsi que la semaine qui entre dans la fenêtre S-2..S+2.
const scopedRecordCache = {
  TimeEntries: new Map(),
  MemberDailyCapacities: new Map()
};

function clearScopedRecordCache() {
  Object.keys(scopedRecordCache).forEach(tableId => scopedRecordCache[tableId].clear());
}

function normalizePositiveId(value) {
  const numeric = Number(value);
  return Number.isInteger(numeric) && numeric > 0 ? numeric : null;
}

function gristDateMsForOffset(weekStartMs, offset) {
  const calendar = typeof globalThis !== 'undefined' && globalThis.TaskFlowCra && globalThis.TaskFlowCra.calendar;
  if (calendar && typeof calendar.isoDateFromEpochMs === 'function') {
    const isoDate = calendar.isoDateFromEpochMs(weekStartMs);
    const nextIsoDate = isoDate && calendar.addDays(isoDate, offset);
    // Les lignes récentes du CRA/planning écrivent les dates Grist à minuit
    // UTC. Conserver cette convention est indispensable au filtre d'égalité
    // REST ; minuit Europe/Paris décalerait la valeur d'une ou deux heures.
    return nextIsoDate ? calendar.epochMsAtUtcMidnight(nextIsoDate) : null;
  }
  const date = new Date(weekStartMs);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() + offset);
}

function buildCraWindowDates(weekStartMs, beforeWeeks = CRA_WINDOW_WEEKS_BEFORE, afterWeeks = CRA_WINDOW_WEEKS_AFTER) {
  const start = Number(weekStartMs);
  if (!Number.isFinite(start)) return [];
  const dates = [];
  const firstDay = -7 * beforeWeeks;
  const lastDay = (7 * afterWeeks) + 6;
  for (let offset = firstDay; offset <= lastDay; offset += 1) {
    const midnight = gristDateMsForOffset(start, offset);
    if (Number.isFinite(midnight)) dates.push(Math.floor(midnight / 1000));
  }
  return dates;
}

function columnarFromRecords(records, columns) {
  const output = {};
  (columns || []).forEach(column => { output[column] = []; });
  const rows = Array.isArray(records) ? records : [];
  rows.forEach(record => {
    const fields = record && record.fields ? record.fields : {};
    (columns || []).forEach(column => {
      output[column].push(column === 'id' ? record.id : (fields[column] ?? null));
    });
  });
  return output;
}

function cacheForMember(tableId, memberId) {
  const tableCache = scopedRecordCache[tableId];
  if (!tableCache) throw new Error('Cache CRA inconnu: ' + tableId);
  if (!tableCache.has(memberId)) tableCache.set(memberId, new Map());
  return tableCache.get(memberId);
}

async function getReadOnlyAccessToken(grist) {
  if (!grist || !grist.docApi || typeof grist.docApi.getAccessToken !== 'function') {
    throw new Error('Jeton REST Grist indisponible');
  }
  const token = await grist.docApi.getAccessToken({ readOnly: true });
  if (!token || !token.baseUrl || !token.token) {
    throw new Error('Jeton REST Grist invalide');
  }
  return token;
}

async function fetchFilteredGristRecords(accessToken, tableId, filter) {
  if (typeof fetch !== 'function') throw new Error('fetch indisponible pour la lecture REST Grist');
  const query = new URLSearchParams({
    auth: accessToken.token,
    filter: JSON.stringify(filter)
  });
  const url = accessToken.baseUrl + '/tables/' + encodeURIComponent(tableId) + '/records?' + query.toString();
  const response = await fetch(url, {
    headers: { 'X-Requested-With': 'XMLHttpRequest' }
  });
  if (!response.ok) {
    throw new Error('Lecture REST Grist impossible pour ' + tableId + ' (' + response.status + ')');
  }
  const payload = await response.json();
  if (!payload || !Array.isArray(payload.records)) {
    throw new Error('Réponse REST Grist invalide pour ' + tableId);
  }
  return payload.records;
}

async function fetchWindowedTable(grist, accessToken, tableId, memberId, dates, columns) {
  const cache = cacheForMember(tableId, memberId);
  const wantedDates = Array.from(new Set((dates || []).map(Number).filter(Number.isFinite)));
  const missingDates = wantedDates.filter(date => !cache.has(String(date)));

  if (missingDates.length > 0) {
    const records = await fetchFilteredGristRecords(accessToken, tableId, {
      membre: [memberId],
      date: missingDates
    });
    const byDate = new Map();
    records.forEach(record => {
      const rawDate = record && record.fields ? Number(record.fields.date) : NaN;
      if (!Number.isFinite(rawDate)) return;
      const key = String(rawDate);
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key).push(record);
    });
    missingDates.forEach(date => cache.set(String(date), byDate.get(String(date)) || []));
  }

  // Conserver strictement la fenêtre active. Le cache accélère les flèches
  // adjacentes sans devenir un historique complet au fil de la navigation.
  const wantedKeys = new Set(wantedDates.map(String));
  Array.from(cache.keys()).forEach(key => {
    if (!wantedKeys.has(key)) cache.delete(key);
  });

  const records = wantedDates.flatMap(date => cache.get(String(date)) || []);
  return columnarFromRecords(records, columns);
}

function resolveScopedMemberId(teamData, currentUser, requestedMemberId) {
  const requested = normalizePositiveId(requestedMemberId);
  if (requested) return requested;
  const team = columnarToRows(teamData).map(member => ({
    id: member.id,
    nom: member.nom,
    email: member.email,
    gristUserId: member.gristUserId,
    actif: member.actif !== false
  }));
  const identityModule = getIdentityAssociationModule();
  if (identityModule && typeof identityModule.resolveActorIdentity === 'function') {
    const identity = identityModule.resolveActorIdentity({
      team,
      currentGristUserId: currentUser?.userId ?? null,
      currentEmail: currentUser?.email ?? null
    });
    const resolved = normalizePositiveId(identity && identity.memberId);
    if (resolved) return resolved;
  }
  return normalizePositiveId(currentUser && currentUser.userId)
    ? normalizePositiveId((team.find(member => Number(member.gristUserId) === Number(currentUser.userId)) || {}).id)
    : null;
}

/**
 * Définition des tables CRA (TODO 3)
 */
const CRA_TABLES = {
  team: {
    tableId: 'Team',
    required: true,
    columns: ['id', 'nom', 'email', 'gristUserId', 'actif', 'capaciteHebdo', 'indispos', 'entite', 'responsable']
  },
  
  entites: {
    tableId: 'Entites',
    required: false,
    columns: ['id', 'nom', 'parent', 'chef']
  },
  
  tasks: {
    tableId: 'Tasks',
    required: true,
    columns: ['id', 'titre', 'projet', 'assignees', 'charges', 'dateDebut', 'dateEcheance']
  },
  
  projects: {
    tableId: 'Projects',
    required: true,
    columns: ['id', 'nom', 'programme', 'dateDebut', 'dateFin']
  },
  
  programmes: {
    tableId: 'Programmes',
    required: false,
    columns: ['id', 'nom', 'couleur', 'responsable']
  },
  
  timeEntries: {
    tableId: 'TimeEntries',
    required: true,
    columns: [
      'id', 'membre', 'tache', 'date', 'heures',
      'heuresPrevues', 'affectation', 'capaciteTheorique',
      'capaciteDisponible', 'capaciteJour', 'feuille',
      'revisionPlan', 'imputation', 'description'
    ]
  },
  
  feuilles: {
    tableId: 'Feuilles',
    required: true,
    columns: [
      'id', 'membre', 'semaine', 'statut',
      'responsableValidation', 'soumisPar', 'dateSoumission',
      'revisionValidation', 'validePar', 'dateValidation',
      'motifRejet', 'motifCorrection'
    ]
  },
  
  disponibilites: {
    tableId: 'Disponibilites',
    required: false,
    columns: [
      'id', 'membre', 'type', 'date', 'dateDebut', 'dateFin', 'dispo',
      'commentaire', 'actif'
    ]
  },

  holidays: {
    tableId: 'JoursFeries',
    required: false,
    columns: ['id', 'date', 'libelle', 'actif']
  },
  
  assignments: {
    tableId: 'TaskAssignments',
    required: true,
    columns: ['id', 'tache', 'membre', 'heuresAllouees', 'dateDebut', 'dateFin', 'modeRepartition', 'actif', 'commentaire']
  },
  
  dailyCapacities: {
    tableId: 'MemberDailyCapacities',
    required: true,
    columns: [
      'id', 'membre', 'date', 'capaciteTheorique', 'capaciteDisponible',
      'absenceHeures', 'motifIndisponibilite', 'revision'
    ]
  }
};

/**
 * Charge un snapshot complet des données CRA en parallèle (TODO 3)
 * 
 * PHASE 3 - LOGS STRUCTURÉS :
 * - Log au début et fin de chargement
 * - Compte des entrées par table
 * - Diagnostics en cas d'erreur
 */
async function fetchCraSnapshot(grist, options) {
  const opts = options || {};
  const startedAt = performance.now();
  
  perfLog('fetch.start', { phase: 'load' });

  // Les données de structure sont peu volumineuses. On les garde en lecture
  // parallèle complète, pendant que Team + identité permettent de déterminer
  // le membre de la fenêtre CRA.
  const staticTablesPromise = Promise.all([
    fetchOptionalTable(grist, 'Entites'),
    fetchRequiredTable(grist, 'Tasks'),
    fetchRequiredTable(grist, 'Projects'),
    fetchOptionalTable(grist, 'Programmes'),
    fetchRequiredTable(grist, 'Feuilles'),
    fetchOptionalTable(grist, 'Disponibilites'),
    fetchOptionalTable(grist, 'JoursFeries'),
    fetchRequiredTable(grist, 'TaskAssignments')
  ]);

  const [team, currentUser] = await Promise.all([
    fetchRequiredTable(grist, 'Team'),
    getCurrentGristUser(grist)
  ]);

  let requestedWindow = {};
  try {
    requestedWindow = opts.windowContext || loaderConfig.getWindowContext?.() || {};
  } catch (error) {
    console.warn('[CRA] Contexte de fenêtre indisponible, chargement complet', error);
  }
  const scopedMemberId = resolveScopedMemberId(team, currentUser, requestedWindow.memberId);
  const scopedDates = buildCraWindowDates(requestedWindow.weekStartMs);
  const canUseWindow = scopedMemberId !== null && scopedDates.length > 0;

  let timeEntries;
  let dailyCapacities;
  let loadMode = 'full-fallback';
  if (canUseWindow) {
    try {
      const accessToken = await getReadOnlyAccessToken(grist);
      [timeEntries, dailyCapacities] = await Promise.all([
        fetchWindowedTable(
          grist,
          accessToken,
          'TimeEntries',
          scopedMemberId,
          scopedDates,
          CRA_TABLES.timeEntries.columns
        ),
        fetchWindowedTable(
          grist,
          accessToken,
          'MemberDailyCapacities',
          scopedMemberId,
          scopedDates,
          CRA_TABLES.dailyCapacities.columns
        )
      ]);
      loadMode = 'window-rest';
    } catch (error) {
      // Compatibilité avec une instance Grist qui ne proposerait pas la
      // lecture REST documentée. Le CRA reste fonctionnel, sans optimisation.
      console.warn('[CRA] Lecture REST filtrée indisponible, repli complet', error);
    }
  }

  if (!timeEntries || !dailyCapacities) {
    [timeEntries, dailyCapacities] = await Promise.all([
      fetchRequiredTable(grist, 'TimeEntries'),
      fetchRequiredTable(grist, 'MemberDailyCapacities')
    ]);
  }

  const [
    entites,
    tasks,
    projects,
    programmes,
    feuilles,
    disponibilites,
    holidays,
    assignments
  ] = await staticTablesPromise;
  
  const fetchDuration = performance.now() - startedAt;
  
  const counts = {
    team: team && team.id ? team.id.length : 0,
    entites: entites && entites.id ? entites.id.length : 0,
    tasks: tasks && tasks.id ? tasks.id.length : 0,
    projects: projects && projects.id ? projects.id.length : 0,
    programmes: programmes && programmes.id ? programmes.id.length : 0,
    timeEntries: timeEntries && timeEntries.id ? timeEntries.id.length : 0,
    feuilles: feuilles && feuilles.id ? feuilles.id.length : 0,
    disponibilites: disponibilites && disponibilites.id ? disponibilites.id.length : 0,
    holidays: holidays && holidays.id ? holidays.id.length : 0,
    assignments: assignments && assignments.id ? assignments.id.length : 0,
    dailyCapacities: dailyCapacities && dailyCapacities.id ? dailyCapacities.id.length : 0
  };
  
  perfLog('fetch.complete', {
    phase: 'load',
    durationMs: Math.round(fetchDuration),
    mode: loadMode,
    tables: counts
  });
  
  // Log structuré pour diagnostic
  console.info('[CRA]', {
    phase: 'load',
    timeEntryCount: counts.timeEntries,
    assignmentCount: counts.assignments,
    sheetCount: counts.feuilles,
    capacityCount: counts.dailyCapacities,
    mode: loadMode,
    window: canUseWindow ? {
      memberId: scopedMemberId,
      dayCount: scopedDates.length,
      cache: loadMode === 'window-rest'
    } : null,
    durationMs: Math.round(fetchDuration)
  });
  
  return {
    raw: {
      team,
      entites,
      tasks,
      projects,
      programmes,
      timeEntries,
      feuilles,
      disponibilites,
      holidays,
      assignments,
      dailyCapacities,
      currentUser
    },
    fetchDuration
  };
}

// ============================================================================
// VALIDATION DU SCHÉMA (TODO 3, 4)
// ============================================================================

/**
 * Helper : convertit un tableau colonnaire Grist en tableau d'objets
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

/**
 * Vérifie la présence d'une colonne dans des données colonnaires
 */
function hasColumn(colData, colName) {
  if (!colData) return false;
  return Object.prototype.hasOwnProperty.call(colData, colName);
}

/**
 * Inspecte un snapshot CRA et valide les tables et colonnes indispensables (TODO 3)
 */
function inspectCraSnapshot(rawSnapshot) {
  const result = {
    ready: true,
    missingTables: [],
    missingColumns: [],
    optionalMissing: []
  };
  
  const requiredTables = [
    'team',
    'tasks',
    'projects',
    'timeEntries',
    'feuilles',
    'assignments',
    'dailyCapacities'
  ];
  
  const optionalTables = [
    'entites',
    'programmes',
    'disponibilites',
    'holidays'
  ];
  
  const requiredColumns = {
    team: ['id', 'nom'],
    tasks: ['id', 'titre', 'projet'],
    projects: ['id', 'nom'],
    timeEntries: [
      'id', 'membre', 'tache', 'date', 'heures',
      'heuresPrevues', 'affectation', 'capaciteTheorique',
      'capaciteDisponible', 'capaciteJour', 'feuille',
      'revisionPlan', 'imputation', 'description'
    ],
    feuilles: [
      'id', 'membre', 'semaine', 'statut',
      'validePar', 'dateValidation', 'motifRejet'
    ],
    assignments: ['id', 'tache', 'membre', 'actif'],
    dailyCapacities: [
      'id', 'membre', 'date',
      'capaciteTheorique', 'capaciteDisponible', 'revision'
    ]
  };
  
  for (const tableName of requiredTables) {
    if (!rawSnapshot[tableName]) {
      result.missingTables.push(tableName);
      result.ready = false;
    }
  }
  
  for (const tableName of optionalTables) {
    if (!rawSnapshot[tableName]) {
      result.optionalMissing.push(tableName);
    }
  }
  
  for (const tableName of requiredTables) {
    const tableData = rawSnapshot[tableName];
    if (!tableData) continue;
    
    const columns = requiredColumns[tableName] || [];
    for (const colName of columns) {
      if (!hasColumn(tableData, colName)) {
        result.missingColumns.push(tableName + '.' + colName);
        result.ready = false;
      }
    }
  }
  
  return result;
}

// ============================================================================
// NORMALISATION DES DONNÉES (TODO 3)
// ============================================================================

/**
 * Helper : convertit une valeur Grist en nombre ou null
 * CONTRAT : préserve la nullabilité de heures pour distinguer :
 *   - null = aucun réalisé encore confirmé (proposition à confirmer)
 *   - 0 = l'utilisateur a explicitement déclaré zéro
 *   - >0 = réalisé saisi
 * 
 * @param {*} value - Valeur Grist à convertir
 * @returns {number|null} Nombre ou null
 */
function nullableNumber(value) {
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
 * Normalise un snapshot brut en état CRA utilisable
 * 
 * PHASE 3 - CORRECTIONS :
 * - Conserve TOUS les champs originaux de TimeEntries
 * - Garantit que id est présent sur chaque entrée
 * - Initialisation défensive pour les valeurs nulles
 * - PHASE 2 : préserve null dans heures (ne pas convertir en 0)
 * 
 * @param {Object} raw - Snapshot brut Grist
 * @param {Object} currentUser - Utilisateur Grist actuel
 * @returns {Object} Snapshot normalisé
 */
function normalizeCraSnapshot(raw, currentUser) {
  const team = columnarToRows(raw.team).map(r => ({
    id: r.id,
    nom: r.nom,
    email: r.email,
    gristUserId: r.gristUserId,
    actif: r.actif !== false,  // true par défaut si undefined ou null
    estAdmin: r.estAdmin === true || r.estAdmin === 1,
    entite: workflowNormalizeMemberId(r.entite),
    agentsGeres: [],
    // null signifie « temps plein selon TaskFlowSettings » ; 0 reste une
    // capacité explicitement nulle et ne doit pas être remplacé.
    capaciteHebdo: normalizeCapacityValue(r.capaciteHebdo),
    indispos: r.indispos || '',
    responsable: workflowNormalizeMemberId(r.responsable)
  }));
  
  const entites = raw.entites ? columnarToRows(raw.entites).map(e => ({
    id: e.id,
    nom: e.nom || '',
    parent: Number(e.parent) || 0,
    chef: Number(e.chef) || 0
  })) : [];
  
  const tasks = columnarToRows(raw.tasks).map(r => ({
    id: r.id,
    titre: r.titre,
    projet: r.projet,
    assignees: r.assignees,
    charges: r.charges || null,
    dateDebut: r.dateDebut,
    dateEcheance: r.dateEcheance
  }));
  
  // Les exports CRA peuvent inclure des colonnes Projects configurées au niveau
  // du document (ex. Code_Analytique). Conserver ces données brutes plutôt que
  // de limiter le projet aux seuls champs nécessaires à l'interface CRA.
  const projects = columnarToRows(raw.projects).map(r => ({
    ...r,
    id: r.id,
    nom: r.nom,
    programme: Number(r.programme) || null,
    dateDebut: r.dateDebut,
    dateFin: r.dateFin
  }));
  
  const programmes = raw.programmes ? columnarToRows(raw.programmes) : [];
  
  const timeEntries = columnarToRows(raw.timeEntries).map(r => {
    // PHASE 3 : Conserver TOUS les champs, surtout id
    // PHASE 2 : nullableNumber pour heures (préserve null, 0 reste 0)
    return {
      id: r.id,  // ID Grist requis pour UpdateRecord
      membre: workflowNormalizeMemberId(r.membre),
      tache: workflowNormalizeMemberId(r.tache),
      date: r.date,  // Timestamp Grist (secondes)
      heures: nullableNumber(r.heures),  // PHASE 2 : null ≠ 0
      heuresPrevues: normalizeCapacityValue(r.heuresPrevues),
      affectation: workflowNormalizeMemberId(r.affectation),
      capaciteTheorique: normalizeCapacityValue(r.capaciteTheorique),
      capaciteDisponible: normalizeCapacityValue(r.capaciteDisponible),
      capaciteJour: normalizeCapacityValue(r.capaciteJour),
      feuille: workflowNormalizeMemberId(r.feuille),
      revisionPlan: Number(r.revisionPlan) || 0,
      imputation: r.imputation || '',
      description: r.description || ''
    };
  });
  
  const feuilles = columnarToRows(raw.feuilles).map(r => ({
    id: r.id,
    membre: r.membre,
    semaine: r.semaine,
    statut: r.statut,
    responsableValidation: workflowNormalizeMemberId(r.responsableValidation),
    soumisPar: workflowNormalizeMemberId(r.soumisPar),
    dateSoumission: r.dateSoumission,
    revisionValidation: workflowNormalizeRevision(r.revisionValidation),
    validePar: workflowNormalizeMemberId(r.validePar),
    dateValidation: r.dateValidation,
    motifRejet: r.motifRejet || '',
    motifCorrection: r.motifCorrection || ''
  }));
  
  const disponibilites = raw.disponibilites ? columnarToRows(raw.disponibilites).map(r => ({
    ...r,
    membre: workflowNormalizeMemberId(r.membre),
    actif: r.actif !== false && r.actif !== 0 && r.actif !== '0'
  })) : [];

  const holidays = raw.holidays ? columnarToRows(raw.holidays)
    .filter(r => r.actif !== false && r.actif !== 0 && r.actif !== '0' && r.actif !== 'false')
    .map(r => ({
      id: r.id,
      date: r.date,
      libelle: r.libelle || 'Jour férié',
      actif: true
    })) : [];
  
  const assignments = columnarToRows(raw.assignments).map(r => ({
    id: r.id,
    tache: workflowNormalizeMemberId(r.tache),
    membre: workflowNormalizeMemberId(r.membre),
    heuresAllouees: normalizeCapacityValue(r.heuresAllouees),
    dateDebut: r.dateDebut,
    dateFin: r.dateFin,
    modeRepartition: r.modeRepartition || 'uniforme',
    actif: r.actif !== false,
    commentaire: r.commentaire || ''
  }));
  
  const dailyCapacities = columnarToRows(raw.dailyCapacities).map(r => ({
    id: r.id,
    membre: workflowNormalizeMemberId(r.membre),
    date: r.date,
    capaciteTheorique: normalizeCapacityValue(r.capaciteTheorique),
    capaciteDisponible: normalizeCapacityValue(r.capaciteDisponible),
    absenceHeures: normalizeCapacityValue(r.absenceHeures),
    motifIndisponibilite: r.motifIndisponibilite || '',
    revision: Number(r.revision) || 0
  }));
  
  // Identité commune : seul gristUserId identifie durablement l'acteur.
  // L'email peut uniquement proposer une première association dans IdentityGate.
  const meUserId = workflowNormalizeMemberId(currentUser?.userId);
  const currentEmail = normalizeEmail(currentUser?.email);
  let identityState;
  const identityModule = getIdentityAssociationModule();
  try {
    identityState = identityModule && identityModule.resolveActorIdentity
      ? identityModule.resolveActorIdentity({
        team,
        currentGristUserId: currentUser?.userId ?? null,
        currentEmail: currentUser?.email ?? null
      })
      : { identified: false, status: 'IDENTITY_DATA_UNAVAILABLE', memberId: null, isAdmin: false };
  } catch (e) {
    console.error('[CRA identity state] Erreur résolution', e);
    identityState = { identified: false, status: 'IDENTITY_DATA_UNAVAILABLE', memberId: null, isAdmin: false, error: e.message };
  }

  const currentUserMemberId = identityState.identified ? identityState.memberId : null;
  const selectedPersonId = currentUserMemberId || null;
  const currentUserMemberName = identityState.member ? identityState.member.nom || '' : '';

  console.info('[CRA identity state]', {
    status: identityState.status,
    currentUserId: meUserId,
    currentEmail: currentEmail || null,
    currentUserMemberId,
    associationCandidateId: identityState.associationCandidate?.id ?? null,
    conflictCodes: identityState.conflictCodes || []
  });
  
  return {
    team,
    entites,
    tasks,
    projects,
    programmes,
    entries: timeEntries,
    feuilles,
    disponibilites,
    holidays,
    assignments,
    dailyCapacities,
    // NOUVEAU : Séparation identité
    currentGristUserId: meUserId,  // userId Grist brut (155719, pas Team.id)
    currentUserMemberId,     // Utilisateur connecté (immuable)
    currentUserMemberName,   // Nom de l'utilisateur connecté
    currentUserActor: identityState,
    selectedPersonId,        // Personne actuellement affichée (change avec filtres)
    identityState,           // État d'association (IDENTIFIED, ASSOCIATION_REQUIRED, etc.)
    // LEGACY : Pour compatibilité temporaire (sera supprimé)
    me: currentUserMemberId, // Alias vers currentUserMemberId
    meName: currentUserMemberName,
    // État
    mesGeres: [],
    visiblePersonIds: team.map(m => m.id),
    hasTable: true,
    gOk: true
  };
}

// ============================================================================
// Récupération de schéma (TODO 5)
// ============================================================================

let schemaRecoveryInProgress = null;

/**
 * Crée une erreur de schéma structurée
 */
function createSchemaError(inspection) {
  const err = new Error(
    'Schéma CRA incomplet : ' +
    'Tables manquantes: ' + inspection.missingTables.join(', ') +
    '. Colonnes manquantes: ' + inspection.missingColumns.join(', ')
  );
  err.inspection = inspection;
  err.code = 'SCHEMA_INCOMPLETE';
  return err;
}

/**
 * Crée une erreur de schéma en lecture seule
 */
function createReadOnlySchemaError(inspection) {
  const err = new Error(
    'Schéma CRA incomplet et document en lecture seule. Impossible de réparer.'
  );
  err.inspection = inspection;
  err.code = 'SCHEMA_READ_ONLY';
  return err;
}

/**
 * Assure que le schéma est prêt et charge les données (TODO 5)
 * 
 * PHASE 3 - CORRECTIONS :
 * - Timeout sur le chargement
 * - Gestion propre des erreurs
 * - Jamais de rechargement en boucle
 */
async function ensureCraReadyAndLoad(options) {
  const opts = options || {};
  // IMPORTANT : allowSchemaRecovery = false par défaut
  // Le CRA ne doit jamais réparer le schéma automatiquement.
  // Seul le Kanban peut initialiser/mettre à niveau le schéma via une action explicite.
  const allowSchemaRecovery = false;
  
  const startedAt = performance.now();
  
  loaderConfig.showLoading?.('Chargement des données…');
  
  let fetched;
  let fetchError = null;
  
  try {
    fetched = await fetchCraSnapshot(loaderConfig.grist, {
      windowContext: opts.windowContext
    });
  } catch (error) {
    fetchError = error;
    const classified = classifyFetchError(error, 'unknown');
    
    if (
      classified.type !== 'TABLE_MISSING' &&
      classified.type !== 'COLUMN_MISSING'
    ) {
      // Erreur critique : propager immédiatement
      throw error;
    }
    
    fetched = null;
  }
  
  let inspection = fetched
    ? inspectCraSnapshot(fetched.raw)
    : {
        ready: false,
        missingTables: [],
        missingColumns: [],
        optionalMissing: []
      };
  
  // CAS NOMINAL : toutes les tables sont présentes
  if (fetched && inspection.ready) {
    const normalized = normalizeCraSnapshot(fetched.raw, fetched.raw.currentUser);
    
    console.info('[CRA]', {
      phase: 'load-ready',
      durationMs: Math.round(performance.now() - startedAt),
      entryCount: normalized.entries.length,
      assignmentCount: normalized.assignments.length,
      sheetCount: normalized.feuilles.length
    });
    
    return normalized;
  }
  
  // SCHÉMA INCOMPLET
  if (!allowSchemaRecovery) {
    console.error('[CRA]', {
      phase: 'load-error',
      error: 'SCHEMA_INCOMPLETE',
      missingTables: inspection.missingTables,
      missingColumns: inspection.missingColumns,
      durationMs: Math.round(performance.now() - startedAt)
    });
    
    throw createSchemaError(inspection);
  }
  
  if (loaderConfig.isReadOnly()) {
    throw createReadOnlySchemaError(inspection);
  }
  
  if (
    typeof loaderConfig.bootstrap?.ensureGenciSchema !== 'function'
  ) {
    throw new Error('Bootstrap indisponible pour réparer le schéma CRA');
  }
  
  loaderConfig.onSchemaUpgrade?.(inspection);
  
  if (!schemaRecoveryInProgress) {
    schemaRecoveryInProgress = loaderConfig.bootstrap
      .ensureGenciSchema(loaderConfig.grist, {
        reason: 'cra-schema-recovery'
      })
      .finally(() => {
        schemaRecoveryInProgress = null;
      });
  }
  
  await schemaRecoveryInProgress;
  
  const repaired = await fetchCraSnapshot(loaderConfig.grist, {
    windowContext: opts.windowContext
  });
  const repairedInspection = inspectCraSnapshot(repaired.raw);
  
  if (!repairedInspection.ready) {
    throw createSchemaError(repairedInspection);
  }
  
  return normalizeCraSnapshot(repaired.raw, repaired.raw.currentUser);
}

// ============================================================================
// SCHEDULER DE RECHARGEMENT (TODO 6, 8, 9)
// ============================================================================

let reloadInProgress = false;
let pendingRequest = null;
let requestedGeneration = 0;
let appliedGeneration = 0;
let reloadTimer = null;
let reloadWaiters = [];

/**
 * Crée une promesse d'attente pour le rechargement
 */
function createReloadWaiter() {
  return new Promise((resolve, reject) => {
    reloadWaiters.push({ resolve, reject });
  });
}

/**
 * Résout tous les waiters en cours
 */
function resolveReloadWaiters(result) {
  const waiters = reloadWaiters;
  reloadWaiters = [];
  waiters.forEach(w => w.resolve(result));
}

/**
 * Rejette tous les waiters en cours
 */
function rejectReloadWaiters(error) {
  const waiters = reloadWaiters;
  reloadWaiters = [];
  waiters.forEach(w => w.reject(error));
}

/**
 * Demande un rechargement des données CRA (TODO 8, 9)
 */
function requestCraReload(options) {
  const opts = options || {};
  const reason = opts.reason || 'unknown';

  // Toute mutation externe peut avoir modifié une ligne déjà en cache. La
  // navigation de semaine est la seule opération qui garde explicitement le
  // cache, afin de ne demander que les sept nouveaux jours.
  if (opts.preserveWindowCache !== true) {
    clearScopedRecordCache();
  }
  
  const generation = ++requestedGeneration;
  
  pendingRequest = {
    generation,
    reason,
    allowSchemaRecovery: opts.allowSchemaRecovery === true,
    windowContext: opts.windowContext || null
  };
  
  const waiter = createReloadWaiter();
  
  if (opts.immediate) {
    runReloadLoop();
  } else {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(runReloadLoop, 120);
  }
  
  return waiter;
}

/**
 * Boucle de rechargement - sérialise les appels (TODO 8)
 */
async function runReloadLoop() {
  if (reloadInProgress) {
    return;
  }
  
  reloadInProgress = true;
  
  try {
    while (pendingRequest) {
      const request = pendingRequest;
      pendingRequest = null;
      
      perfLog('reload.start', {
        generation: request.generation,
        reason: request.reason
      });
      
      try {
        const loaded = await loadCraSnapshotForReason(
          request.reason,
          {
            allowSchemaRecovery: request.allowSchemaRecovery,
            windowContext: request.windowContext
          }
        );
        
        if (request.generation !== requestedGeneration) {
          perfLog('reload.discarded', {
            generation: request.generation,
            requestedGeneration
          });
          continue;
        }
        
        applyCraSnapshot(loaded, request.generation);
        appliedGeneration = request.generation;
        
        resolveReloadWaiters(loaded);
        
        perfLog('reload.complete', {
          generation: request.generation,
          reason: request.reason
        });
      } catch (error) {
        loaderConfig.showError?.(error);
        
        console.error(
          '[CRA] Chargement impossible',
          error
        );
        
        rejectReloadWaiters(error);
        
        perfLog('reload.error', {
          generation: request.generation,
          reason: request.reason,
          error: error.message || String(error)
        });
      }
    }
  } finally {
    reloadInProgress = false;
  }
}

/**
 * Charge un snapshot pour une raison donnée (TODO 6)
 */
async function loadCraSnapshotForReason(reason, options) {
  const loadId = createLoadId();
  const startedAt = performance.now();
  
  perfLog('load.start', {
    loadId,
    reason
  });
  
  try {
    const snapshot = await ensureCraReadyAndLoad({
      reason,
      allowSchemaRecovery: options?.allowSchemaRecovery,
      windowContext: options?.windowContext
    });
    
    perfLog('load.ready', {
      loadId,
      reason,
      durationMs: Math.round(performance.now() - startedAt)
    });
    
    return {
      loadId,
      reason,
      data: snapshot
    };
  } catch (error) {
    perfLog('load.error', {
      loadId,
      reason,
      message: error.message || String(error)
    });
    
    throw error;
  }
}

/**
 * Applique un snapshot à la génération donnée (TODO 7)
 */
function applyCraSnapshot(loaded, generation) {
  if (!loaded || !loaded.data) {
    throw new Error('Snapshot CRA invalide');
  }
  
  loaderConfig.applySnapshot(loaded.data, {
    generation,
    loadId: loaded.loadId,
    reason: loaded.reason
  });
  
  perfLog('snapshot.applied', {
    generation,
    loadId: loaded.loadId,
    reason: loaded.reason
  });
}

// ============================================================================
// EXPORT PUBLIC
// ============================================================================

const CraDataLoader = {
  configure,
  
  CRA_PERF_DEBUG,
  perfLog,
  createLoadId,
  
  classifyFetchError,
  
  fetchOptionalTable,
  fetchRequiredTable,
  buildCraWindowDates,
  columnarFromRecords,
  fetchFilteredGristRecords,
  fetchWindowedTable,
  clearScopedRecordCache,
  getCurrentGristUser,
  fetchCraSnapshot,
  
  inspectCraSnapshot,
  hasColumn,
  columnarToRows,
  
  nullableNumber,  // PHASE 2 : export pour tests
  
  normalizeCraSnapshot,
  
  ensureCraReadyAndLoad,
  
  requestCraReload,
  runReloadLoop,
  loadCraSnapshotForReason,
  applyCraSnapshot,
  
  createReloadWaiter,
  resolveReloadWaiters,
  rejectReloadWaiters,
  
  getSchedulerState: () => ({
    reloadInProgress,
    pendingRequest,
    requestedGeneration,
    appliedGeneration
  }),
  
  resetScheduler: () => {
    reloadInProgress = false;
    pendingRequest = null;
    requestedGeneration = 0;
    appliedGeneration = 0;
    reloadTimer = null;
    reloadWaiters = [];
    schemaRecoveryInProgress = null;
    clearScopedRecordCache();
    clearTimeout(reloadTimer);
    
    loaderConfig.grist = null;
    loaderConfig.bootstrap = null;
    loaderConfig.isReadOnly = () => false;
    loaderConfig.getWindowContext = null;
    loaderConfig.applySnapshot = null;
    loaderConfig.showLoading = null;
    loaderConfig.showError = null;
    loaderConfig.onSchemaUpgrade = null;
  }
};

if (typeof globalThis !== 'undefined') {
  globalThis.CraDataLoader = CraDataLoader;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = CraDataLoader;
}
