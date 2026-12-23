:- use_module(library(plunit)).
:- use_module(library(lists)).
:- use_module('../src/scheduling/instance').
:- use_module('../src/scheduling/decoder').
:- use_module('../src/scheduling/baseline').
:- use_module('../src/scheduling/objective').
:- use_module(schedule_fixtures).

% AI07 - Espera por mesa, intervalo de prontidao e comparacao lexicografica.

:- begin_tests(schedule_objective).

margherita(P) :- pizza(2, ['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE'], P).   % 49 s / 70 s

tables(Snapshot, Tables, Key, Makespan) :-
    build_instance(Snapshot, I),
    baseline_sequence(I, Sequence),
    decode(I, Sequence, Sch),
    table_metrics(I, Sch, Tables),
    objective_key(Tables, Key),
    makespan(Sch, Makespan).

test(waiting_and_gap_per_table) :-
    margherita(P),
    work("ORD-000001-01", 1, P, W1), work("ORD-000001-02", 2, P, W2),
    table_group("ORD-000001", "M01", -30, [W1, W2], G1),
    work("ORD-000002-01", 3, P, W3),
    table_group("ORD-000002", "M02", -10, [W3], G2),
    snapshot(["employee-1"], ["oven-1"-1], [G1, G2], S),
    tables(S, Tables, Key, Makespan),
    % Montagens 0-49, 49-98, 98-147; cozeduras 49-119, 119-189, 189-259.
    % Alinhamento: a primeira pizza de M01 fica no slot ate 119 (o seguinte
    % ocupa-o logo a seguir), por isso o intervalo de M01 e 70 s.
    once((member(T1, Tables), T1.groupId == "ORD-000001")),
    once((member(T2, Tables), T2.groupId == "ORD-000002")),
    assertion(T1.firstReadyOffsetS == 119),
    assertion(T1.lastReadyOffsetS == 189),
    assertion(T1.waitingS == 219),
    assertion(T1.readinessGapS == 70),
    assertion(T2.waitingS == 269),
    assertion(T2.readinessGapS == 0),
    assertion(Key == key(488, 70)),
    assertion(Makespan == 259).

test(single_pizza_table_has_no_gap) :-
    margherita(P),
    work("ORD-000001-01", 1, P, W1),
    table_group("ORD-000001", "M01", 0, [W1], G),
    snapshot(["employee-1"], ["oven-1"-1], [G], S),
    tables(S, [T], key(119, 0), 119),
    assertion(T.readinessGapS == 0).

% A espera conta desde a confirmacao original; a pizza ja pronta fixa a
% primeira prontidao do grupo.
test(completed_pizza_counts_for_its_table) :-
    margherita(P),
    work("ORD-000001-01", 1, P, _{status: "COMPLETED", startedOffsetS: -200, completedOffsetS: -40}, W1),
    work("ORD-000001-02", 2, P, W2),
    table_group("ORD-000001", "M01", -260, [W1, W2], G),
    snapshot(["employee-1"], ["oven-1"-1], [G], S),
    tables(S, [T], _, _),
    assertion(T.firstReadyOffsetS == -40),
    assertion(T.lastReadyOffsetS == 119),
    assertion(T.waitingS == 379),
    assertion(T.readinessGapS == 159).

% Um marcador reutilizado nunca junta encomendas diferentes.
test(reused_marker_never_merges_orders) :-
    margherita(P),
    work("ORD-000001-01", 1, P, _{status: "COMPLETED", startedOffsetS: -500, completedOffsetS: -300}, W1),
    G1a = _{groupId: "ORD-000001", kind: "TABLE_SERVICE", markerCode: "M07", markerAssignment: "RELEASED",
            simulation: false, confirmedAt: "2026-12-09T19:20:00+00:00", confirmedOffsetS: -600, workItems: [W1]},
    work("ORD-000002-01", 2, P, W2),
    table_group("ORD-000002", "M07", -20, [W2], G2),
    snapshot(["employee-1"], ["oven-1"-1], [G1a, G2], S),
    tables(S, Tables, _, _),
    assertion(length(Tables, 2)),
    once((member(T2, Tables), T2.groupId == "ORD-000002")),
    assertion(T2.pizzaCount == 1),
    assertion(T2.readinessGapS == 0).

test(lexicographic_order_of_objectives) :-
    key_value(key(480, 70), A),
    key_value(key(480, 90), B),
    key_value(key(479, 100000), C),
    assertion(A < B),
    assertion(C < A).

:- end_tests(schedule_objective).
