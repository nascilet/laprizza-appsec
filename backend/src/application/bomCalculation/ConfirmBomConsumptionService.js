const ConflictError = require('../errors/ConflictError');
const NotFoundError = require('../errors/NotFoundError');

// AI01: records, through the back end, the stock consumed by actual orders.
// Only an OPERATIONAL calculation, completed, without shortages, and only
// once: the consumption is claimed atomically before any stock changes, an
// order already consumed by another confirmed calculation is refused, and the
// stock must be the one the calculation used (otherwise it is recalculated).
// Simulations never reach this point.
class ConfirmBomConsumptionService {
    constructor(bomCalculationRepository, productRepository) {
        this.bomCalculationRepository = bomCalculationRepository;
        this.productRepository = productRepository;
    }

    async execute(id, { userId = null } = {}) {
        const calculation = await this.bomCalculationRepository.findById(id);

        if (!calculation) {
            throw new NotFoundError('Cálculo BOM não encontrado.');
        }

        const blocker = calculation.consumptionBlocker();
        if (blocker) {
            throw new ConflictError(blocker);
        }

        const other = await this.bomCalculationRepository.findConfirmedByOrderIds(
            calculation.orderIds,
            calculation.id
        );
        if (other) {
            const repeated = calculation.orderIds.filter(orderId => other.orderIds.includes(orderId));
            throw new ConflictError(
                `O consumo das encomendas ${repeated.join(', ')} já foi confirmado noutro cálculo.`
            );
        }

        const snapshot = new Map(
            calculation.inputs.stockSnapshot.items.map(item => [item.productId, item.stockUnits])
        );
        const withdrawals = calculation.withdrawals;

        for (const { productId } of withdrawals) {
            const product = await this.productRepository.findById(productId);
            const current = product?.stockInformation?.stockUnits?.value ?? null;

            if (current !== snapshot.get(productId)) {
                throw new ConflictError(
                    `O stock de ${product?.name ?? productId} mudou desde o cálculo. Recalcule antes de confirmar o consumo.`
                );
            }
        }

        calculation.confirmConsumption({ confirmedBy: userId });

        if (!(await this.bomCalculationRepository.claimConsumption(calculation))) {
            throw new ConflictError('O consumo deste cálculo já foi confirmado.');
        }

        const applied = [];
        try {
            for (const { productId, quantity } of withdrawals) {
                await this.productRepository.adjustStock(productId, -quantity);
                applied.push({ productId, quantity });
            }
        } catch (error) {
            for (const { productId, quantity } of applied.reverse()) {
                await this.productRepository.adjustStock(productId, quantity);
            }
            await this.bomCalculationRepository.releaseConsumption(calculation.id);

            throw new ConflictError(
                'O stock mudou durante a confirmação; nada foi alterado. Recalcule e tente novamente.'
            );
        }

        return this.bomCalculationRepository.findById(calculation.id);
    }
}

module.exports = ConfirmBomConsumptionService;
