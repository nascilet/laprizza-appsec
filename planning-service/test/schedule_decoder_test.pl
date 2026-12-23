:- use_module(library(plunit)).
:- use_module(library(lists)).
:- use_module(library(apply)).
:- use_module('../src/scheduling/instance').
:- use_module('../src/scheduling/decoder').
:- use_module('../src/scheduling/baseline').
:- use_module(schedule_fixtures).

% AI07 - Decoder serial: recursos, precedencias, indisponibilidades,
% insercao em periodos livres e alinhamento de prontidao.

:- begin_tests(schedule_decoder).

margherita(P) :- pizza(2, ['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE'], P).          % 49 s / 70 s
pepperoni(P)  :- pizza(2, ['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE', 'TOPPING', 'TOPPING'], P). % 55 s / 80 s
dough_only(P) :- pizza(1, ['BASE_DOUGH'], P).                                    % 25 s / 60 s

baseline_schedule(Snapshot, Instance, Schedule) :-
    build_instance(Snapshot, Instance),
    baseline_sequence(Instance, Sequence),
    decode(Instance, Sequence, Schedule).

three_margheritas(Employees, Ovens, Snapshot) :-
    margherita(P),
    work("ORD-000001-01", 1, P, W1), work("ORD-000001-02", 2, P, W2), work("ORD-000001-03", 3, P, W3),
    table_group("ORD-000001", "M01", 0, [W1, W2, W3], G),
    snapshot(Employees, Ovens, [G], Snapshot).

test(employee_assembles_one_pizza_at_a_time) :-
    three_margheritas(["employee-1"], ["oven-1"-3], S),
    baseline_schedule(S, I, Sch),
    check_feasible(I, Sch),
    findall(AS, ( member(E, Sch.entries), E.assembly = act(_, _, AS, _, _) ), Starts),
    msort(Starts, Sorted),
    assertion(Sorted == [0, 49, 98]).

test(oven_never_exceeds_its_slots) :-
    three_margheritas(["employee-1", "employee-2", "employee-3"], ["oven-1"-1], S),
    baseline_schedule(S, I, Sch),
    check_feasible(I, Sch),
    findall(CS, ( member(E, Sch.entries), E.cooking = act(_, _, CS, _, _) ), Starts),
    msort(Starts, Sorted),
    assertion(Sorted == [49, 119, 189]).

test(pizzas_cook_at_the_same_time_within_capacity) :-
    three_margheritas(["employee-1", "employee-2", "employee-3"], ["oven-1"-3], S),
    baseline_schedule(S, _, Sch),
    findall(Slot-CS, ( member(E, Sch.entries), E.cooking = act("oven-1", Slot, CS, _, _) ), Pairs),
    msort(Pairs, Sorted),
    assertion(Sorted == [1-49, 2-49, 3-49]).

test(assembly_never_before_origin_or_confirmation) :-
    margherita(P),
    work("ORD-000001-01", 1, P, W1),
    table_group("ORD-000001", "M01", -120, [W1], G1),
    work("ORD-000002-01", 2, P, W2),
    table_group("ORD-000002", "M02", 40, [W2], G2),
    snapshot(["employee-1", "employee-2"], ["oven-1"-2], [G1, G2], S),
    baseline_schedule(S, I, Sch),
    check_feasible(I, Sch),
    entry_of(Sch, "ORD-000001-01", E1), E1.assembly = act(_, _, A1, _, _),
    entry_of(Sch, "ORD-000002-01", E2), E2.assembly = act(_, _, A2, _, _),
    assertion(A1 == 0),
    assertion(A2 >= 40).

test(employee_blocking_interval_respected) :-
    margherita(P),
    work("ORD-000001-01", 1, P, W1),
    table_group("ORD-000001", "M01", 0, [W1], G),
    Block = _{changeId: "RAC-1", resourceId: "employee-1", startOffsetS: 0, endOffsetS: 100, reason: "Pausa"},
    snapshot(["employee-1"], ["oven-1"-1], [Block], [G], S),
    baseline_schedule(S, I, Sch),
    check_feasible(I, Sch),
    entry_of(Sch, "ORD-000001-01", E),
    assertion(E.assembly = act("employee-1", null, 100, 149, planned)).

test(highest_slots_blocked_when_oven_partially_unavailable) :-
    three_margheritas(["employee-1", "employee-2", "employee-3"], ["oven-1"-3], S0),
    Block = _{changeId: "RAC-2", resourceId: "oven-1", unavailableSlots: 2,
              startOffsetS: 0, endOffsetS: 500, reason: "Limpeza"},
    S = S0.put(blockingIntervals, [Block]),
    baseline_schedule(S, I, Sch),
    check_feasible(I, Sch),
    forall(( member(E, Sch.entries), E.cooking = act(_, Slot, CS, _, _), CS < 500 ),
           assertion(Slot == 1)).

test(open_ended_unavailability_blocks_work) :-
    margherita(P),
    work("ORD-000001-01", 1, P, W1),
    table_group("ORD-000001", "M01", 0, [W1], G),
    Block = _{changeId: "RAC-3", resourceId: "oven-1", startOffsetS: 0, endOffsetS: null, reason: "Avaria"},
    snapshot(["employee-1"], ["oven-1"-2], [Block], [G], S),
    baseline_schedule(S, _, Sch),
    assertion(Sch.entries == []),
    assertion(Sch.blocked = ["ORD-000001-01"-_]).

% A segunda pizza cabe no periodo livre antes de uma indisponibilidade,
% mesmo depois de a primeira ter sido colocada a seguir.
test(activity_uses_idle_period_between_placed_activities) :-
    margherita(Long), dough_only(Short),
    work("ORD-000001-01", 1, Long, W1),
    work("ORD-000001-02", 2, Short, W2),
    table_group("ORD-000001", "M01", 0, [W1, W2], G),
    Block = _{changeId: "RAC-4", resourceId: "employee-1", startOffsetS: 30, endOffsetS: 200, reason: "Pausa"},
    snapshot(["employee-1"], ["oven-1"-2], [Block], [G], S),
    build_instance(S, I),
    decode(I, I.pending, Sch),
    check_feasible(I, Sch),
    entry_of(Sch, "ORD-000001-02", E2),
    E2.assembly = act(_, _, A2, _, _),
    assertion(A2 < 30).

test(decoder_is_deterministic) :-
    three_margheritas(["employee-1", "employee-2"], ["oven-1"-2, "oven-2"-1], S),
    baseline_schedule(S, _, Sch1),
    baseline_schedule(S, _, Sch2),
    assertion(Sch1 == Sch2).

% A pizza mais curta do grupo e atrasada para ficar pronta com a mais longa.
test(readiness_alignment_closes_the_gap) :-
    dough_only(Short), pepperoni(Long),
    work("ORD-000001-01", 1, Short, W1),
    work("ORD-000001-02", 2, Long, W2),
    table_group("ORD-000001", "M01", 0, [W1, W2], G),
    snapshot(["employee-1", "employee-2"], ["oven-1"-2], [G], S),
    baseline_schedule(S, I, Sch),
    check_feasible(I, Sch),
    entry_of(Sch, "ORD-000001-01", E1),
    entry_of(Sch, "ORD-000001-02", E2),
    assertion(E2.ready == 135),
    assertion(E1.ready == 135),
    E1.assembly = act(_, _, _, AE1, _), E1.cooking = act(_, _, CS1, _, _),
    assertion(AE1 == CS1).

% Em todas as sequencias do exemplo do contrato o escalonamento e viavel.
test(every_sequence_of_the_contract_example_is_feasible) :-
    read_scenario('../../docs/contracts/preparation-planning-v1.example.json', Doc),
    build_instance(Doc.input, I),
    forall(permutation(I.pending, Sequence),
           ( decode(I, Sequence, Sch), check_feasible(I, Sch) )).

% Uma pizza em curso sem atividades registadas ocupa um empregado a partir
% da hora de inicio registada.
test(in_progress_pizza_without_execution_reserves_resources) :-
    margherita(P),
    work("ORD-000001-01", 1, P, _{status: "IN_PROGRESS", startedOffsetS: -20}, W1),
    work("ORD-000001-02", 2, P, W2),
    table_group("ORD-000001", "M01", -30, [W1, W2], G),
    snapshot(["employee-1"], ["oven-1"-2], [G], S),
    baseline_schedule(S, I, Sch),
    entry_of(Sch, "ORD-000001-01", E1),
    entry_of(Sch, "ORD-000001-02", E2),
    assertion(E1.assembly = act("employee-1", null, -20, 29, estimated)),
    E2.assembly = act(_, _, A2, _, _),
    assertion(A2 >= 29),
    check_feasible(I, Sch).

test(in_progress_pizza_keeps_recorded_activity) :-
    margherita(P),
    Execution = _{activities: [_{activity: "ASSEMBLY", resourceId: "employee-2",
                                 startOffsetS: -60, endOffsetS: -11}]},
    work("ORD-000001-01", 1, P, _{status: "IN_PROGRESS", startedOffsetS: -60, execution: Execution}, W1),
    table_group("ORD-000001", "M01", -90, [W1], G),
    snapshot(["employee-1", "employee-2"], ["oven-1"-1], [G], S),
    baseline_schedule(S, _, Sch),
    entry_of(Sch, "ORD-000001-01", E),
    assertion(E.assembly = act("employee-2", null, -60, -11, recorded)),
    assertion(E.cooking = act("oven-1", 1, 0, 70, planned)).

test(completed_pizza_keeps_its_readiness_time) :-
    margherita(P),
    work("ORD-000001-01", 1, P, _{status: "COMPLETED", startedOffsetS: -200, completedOffsetS: -40}, W1),
    work("ORD-000001-02", 2, P, W2),
    table_group("ORD-000001", "M01", -260, [W1, W2], G),
    snapshot(["employee-1"], ["oven-1"-1], [G], S),
    baseline_schedule(S, _, Sch),
    entry_of(Sch, "ORD-000001-01", E1),
    assertion(E1.ready == -40),
    assertion(E1.kind == completed),
    entry_of(Sch, "ORD-000001-02", E2),
    assertion(E2.assembly = act(_, _, 0, 49, planned)).

:- end_tests(schedule_decoder).
