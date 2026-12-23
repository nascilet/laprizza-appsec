'use strict';

const createInvitationRoutes = require('../routes/invitation.routes');
const createUserRoutes = require('../routes/user.routes');
const createPasswordResetRoutes = require('../routes/passwordReset.routes');
const createGoogleRoutes = require('../routes/google.routes');
const createCustomerRoutes = require('../routes/customer.routes');
const createProductCategoryRoutes = require('../routes/productCategory.routes');
const createPizzaComponentTypeRoutes = require('../routes/pizzaComponentType.routes');
const createAllergenRoutes = require('../routes/allergen.routes');
const createProductRouter = require('../routes/product.routes');
const createPizzaSizeRoutes = require('../routes/pizzaSize.routes');
const createComponentSizeConfigurationRoutes = require('../routes/componentSizeConfiguration.routes');
const createStockRouter = require('../routes/stock.routes');
const createPredefinedPizzaRoutes = require('../routes/predefinedPizza.routes');
const createCatalogueRoutes = require('../routes/catalogue.routes');
const createKitchenConfigurationRoutes = require('../routes/kitchenConfiguration.routes');
const createSharedResourceRoutes = require('../routes/sharedResource.routes');
const createPlanningRoutes = require('../routes/planning.routes');
const createPlanningCalculationRoutes = require('../routes/planningCalculation.routes');
const createConsumptionForecastRoutes = require('../routes/consumptionForecast.routes');
const createPlanningExportRoutes = require('../routes/planningExport.routes');
const createPlanningExecutionRoutes = require('../routes/planningExecution.routes');
const createBomCalculationRoutes = require('../routes/bomCalculation.routes');
const createProductImageRoutes = require('../routes/productImage.routes');
const createSupplierRoutes = require('../routes/supplier.routes');
const createSupplierScenarioRoutes = require('../routes/supplierScenario.routes');
const createOrderRoutes = require('../routes/order.routes');
const createPreparationQueueRoutes = require('../routes/preparationQueue.routes');
const createKitchenResourceRoutes = require('../routes/kitchenResource.routes');
const createPreparationTimingRulesRoutes = require('../routes/preparationTimingRules.routes');
const createPreparationScheduleRoutes = require('../routes/preparationSchedule.routes');
const createPreparationPlanRoutes = require('../routes/preparationPlan.routes');
const createPreparationExecutionRoutes = require('../routes/preparationExecution.routes');
const createSecurityEventRoutes = require('../routes/securityEvent.routes');

const sharedResourceUpload = require('../middleware/sharedResourceUpload.middleware');

// Mounted in this order.
const ROUTES = Object.freeze([
    { path: '/api/invitations', router: ({ invitationController, routeGuards }) => createInvitationRoutes(invitationController, routeGuards) },
    { path: '/api', router: ({ userController, routeGuards }) => createUserRoutes(userController, routeGuards) },
    { path: '/api', router: ({ passwordResetController }) => createPasswordResetRoutes(passwordResetController) },
    { path: '/api', router: ({ googleAuthController }) => createGoogleRoutes(googleAuthController) },
    { path: '/api/customers', router: ({ customerController, routeGuards }) => createCustomerRoutes(customerController, routeGuards) },
    { path: '/api', router: ({ productCategoryController, routeGuards }) => createProductCategoryRoutes(productCategoryController, routeGuards) },
    { path: '/api/pizza-component-types', router: ({ pizzaComponentTypeController, routeGuards }) => createPizzaComponentTypeRoutes(pizzaComponentTypeController, routeGuards) },
    { path: '/api', router: ({ allergenController, routeGuards }) => createAllergenRoutes(allergenController, routeGuards) },
    // Before /api/products, whose router requires a Manager for every request.
    { path: '/api', router: ({ productImageController, routeGuards }) => createProductImageRoutes(productImageController, routeGuards) },
    { path: '/api/products', router: ({ productController, routeGuards }) => createProductRouter(productController, routeGuards) },
    { path: '/api', router: ({ pizzaSizeController, routeGuards }) => createPizzaSizeRoutes(pizzaSizeController, routeGuards) },
    { path: '/api', router: ({ componentSizeConfigurationController, routeGuards }) => createComponentSizeConfigurationRoutes(componentSizeConfigurationController, routeGuards) },
    { path: '/api/stock', router: ({ stockController, routeGuards }) => createStockRouter(stockController, routeGuards) },
    { path: '/api', router: ({ predefinedPizzaController, routeGuards }) => createPredefinedPizzaRoutes(predefinedPizzaController, routeGuards) },
    { path: '/api', router: ({ catalogueController }) => createCatalogueRoutes(catalogueController) },
    { path: '/api/kitchen-configurations', router: ({ kitchenConfigurationController, routeGuards }) => createKitchenConfigurationRoutes(kitchenConfigurationController, routeGuards) },
    { path: '/api/shared-resources', router: ({ sharedResourceController, routeGuards }) => createSharedResourceRoutes(sharedResourceController, routeGuards, sharedResourceUpload) },
    { path: '/api/consumption-forecasts', router: ({ consumptionForecastController, routeGuards }) => createConsumptionForecastRoutes(consumptionForecastController, routeGuards) },
    { path: '/api/planning-exports', router: ({ planningExportController, routeGuards }) => createPlanningExportRoutes(planningExportController, routeGuards) },
    { path: '/api', router: ({ planningExecutionController, routeGuards }) => createPlanningExecutionRoutes(planningExecutionController, routeGuards) },
    { path: '/api/bom-calculations', router: ({ bomCalculationController, routeGuards }) => createBomCalculationRoutes(bomCalculationController, routeGuards) },
    { path: '/api/suppliers', router: ({ supplierController, routeGuards }) => createSupplierRoutes(supplierController, routeGuards) },
    { path: '/api/supplier-scenarios', router: ({ supplierScenarioController, routeGuards }) => createSupplierScenarioRoutes(supplierScenarioController, routeGuards) },
    { path: '/api', router: ({ orderController, routeGuards, orderRateLimitMiddleware }) => createOrderRoutes(orderController, routeGuards, orderRateLimitMiddleware) },
    { path: '/api/preparation-queue', router: ({ preparationQueueController, routeGuards }) => createPreparationQueueRoutes(preparationQueueController, routeGuards) },
    { path: '/api/kitchen-resources', router: ({ kitchenResourceController, routeGuards }) => createKitchenResourceRoutes(kitchenResourceController, routeGuards) },
    { path: '/api/preparation-timing-rules', router: ({ preparationTimingRulesController, routeGuards }) => createPreparationTimingRulesRoutes(preparationTimingRulesController, routeGuards) },
    { path: '/api/planning/calculations', router: ({ planningController, routeGuards }) => createPlanningCalculationRoutes(planningController, routeGuards) },
    { path: '/api/planning/schedules', router: ({ preparationScheduleController, routeGuards }) => createPreparationScheduleRoutes(preparationScheduleController, routeGuards) },
    { path: '/api/preparation-plans', router: ({ preparationPlanController, routeGuards }) => createPreparationPlanRoutes(preparationPlanController, routeGuards) },
    { path: '/api/preparation-executions', router: ({ preparationExecutionController, routeGuards }) => createPreparationExecutionRoutes(preparationExecutionController, routeGuards) },
    { path: '/api/security-events', router: ({ securityEventController, routeGuards }) => createSecurityEventRoutes(securityEventController, routeGuards) },
    { path: '/api/planning', router: ({ planningDatasetController, preparationQueueController, kitchenResourceController, preparationScheduleController, securityEventRecorder }) => createPlanningRoutes(planningDatasetController, preparationQueueController, kitchenResourceController, preparationScheduleController, securityEventRecorder) }
]);

function registerRoutes(app, cradle) {
    for (const { path, router } of ROUTES) {
        app.use(path, router(cradle));
    }
}

module.exports = registerRoutes;