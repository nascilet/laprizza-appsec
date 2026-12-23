:- module(schedule, [schedule_snapshot/3]).

% AI07 - Escalonamento de um snapshot de entrada (contrato v1).
%
% schedule_snapshot(+Snapshot, +Request, -Result)
%
%   Snapshot  snapshot de entrada laprizza.preparation-planning/v1
%   Request   _{algorithm: _{id, parameters}, computationBudget: _{maxMillis, maxItems}}
%   Result    resultado do contrato v1 (proposta de escalonamento)
%
% AI08: quando o pedido traz `baseline` (o resultado anterior), o novo
% plano e calculado da mesma forma e o resultado ganha a secao
% `revision`, que o compara com o anterior sobre os mesmos grupos
% (ver revision.pl).
%
% Algoritmos: BASELINE e EXHAUSTIVE; as heuristicas da AI12 usam o mesmo
% decoder e o mesmo objetivo. Todos usam a mesma instancia, por isso as
% mesmas duracoes, que nunca sao encurtadas.
%
% O calculo nao altera encomendas, execucoes nem stock: so le o snapshot.

:- use_module(library(lists)).
:- use_module(library(apply)).
:- use_module(instance, [build_instance/2]).
:- use_module(decoder, [decode/3]).
:- use_module(objective, [table_metrics/3, objective_key/2, makespan/2]).
:- use_module(baseline, [baseline_sequence/2]).
:- use_module(search_exhaustive, [best_sequence/4]).
:- use_module(revision, [revision/5]).

schedule_snapshot(Snapshot, Request, Result) :-
    get_time(T0),
    algorithm(Request, AlgorithmId, Parameters, Budget),
    build_instance(Snapshot, Instance),
    sequence(AlgorithmId, Instance, Budget, Sequence, SearchSpace, Optimality),
    decode(Instance, Sequence, Schedule),
    table_metrics(Instance, Schedule, Tables0),
    objective_key(Tables0, key(Waiting, Gap)),
    makespan(Schedule, Makespan),
    maplist(table_json(Instance.horizonEnd), Tables0, Tables),
    foldl(entry_activities, Schedule.entries, [], ActivitiesRev),
    reverse(ActivitiesRev, Activities),
    dispatch_sequence(Instance, Sequence, Dispatch),
    diagnostics(Snapshot, Schedule, Diagnostics),
    maplist(blocked_json, Schedule.blocked, Blocked),
    ( Blocked == [] -> Feasible = true ; Feasible = false ),
    get_time(T1),
    RuntimeMs is round((T1 - T0) * 1000),
    algorithm_json(AlgorithmId, Parameters, Request, RuntimeMs, SearchSpace, Optimality, AlgorithmJson),
    Result0 = _{
        contractVersion: "laprizza.preparation-planning/v1",
        snapshotId: Snapshot.snapshotId,
        simulation: Instance.simulation,
        planOrigin: Snapshot.planOrigin,
        timeUnit: "SECONDS",
        kitchenConfiguration: Snapshot.kitchenConfiguration,
        timingRulesVersion: Snapshot.timingRules.version,
        algorithm: AlgorithmJson,
        feasible: Feasible,
        dispatchSequence: Dispatch,
        activities: Activities,
        tables: Tables,
        objectives: _{
            priority: ["totalTableWaitingS", "totalReadinessGapS"],
            totalTableWaitingS: Waiting,
            totalReadinessGapS: Gap,
            makespanS: Makespan
        },
        diagnostics: Diagnostics,
        blockedWorkItems: Blocked
    },
    (   get_dict(baseline, Request, Baseline), Baseline \== null
    ->  revision(Snapshot, Instance, Result0, Baseline, Revision),
        Result = Result0.put(revision, Revision)
    ;   Result = Result0
    ).


% ----------------------------------------------------------------------
% Algoritmo pedido
% ----------------------------------------------------------------------

algorithm(Request, Id, Parameters, Budget) :-
    (   get_dict(algorithm, Request, Algorithm), get_dict(id, Algorithm, Id0)
    ->  atom_string(Id, Id0)
    ;   bad_request('UNKNOWN_ALGORITHM', "O pedido tem de indicar o algoritmo.")
    ),
    ( get_dict(parameters, Algorithm, Parameters) -> true ; Parameters = _{} ),
    (   memberchk(Id, ['BASELINE', 'EXHAUSTIVE'])
    ->  true
    ;   format(string(Message), "Algoritmo desconhecido: ~w.", [Id0]),
        bad_request('UNKNOWN_ALGORITHM', Message)
    ),
    budget(Id, Request, Budget).

budget('EXHAUSTIVE', Request, budget(MaxItems, MaxMillis)) :-
    !,
    (   get_dict(computationBudget, Request, Budget),
        get_dict(maxMillis, Budget, MaxMillis), integer(MaxMillis), MaxMillis >= 1
    ->  ( get_dict(maxItems, Budget, MaxItems), integer(MaxItems), MaxItems >= 1 -> true ; MaxItems = 10 )
    ;   bad_request('COMPUTATION_BUDGET_REQUIRED',
                    "A pesquisa exaustiva exige um orçamento de computação (maxMillis).")
    ).
budget(_, _, none).

sequence('BASELINE', Instance, _, Sequence, Space, "NOT_CLAIMED") :-
    baseline_sequence(Instance, Sequence),
    Space = _{description: "Ordem da baseline: hora de confirmação, depois sequência de aceitação",
              sequencesTotal: null, sequencesEvaluated: 1, complete: false}.
sequence('EXHAUSTIVE', Instance, Budget, Sequence, Space, "BEST_IN_SEARCH_SPACE") :-
    best_sequence(Instance, Budget, Sequence, stats(Total, Evaluated)),
    length(Instance.pending, N),
    format(string(Description),
           "Todas as permutações das ~w pizzas por iniciar, com o decoder partilhado", [N]),
    Space = _{description: Description, sequencesTotal: Total,
              sequencesEvaluated: Evaluated, complete: true}.

algorithm_json(Id, Parameters, Request, RuntimeMs, Space, Optimality, Json) :-
    atom_string(Id, IdString),
    Json0 = _{id: IdString, parameters: Parameters, runtimeMs: RuntimeMs,
              searchSpace: Space, optimality: Optimality},
    (   get_dict(computationBudget, Request, Budget)
    ->  Json = Json0.put(computationBudget, Budget)
    ;   Json = Json0
    ).


% ----------------------------------------------------------------------
% Resultado
% ----------------------------------------------------------------------

dispatch_sequence(Instance, Sequence, Dispatch) :-
    append(Instance.pinned, Sequence, Items),
    findall(Id, ( member(Item, Items), get_dict(id, Item, Id) ), Dispatch).

entry_activities(Entry, Acc0, Acc) :-
    activity_json(Entry, "ASSEMBLY", Entry.assembly, [], Acc0, Acc1),
    (   Entry.assembly == none
    ->  Depends = []
    ;   format(string(AssemblyId), "~w:ASSEMBLY", [Entry.item]),
        Depends = [AssemblyId]
    ),
    activity_json(Entry, "COOKING", Entry.cooking, Depends, Acc1, Acc).

activity_json(_, _, none, _, Acc, Acc) :- !.
activity_json(Entry, Activity, act(Resource, Slot, Start, End, Origin), Depends, Acc, [Json|Acc]) :-
    format(string(Id), "~w:~w", [Entry.item, Activity]),
    Duration is End - Start,
    ( Origin == recorded -> Fixed = true ; Fixed = false ),
    Json = _{activityId: Id, workItemId: Entry.item, groupId: Entry.group,
             activity: Activity, resourceId: Resource, slot: Slot,
             startOffsetS: Start, endOffsetS: End, durationS: Duration,
             dependsOn: Depends, fixed: Fixed}.

table_json(HorizonEnd, Table, Json) :-
    ( Table.lastReadyOffsetS > HorizonEnd -> After = true ; After = false ),
    Json0 = _{groupId: Table.groupId, pizzaCount: Table.pizzaCount,
              confirmedOffsetS: Table.confirmedOffsetS,
              firstReadyOffsetS: Table.firstReadyOffsetS,
              lastReadyOffsetS: Table.lastReadyOffsetS,
              waitingS: Table.waitingS, readinessGapS: Table.readinessGapS,
              completesAfterHorizon: After},
    ( Table.markerCode == null -> Json = Json0 ; Json = Json0.put(markerCode, Table.markerCode) ).

blocked_json(Id-Reason, _{workItemId: Id, reason: Reason}).


% ----------------------------------------------------------------------
% Diagnosticos
% ----------------------------------------------------------------------

diagnostics(Snapshot, Schedule, Diagnostics) :-
    findall(D, blocking_diagnostic(Snapshot, D), Blocking),
    findall(D, estimated_diagnostic(Schedule, D), Estimated),
    findall(D, blocked_diagnostic(Schedule, D), Blocked),
    append([Blocking, Estimated, Blocked], Diagnostics).

blocking_diagnostic(Snapshot, Diagnostic) :-
    member(Interval, Snapshot.blockingIntervals),
    get_dict(resourceId, Interval, Resource),
    member(R, Snapshot.resources),
    get_dict(id, R, Resource),
    get_dict(startOffsetS, Interval, Start),
    get_dict(endOffsetS, Interval, End),
    ( integer(End) -> End > 0 ; true ),
    period_text(Start, End, Period),
    (   get_dict(unavailableSlots, Interval, Count), integer(Count),
        get_dict(capacity, R, Capacity), Count < Capacity
    ->  First is Capacity - Count + 1,
        numlist(First, Capacity, Slots),
        slots_text(Slots, SlotsText),
        ( Count =:= 1 -> Verb = "está indisponível" ; Verb = "estão indisponíveis" ),
        format(string(Message), "~w de ~w ~w ~w.", [SlotsText, Resource, Verb, Period]),
        Code = "RESOURCE_PARTIALLY_BLOCKED"
    ;   format(string(Message), "~w está indisponível ~w.", [Resource, Period]),
        Code = "RESOURCE_BLOCKED"
    ),
    Diagnostic = _{code: Code, severity: "INFO", message: Message, resourceId: Resource}.

period_text(Start, End, Text) :-
    (   integer(End)
    ->  format(string(Text), "entre os offsets ~w e ~w", [Start, End])
    ;   format(string(Text), "a partir do offset ~w, sem fim previsto", [Start])
    ).

slots_text([Slot], Text) :- !, format(string(Text), "O slot ~w", [Slot]).
slots_text(Slots, Text) :-
    append(Init, [Last], Slots),
    atomic_list_concat(Init, ', ', InitText),
    format(string(Text), "Os slots ~w e ~w", [InitText, Last]).

estimated_diagnostic(Schedule, Diagnostic) :-
    member(Entry, Schedule.entries),
    Entry.kind == pinned,
    once(( Entry.assembly = act(_, _, _, _, estimated)
         ; Entry.cooking = act(_, _, _, _, estimated) )),
    Diagnostic = _{code: "EXECUTION_DETAILS_MISSING", severity: "WARNING", workItemId: Entry.item,
                   message: "Pizza em curso sem atividades registadas: os tempos e recursos são estimados."}.

blocked_diagnostic(Schedule, _{code: "PIZZA_BLOCKED", severity: "ERROR", workItemId: Id, message: Reason}) :-
    member(Id-Reason, Schedule.blocked).

bad_request(Code, Message) :-
    throw(planning_error(invalid_input, Message, [_{code: Code, message: Message}])).
