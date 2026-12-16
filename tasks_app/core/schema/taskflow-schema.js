/* ============================================================================
 * taskflow-schema.js — Source de vérité déclarative du schéma TaskFlow
 * ----------------------------------------------------------------------------
 * Ce fichier contient la définition COMPLÈTE et UNIQUE du modèle de données
 * partagé par tous les widgets TaskFlow.
 * 
 * NE PAS modifier les widgets individuellement pour le schéma de base.
 * Pour ajouter une table ou colonne, modifier CE fichier puis lancer :
 *   npm run build:taskflow
 * ============================================================================ */

(function (global) {
    'use strict';

    // Helper pour créer une colonne de données (non formulée)
    function dataColumn(type, options) {
        return Object.assign({
            type: type,
            isFormula: false
        }, options || {});
    }

    // Helper pour créer une colonne Ref
    function refColumn(targetTable, options) {
        return Object.assign({
            type: 'Ref:' + targetTable,
            isFormula: false
        }, options || {});
    }

    // Helper pour créer une colonne RefList
    function refListColumn(targetTable, options) {
        return Object.assign({
            type: 'RefList:' + targetTable,
            isFormula: false
        }, options || {});
    }

    // Version courante du schéma
    var SCHEMA_VERSION = 15;

    // Projection quotidienne v15. Les indisponibilités réelles restent la
    // source prioritaire. Les indisponibilités prévisionnelles ne sont prises
    // en compte qu'en repli, pour conserver la valeur réellement connue quand
    // les deux sources se recouvrent.
    var MEMBER_DAILY_CAPACITY_FORMULAS = {
        capaciteTheorique: 'settings = TaskFlowSettings.lookupOne()\ndefaultWeekly = (settings.heuresParJour * 5) if settings and settings.heuresParJour is not None else 35\nweekly = $membre.capaciteHebdo if $membre and $membre.capaciteHebdo is not None else defaultWeekly\nweekly / 5 if $date and $date.weekday() < 5 else 0',
        disponibiliteRatio: 'feries = JoursFeries.lookupRecords(date=$date, actif=True)\nfacteursFeries = [0 for ferie in feries]\nfacts = Disponibilites.lookupRecords(membre=$membre, date=$date, actif=True)\nratios = [fact.dispo for fact in facts if fact.dispo is not None]\nprevisions = IndisponibilitesPrevisionnelles.lookupRecords(membre=$membre)\nprevisionActive = bool($date) and any(p.dateDebut and p.dateFin and p.dateDebut <= $date <= p.dateFin for p in previsions)\nmin(facteursFeries + ratios) if facteursFeries or ratios else (0 if previsionActive else 1)',
        capaciteDisponible: 'round(($capaciteTheorique or 0) * ($disponibiliteRatio if $disponibiliteRatio is not None else 1), 2)',
        absenceHeures: 'round(max(0, ($capaciteTheorique or 0) - ($capaciteDisponible or 0)), 2)',
        motifIndisponibilite: 'feries = JoursFeries.lookupRecords(date=$date, actif=True)\nferieLabels = ["Jour férié : " + (ferie.libelle or "Jour férié") for ferie in feries]\nfacts = Disponibilites.lookupRecords(membre=$membre, date=$date, actif=True)\nprevisions = IndisponibilitesPrevisionnelles.lookupRecords(membre=$membre)\nprevisionTypes = ["Prévision : " + (p.type or "Indisponibilité") for p in previsions if $date and p.dateDebut and p.dateFin and p.dateDebut <= $date <= p.dateFin]\n", ".join(sorted(set(ferieLabels + [fact.type for fact in facts if fact.type] + previsionTypes)))'
    };

    // Ordre de création des tables (important pour les dépendances)
    var TABLE_ORDER = [
        'Team',
        'TaskFlowSettings',
        'Programmes',
        'Entites',
        'Competences',
        'Projects',
        'Tasks',
        'TaskAssignments',
        'Actions',
        'KanbanSteps',
        'Disponibilites',
        'IndisponibilitesPrevisionnelles',
        'JoursFeries',
        'MemberCapacityCoverage',
        'MemberDailyCapacities',
        'MemberPlanningState',
        'Feuilles',
        'TimeEntries',
        'TaskFlowIdentityProbe',
        'UserFilters',
        'CRAExportSettings',
        'TaskFlow_Meta'
    ];

    // Définition complète des tables
    var TABLES = {
        // =========================================================================
        // Team — Annuaire des membres
        // =========================================================================
        Team: {
            label: 'Équipe',
            columns: [
                { id: 'nom',              opts: dataColumn('Text') },
                { id: 'email',            opts: dataColumn('Text') },
                { id: 'avatar',           opts: dataColumn('Text') },
                { id: 'role',             opts: dataColumn('Choice') },
                // Autorisation fonctionnelle globale des widgets (POC, sans ACL Grist)
                { id: 'estAdmin',         opts: dataColumn('Bool') },
                { id: 'actif',            opts: dataColumn('Bool') },
                { id: 'couleur',          opts: dataColumn('Text') },
                // Plan de charge (opt-in mais défini ici)
                { id: 'capaciteHebdo',    opts: dataColumn('Numeric') },
                { id: 'indispos',         opts: dataColumn('Text') },
                // Annuaire / Organigramme
                { id: 'entite',           opts: refColumn('Entites') },
                { id: 'responsable',      opts: refColumn('Team') },
                { id: 'gristUserId',      opts: dataColumn('Int') },
                { id: 'competences',      opts: refListColumn('Competences') },
                // ACL (formules)
                { id: 'agents_geres',     opts: { type: 'RefList:Team', isFormula: true, formula: '[]' } },
                { id: 'chaine_chefs',     opts: { type: 'RefList:Team', isFormula: true, formula: '[]' } }
            ]
        },

        // =========================================================================
        // TaskFlowSettings — Paramètres documentaires uniques des unités de temps
        // =========================================================================
        TaskFlowSettings: {
            label: 'Configuration TaskFlow',
            columns: [
                { id: 'heuresParJour',          opts: dataColumn('Numeric') },
                { id: 'uniteAffichageDefaut',    opts: dataColumn('Choice') },
                { id: 'revision',                opts: dataColumn('Int') },
                { id: 'updatedAt',               opts: dataColumn('DateTime') },
                { id: 'updatedBy',               opts: dataColumn('Int') }
            ]
        },

        // =========================================================================
        // Programmes — Regroupement de projets
        // =========================================================================
        Programmes: {
            label: 'Programmes',
            columns: [
                { id: 'nom',              opts: dataColumn('Text') },
                { id: 'couleur',          opts: dataColumn('Text') },
                { id: 'responsable',      opts: refColumn('Team') },
                { id: 'description',      opts: dataColumn('Text') },
                { id: 'actif',            opts: dataColumn('Bool') }
            ]
        },

        // =========================================================================
        // Entites — Organigramme / Annuaire
        // =========================================================================
        Entites: {
            label: 'Entités',
            columns: [
                { id: 'nom',              opts: dataColumn('Text') },
                { id: 'parent',           opts: refColumn('Entites') },
                { id: 'niveau',           opts: dataColumn('Choice') },
                { id: 'chef',             opts: refColumn('Team') },
                { id: 'actif',            opts: dataColumn('Bool') },
                // Formule ancêtres
                { id: 'ancetres',         opts: { type: 'RefList:Entites', isFormula: true, formula: '[]' } }
            ]
        },

        // =========================================================================
        // Competences — Compétences des membres
        // =========================================================================
        Competences: {
            label: 'Compétences',
            columns: [
                { id: 'nom',              opts: dataColumn('Text') },
                { id: 'categorie',        opts: dataColumn('Choice') },
                { id: 'description',      opts: dataColumn('Text') },
                { id: 'actif',            opts: dataColumn('Bool') }
            ]
        },

        // =========================================================================
        // Projects — Projets
        // =========================================================================
        Projects: {
            label: 'Projets',
            columns: [
                { id: 'nom',              opts: dataColumn('Text') },
                { id: 'couleur',          opts: dataColumn('Text') },
                { id: 'dateDebut',        opts: dataColumn('Date') },
                { id: 'dateFin',          opts: dataColumn('Date') },
                { id: 'responsable',      opts: refColumn('Team') },
                { id: 'actif',            opts: dataColumn('Bool') },
                // Programme (opt-in mais défini ici)
                { id: 'programme',        opts: refColumn('Programmes') }
            ]
        },

        // =========================================================================
        // Tasks — Tâches
        // =========================================================================
        Tasks: {
            label: 'Tâches',
            columns: [
                { id: 'titre',            opts: dataColumn('Text') },
                { id: 'description',      opts: dataColumn('Text') },
                { id: 'dateDebut',        opts: dataColumn('Date') },
                { id: 'dateEcheance',     opts: dataColumn('Date') },
                { id: 'priorite',         opts: dataColumn('Choice') },
                { id: 'statut',           opts: dataColumn('Choice') },
                { id: 'progression',      opts: dataColumn('Numeric') },
                { id: 'projet',           opts: refColumn('Projects') },
                { id: 'assignees',        opts: refListColumn('Team') },
                { id: 'type',             opts: dataColumn('Choice') },
                { id: 'dependDe',         opts: refListColumn('Tasks') },
                { id: 'tags',             opts: dataColumn('ChoiceList') },
                { id: 'estimationH',      opts: dataColumn('Numeric') },
                { id: 'tempsPasse',       opts: dataColumn('Numeric') },
                { id: 'couleur',          opts: dataColumn('Text') },
                { id: 'subtasks',         opts: dataColumn('Text') },
                { id: 'parentTask',       opts: refColumn('Tasks') },
                // Plan de charge (opt-in mais défini ici)
                { id: 'charges',          opts: dataColumn('Text') },
                { id: 'dateCloture',      opts: dataColumn('Date') },
                // Formule pour les ACL
                { id: 'editorsEmails',    opts: { type: 'Text', isFormula: true, formula: '' } }
            ]
        },

        // =========================================================================
        // TaskAssignments — Affectations d'un membre à une tâche
        // =========================================================================
        TaskAssignments: {
            label: 'Affectations',
            columns: [
                { id: 'tache',            opts: refColumn('Tasks') },
                { id: 'membre',           opts: refColumn('Team') },
                { id: 'heuresAllouees',   opts: dataColumn('Numeric') },
                { id: 'dateDebut',        opts: dataColumn('Date') },
                { id: 'dateFin',          opts: dataColumn('Date') },
                { id: 'modeRepartition',  opts: dataColumn('Choice') },
                { id: 'actif',            opts: dataColumn('Bool') },
                { id: 'commentaire',      opts: dataColumn('Text') }
            ]
        },

        // =========================================================================
        // Actions — Actions secondaires
        // =========================================================================
        Actions: {
            label: 'Actions',
            columns: [
                { id: 'titre',            opts: dataColumn('Text') },
                { id: 'description',      opts: dataColumn('Text') },
                { id: 'statut',           opts: dataColumn('Choice') },
                { id: 'priorite',         opts: dataColumn('Choice') },
                { id: 'progression',      opts: dataColumn('Numeric') },
                { id: 'estimationH',      opts: dataColumn('Numeric') },
                { id: 'dateDebut',        opts: dataColumn('Date') },
                { id: 'dateEcheance',     opts: dataColumn('Date') },
                { id: 'couleur',          opts: dataColumn('Text') },
                { id: 'tags',             opts: dataColumn('ChoiceList') },
                { id: 'ordre',            opts: dataColumn('Int') },
                { id: 'task',             opts: refColumn('Tasks') },
                { id: 'assignee',         opts: refColumn('Team') }
            ]
        },

        // =========================================================================
        // KanbanSteps — Étapes personnalisables du Kanban
        // =========================================================================
        KanbanSteps: {
            label: 'Étapes Kanban',
            columns: [
                { id: 'nom',              opts: dataColumn('Text') },
                { id: 'valeur',           opts: dataColumn('Text') },
                { id: 'couleur',          opts: dataColumn('Text') },
                { id: 'ordre',            opts: dataColumn('Int') },
                { id: 'actif',            opts: dataColumn('Bool') }
            ]
        },

        // =========================================================================
        // Disponibilites — Historique des indisponibilités
        // =========================================================================
        Disponibilites: {
            label: 'Disponibilités',
            columns: [
                { id: 'membre',           opts: refColumn('Team') },
                { id: 'type',             opts: dataColumn('Choice') },
                { id: 'dateDebut',        opts: dataColumn('Date') },
                { id: 'dateFin',          opts: dataColumn('Date') },
                { id: 'dispo',            opts: dataColumn('Numeric') },
                { id: 'commentaire',      opts: dataColumn('Text') },
                // v10 : fait journalier canonique et provenance normalisée.
                // Les dates de plage restent présentes pour la compatibilité
                // des documents existants ; les nouveaux flux utilisent date.
                { id: 'date',             opts: dataColumn('Date') },
                { id: 'origine',          opts: dataColumn('Choice') },
                { id: 'integration',      opts: dataColumn('Text') },
                { id: 'externalKey',      opts: dataColumn('Text') },
                { id: 'externalRefs',     opts: dataColumn('Text') },
                { id: 'actif',            opts: dataColumn('Bool') },
                { id: 'sourceUpdatedAt',  opts: dataColumn('DateTime') }
            ]
        },

        // =========================================================================
        // IndisponibilitesPrevisionnelles — Absences futures saisies manuellement
        // =========================================================================
        IndisponibilitesPrevisionnelles: {
            label: 'Indisponibilités prévisionnelles',
            columns: [
                { id: 'membre',       opts: refColumn('Team') },
                { id: 'dateDebut',    opts: dataColumn('Date') },
                { id: 'dateFin',      opts: dataColumn('Date') },
                { id: 'type',         opts: dataColumn('Choice') }
            ]
        },

        // =========================================================================
        // JoursFeries — Calendrier collectif, sans duplication par membre
        // =========================================================================
        JoursFeries: {
            label: 'Jours fériés',
            columns: [
                { id: 'date',             opts: dataColumn('Date') },
                { id: 'libelle',          opts: dataColumn('Text') },
                { id: 'actif',            opts: dataColumn('Bool') },
                { id: 'origine',          opts: dataColumn('Choice') },
                { id: 'integration',      opts: dataColumn('Text') },
                { id: 'externalKey',      opts: dataColumn('Text') },
                { id: 'sourceUpdatedAt',  opts: dataColumn('DateTime') }
            ]
        },

        // =========================================================================
        // MemberCapacityCoverage — Index des périodes de calendrier matérialisées
        // =========================================================================
        MemberCapacityCoverage: {
            label: 'Couverture des capacités',
            columns: [
                { id: 'membre',      opts: refColumn('Team') },
                { id: 'dateDebut',   opts: dataColumn('Date') },
                { id: 'dateFin',     opts: dataColumn('Date') },
                { id: 'createdAt',   opts: dataColumn('DateTime') },
                { id: 'updatedAt',   opts: dataColumn('DateTime') }
            ]
        },

        // =========================================================================
        // MemberDailyCapacities — Capacité quotidienne par membre (table unique)
        // =========================================================================
        MemberDailyCapacities: {
            label: 'Capacités quotidiennes',
            columns: [
                { id: 'membre',             opts: refColumn('Team') },
                { id: 'date',               opts: dataColumn('Date') },
                { id: 'capaciteTheorique',  opts: { type: 'Numeric', isFormula: true, formula: MEMBER_DAILY_CAPACITY_FORMULAS.capaciteTheorique } },
                { id: 'disponibiliteRatio', opts: { type: 'Numeric', isFormula: true, formula: MEMBER_DAILY_CAPACITY_FORMULAS.disponibiliteRatio } },
                { id: 'capaciteDisponible', opts: { type: 'Numeric', isFormula: true, formula: MEMBER_DAILY_CAPACITY_FORMULAS.capaciteDisponible } },
                { id: 'absenceHeures',      opts: { type: 'Numeric', isFormula: true, formula: MEMBER_DAILY_CAPACITY_FORMULAS.absenceHeures } },
                { id: 'motifIndisponibilite', opts: { type: 'Text', isFormula: true, formula: MEMBER_DAILY_CAPACITY_FORMULAS.motifIndisponibilite } },
                { id: 'source',             opts: dataColumn('Choice') },
                { id: 'revision',           opts: dataColumn('Int') },
                { id: 'sourceUpdatedAt',    opts: dataColumn('DateTime') },
                { id: 'commentaire',        opts: dataColumn('Text') }
            ]
        },

        // =========================================================================
        // MemberPlanningState — Etat de cohérence du dernier plan par membre
        // =========================================================================
        MemberPlanningState: {
            label: 'État des planifications',
            columns: [
                { id: 'membre',           opts: refColumn('Team') },
                { id: 'inputFingerprint', opts: dataColumn('Text') },
                { id: 'plannedAt',        opts: dataColumn('DateTime') },
                { id: 'plannedFrom',      opts: dataColumn('Date') },
                { id: 'plannedTo',        opts: dataColumn('Date') },
                { id: 'status',           opts: dataColumn('Choice') },
                { id: 'lockToken',        opts: dataColumn('Text') },
                { id: 'lockExpiresAt',    opts: dataColumn('DateTime') },
                { id: 'lastError',        opts: dataColumn('Text') },
                { id: 'revision',         opts: dataColumn('Int') }
            ]
        },

        // =========================================================================
        // Feuilles — Feuilles de temps à valider
        // =========================================================================
        Feuilles: {
            label: 'Feuilles de temps',
            columns: [
                { id: 'membre',           opts: refColumn('Team') },
                { id: 'semaine',          opts: dataColumn('Date') },
                { id: 'statut',           opts: dataColumn('Choice') },
                { id: 'validePar',        opts: refColumn('Team') },
                { id: 'dateValidation',   opts: dataColumn('Date') },
                { id: 'motifRejet',       opts: dataColumn('Text') },
                // Nouvelles colonnes v4 pour le workflow de validation
                { id: 'responsableValidation', opts: refColumn('Team') },
                { id: 'soumisPar',        opts: refColumn('Team') },
                { id: 'dateSoumission',   opts: dataColumn('DateTime') },
                { id: 'revisionValidation', opts: dataColumn('Int') },
                { id: 'motifCorrection',  opts: dataColumn('Text') },
                { id: 'createdAt',        opts: dataColumn('DateTime') }
            ]
        },

        // =========================================================================
        // TimeEntries — Feuille de temps (réalisé)
        // =========================================================================
        TimeEntries: {
            label: 'Temps passé',
            columns: [
                { id: 'membre',           opts: refColumn('Team') },
                { id: 'tache',            opts: refColumn('Tasks') },
                { id: 'date',             opts: dataColumn('Date') },
                { id: 'heures',           opts: dataColumn('Numeric') },
                { id: 'imputation',       opts: dataColumn('Text') },
                { id: 'description',      opts: dataColumn('Text') },
                // Nouvelles colonnes v2 pour le plan de charge
                { id: 'affectation',      opts: refColumn('TaskAssignments') },
                { id: 'heuresPrevues',    opts: dataColumn('Numeric') },
                { id: 'capaciteTheorique', opts: dataColumn('Numeric') },
                { id: 'capaciteDisponible', opts: dataColumn('Numeric') },
                { id: 'feuille',          opts: refColumn('Feuilles') },
                { id: 'revisionPlan',     opts: dataColumn('Int') },
                // Nouvelle colonne v3 : référence à la capacité quotidienne unique
                { id: 'capaciteJour',     opts: refColumn('MemberDailyCapacities') },
                // Nouvelles colonnes formulées v4 pour les ACL
                { id: 'statutFeuille',          opts: { type: 'Text', isFormula: true, formula: '$feuille.statut if $feuille else ""' } },
                { id: 'responsableValidation',  opts: { type: 'Ref:Team', isFormula: true, formula: '$feuille.responsableValidation if $feuille else None' } },
                { id: 'semaineFeuille',         opts: { type: 'Date', isFormula: true, formula: '$feuille.semaine if $feuille else None' } }
            ]
        },

        // =========================================================================
        // TaskFlowIdentityProbe — Résolution serveur du profil Team courant
        // =========================================================================
        TaskFlowIdentityProbe: {
            label: 'Sondes d’identité TaskFlow',
            columns: [
                { id: 'gristUserId', opts: dataColumn('Int') },
                { id: 'nonce',       opts: dataColumn('Text') },
                {
                    id: 'teamCandidate',
                    opts: {
                        type: 'Ref:Team',
                        isFormula: false,
                        recalcWhen: 2,
                        formula: 'email = (user.Email or "").strip().lower()\nmatches = [member for member in Team.lookupRecords() if member.actif not in (False, 0, "0") and (member.email or "").strip().lower() == email]\nmatches[0] if email and len(matches) == 1 else None'
                    }
                },
                {
                    id: 'matchStatus',
                    opts: {
                        type: 'Text',
                        isFormula: false,
                        recalcWhen: 2,
                        formula: 'email = (user.Email or "").strip().lower()\nmatches = [member for member in Team.lookupRecords() if member.actif not in (False, 0, "0") and (member.email or "").strip().lower() == email]\n"matched" if email and len(matches) == 1 else ("duplicate" if email and len(matches) > 1 else "not_found")'
                    }
                }
            ]
        },

        // =========================================================================
        // UserFilters — Filtres personnels partagés entre les widgets
        // =========================================================================
        UserFilters: {
            label: 'Filtres utilisateurs',
            columns: [
                { id: 'gristUserId',      opts: dataColumn('Int') },
                { id: 'filters',          opts: dataColumn('Text') },
                { id: 'updatedAt',        opts: dataColumn('DateTime') },
                { id: 'sourceWidget',     opts: dataColumn('Text') }
            ]
        },

        // =========================================================================
        // CRAExportSettings — Configuration documentaire optionnelle des exports CRA
        // =========================================================================
        CRAExportSettings: {
            label: 'Configuration exports CRA',
            columns: [
                // JSON d'identifiants de colonnes Projects (max. trois, validé par le widget)
                { id: 'projectColumns',   opts: dataColumn('Text') },
                // Une seule image PNG/JPEG est utilisée par le widget
                { id: 'logo',             opts: dataColumn('Attachments') },
                { id: 'logoPosition',     opts: dataColumn('Choice') },
                { id: 'updatedAt',        opts: dataColumn('DateTime') }
            ]
        },

        // =========================================================================
        // TaskFlow_Meta — Table technique de métadonnées
        // =========================================================================
        TaskFlow_Meta: {
            label: 'Métadonnées TaskFlow',
            columns: [
                { id: 'schemaVersion',    opts: dataColumn('Int') },
                { id: 'installationStatus', opts: dataColumn('Choice') },
                { id: 'lastMigration',    opts: dataColumn('Text') },
                { id: 'lastMigrationAt',  opts: dataColumn('DateTime') },
                { id: 'lastError',        opts: dataColumn('Text') },
                { id: 'installedBy',      opts: dataColumn('Text') },
                // Nouvelles colonnes v4 pour séparer les ACL du schéma métier
                { id: 'aclVersion',       opts: dataColumn('Int') },
                { id: 'aclStatus',        opts: dataColumn('Choice') },
                { id: 'lastAclMigration', opts: dataColumn('Text') },
                { id: 'lastAclMigrationAt', opts: dataColumn('DateTime') },
                { id: 'lastAclError',     opts: dataColumn('Text') }
            ]
        }
    };

    // Configuration des références (pour affichage humain dans les vues natives)
    // Chaque référence doit afficher le nom/titre plutôt que l'ID
    var REFERENCE_DISPLAYS = [
        // Team refs
        { table: 'Team', column: 'entite', targetTable: 'Entites', visibleColumn: 'nom' },
        { table: 'Team', column: 'responsable', targetTable: 'Team', visibleColumn: 'nom' },
        { table: 'Team', column: 'competences', targetTable: 'Competences', visibleColumn: 'nom' },
        
        // Projects refs
        { table: 'Projects', column: 'responsable', targetTable: 'Team', visibleColumn: 'nom' },
        { table: 'Projects', column: 'programme', targetTable: 'Programmes', visibleColumn: 'nom' },
        
        // Programmes refs
        { table: 'Programmes', column: 'responsable', targetTable: 'Team', visibleColumn: 'nom' },
        
        // Entites refs
        { table: 'Entites', column: 'parent', targetTable: 'Entites', visibleColumn: 'nom' },
        { table: 'Entites', column: 'chef', targetTable: 'Team', visibleColumn: 'nom' },
        
        // Tasks refs
        { table: 'Tasks', column: 'projet', targetTable: 'Projects', visibleColumn: 'nom' },
        { table: 'Tasks', column: 'assignees', targetTable: 'Team', visibleColumn: 'nom' },
        { table: 'Tasks', column: 'dependDe', targetTable: 'Tasks', visibleColumn: 'titre' },
        { table: 'Tasks', column: 'parentTask', targetTable: 'Tasks', visibleColumn: 'titre' },
        
        // Actions refs
        { table: 'Actions', column: 'task', targetTable: 'Tasks', visibleColumn: 'titre' },
        { table: 'Actions', column: 'assignee', targetTable: 'Team', visibleColumn: 'nom' },
        
        // TimeEntries refs
        { table: 'TimeEntries', column: 'membre', targetTable: 'Team', visibleColumn: 'nom' },
        { table: 'TimeEntries', column: 'tache', targetTable: 'Tasks', visibleColumn: 'titre' },
        { table: 'TimeEntries', column: 'affectation', targetTable: 'TaskAssignments', visibleColumn: 'tache' },
        { table: 'TimeEntries', column: 'feuille', targetTable: 'Feuilles', visibleColumn: 'semaine' },
        { table: 'TimeEntries', column: 'capaciteJour', targetTable: 'MemberDailyCapacities', visibleColumn: 'date' },
        // Nouvelles références v4
        { table: 'TimeEntries', column: 'responsableValidation', targetTable: 'Team', visibleColumn: 'nom' },
        
        // TaskAssignments refs
        { table: 'TaskAssignments', column: 'tache', targetTable: 'Tasks', visibleColumn: 'titre' },
        { table: 'TaskAssignments', column: 'membre', targetTable: 'Team', visibleColumn: 'nom' },
        
        // Feuilles refs
        { table: 'Feuilles', column: 'membre', targetTable: 'Team', visibleColumn: 'nom' },
        { table: 'Feuilles', column: 'validePar', targetTable: 'Team', visibleColumn: 'nom' },
        // Nouvelles références v4
        { table: 'Feuilles', column: 'responsableValidation', targetTable: 'Team', visibleColumn: 'nom' },
        { table: 'Feuilles', column: 'soumisPar', targetTable: 'Team', visibleColumn: 'nom' },
        
        // Disponibilites refs
        { table: 'Disponibilites', column: 'membre', targetTable: 'Team', visibleColumn: 'nom' },

        // IndisponibilitesPrevisionnelles refs
        { table: 'IndisponibilitesPrevisionnelles', column: 'membre', targetTable: 'Team', visibleColumn: 'nom' },
        
        // MemberDailyCapacities refs
        { table: 'MemberDailyCapacities', column: 'membre', targetTable: 'Team', visibleColumn: 'nom' },

        // MemberPlanningState refs
        { table: 'MemberPlanningState', column: 'membre', targetTable: 'Team', visibleColumn: 'nom' },

        // MemberCapacityCoverage refs
        { table: 'MemberCapacityCoverage', column: 'membre', targetTable: 'Team', visibleColumn: 'nom' }
    ];

    // Statuts par défaut pour les colonnes Choice
    var DEFAULT_STATUSES = [
        { value: 'todo',       label: 'À faire',  fillColor: '#94a3b8', textColor: '#ffffff' },
        { value: 'inprogress', label: 'En cours', fillColor: '#f59e0b', textColor: '#ffffff' },
        { value: 'review',     label: 'En revue', fillColor: '#3b82f6', textColor: '#ffffff' },
        { value: 'done',       label: 'Terminé',  fillColor: '#10b981', textColor: '#ffffff' }
    ];

    // Types de tâches par défaut
    var DEFAULT_TASK_TYPES = [
        { value: 'tache', label: 'Tâche' },
        { value: 'jalon', label: 'Jalon' },
        { value: 'epic',  label: 'Épopée' }
    ];

    // Priorités par défaut
    var DEFAULT_PRIORITIES = [
        { value: '1', label: 'Urgent', fillColor: '#ef4444', textColor: '#ffffff' },
        { value: '2', label: 'Élevée', fillColor: '#f59e0b', textColor: '#ffffff' },
        { value: '3', label: 'Normale', fillColor: '#3b82f6', textColor: '#ffffff' },
        { value: '4', label: 'Basse',  fillColor: '#64748b', textColor: '#ffffff' }
    ];

    // ========================================================================
    // FORMULES CENTRALISÉES — Source unique pour toutes les formules TaskFlow
    // ========================================================================
    var FORMULAS = {
        Entites: {
            ancetres: 'res, cur, seen = [], $parent, set()\nwhile cur and cur.id not in seen:\n    seen.add(cur.id); res.append(cur); cur = cur.parent\nres'
        },
        Team: {
            chaine_chefs: 'chefs, e, seen = [], $entite, set()\nwhile e and e.id not in seen:\n    seen.add(e.id)\n    if e.chef: chefs.append(e.chef)\n    e = e.parent\nchefs',
            agents_geres: '[a for a in Team.lookupRecords() if $id in [c.id for c in a.chaine_chefs]]'
        },
        Tasks: {
            editorsEmails: "emails = set()\nfor a in $assignees:\n    emails.add(a.email)\nif $projet and $projet.responsable:\n    emails.add($projet.responsable.email)\n    for c in $projet.responsable.chaine_chefs:\n        emails.add(c.email)\n',' + ','.join(sorted(e for e in emails if e)) + ','"
        },
        MemberDailyCapacities: MEMBER_DAILY_CAPACITY_FORMULAS,
        TimeEntries: {
            statutFeuille: '$feuille.statut if $feuille else ""',
            responsableValidation: '$feuille.responsableValidation if $feuille else None',
            semaineFeuille: '$feuille.semaine if $feuille else None'
        }
    };

    // ========================================================================
    // CHOIX PAR DÉFAUT CENTRALISÉS — Source unique pour les colonnes Choice
    // ========================================================================
    var DEFAULT_CHOICES = {
        'Entites.niveau': ['direction', 'service', 'equipe'],
        'Team.role': ['membre', 'chef', 'chef_de_projet'],
        'Feuilles.statut': ['brouillon', 'soumis', 'valide', 'rejete', 'correction_manager'],
        'Disponibilites.type': ['conge', 'maladie', 'ferie', 'formation', 'temps_partiel', 'autre'],
        'Disponibilites.origine': ['manuel', 'logiciel_metier'],
        'IndisponibilitesPrevisionnelles.type': ['conge_previsionnel', 'fermeture_collective', 'autre'],
        'MemberPlanningState.status': ['idle', 'running', 'error'],
        'Competences.categorie': ['technique', 'fonctionnel', 'transverse']
    };

    // Export public
    global.TASKFLOW_SCHEMA = {
        version: SCHEMA_VERSION,
        tableOrder: TABLE_ORDER,
        tables: TABLES,
        referenceDisplays: REFERENCE_DISPLAYS,
        defaultStatuses: DEFAULT_STATUSES,
        defaultTaskTypes: DEFAULT_TASK_TYPES,
        defaultPriorities: DEFAULT_PRIORITIES,
        // Nouvelles propriétés v4 : formules et choix centralisés
        formulas: FORMULAS,
        defaultChoices: DEFAULT_CHOICES,
        // Helpers exportés
        dataColumn: dataColumn,
        refColumn: refColumn,
        refListColumn: refListColumn
    };

})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
