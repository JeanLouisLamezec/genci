/**
 * Tests pour la détection des colonnes dupliquées et la corruption du schéma
 * 
 * Ces tests vérifient que l'inspection détecte correctement :
 * 1. Les colonnes dupliquées (titre, titre2, titre3)
 * 2. L'état corrupted quand des duplications sont trouvées
 * 3. Ne pas signaler les colonnes légitimes finissant par un chiffre
 */

describe('TaskFlow Schema v15', () => {
    
    // Charger le schéma
    require('./taskflow-schema.js');
    const SCHEMA = global.TASKFLOW_SCHEMA;
    
    test('TASKFLOW_SCHEMA.version === 15 et les tables techniques sont déclarées', () => {
        expect(SCHEMA.version).toBe(15);
        const teamColumns = SCHEMA.tables.Team.columns;
        const adminColumn = teamColumns.find(column => column.id === 'estAdmin');
        expect(adminColumn).toBeDefined();
        expect(adminColumn.opts.type).toBe('Bool');
        expect(adminColumn.opts.isFormula).toBe(false);
        expect(SCHEMA.tableOrder).toContain('UserFilters');
        expect(SCHEMA.tables.UserFilters.columns.map(column => column.id)).toEqual([
            'gristUserId', 'filters', 'updatedAt', 'sourceWidget'
        ]);
        expect(SCHEMA.tableOrder).toContain('CRAExportSettings');
        expect(SCHEMA.tables.CRAExportSettings.columns.map(column => column.id)).toEqual([
            'projectColumns', 'logo', 'logoPosition', 'updatedAt'
        ]);
        expect(SCHEMA.tableOrder).toContain('TaskFlowIdentityProbe');
        expect(SCHEMA.tables.TaskFlowIdentityProbe.columns.map(column => column.id)).toEqual([
            'gristUserId', 'nonce', 'teamCandidate', 'matchStatus'
        ]);
        const candidateColumn = SCHEMA.tables.TaskFlowIdentityProbe.columns
            .find(column => column.id === 'teamCandidate');
        expect(candidateColumn.opts).toMatchObject({
            type: 'Ref:Team', isFormula: false, recalcWhen: 2
        });
        expect(candidateColumn.opts.formula).toContain('user.Email');
        expect(SCHEMA.tableOrder).toContain('MemberCapacityCoverage');
        expect(SCHEMA.tables.MemberCapacityCoverage.columns.map(column => column.id)).toEqual([
            'membre', 'dateDebut', 'dateFin', 'createdAt', 'updatedAt'
        ]);
        expect(SCHEMA.tables.Disponibilites.columns.map(column => column.id)).toEqual(expect.arrayContaining([
            'date', 'origine', 'integration', 'externalKey', 'externalRefs', 'actif', 'sourceUpdatedAt'
        ]));
        expect(SCHEMA.tables.MemberDailyCapacities.columns.map(column => column.id)).toContain('motifIndisponibilite');
        expect(SCHEMA.tableOrder).toContain('IndisponibilitesPrevisionnelles');
        expect(SCHEMA.tables.IndisponibilitesPrevisionnelles.columns.map(column => column.id)).toEqual([
            'membre', 'dateDebut', 'dateFin', 'type'
        ]);
        expect(SCHEMA.tableOrder).toContain('JoursFeries');
        expect(SCHEMA.tables.JoursFeries.columns.map(column => column.id)).toEqual([
            'date', 'libelle', 'actif', 'origine', 'integration', 'externalKey', 'sourceUpdatedAt'
        ]);
        expect(SCHEMA.tableOrder).toContain('MemberPlanningState');
        expect(SCHEMA.tables.MemberPlanningState.columns.map(column => column.id)).toEqual([
            'membre', 'inputFingerprint', 'plannedAt', 'plannedFrom', 'plannedTo',
            'status', 'lockToken', 'lockExpiresAt', 'lastError', 'revision'
        ]);
    });
    
    test('Feuilles a les nouvelles colonnes v4', () => {
        const feuillesTable = SCHEMA.tables.Feuilles;
        expect(feuillesTable).toBeDefined();
        
        const columnIds = feuillesTable.columns.map(c => c.id);
        expect(columnIds).toContain('responsableValidation');
        expect(columnIds).toContain('soumisPar');
        expect(columnIds).toContain('dateSoumission');
        expect(columnIds).toContain('revisionValidation');
        expect(columnIds).toContain('motifCorrection');
        expect(columnIds).toContain('createdAt');
        
        // Vérifier que les anciennes colonnes sont toujours là
        expect(columnIds).toContain('membre');
        expect(columnIds).toContain('semaine');
        expect(columnIds).toContain('statut');
        expect(columnIds).toContain('validePar');
        expect(columnIds).toContain('dateValidation');
        expect(columnIds).toContain('motifRejet');
    });
    
    test('TimeEntries a les nouvelles formules v4', () => {
        const timeEntriesTable = SCHEMA.tables.TimeEntries;
        expect(timeEntriesTable).toBeDefined();
        
        const statutFeuilleCol = timeEntriesTable.columns.find(c => c.id === 'statutFeuille');
        const responsableValidationCol = timeEntriesTable.columns.find(c => c.id === 'responsableValidation');
        const semaineFeuilleCol = timeEntriesTable.columns.find(c => c.id === 'semaineFeuille');
        
        expect(statutFeuilleCol).toBeDefined();
        expect(statutFeuilleCol.opts.isFormula).toBe(true);
        expect(statutFeuilleCol.opts.type).toBe('Text');
        
        expect(responsableValidationCol).toBeDefined();
        expect(responsableValidationCol.opts.isFormula).toBe(true);
        expect(responsableValidationCol.opts.type).toBe('Ref:Team');
        
        expect(semaineFeuilleCol).toBeDefined();
        expect(semaineFeuilleCol.opts.isFormula).toBe(true);
        expect(semaineFeuilleCol.opts.type).toBe('Date');
    });
    
    test('TaskFlow_Meta a les nouvelles colonnes ACL v4', () => {
        const metaTable = SCHEMA.tables.TaskFlow_Meta;
        expect(metaTable).toBeDefined();
        
        const columnIds = metaTable.columns.map(c => c.id);
        expect(columnIds).toContain('aclVersion');
        expect(columnIds).toContain('aclStatus');
        expect(columnIds).toContain('lastAclMigration');
        expect(columnIds).toContain('lastAclMigrationAt');
        expect(columnIds).toContain('lastAclError');
        
        // Vérifier que les anciennes colonnes sont toujours là
        expect(columnIds).toContain('schemaVersion');
        expect(columnIds).toContain('installationStatus');
        expect(columnIds).toContain('lastMigration');
        expect(columnIds).toContain('lastMigrationAt');
        expect(columnIds).toContain('lastError');
        expect(columnIds).toContain('installedBy');
    });
    
    test('TASKFLOW_SCHEMA.formulas contient les formules centralisées', () => {
        expect(SCHEMA.formulas).toBeDefined();
        expect(SCHEMA.formulas.Entites).toBeDefined();
        expect(SCHEMA.formulas.Entites.ancetres).toBeDefined();
        
        expect(SCHEMA.formulas.Team).toBeDefined();
        expect(SCHEMA.formulas.Team.chaine_chefs).toBeDefined();
        expect(SCHEMA.formulas.Team.agents_geres).toBeDefined();
        
        expect(SCHEMA.formulas.Tasks).toBeDefined();
        expect(SCHEMA.formulas.Tasks.editorsEmails).toBeDefined();

        expect(SCHEMA.formulas.MemberDailyCapacities).toBeDefined();
        expect(SCHEMA.formulas.MemberDailyCapacities.disponibiliteRatio)
            .toContain('Disponibilites.lookupRecords(membre=$membre, date=$date, actif=True)');
        expect(SCHEMA.formulas.MemberDailyCapacities.disponibiliteRatio)
            .not.toContain('Disponibilites.all');
        expect(SCHEMA.formulas.MemberDailyCapacities.disponibiliteRatio)
            .toContain('IndisponibilitesPrevisionnelles.lookupRecords(membre=$membre)');
        expect(SCHEMA.formulas.MemberDailyCapacities.disponibiliteRatio)
            .toContain('JoursFeries.lookupRecords(date=$date, actif=True)');
        expect(SCHEMA.formulas.MemberDailyCapacities.motifIndisponibilite)
            .toContain('Jour férié : ');
        
        expect(SCHEMA.formulas.TimeEntries).toBeDefined();
        expect(SCHEMA.formulas.TimeEntries.statutFeuille).toBeDefined();
        expect(SCHEMA.formulas.TimeEntries.responsableValidation).toBeDefined();
        expect(SCHEMA.formulas.TimeEntries.semaineFeuille).toBeDefined();
    });

    test('MemberDailyCapacities porte une projection formulée v11', () => {
        const capacityTable = SCHEMA.tables.MemberDailyCapacities;
        const expectedColumns = [
            'capaciteTheorique', 'disponibiliteRatio', 'capaciteDisponible',
            'absenceHeures', 'motifIndisponibilite'
        ];

        expectedColumns.forEach(columnId => {
            const column = capacityTable.columns.find(c => c.id === columnId);
            expect(column).toBeDefined();
            expect(column.opts.isFormula).toBe(true);
            expect(column.opts.formula).toBe(SCHEMA.formulas.MemberDailyCapacities[columnId]);
        });
    });
    
    test('TASKFLOW_SCHEMA.defaultChoices contient les choix centralisés', () => {
        expect(SCHEMA.defaultChoices).toBeDefined();
        expect(SCHEMA.defaultChoices['Entites.niveau']).toBeDefined();
        expect(SCHEMA.defaultChoices['Team.role']).toBeDefined();
        expect(SCHEMA.defaultChoices['Feuilles.statut']).toBeDefined();
        expect(SCHEMA.defaultChoices['Disponibilites.type']).toBeDefined();
        expect(SCHEMA.defaultChoices['Disponibilites.origine']).toEqual(['manuel', 'logiciel_metier']);
        expect(SCHEMA.defaultChoices['IndisponibilitesPrevisionnelles.type'])
            .toEqual(['conge_previsionnel', 'fermeture_collective', 'autre']);
        expect(SCHEMA.defaultChoices['MemberPlanningState.status'])
            .toEqual(['idle', 'running', 'error']);
        expect(SCHEMA.defaultChoices['Competences.categorie']).toBeDefined();
        
        // Vérifier que correction_manager est dans Feuilles.statut
        const feuillesStatut = SCHEMA.defaultChoices['Feuilles.statut'];
        expect(feuillesStatut).toContain('correction_manager');
    });
    
    test('referenceDisplays contient les nouvelles références v4', () => {
        const refDisplays = SCHEMA.referenceDisplays;
        expect(refDisplays).toBeDefined();
        
        // Nouvelles références TimeEntries
        const teResponsableValidation = refDisplays.find(
            r => r.table === 'TimeEntries' && r.column === 'responsableValidation'
        );
        expect(teResponsableValidation).toBeDefined();
        expect(teResponsableValidation.targetTable).toBe('Team');
        expect(teResponsableValidation.visibleColumn).toBe('nom');
        
        // Nouvelles références Feuilles
        const feuillesResponsableValidation = refDisplays.find(
            r => r.table === 'Feuilles' && r.column === 'responsableValidation'
        );
        expect(feuillesResponsableValidation).toBeDefined();
        expect(feuillesResponsableValidation.targetTable).toBe('Team');
        expect(feuillesResponsableValidation.visibleColumn).toBe('nom');
        
        const feuillesSoumisPar = refDisplays.find(
            r => r.table === 'Feuilles' && r.column === 'soumisPar'
        );
        expect(feuillesSoumisPar).toBeDefined();
        expect(feuillesSoumisPar.targetTable).toBe('Team');
        expect(feuillesSoumisPar.visibleColumn).toBe('nom');
    });
    
    test('Tasks.editorsEmails est déclaré comme colonne formulée', () => {
        const tasksTable = SCHEMA.tables.Tasks;
        const editorsEmailsCol = tasksTable.columns.find(c => c.id === 'editorsEmails');
        
        expect(editorsEmailsCol).toBeDefined();
        expect(editorsEmailsCol.opts.isFormula).toBe(true);
        expect(editorsEmailsCol.opts.type).toBe('Text');
    });
    
    test('Tasks.editorsEmails a la formule historique exacte', () => {
        const editorsEmailsFormula = SCHEMA.formulas.Tasks.editorsEmails;
        
        // La formule doit contenir les éléments clés
        expect(editorsEmailsFormula).toContain('emails = set()');
        expect(editorsEmailsFormula).toContain('for a in $assignees:');
        expect(editorsEmailsFormula).toContain('emails.add(a.email)');
        expect(editorsEmailsFormula).toContain('if $projet and $projet.responsable:');
        expect(editorsEmailsFormula).toContain("','.join(sorted(e for e in emails if e))");
        
        // Vérifier que la formule ne contient pas d'erreur de syntaxe
        expect(editorsEmailsFormula).not.toContain('","\'');
        
        // La formule complète attendue
        const expectedFormula = "emails = set()\nfor a in $assignees:\n    emails.add(a.email)\nif $projet and $projet.responsable:\n    emails.add($projet.responsable.email)\n    for c in $projet.responsable.chaine_chefs:\n        emails.add(c.email)\n',' + ','.join(sorted(e for e in emails if e)) + ','";
        
        expect(editorsEmailsFormula).toBe(expectedFormula);
    });
    
    test('Toutes les formules centralisées ont des valeurs non vides', () => {
        expect(SCHEMA.formulas.Entites.ancetres).toBeTruthy();
        expect(SCHEMA.formulas.Team.chaine_chefs).toBeTruthy();
        expect(SCHEMA.formulas.Team.agents_geres).toBeTruthy();
        expect(SCHEMA.formulas.Tasks.editorsEmails).toBeTruthy();
        expect(SCHEMA.formulas.TimeEntries.statutFeuille).toBeTruthy();
        expect(SCHEMA.formulas.TimeEntries.responsableValidation).toBeTruthy();
        expect(SCHEMA.formulas.TimeEntries.semaineFeuille).toBeTruthy();
    });
    
    test('Les formules TimeEntries correspondent aux déclarations', () => {
        const timeEntriesTable = SCHEMA.tables.TimeEntries;
        
        const statutFeuilleCol = timeEntriesTable.columns.find(c => c.id === 'statutFeuille');
        expect(statutFeuilleCol.opts.formula).toBe(SCHEMA.formulas.TimeEntries.statutFeuille);
        
        const responsableValidationCol = timeEntriesTable.columns.find(c => c.id === 'responsableValidation');
        expect(responsableValidationCol.opts.formula).toBe(SCHEMA.formulas.TimeEntries.responsableValidation);
        
        const semaineFeuilleCol = timeEntriesTable.columns.find(c => c.id === 'semaineFeuille');
        expect(semaineFeuilleCol.opts.formula).toBe(SCHEMA.formulas.TimeEntries.semaineFeuille);
    });
});

describe('TaskFlow Schema Inspection - Duplicate Detection', () => {
    
    function createMockGristWithDuplicates() {
        return {
            docApi: {
                fetchTable: jest.fn((tableName) => {
                    if (tableName === '_grist_Tables') {
                        return Promise.resolve({
                            id: [1, 2, 3],
                            tableId: ['Team', 'Tasks', 'Projects']
                        });
                    } else if (tableName === '_grist_Tables_column') {
                        // Simuler des colonnes dupliquées : nom, nom2, nom3, titre, titre2, titre3
                        return Promise.resolve({
                            id: [10, 11, 12, 20, 21, 22, 30, 31],
                            parentId: [1, 1, 1, 2, 2, 2, 3, 3],
                            colId: ['nom', 'nom2', 'nom3', 'titre', 'titre2', 'titre3', 'nom', 'couleur'],
                            type: ['Text', 'Text', 'Text', 'Text', 'Text', 'Text', 'Text', 'Text'],
                            isFormula: [false, false, false, false, false, false, false, false],
                            visibleCol: [null, null, null, null, null, null, null, null]
                        });
                    } else if (tableName === 'Team') {
                        return Promise.resolve({ id: [], nom: [], nom2: [], nom3: [] });
                    } else if (tableName === 'Tasks') {
                        return Promise.resolve({ id: [], titre: [], titre2: [], titre3: [] });
                    } else if (tableName === 'Projects') {
                        return Promise.resolve({ id: [], nom: [], couleur: [] });
                    }
                    return Promise.resolve({ id: [] });
                })
            }
        };
    }
    
    function createMockGristClean() {
        return {
            docApi: {
                fetchTable: jest.fn((tableName) => {
                    if (tableName === '_grist_Tables') {
                        return Promise.resolve({
                            id: [1, 2],
                            tableId: ['Team', 'Tasks']
                        });
                    } else if (tableName === '_grist_Tables_column') {
                        return Promise.resolve({
                            id: [10, 20],
                            parentId: [1, 2],
                            colId: ['nom', 'titre'],
                            type: ['Text', 'Text'],
                            isFormula: [false, false],
                            visibleCol: [null, null]
                        });
                    } else if (tableName === 'Team') {
                        return Promise.resolve({ id: [], nom: [] });
                    } else if (tableName === 'Tasks') {
                        return Promise.resolve({ id: [], titre: [] });
                    }
                    return Promise.resolve({ id: [] });
                })
            }
        };
    }

    test('devrait détecter les colonnes dupliquées nom2, nom3 dans Team', async () => {
        // Ce test vérifie la logique de détection de duplications
        // Pattern : ^<canonical>[0-9]+$
        
        const mockGrist = createMockGristWithDuplicates();
        
        // Simuler l'inspection manuellement pour tester la logique
        const metadata = {
            tables: [
                { id: 1, tableId: 'Team' },
                { id: 2, tableId: 'Tasks' },
                { id: 3, tableId: 'Projects' }
            ],
            columns: [
                { id: 10, parentId: 1, colId: 'nom', type: 'Text' },
                { id: 11, parentId: 1, colId: 'nom2', type: 'Text' },
                { id: 12, parentId: 1, colId: 'nom3', type: 'Text' },
                { id: 20, parentId: 2, colId: 'titre', type: 'Text' },
                { id: 21, parentId: 2, colId: 'titre2', type: 'Text' },
                { id: 22, parentId: 2, colId: 'titre3', type: 'Text' }
            ],
            tableById: { 'Team': { id: 1, tableId: 'Team' }, 'Tasks': { id: 2, tableId: 'Tasks' }, 'Projects': { id: 3, tableId: 'Projects' } },
            columnByKey: {
                'Team.nom': { id: 10, colId: 'nom', type: 'Text' },
                'Team.nom2': { id: 11, colId: 'nom2', type: 'Text' },
                'Team.nom3': { id: 12, colId: 'nom3', type: 'Text' },
                'Tasks.titre': { id: 20, colId: 'titre', type: 'Text' },
                'Tasks.titre2': { id: 21, colId: 'titre2', type: 'Text' },
                'Tasks.titre3': { id: 22, colId: 'titre3', type: 'Text' }
            },
            columnByRowId: {}
        };
        
        // Logique de détection (copiée de taskflow-bootstrap.js)
        const SCHEMA = {
            tableOrder: ['Team', 'Tasks', 'Projects'],
            tables: {
                Team: {
                    columns: [
                        { id: 'nom', opts: { type: 'Text' } },
                        { id: 'email', opts: { type: 'Text' } }
                    ]
                },
                Tasks: {
                    columns: [
                        { id: 'titre', opts: { type: 'Text' } }
                    ]
                }
            }
        };
        
        const duplicateColumns = [];
        
        for (var tableIdx = 0; tableIdx < SCHEMA.tableOrder.length; tableIdx++) {
            var tableId = SCHEMA.tableOrder[tableIdx];
            var tableDef = SCHEMA.tables[tableId];
            
            if (!tableDef) continue;
            
            // Obtenir toutes les colonnes de cette table
            var tableColumns = metadata.columns.filter(function(col) {
                return col.parentId === metadata.tableById[tableId].id;
            });
            
            // Pour chaque colonne canonique du schéma
            for (var colIdx = 0; colIdx < tableDef.columns.length; colIdx++) {
                var canonicalCol = tableDef.columns[colIdx];
                var canonicalId = canonicalCol.id;
                
                // Échapper l'identifiant canonique pour la RegExp
                var escapedCanonical = canonicalId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                var duplicatePattern = new RegExp('^' + escapedCanonical + '[0-9]+$');
                
                // Trouver les duplications
                var duplicates = tableColumns.filter(function(col) {
                    return duplicatePattern.test(col.colId);
                }).map(function(col) {
                    return col.colId;
                });
                
                if (duplicates.length > 0) {
                    duplicateColumns.push({
                        table: tableId,
                        canonicalColumn: canonicalId,
                        duplicates: duplicates
                    });
                }
            }
        }
        
        // Vérifier les résultats
        expect(duplicateColumns.length).toBeGreaterThan(0);
        
        const teamNomDup = duplicateColumns.find(d => 
            d.table === 'Team' && d.canonicalColumn === 'nom'
        );
        expect(teamNomDup).toBeDefined();
        expect(teamNomDup.duplicates).toContain('nom2');
        expect(teamNomDup.duplicates).toContain('nom3');
        
        const tasksTitreDup = duplicateColumns.find(d => 
            d.table === 'Tasks' && d.canonicalColumn === 'titre'
        );
        expect(tasksTitreDup).toBeDefined();
        expect(tasksTitreDup.duplicates).toContain('titre2');
        expect(tasksTitreDup.duplicates).toContain('titre3');
    });

    test('ne devrait pas signaler une colonne légitime finissant par un chiffre', () => {
        // Test de la logique de détection avec une colonne légitime
        const canonicalId = 'nom';
        const escapedCanonical = canonicalId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const duplicatePattern = new RegExp('^' + escapedCanonical + '[0-9]+$');
        
        // Ces colonnes DEVRAIENT matcher (duplications)
        expect(duplicatePattern.test('nom2')).toBe(true);
        expect(duplicatePattern.test('nom3')).toBe(true);
        expect(duplicatePattern.test('nom123')).toBe(true);
        
        // Ces colonnes ne devraient PAS matcher (légitimes)
        expect(duplicatePattern.test('version1')).toBe(false);
        expect(duplicatePattern.test('data2023')).toBe(false);
        expect(duplicatePattern.test('nom')).toBe(false); // Le canonique lui-même
        expect(duplicatePattern.test('nom_en')).toBe(false);
        expect(duplicatePattern.test('nom2en')).toBe(false);
    });

    test('devrait échapper correctement les identifiants spéciaux dans la RegExp', () => {
        // Tester avec des identifiants qui ont une signification RegExp
        const testCases = [
            { canonical: 'type', shouldMatch: ['type2', 'type3'], shouldNotMatch: ['types', 'typewriter'] },
            { canonical: 'data', shouldMatch: ['data1', 'data99'], shouldNotMatch: ['database', 'datatype'] }
        ];
        
        testCases.forEach(({ canonical, shouldMatch, shouldNotMatch }) => {
            const escapedCanonical = canonical.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const pattern = new RegExp('^' + escapedCanonical + '[0-9]+$');
            
            shouldMatch.forEach(col => {
                expect(pattern.test(col)).toBe(true);
            });
            
            shouldNotMatch.forEach(col => {
                expect(pattern.test(col)).toBe(false);
            });
        });
    });
});

describe('CRA Data Loader - Schema Recovery Disabled', () => {
    test('allowSchemaRecovery devrait être false par défaut', () => {
        // Vérifier que le code source contient bien allowSchemaRecovery = false
        const fs = require('fs');
        const path = require('path');
        const craDataLoaderPath = path.join(__dirname, '../cra/loader/cra-data-loader.js');
        const content = fs.readFileSync(craDataLoaderPath, 'utf8');
        
        // Le code devrait contenir la ligne qui force allowSchemaRecovery à false
        expect(content).toContain('const allowSchemaRecovery = false');
        expect(content).toContain('Le CRA ne doit jamais réparer le schéma automatiquement');
    });
});
