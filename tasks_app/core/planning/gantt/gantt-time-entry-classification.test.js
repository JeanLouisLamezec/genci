/* ============================================================================
 * Régression : les anciens zéros techniques de prévision ne sont pas du réalisé.
 * ============================================================================ */

require('../task_assignment/task-assignment-service');
const { createGanttAssignmentIntegration } = require('./gantt-task-assignment-integration');

function createHelpers() {
    const integration = createGanttAssignmentIntegration({ docApi: {} }, {
        enableAutoPlanning: false,
        logEnabled: false
    });
    return integration._helpers;
}

describe('Gantt TimeEntry classification', () => {
    test('un zéro technique hérité sur un brouillon reste supprimable', () => {
        const helpers = createHelpers();
        const result = helpers.classifyTimeEntry({
            id: 115,
            heures: 0,
            heuresPrevues: 0,
            revisionPlan: 0,
            feuille: 77,
            description: null,
            imputation: null
        }, { 77: { statut: 'brouillon' } });

        expect(result).toEqual({
            status: 'MUTABLE',
            reason: 'LEGACY_TECHNICAL_DRAFT_ZERO',
            entryId: 115
        });
    });

    test('un vrai zéro reste protégé', () => {
        const helpers = createHelpers();
        const result = helpers.classifyTimeEntry({
            id: 116,
            heures: 0,
            heuresPrevues: 0,
            revisionPlan: 1,
            feuille: 77,
            description: null,
            imputation: null
        }, { 77: { statut: 'brouillon' } });

        expect(result).toEqual({
            status: 'PROTECTED',
            reason: 'EXPLICIT_ZERO',
            entryId: 116
        });
    });

    test('un zéro avec une charge prévisionnelle reste protégé', () => {
        const helpers = createHelpers();
        const result = helpers.classifyTimeEntry({
            id: 117,
            heures: 0,
            heuresPrevues: 2,
            revisionPlan: 0,
            feuille: 77,
            description: null,
            imputation: null
        }, { 77: { statut: 'brouillon' } });

        expect(result.status).toBe('PROTECTED');
        expect(result.reason).toBe('EXPLICIT_ZERO');
    });
});
