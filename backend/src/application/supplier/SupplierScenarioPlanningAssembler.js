// AI06: converts a confirmed SupplierScenario into the offer records read by
// the Prolog planning service (planning_handler.pl parse_offer/2).
//
//   SupplierOffer      ->  Prolog offer
//   productId          ->  itemId
//   supplierId         ->  supplierId
//   stockUnits         ->  packageSize   (stock units covered by the price)
//   priceEur           ->  packagePrice
//   leadTimeDays       ->  leadDays
//   supplyLimit        ->  availablePackages = floor(supplyLimit / stockUnits),
//                          omitted when not stated (unknown capacity, AI02)
class SupplierScenarioPlanningAssembler {
    toPlanningOffers(scenario) {
        return scenario.offers.map(offer => {
            const record = {
                offerId: `${offer.supplierId}:${offer.productId}`,
                itemId: offer.productId,
                supplierId: offer.supplierId,
                packageSize: offer.stockUnits,
                packagePrice: offer.priceEur,
                leadDays: offer.leadTimeDays
            };

            if (offer.supplyLimit !== null) {
                record.availablePackages = Math.floor(offer.supplyLimit / offer.stockUnits);
            }

            return record;
        });
    }

    toPlanningDataset(scenario) {
        return {
            // Changes with every revision, so a consumer never mixes versions.
            snapshotId: `supplier-scenario-${scenario.id}-v${scenario.version}`,
            version: scenario.version,
            source: scenario.simulated ? 'SIMULATED' : 'ACTUAL',
            supplierScenarioId: scenario.id,
            confirmedAt: scenario.confirmedAt,
            productsWithoutOffers: scenario.productsWithoutOffers,
            data: this.toPlanningOffers(scenario)
        };
    }
}

module.exports = SupplierScenarioPlanningAssembler;
