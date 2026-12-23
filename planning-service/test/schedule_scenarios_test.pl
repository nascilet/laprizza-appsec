:- use_module(library(plunit)).
:- use_module(library(lists)).
:- use_module(library(apply)).
:- use_module(library(json)).
:- use_module('../src/scheduling/schedule').
:- use_module(schedule_fixtures).

% AI07 - Cenarios de demonstracao (AC7) e resultado no contrato v1.
%
% Os resultados esperados estao nos ficheiros do contrato e foram
% confirmados pela verificacao independente
% (docs/user-stories/AI/AI07/verification/independent_check.py).

:- begin_tests(schedule_scenarios).

contract_example(Doc) :-
    read_scenario('../../docs/contracts/preparation-planning-v1.example.json', Doc).

tie_scenario(Doc) :-
    read_scenario('../../docs/user-stories/AI/AI07/verification/scenario-small-tie.json', Doc).

run(Doc, Algorithm, Result) :-
    Request = Doc.request.put(algorithm, _{id: Algorithm, parameters: _{}}),
    schedule_snapshot(Doc.input, Request, Result).

% Compara a forma JSON (os dicts lidos e construidos tem etiquetas diferentes).
same_plan(Result, Expected) :-
    forall(member(Key, [dispatchSequence, activities, tables, objectives]),
           ( json_text(Result.Key, A), json_text(Expected.Key, B),
             assertion(A == B) )).

json_text(Value, Text) :-
    with_output_to(string(Text), json_write_dict(current_output, Value, [width(0)])).

objectives(Result, W-G-M) :-
    O = Result.objectives,
    W = O.totalTableWaitingS, G = O.totalReadinessGapS, M = O.makespanS.

% Caso com varios empregados, fornos, pizzas em simultaneo, duas mesas com
% varias pizzas e uma com uma so (o exemplo partilhado do contrato).
test(contract_example_exhaustive_matches_published_result) :-
    contract_example(Doc),
    run(Doc, "EXHAUSTIVE", Result),
    same_plan(Result, Doc.result),
    assertion(Result.algorithm.optimality == "BEST_IN_SEARCH_SPACE"),
    assertion(Result.algorithm.searchSpace.sequencesEvaluated == 720),
    assertion(Result.feasible == true).

test(contract_example_baseline) :-
    contract_example(Doc),
    run(Doc, "BASELINE", Result),
    objectives(Result, Objectives),
    assertion(Objectives == 872-23-239),
    assertion(Result.algorithm.optimality == "NOT_CLAIMED").

% Caso exaustivo pequeno: duas sequencias empatam na espera total e o
% intervalo de prontidao decide.
test(small_exhaustive_case_tie_resolved_by_readiness_gap) :-
    tie_scenario(Doc),
    run(Doc, "BASELINE", Baseline),
    run(Doc, "EXHAUSTIVE", Best),
    objectives(Baseline, WB-GB-_),
    objectives(Best, WE-GE-_),
    assertion(WB == 480), assertion(GB == 90),
    assertion(WE == 480), assertion(GE == 70),
    same_plan(Best, Doc.result).

% Todos os algoritmos usam as mesmas duracoes.
test(algorithms_never_change_durations) :-
    contract_example(Doc),
    run(Doc, "BASELINE", B),
    run(Doc, "EXHAUSTIVE", E),
    durations(B, DB),
    durations(E, DE),
    assertion(DB == DE).

durations(Result, Sorted) :-
    findall(Id-D, ( member(A, Result.activities), get_dict(activityId, A, Id), get_dict(durationS, A, D) ), Pairs),
    msort(Pairs, Sorted).

test(result_echoes_input_versions_and_origin) :-
    contract_example(Doc),
    run(Doc, "BASELINE", R),
    I = Doc.input,
    assertion(R.snapshotId == I.snapshotId),
    assertion(R.kitchenConfiguration == I.kitchenConfiguration),
    assertion(R.timingRulesVersion == I.timingRules.version),
    assertion(R.planOrigin == I.planOrigin),
    assertion(R.contractVersion == "laprizza.preparation-planning/v1"),
    assertion(R.timeUnit == "SECONDS").

test(blocked_oven_slots_reported) :-
    contract_example(Doc),
    run(Doc, "BASELINE", R),
    assertion(memberchk(_{code: "RESOURCE_PARTIALLY_BLOCKED", severity: "INFO",
                          resourceId: "oven-1", message: _}, R.diagnostics)).

test(exhaustive_requires_a_budget,
     throws(planning_error(invalid_input, _, [_{code: 'COMPUTATION_BUDGET_REQUIRED', message: _}]))) :-
    contract_example(Doc),
    schedule_snapshot(Doc.input, _{algorithm: _{id: "EXHAUSTIVE"}}, _).

test(unknown_algorithm_rejected,
     throws(planning_error(invalid_input, _, [_{code: 'UNKNOWN_ALGORITHM', message: _}]))) :-
    contract_example(Doc),
    schedule_snapshot(Doc.input, _{algorithm: _{id: "RANDOM"}}, _).

test(too_many_pizzas_for_the_budget,
     throws(planning_error(missing_information, _, [_{code: 'SEARCH_BUDGET_EXCEEDED', message: _}]))) :-
    contract_example(Doc),
    schedule_snapshot(Doc.input, _{algorithm: _{id: "EXHAUSTIVE"},
                                   computationBudget: _{maxMillis: 10000, maxItems: 5}}, _).

test(search_time_budget_exceeded,
     throws(planning_error(missing_information, _, [_{code: 'SEARCH_BUDGET_EXCEEDED', message: _}]))) :-
    nine_pizzas(S),
    schedule_snapshot(S, _{algorithm: _{id: "EXHAUSTIVE"},
                           computationBudget: _{maxMillis: 50, maxItems: 10}}, _).

nine_pizzas(S) :-
    pizza(2, ['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE'], P),
    findall(W, ( between(1, 9, N), format(string(Id), "ORD-000001-~|~`0t~d~2+", [N]),
                 work(Id, N, P, W) ), Items),
    table_group("ORD-000001", "M01", 0, Items, G),
    snapshot(["employee-1", "employee-2"], ["oven-1"-3], [G], S).

test(in_progress_pizza_without_details_is_planned_with_a_warning) :-
    pizza(2, ['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE'], P),
    work("ORD-000001-01", 1, P, _{status: "IN_PROGRESS", startedOffsetS: -20}, W1),
    work("ORD-000001-02", 2, P, W2),
    table_group("ORD-000001", "M01", -30, [W1, W2], G),
    snapshot(["employee-1"], ["oven-1"-2], [G], S),
    schedule_snapshot(S, _{algorithm: _{id: "BASELINE"}}, R),
    assertion(R.feasible == true),
    assertion(memberchk(_{code: "EXECUTION_DETAILS_MISSING", severity: "WARNING",
                          workItemId: "ORD-000001-01", message: _}, R.diagnostics)),
    assertion(R.dispatchSequence == ["ORD-000001-01", "ORD-000001-02"]).

test(infeasible_work_reported_without_inventing_resources) :-
    pizza(2, ['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE'], P),
    work("ORD-000001-01", 1, P, W1),
    table_group("ORD-000001", "M01", 0, [W1], G),
    Block = _{changeId: "RAC-9", resourceId: "oven-1", startOffsetS: 0, endOffsetS: null, reason: "Avaria"},
    snapshot(["employee-1"], ["oven-1"-2], [Block], [G], S),
    schedule_snapshot(S, _{algorithm: _{id: "BASELINE"}}, R),
    assertion(R.feasible == false),
    assertion(R.blockedWorkItems = [_{workItemId: "ORD-000001-01", reason: _}]),
    assertion(R.activities == []),
    assertion(R.tables == []).

test(no_pending_pizzas_gives_an_empty_feasible_plan) :-
    snapshot(["employee-1"], ["oven-1"-1], [], S),
    schedule_snapshot(S, _{algorithm: _{id: "EXHAUSTIVE"}, computationBudget: _{maxMillis: 1000}}, R),
    assertion(R.feasible == true),
    objectives(R, Objectives),
    assertion(Objectives == 0-0-0).

test(kitchen_without_ovens_rejected,
     throws(planning_error(missing_information, _, [_{code: 'KITCHEN_RESOURCE_MISSING', message: _}]))) :-
    snapshot(["employee-1"], [], [], S),
    schedule_snapshot(S, _{algorithm: _{id: "BASELINE"}}, _).

test(wrong_contract_version_rejected,
     throws(planning_error(missing_information, _, [_{code: 'INVALID_CONTRACT_VERSION', message: _}]))) :-
    snapshot(["employee-1"], ["oven-1"-1], [], S0),
    schedule_snapshot(S0.put(contractVersion, "v0"), _{algorithm: _{id: "BASELINE"}}, _).

:- end_tests(schedule_scenarios).
