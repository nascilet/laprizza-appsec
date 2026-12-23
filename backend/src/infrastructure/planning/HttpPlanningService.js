const PlanningService = require('../../application/interfaces/PlanningService');
const PlanningError = require('../../application/errors/PlanningError');
const { scheduleResultProblems } = require('./planningContract');
const { currentCorrelationId } = require('../../application/correlation/requestContext');

const { KINDS } = PlanningError;

// Planning service statuses that are reported to the client as planning errors.
const KIND_BY_STATUS = {
    400: KINDS.INVALID_INPUT,
    404: KINDS.NOT_FOUND,
    422: KINDS.MISSING_INFORMATION,
    503: KINDS.UNAVAILABLE
};

const DEFAULT_TIMEOUT_MS = 30000;

// Time allowed on top of an exhaustive search budget for reading the snapshot
// and answering.
const SCHEDULE_MARGIN_MS = 5000;

class HttpPlanningService extends PlanningService {
    // AA08: the back end authenticates itself to the planning service with
    // its own service identity (PLANNING_SERVICE_TOKEN). It is distinct from
    // BACKEND_SERVICE_TOKEN, which the planning service uses to read data, so
    // each direction has the least privilege and can be rotated separately.
    constructor(
        baseUrl = process.env.PLANNING_SERVICE_URL,
        timeoutMs = Number(process.env.PLANNING_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
        serviceToken = process.env.PLANNING_SERVICE_TOKEN
    ) {
        super();
        this.baseUrl = baseUrl;
        this.timeoutMs = timeoutMs;
        this.serviceToken = serviceToken;
    }

    calculateBom(request) {
        return this.post('/bom', request);
    }

    calculateRequirements(request) {
        return this.post('/planning', request);
    }

    // The result is checked against the shared contract before anything
    // else uses it: an invalid result never reaches the SPA or the viewer.
    async schedule(request) {
        if (request.baseline) {
            const baselineProblems = scheduleResultProblems(request.baseline);

            if (baselineProblems.length > 0) {
                throw new PlanningError(
                    KINDS.INVALID_INPUT,
                    'INVALID_BASELINE',
                    'O plano anterior (baseline) não cumpre o contrato de planeamento.',
                    baselineProblems.map(problem => ({ ...problem, code: 'INVALID_BASELINE', path: `/baseline${problem.path === '/' ? '' : problem.path}` }))
                );
            }
        }

        const budget = request.computationBudget?.maxMillis ?? 0;
        const result = await this.post('/schedule', request, Math.max(this.timeoutMs, budget + SCHEDULE_MARGIN_MS));
        const problems = scheduleResultProblems(result);

        if (problems.length > 0) {
            throw new PlanningError(
                KINDS.CONTRACT_VIOLATION,
                'PLANNING_CONTRACT_VIOLATION',
                'O serviço de planeamento devolveu um resultado que não cumpre o contrato de planeamento.',
                problems
            );
        }

        return result;
    }

    async post(path, body, timeoutMs = this.timeoutMs) {
        let response;
        let reply;
        // AA09 (ADR-0037): the AI service forwards it when it reads back.
        const correlationId = currentCorrelationId();

        try {
            response = await fetch(`${this.baseUrl}${path}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(this.serviceToken ? { Authorization: `Bearer ${this.serviceToken}` } : {}),
                    ...(correlationId ? { 'X-Correlation-Id': correlationId } : {})
                },
                body: JSON.stringify(body),
                signal: AbortSignal.timeout(timeoutMs)
            });

            reply = await response.json();
        } catch {
            throw new PlanningError(
                KINDS.UNAVAILABLE,
                'PLANNING_UNAVAILABLE',
                'O serviço de planeamento não está disponível.'
            );
        }

        if (response.ok) {
            return reply;
        }

        // A rejected or missing service identity is a configuration problem of
        // the deployment, reported to clients as the service being unavailable.
        if (response.status === 401 || (response.status === 503 && reply.code === 'SERVICE_TOKEN_NOT_CONFIGURED')) {
            console.error(`Planning service rejected the back-end service identity (${response.status} ${reply.code}).`);

            throw new PlanningError(
                KINDS.UNAVAILABLE,
                'PLANNING_SERVICE_UNAUTHORIZED',
                'O serviço de planeamento não está disponível.'
            );
        }

        if (KIND_BY_STATUS[response.status]) {
            throw new PlanningError(
                KIND_BY_STATUS[response.status],
                reply.code,
                reply.message,
                reply.problems ?? reply.details
            );
        }

        throw new Error(
            `Planning service answered ${response.status} to POST ${path}: ${reply.message}`
        );
    }
}

module.exports = HttpPlanningService;
