:- module(instance, [build_instance/2, far_time/1]).

% AI07 - Instancia de escalonamento normalizada a partir de um snapshot.
%
% build_instance(+Snapshot, -Instance) recebe o snapshot de entrada do
% contrato laprizza.preparation-planning/v1 (dict lido do JSON) e devolve:
%
%   instance{
%     employees: [EmployeeId]          ordenados
%     slots:     [slot(OvenId, N)]     ordenados, N de 1 a capacidade
%     blocks:    [Key-[Start-End]]     intervalos indisponiveis por recurso
%     pending:   [Item]                pizzas por iniciar, ordem da baseline
%     pinned:    [Item]                pizzas em curso, pela hora de inicio
%     completed: [Item]                pizzas concluidas
%     groups:    [Group]               grupos por identificador
%     horizonEnd, simulation
%   }
%
% Item = item{id, group, release, assembly, cooking, confirmed, sequence,
%             status, started, completed, execution}
% Key de um recurso: o identificador do empregado ou slot(OvenId, N).
%
% Os tempos sao inteiros em segundos desde a origem do plano. Uma pizza
% por iniciar nunca comeca antes da origem nem da confirmacao.
% Quando uma indisponibilidade bloqueia so alguns slots de um forno, os
% bloqueados sao os de numero mais alto (ADR-0025).

:- use_module(library(lists)).
:- use_module(library(apply)).
:- use_module(library(pairs)).
:- use_module(durations, [pizza_durations/4]).

% Instante usado para indisponibilidades sem fim: nada cabe depois dele.
far_time(1000000000).

build_instance(Snapshot, Instance) :-
    contract_version(Snapshot),
    get_dict(timingRules, Snapshot, Rules),
    resources(Snapshot, Employees, Slots, Capacities),
    blocks(Snapshot, Employees, Capacities, Blocks),
    get_dict(groups, Snapshot, GroupsJson),
    unique_ids(GroupsJson),
    foldl(group_items(Rules), GroupsJson, [], ItemsRev),
    reverse(ItemsRev, Items),
    maplist(group_summary, GroupsJson, Groups0),
    sort(id, @<, Groups0, Groups),
    partition_items(Items, Pending0, Pinned0, Completed),
    sort_by_keys(Pending0, baseline_key, Pending),
    sort_by_keys(Pinned0, pinned_key, Pinned),
    horizon_end(Snapshot, HorizonEnd),
    ( get_dict(simulation, Snapshot, true) -> Simulation = true ; Simulation = false ),
    Instance = instance{
        employees: Employees,
        slots: Slots,
        blocks: Blocks,
        pending: Pending,
        pinned: Pinned,
        completed: Completed,
        groups: Groups,
        horizonEnd: HorizonEnd,
        simulation: Simulation
    }.

contract_version(Snapshot) :-
    (   get_dict(contractVersion, Snapshot, Version),
        Version == "laprizza.preparation-planning/v1"
    ->  true
    ;   invalid('INVALID_CONTRACT_VERSION', "O snapshot não segue o contrato laprizza.preparation-planning/v1.")
    ).

horizon_end(Snapshot, End) :-
    (   get_dict(horizon, Snapshot, Horizon), get_dict(toOffsetS, Horizon, End0), integer(End0)
    ->  End = End0
    ;   far_time(End)
    ).


% ----------------------------------------------------------------------
% Recursos e indisponibilidades
% ----------------------------------------------------------------------

resources(Snapshot, Employees, Slots, Capacities) :-
    get_dict(resources, Snapshot, Resources),
    findall(Id, (member(R, Resources), get_dict(type, R, "ASSEMBLY_EMPLOYEE"), get_dict(id, R, Id)), Employees0),
    sort(Employees0, Employees),
    findall(Id-Capacity,
            ( member(R, Resources), get_dict(type, R, "OVEN"),
              get_dict(id, R, Id), get_dict(capacity, R, Capacity),
              integer(Capacity), Capacity >= 1 ),
            Capacities),
    findall(slot(Id, N), (member(Id-Capacity, Capacities), between(1, Capacity, N)), Slots0),
    sort(Slots0, Slots),
    (   Employees \== [], Slots \== []
    ->  true
    ;   invalid('KITCHEN_RESOURCE_MISSING', "A cozinha tem de ter pelo menos um empregado de montagem e um forno.")
    ).

blocks(Snapshot, Employees, Capacities, Blocks) :-
    get_dict(blockingIntervals, Snapshot, Intervals),
    findall(Key-(Start-End),
            ( member(Interval, Intervals),
              blocked_key(Interval, Employees, Capacities, Key),
              interval_bounds(Interval, Start, End) ),
            Pairs),
    keysort(Pairs, Sorted),
    group_pairs_by_key(Sorted, Blocks).

% Uma indisponibilidade de um recurso que ja nao existe na revisao deixa
% de se aplicar (BCK13).
blocked_key(Interval, Employees, _, Id) :-
    get_dict(resourceId, Interval, Id),
    memberchk(Id, Employees).
blocked_key(Interval, _, Capacities, slot(Id, N)) :-
    get_dict(resourceId, Interval, Id),
    memberchk(Id-Capacity, Capacities),
    (   get_dict(unavailableSlots, Interval, Count), integer(Count)
    ->  First is max(1, Capacity - Count + 1)
    ;   First = 1
    ),
    between(First, Capacity, N).

interval_bounds(Interval, Start, End) :-
    get_dict(startOffsetS, Interval, Start),
    (   get_dict(endOffsetS, Interval, End0), integer(End0)
    ->  End = End0
    ;   far_time(End)
    ).


% ----------------------------------------------------------------------
% Grupos e pizzas
% ----------------------------------------------------------------------

unique_ids(Groups) :-
    findall(G, (member(Group, Groups), get_dict(groupId, Group, G)), GroupIds0),
    findall(W, (member(Group, Groups), get_dict(workItems, Group, Items),
                member(Item, Items), get_dict(workItemId, Item, W)), WorkIds),
    (   is_set(GroupIds0), is_set(WorkIds)
    ->  true
    ;   invalid('INVALID_SNAPSHOT', "O snapshot repete identificadores de grupos ou de pizzas.")
    ).

group_summary(Group, group{id: Id, marker: Marker, confirmed: Confirmed, items: Items}) :-
    Id = Group.groupId,
    ( get_dict(markerCode, Group, Marker) -> true ; Marker = null ),
    Confirmed = Group.confirmedOffsetS,
    get_dict(workItems, Group, Json),
    findall(W, (member(Item, Json), get_dict(workItemId, Item, W)), Items).

group_items(Rules, Group, Acc0, Acc) :-
    (   get_dict(workItems, Group, Items), Items \== []
    ->  true
    ;   invalid('INVALID_SNAPSHOT', "Cada grupo tem de ter pelo menos uma pizza.")
    ),
    foldl(work_item(Rules, Group), Items, Acc0, Acc).

work_item(Rules, Group, Json, Acc, [Item|Acc]) :-
    pizza_durations(Json.pizza, Rules, Assembly, Cooking),
    Confirmed = Group.confirmedOffsetS,
    Release is max(0, max(Json.releaseOffsetS, Confirmed)),
    ( get_dict(startedOffsetS, Json, Started) -> true ; Started = null ),
    ( get_dict(completedOffsetS, Json, Completed) -> true ; Completed = null ),
    (   get_dict(execution, Json, Execution), is_dict(Execution)
    ->  Activities = Execution.activities
    ;   Activities = []
    ),
    atom_string(Status, Json.status),
    Item = item{
        id: Json.workItemId,
        group: Group.groupId,
        release: Release,
        assembly: Assembly,
        cooking: Cooking,
        confirmed: Confirmed,
        sequence: Json.acceptanceSequence,
        status: Status,
        started: Started,
        completed: Completed,
        execution: Activities
    }.

partition_items([], [], [], []).
partition_items([Item|Items], Pending, Pinned, Completed) :-
    (   Item.status == 'PENDING'
    ->  Pending = [Item|Pending1], partition_items(Items, Pending1, Pinned, Completed)
    ;   Item.status == 'IN_PROGRESS'
    ->  Pinned = [Item|Pinned1], partition_items(Items, Pending, Pinned1, Completed)
    ;   Item.status == 'COMPLETED'
    ->  Completed = [Item|Completed1], partition_items(Items, Pending, Pinned, Completed1)
    ;   invalid('INVALID_SNAPSHOT', "Estado de pizza desconhecido.")
    ).

% Baseline: hora de confirmacao, depois sequencia de aceitacao.
baseline_key(Item, k(Item.confirmed, Item.sequence, Item.id)).

pinned_key(Item, k(Started, Item.sequence, Item.id)) :-
    ( Item.started == null -> Started = Item.release ; Started = Item.started ).

sort_by_keys(Items, KeyGoal, Sorted) :-
    map_list_to_pairs(KeyGoal, Items, Pairs),
    keysort(Pairs, SortedPairs),
    pairs_values(SortedPairs, Sorted).

invalid(Code, Message) :-
    throw(planning_error(missing_information, Message, [_{code: Code, message: Message}])).
