:- use_module(library(plunit)).
:- use_module(library(lists)).
:- use_module(library(apply)).
:- use_module(library(json)).
:- use_module('../src/scheduling/schedule').
:- use_module('../src/scheduling/instance').
:- use_module('../src/scheduling/decoder').
:- use_module(schedule_fixtures).

% AI08 - Replaneamento depois de mudancas na cozinha.
%
% Cada teste calcula um plano anterior (baseline), muda a situacao
% (nova encomenda, pizza especial, forno indisponivel, pizzas iniciadas
% ou concluidas) e pede o plano revisto com esse baseline.
%
% Pizza usada (TR-001): 1 unidade de massa, molho, queijo e um topping:
% montagem 20+5 + 10+3 + 2*3 = 44 s; cozedura 60 + 5 = 65 s.

:- begin_tests(schedule_revision).

margherita(P) :- pizza(1, ["BASE_DOUGH", "BASE_SAUCE", "CHEESE", "TOPPING"], P).

later(Seconds, Snapshot0, Snapshot) :-
    parse_time(Snapshot0.planOrigin, iso_8601, T0),
    T is T0 + Seconds,
    format_time(string(Origin), '%FT%T%:z', T, posix),
    Snapshot = Snapshot0.put(_{planOrigin: Origin, capturedAt: Origin,
                               snapshotId: "PIS-00000000-0000-0000-0000-000000000002"}).

plan(Snapshot, Result) :-
    schedule_snapshot(Snapshot, _{algorithm: _{id: "BASELINE"}}, Result).

replan(Snapshot, Baseline, Result) :-
    schedule_snapshot(Snapshot, _{algorithm: _{id: "BASELINE"}, baseline: Baseline}, Result).

exhaustive_replan(Snapshot, Baseline, Result) :-
    schedule_snapshot(Snapshot,
                      _{algorithm: _{id: "EXHAUSTIVE"}, computationBudget: _{maxMillis: 5000},
                        baseline: Baseline},
                      Result).

activity(Result, Id, Activity, A) :-
    member(A, Result.activities),
    A.workItemId == Id,
    A.activity == Activity,
    !.

table(Tables, Group, T) :-
    member(T, Tables),
    T.groupId == Group,
    !.

has_conflict(Conflicts, Code, Key, Value) :-
    member(C, Conflicts),
    get_dict(code, C, Code),
    get_dict(Key, C, Value),
    !.

% Mesa ORD-000001 com duas pizzas; 1 empregado e 1 forno de 2 slots.
table_a(Items, G) :- table_group("ORD-000001", "M01", 0, Items, G).

two_pizzas(Items) :-
    margherita(P),
    work("ORD-000001-01", 1, P, I1),
    work("ORD-000001-02", 2, P, I2),
    Items = [I1, I2].

% ----------------------------------------------------------------------
% Plano igual ao anterior
% ----------------------------------------------------------------------

test(same_inputs_give_an_unchanged_revision) :-
    two_pizzas(Items), table_a(Items, G),
    snapshot(["emp-1"], ["oven-1"-2], [G], S),
    plan(S, Old),
    replan(S, Old, New),
    R = New.revision,
    assertion(R.originShiftS == 0),
    assertion(R.comparedGroups == ["ORD-000001"]),
    assertion(R.affectedWorkItems == []),
    assertion(R.baselineValid == true),
    assertion(R.difference.verdict == "EQUAL"),
    assertion(R.old.totalTableWaitingS == R.new.totalTableWaitingS),
    assertion(R.membershipChanges.addedGroups == []),
    assertion(R.membershipChanges.removedGroups == []).

% ----------------------------------------------------------------------
% Nova encomenda confirmada (AC1, AC4)
% ----------------------------------------------------------------------

% 60 s depois, a primeira pizza esta em curso (montagem registada pelo
% emp-1 entre -60 e -16) e chega a encomenda ORD-000002 de uma pizza.
new_order_scenario(Old, New) :-
    two_pizzas(Items0), table_a(Items0, G0),
    snapshot(["emp-1"], ["oven-1"-2], [G0], S0),
    plan(S0, Old),
    margherita(P),
    Items0 = [I1, I2],
    I1b = I1.put(_{status: "IN_PROGRESS", startedOffsetS: -60, releaseOffsetS: -60,
                   execution: _{activities: [_{activity: "ASSEMBLY", resourceId: "emp-1", slot: null,
                                               startOffsetS: -60, endOffsetS: -16}]}}),
    I2b = I2.put(releaseOffsetS, -60),
    G1 = G0.put(_{confirmedOffsetS: -60, workItems: [I1b, I2b]}),
    work("ORD-000002-01", 3, P, J1),
    table_group("ORD-000002", "M02", 0, [J1], G2),
    snapshot(["emp-1"], ["oven-1"-2], [G1, G2], S1a),
    later(60, S1a, S1),
    replan(S1, Old, New).

test(new_order_is_reported_as_a_membership_change) :-
    new_order_scenario(_, New),
    R = New.revision,
    assertion(R.originShiftS == 60),
    R.membershipChanges.addedGroups = [Added],
    assertion(Added.groupId == "ORD-000002"),
    assertion(Added.simulation == false),
    assertion(Added.workItemIds == ["ORD-000002-01"]),
    assertion(R.comparedGroups == ["ORD-000001"]).

test(recorded_assembly_stays_fixed_and_waiting_keeps_the_original_confirmation) :-
    new_order_scenario(Old, New),
    activity(New, "ORD-000001-01", "ASSEMBLY", A),
    assertion(A.fixed == true),
    assertion(A.startOffsetS == -60),
    assertion(A.endOffsetS == -16),
    % A espera da mesa ORD-000001 conta desde a confirmacao original (-60).
    table(New.tables, "ORD-000001", T),
    assertion(T.confirmedOffsetS == -60),
    assertion(T.waitingS =:= T.lastReadyOffsetS + 60),
    % Os valores antigos sao os do plano anterior, convertidos para a nova origem.
    table(Old.tables, "ORD-000001", OldT),
    table(New.revision.old.tables, "ORD-000001", OldR),
    assertion(OldR.waitingS == OldT.waitingS),
    assertion(OldR.lastReadyOffsetS =:= OldT.lastReadyOffsetS - 60).

test(new_totals_cover_only_the_groups_of_both_plans) :-
    new_order_scenario(_, New),
    R = New.revision,
    table(New.tables, "ORD-000001", T),
    assertion(R.new.totalTableWaitingS == T.waitingS),
    assertion(R.new.totalReadinessGapS == T.readinessGapS),
    assertion(New.objectives.totalTableWaitingS > R.new.totalTableWaitingS).

% ----------------------------------------------------------------------
% Forno indisponivel (AC1, AC2, AC4)
% ----------------------------------------------------------------------

oven_down_scenario(Old, New) :-
    margherita(P),
    work("ORD-000001-01", 1, P, I1),
    work("ORD-000001-02", 2, P, I2),
    work("ORD-000001-03", 3, P, I3),
    table_a([I1, I2, I3], G),
    snapshot(["emp-1", "emp-2"], ["oven-1"-1, "oven-2"-1], [G], S0),
    plan(S0, Old),
    snapshot(["emp-1", "emp-2"], ["oven-1"-1, "oven-2"-1],
             [_{changeId: "RAC-1", resourceId: "oven-2", startOffsetS: 0, endOffsetS: 600,
                reason: "Avaria"}],
             [G], S1),
    replan(S1, Old, New).

test(baseline_conflicts_explain_the_unavailable_oven) :-
    oven_down_scenario(Old, New),
    once(( member(A, Old.activities), A.resourceId == "oven-2" )),
    R = New.revision,
    assertion(R.baselineValid == false),
    Conflicts = R.baselineConflicts,
    assertion(Conflicts \== []),
    forall(member(C, Conflicts),
           ( assertion(get_dict(code, C, "RESOURCE_UNAVAILABLE")),
             assertion(get_dict(resourceId, C, "oven-2")) )).

test(revised_plan_avoids_the_blocked_oven_and_lists_affected_pizzas) :-
    oven_down_scenario(_, New),
    Activities = New.activities,
    forall(( member(A, Activities), get_dict(activity, A, "COOKING") ),
           assertion(get_dict(resourceId, A, "oven-1"))),
    R = New.revision,
    assertion(R.affectedWorkItems \== []),
    member(X, R.affectedWorkItems),
    memberchk("COOKING_REASSIGNED", X.changes),
    assertion(X.old.cooking.resourceId == "oven-2"),
    assertion(X.new.cooking.resourceId == "oven-1"),
    assertion(R.difference.verdict == "WORSE"),
    assertion(New.feasible == true),
    !.

test(revised_plan_respects_capacity_and_blocking) :-
    oven_down_scenario(_, _),
    margherita(P),
    work("ORD-000001-01", 1, P, I1),
    work("ORD-000001-02", 2, P, I2),
    work("ORD-000001-03", 3, P, I3),
    table_a([I1, I2, I3], G),
    snapshot(["emp-1", "emp-2"], ["oven-1"-1, "oven-2"-1],
             [_{changeId: "RAC-1", resourceId: "oven-2", startOffsetS: 0, endOffsetS: 600, reason: "Avaria"}],
             [G], S1),
    build_instance(S1, Instance),
    decode(Instance, Instance.pending, Schedule),
    check_feasible(Instance, Schedule).

% ----------------------------------------------------------------------
% Pizza ja pronta fixa a primeira prontidao (AC4)
% ----------------------------------------------------------------------

test(previously_ready_first_pizza_fixes_first_readiness) :-
    two_pizzas(Items0), table_a(Items0, G0),
    snapshot(["emp-1"], ["oven-1"-2], [G0], S0),
    plan(S0, Old),
    Items0 = [I1, I2],
    % 200 s depois: a primeira pizza ficou pronta 50 s antes da nova origem.
    I1b = I1.put(_{status: "COMPLETED", startedOffsetS: -200, completedOffsetS: -50, releaseOffsetS: -200,
                   execution: _{activities: [
                       _{activity: "ASSEMBLY", resourceId: "emp-1", slot: null, startOffsetS: -200, endOffsetS: -156},
                       _{activity: "COOKING", resourceId: "oven-1", slot: 1, startOffsetS: -115, endOffsetS: -50}]}}),
    I2b = I2.put(releaseOffsetS, -200),
    G1 = G0.put(_{confirmedOffsetS: -200, workItems: [I1b, I2b]}),
    snapshot(["emp-1"], ["oven-1"-2], [G1], S1a),
    later(200, S1a, S1),
    replan(S1, Old, New),
    table(New.tables, "ORD-000001", T),
    assertion(T.firstReadyOffsetS == -50),
    assertion(T.readinessGapS =:= T.lastReadyOffsetS + 50),
    assertion(T.waitingS =:= T.lastReadyOffsetS + 200),
    activity(New, "ORD-000001-01", "COOKING", C),
    assertion(C.fixed == true),
    % A segunda pizza devia ter comecado no plano anterior e nao comecou.
    R = New.revision,
    assertion(R.baselineValid == false),
    Conflicts = R.baselineConflicts,
    assertion(has_conflict(Conflicts, "START_PASSED", workItemId, "ORD-000001-02")).

% ----------------------------------------------------------------------
% Preparacao impossivel: trabalho bloqueado (AC4)
% ----------------------------------------------------------------------

test(all_ovens_blocked_reports_blocked_work) :-
    two_pizzas(Items), table_a(Items, G),
    snapshot(["emp-1"], ["oven-1"-2], [G], S0),
    plan(S0, Old),
    snapshot(["emp-1"], ["oven-1"-2],
             [_{changeId: "RAC-2", resourceId: "oven-1", startOffsetS: 0, endOffsetS: null, reason: "Sem gás"}],
             [G], S1),
    replan(S1, Old, New),
    assertion(New.feasible == false),
    length(New.blockedWorkItems, 2),
    R = New.revision,
    assertion(R.comparedGroups == []),
    R.membershipChanges.uncomparableGroups = [U],
    assertion(U.groupId == "ORD-000001"),
    Affected = R.affectedWorkItems,
    length(Affected, 2),
    forall(member(X, Affected), assertion(get_dict(changes, X, ["BLOCKED"]))),
    % Nenhum recurso e inventado.
    Activities = New.activities,
    assertion(\+ ( member(A, Activities), get_dict(activity, A, "COOKING") )).

% ----------------------------------------------------------------------
% Pizza especial simulada (AC1, VIS10)
% ----------------------------------------------------------------------

test(special_pizza_joins_the_plan_as_a_simulated_group) :-
    two_pizzas(Items), table_a(Items, G),
    snapshot(["emp-1"], ["oven-1"-2], [G], S0),
    plan(S0, Old),
    pizza(2, ["BASE_DOUGH", "BASE_SAUCE", "CHEESE", "TOPPING", "TOPPING"], P0),
    P = P0.put(kind, "SPECIAL"),
    work("SIM-special1-01", 1, P, Sp),
    Special = _{groupId: "SIM-special1", kind: "SYNTHETIC", simulation: true,
                confirmedAt: "2026-12-09T19:30:00+00:00", confirmedOffsetS: 0, workItems: [Sp]},
    snapshot(["emp-1"], ["oven-1"-2], [G, Special], S1a),
    S1 = S1a.put(simulation, true),
    exhaustive_replan(S1, Old, New),
    assertion(New.simulation == true),
    assertion(memberchk("SIM-special1-01", New.dispatchSequence)),
    activity(New, "SIM-special1-01", "COOKING", C),
    assertion(C.durationS == 80),
    R = New.revision,
    R.membershipChanges.addedGroups = [Added],
    assertion(Added.groupId == "SIM-special1"),
    assertion(Added.simulation == true),
    assertion(R.comparedGroups == ["ORD-000001"]).

% ----------------------------------------------------------------------
% Grupo concluido e mudanca de configuracao da cozinha
% ----------------------------------------------------------------------

test(completed_group_is_reported_as_removed) :-
    two_pizzas(Items), table_a(Items, G),
    margherita(P),
    work("ORD-000002-01", 3, P, J1),
    table_group("ORD-000002", null, 0, [J1], G2),
    snapshot(["emp-1"], ["oven-1"-2], [G, G2], S0),
    plan(S0, Old),
    snapshot(["emp-1"], ["oven-1"-2], [G], S1),
    replan(S1, Old, New),
    R = New.revision,
    R.membershipChanges.removedGroups = [Removed],
    assertion(Removed.groupId == "ORD-000002"),
    assertion(R.comparedGroups == ["ORD-000001"]).

test(removed_oven_and_new_kitchen_revision_are_reported) :-
    margherita(P),
    work("ORD-000001-01", 1, P, I1),
    work("ORD-000001-02", 2, P, I2),
    work("ORD-000001-03", 3, P, I3),
    table_a([I1, I2, I3], G),
    snapshot(["emp-1", "emp-2"], ["oven-1"-1, "oven-2"-1], [G], S0),
    plan(S0, Old),
    snapshot(["emp-1", "emp-2"], ["oven-1"-1], [G], S1a),
    S1 = S1a.put(kitchenConfiguration, _{code: "test-kitchen", revision: 2}),
    replan(S1, Old, New),
    R = New.revision,
    assertion(R.inputChanges.kitchenConfigurationChanged == true),
    assertion(R.inputChanges.timingRulesChanged == false),
    Conflicts = R.baselineConflicts,
    assertion(has_conflict(Conflicts, "RESOURCE_REMOVED", resourceId, "oven-2")).

% ----------------------------------------------------------------------
% Cenario de demonstracao (confirmado pela verificacao independente)
% ----------------------------------------------------------------------

% docs/user-stories/AI/AI08/verification: dois minutos depois do exemplo do
% contrato, com pizzas prontas e em curso, o oven-2 avariado e uma nova
% encomenda. independent_revision_check.py confirma o mesmo resultado.
test(demonstration_scenario_matches_the_published_revision) :-
    read_scenario('../../docs/user-stories/AI/AI08/verification/scenario-new-order-oven-fault.json', Doc),
    schedule_snapshot(Doc.input, Doc.request, Result),
    Expected = Doc.result,
    forall(member(Key, [dispatchSequence, activities, tables, objectives, blockedWorkItems, revision]),
           ( json_text(Result.Key, A), json_text(Expected.Key, B),
             assertion(A == B) )),
    assertion(Result.feasible == true).

json_text(Value, Text) :-
    with_output_to(string(Text), json_write_dict(current_output, Value, [width(0)])).

% ----------------------------------------------------------------------
% Baseline invalido
% ----------------------------------------------------------------------

test(invalid_baseline_is_rejected,
     [throws(planning_error(invalid_input, _, [_{code: 'INVALID_BASELINE', message: _}]))]) :-
    two_pizzas(Items), table_a(Items, G),
    snapshot(["emp-1"], ["oven-1"-2], [G], S),
    replan(S, _{contractVersion: "laprizza.preparation-planning/v1", activities: []}, _).

:- end_tests(schedule_revision).
