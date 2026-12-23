:- use_module(library(plunit)).
:- use_module('../src/application/calculate_bom').
:- use_module('../src/application/plan_requirements').

:- begin_tests(planning_use_cases).

% In-memory implementation of the snapshot port. Matching the input ID
% checks that the use cases pass the requested ID to their source.
test_snapshot("execution-1", _{
    snapshotId: "test-snapshot",
    source: "ACTUAL",
    forecasts: [_{type:"pizza", date:"2026-11-25", product:"marg", size:"m",
                  quantity:2, orderId:"order-1"}],
    bom: [_{type:"assembly", itemId:"marg_m",
            components:[_{itemId:"flour", quantity:100}]},
          _{type:"raw", itemId:"flour"}],
    stock: [_{itemId:"flour", quantity:500}],
    deliveries: [],
    offers: [],
    itemUnits: [_{itemId:"flour", unit:"g"}]
}).

test(bom_calculates_from_injected_snapshot) :-
    bom_calculate(test_snapshot, _{scenarioId:"execution-1", orderIds:["order-1"]}, Result),
    assertion(Result.calculation.snapshotId == "test-snapshot"),
    assertion(Result.calculation.simulation == false),
    Result.items = [Flour],
    assertion(Flour.itemId == flour),
    assertion(Flour.withdrawn == 200),
    assertion(Flour.remaining == 300).

test(requirements_calculate_from_injected_snapshot) :-
    plan_requirements(test_snapshot, "execution-1", "2026-11-20", Result),
    assertion(Result.snapshotId == "test-snapshot"),
    assertion(Result.simulation == false),
    assertion(Result.planStatus == "COMPLETE"),
    assertion(Result.purchaseProposals == []).

:- end_tests(planning_use_cases).
