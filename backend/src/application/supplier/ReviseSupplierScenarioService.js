const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');
const buildSupplierScenario = require('./buildSupplierScenario');
const {
    requireExplicitConfirmation,
    requireConfirmingUser
} = require('./requireExplicitConfirmation');

// Replaces a scenario with a new confirmed version. An invalid revision is
// rejected and the previous valid version stays in use (WEB07).
class ReviseSupplierScenarioService {
    constructor({
        supplierRepository,
        supplierScenarioRepository,
        supplierScenarioReferenceValidator,
        transactionManager
    }) {
        this.supplierRepository = supplierRepository;
        this.supplierScenarioRepository = supplierScenarioRepository;
        this.referenceValidator = supplierScenarioReferenceValidator;
        this.transactionManager = transactionManager;
    }

    async execute(
        id,
        { confirmed, expectedVersion, scenario: document } = {},
        { userId } = {},
        now = new Date()
    ) {
        requireExplicitConfirmation(confirmed);
        requireConfirmingUser(userId);

        const current = await this.supplierScenarioRepository.findById(id);

        if (!current) {
            throw new NotFoundError('Cenário de fornecedores não encontrado.');
        }

        if (expectedVersion !== undefined && expectedVersion !== current.version) {
            throw new ConflictError(
                `O cenário foi alterado entretanto (versão atual: ${current.version}).`
            );
        }

        const { scenario, suppliers } =
            await buildSupplierScenario(document, this.referenceValidator, current);

        scenario.confirm(userId, now);

        const saved = await this.transactionManager.runInTransaction(async transaction => {
            await this.supplierRepository.upsertMany(suppliers, transaction);

            return this.supplierScenarioRepository.replace(
                scenario,
                current.version,
                transaction
            );
        });

        if (!saved) {
            throw new ConflictError('O cenário foi alterado entretanto. Recarregue e tente de novo.');
        }

        return saved;
    }
}

module.exports = ReviseSupplierScenarioService;
