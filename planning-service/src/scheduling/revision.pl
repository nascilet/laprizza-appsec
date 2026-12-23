:- module(revision, [revision/5]).

% AI08 - Comparacao de um plano revisto com o plano anterior.
%
% revision(+Snapshot, +Instance, +Result, +Baseline, -Revision)
%
%   Snapshot  novo snapshot de entrada (fila, execucao e bloqueios atuais)
%   Instance  instancia construida a partir dele
%   Result    novo resultado (contrato v1), calculado com os metodos da AI07
%   Baseline  resultado anterior (contrato v1) que o plano novo substitui
%
% O replaneamento nao tem um modelo proprio: o novo plano e calculado pelo
% mesmo decoder e pelos mesmos algoritmos, que ja mantem fixas as
% atividades concluidas, protegem as que estao em curso, respeitam os
% bloqueios e contam a espera desde a confirmacao original. Este modulo
% so compara os dois planos:
%
%   - os tempos do plano anterior sao convertidos para a origem do novo
%     (as origens sao instantes absolutos diferentes);
%   - os grupos que entraram ou sairam sao indicados explicitamente e os
%     valores antigos e novos sao calculados sobre os mesmos grupos;
%   - as pizzas afetadas sao as que tem atividades por iniciar com outro
%     recurso ou outro horario;
%   - os conflitos do plano anterior com a situacao atual (recurso
%     removido, indisponivel, ou atividade que devia ter comecado e nao
%     comecou) explicam porque e preciso replanear.
%
% Nada e gravado: a confirmacao e a gravacao sao do backend (BCK15).

:- use_module(library(lists)).
:- use_module(library(apply)).
:- use_module(library(pairs)).

revision(Snapshot, Instance, Result, Baseline, Revision) :-
    baseline_valid(Baseline),
    origin_shift(Snapshot.planOrigin, Baseline.planOrigin, Shift),
    old_allocations(Baseline, Shift, OldActs),
    old_blocked(Baseline, OldBlocked),
    old_groups(Baseline, OldActs, OldBlocked, OldGroups),
    findall(G, ( member(Group, Instance.groups), get_dict(id, Group, G) ), NewGroups0),
    sort(NewGroups0, NewGroups),
    all_items(Instance, Items),
    ord_subtract(NewGroups, OldGroups, Added),
    ord_subtract(OldGroups, NewGroups, Removed),
    ord_intersection(OldGroups, NewGroups, Common),
    compare_groups(Common, Instance, Items, Result, OldActs, OldBlocked, Compared, Uncomparable),
    pairs_keys_values(Compared, ComparedIds, OldNew),
    pairs_keys_values(OldNew, OldTables, NewTables),
    totals(OldTables, OldW, OldG),
    totals(NewTables, NewW, NewG),
    verdict(NewW-NewG, OldW-OldG, Verdict),
    DW is NewW - OldW,
    DG is NewG - OldG,
    affected(Result, Common, OldActs, Affected),
    conflicts(Instance, Items, OldActs, Conflicts),
    ( Conflicts == [] -> BaselineValid = true ; BaselineValid = false ),
    maplist(added_json(Snapshot), Added, AddedJson),
    maplist(removed_json, Removed, RemovedJson),
    input_changes(Snapshot, Baseline, InputChanges),
    Revision = _{
        baselineSnapshotId: Baseline.snapshotId,
        baselinePlanOrigin: Baseline.planOrigin,
        originShiftS: Shift,
        inputChanges: InputChanges,
        membershipChanges: _{addedGroups: AddedJson,
                             removedGroups: RemovedJson,
                             uncomparableGroups: Uncomparable},
        comparedGroups: ComparedIds,
        old: _{totalTableWaitingS: OldW, totalReadinessGapS: OldG, tables: OldTables},
        new: _{totalTableWaitingS: NewW, totalReadinessGapS: NewG, tables: NewTables},
        difference: _{totalTableWaitingS: DW, totalReadinessGapS: DG, verdict: Verdict},
        affectedWorkItems: Affected,
        baselineValid: BaselineValid,
        baselineConflicts: Conflicts
    }.


% ----------------------------------------------------------------------
% Plano anterior
% ----------------------------------------------------------------------

baseline_valid(Baseline) :-
    (   is_dict(Baseline),
        get_dict(contractVersion, Baseline, "laprizza.preparation-planning/v1"),
        get_dict(snapshotId, Baseline, SnapshotId), string(SnapshotId),
        get_dict(planOrigin, Baseline, Origin), string(Origin),
        catch(parse_time(Origin, iso_8601, _), _, fail),
        get_dict(activities, Baseline, Activities), is_list(Activities),
        get_dict(tables, Baseline, Tables), is_list(Tables)
    ->  true
    ;   invalid('INVALID_BASELINE',
                "O plano anterior (baseline) tem de ser um resultado do contrato laprizza.preparation-planning/v1.")
    ).

% Segundos entre as duas origens: offset novo = offset antigo - Shift.
origin_shift(NewOrigin, OldOrigin, Shift) :-
    parse_time(NewOrigin, iso_8601, New),
    parse_time(OldOrigin, iso_8601, Old),
    Shift is round(New - Old).

% old(WorkItemId, Activity, GroupId, alloc(Resource, Slot, Start, End))
% com os tempos ja na origem do novo plano.
old_allocations(Baseline, Shift, OldActs) :-
    findall(old(Item, Activity, Group, alloc(Resource, Slot, S, E)),
            ( member(A, Baseline.activities),
              get_dict(workItemId, A, Item),
              get_dict(activity, A, Activity),
              ( get_dict(groupId, A, Group) -> true ; group_of(Item, Group) ),
              get_dict(resourceId, A, Resource),
              ( get_dict(slot, A, Slot0), integer(Slot0) -> Slot = Slot0 ; Slot = null ),
              S is A.startOffsetS - Shift,
              E is A.endOffsetS - Shift ),
            OldActs).

old_blocked(Baseline, Blocked) :-
    (   get_dict(blockedWorkItems, Baseline, List), is_list(List)
    ->  findall(Id, ( member(B, List), get_dict(workItemId, B, Id) ), Blocked)
    ;   Blocked = []
    ).

old_groups(Baseline, OldActs, OldBlocked, Groups) :-
    findall(G, ( member(T, Baseline.tables), get_dict(groupId, T, G) ), FromTables),
    findall(G, member(old(_, _, G, _), OldActs), FromActs),
    findall(G, ( member(Id, OldBlocked), group_of(Id, G) ), FromBlocked),
    (   get_dict(dispatchSequence, Baseline, Dispatch), is_list(Dispatch)
    ->  findall(G, ( member(Id, Dispatch), group_of(Id, G) ), FromDispatch)
    ;   FromDispatch = []
    ),
    append([FromTables, FromActs, FromBlocked, FromDispatch], All),
    sort(All, Groups).

% O identificador de uma pizza e o do grupo seguido de "-NN".
group_of(WorkItemId, GroupId) :-
    split_string(WorkItemId, "-", "", Parts),
    append(Init, [_], Parts),
    Init \== [],
    atomic_list_concat(Init, '-', Atom),
    atom_string(Atom, GroupId).

all_items(Instance, Items) :-
    append([Instance.pending, Instance.pinned, Instance.completed], Items).

item_by_id(Items, Id, Item) :-
    member(Item, Items),
    get_dict(id, Item, Id),
    !.


% ----------------------------------------------------------------------
% Valores antigos e novos sobre os mesmos grupos
% ----------------------------------------------------------------------

% Compared = [GroupId-(OldTable-NewTable)], Uncomparable = [_{groupId, reason}]
compare_groups([], _, _, _, _, _, [], []).
compare_groups([G|Gs], Instance, Items, Result, OldActs, OldBlocked, Compared, Uncomparable) :-
    compare_groups(Gs, Instance, Items, Result, OldActs, OldBlocked, Compared1, Uncomparable1),
    member(Group, Instance.groups),
    get_dict(id, Group, G),
    !,
    (   \+ ( member(T, Result.tables), get_dict(groupId, T, G) )
    ->  Compared = Compared1,
        Uncomparable = [_{groupId: G, reason: "O novo plano tem pizzas bloqueadas neste grupo."}|Uncomparable1]
    ;   \+ old_table(Group, Items, OldActs, OldBlocked, _)
    ->  Compared = Compared1,
        Uncomparable = [_{groupId: G, reason: "O plano anterior não tem a hora de prontidão de todas as pizzas deste grupo."}|Uncomparable1]
    ;   old_table(Group, Items, OldActs, OldBlocked, Old),
        member(T, Result.tables), get_dict(groupId, T, G), !,
        new_table(T, New),
        Compared = [G-(Old-New)|Compared1],
        Uncomparable = Uncomparable1
    ).

% Prontidao de cada pizza no plano anterior: fim da cozedura planeada ou,
% para uma pizza concluida sem atividades registadas, a hora real.
old_table(Group, Items, OldActs, OldBlocked, Table) :-
    maplist(old_ready(Items, OldActs, OldBlocked), Group.items, Readies),
    max_list(Readies, Last),
    min_list(Readies, First),
    Waiting is Last - Group.confirmed,
    Gap is Last - First,
    Table = _{groupId: Group.id, firstReadyOffsetS: First, lastReadyOffsetS: Last,
              waitingS: Waiting, readinessGapS: Gap}.

old_ready(_, OldActs, _, Id, Ready) :-
    memberchk(old(Id, "COOKING", _, alloc(_, _, _, Ready)), OldActs),
    !.
old_ready(Items, _, OldBlocked, Id, Ready) :-
    \+ memberchk(Id, OldBlocked),
    item_by_id(Items, Id, Item),
    Item.status == 'COMPLETED',
    Item.completed \== null,
    Ready = Item.completed.

new_table(T, _{groupId: T.groupId, firstReadyOffsetS: T.firstReadyOffsetS,
               lastReadyOffsetS: T.lastReadyOffsetS,
               waitingS: T.waitingS, readinessGapS: T.readinessGapS}).

totals(Tables, W, G) :-
    foldl(add_table, Tables, 0-0, W-G).

add_table(Table, W0-G0, W-G) :-
    W is W0 + Table.waitingS,
    G is G0 + Table.readinessGapS.

% Ordem lexicografica: o intervalo so conta quando a espera e igual.
verdict(NW-_, OW-_, "BETTER") :- NW < OW, !.
verdict(NW-_, OW-_, "WORSE") :- NW > OW, !.
verdict(_-NG, _-OG, "BETTER") :- NG < OG, !.
verdict(_-NG, _-OG, "WORSE") :- NG > OG, !.
verdict(_, _, "EQUAL").


% ----------------------------------------------------------------------
% Pizzas afetadas
% ----------------------------------------------------------------------

% So contam as atividades nao fixas (por iniciar ou estimadas) dos grupos
% que ja estavam no plano anterior; os grupos novos aparecem nas mudancas
% de composicao.
affected(Result, Common, OldActs, Affected) :-
    findall(Id-change(Activity, Group, Old, New, Change),
            ( member(A, Result.activities),
              A.fixed == false,
              get_dict(groupId, A, Group),
              memberchk(Group, Common),
              get_dict(workItemId, A, Id),
              get_dict(activity, A, Activity),
              new_alloc(A, New),
              ( memberchk(old(Id, Activity, _, Old), OldActs) -> true ; Old = none ),
              change(Activity, Old, New, Change) ),
            Planned),
    findall(Id-change(none, Group, none, none, "BLOCKED"),
            ( member(B, Result.blockedWorkItems),
              get_dict(workItemId, B, Id),
              group_of(Id, Group),
              memberchk(Group, Common) ),
            Blocked),
    append(Planned, Blocked, All0),
    keysort(All0, All),
    group_pairs_by_key(All, ByItem),
    include(has_change, ByItem, Changed),
    maplist(affected_json(OldActs, Result), Changed, Affected).

new_alloc(A, alloc(A.resourceId, Slot, A.startOffsetS, A.endOffsetS)) :-
    ( get_dict(slot, A, Slot0), integer(Slot0) -> Slot = Slot0 ; Slot = null ).

change(Activity, none, _, Change) :-
    !,
    atomic_list_concat([Activity, '_NEWLY_PLANNED'], Atom),
    atom_string(Atom, Change).
change(Activity, alloc(R0, S0, _, _), alloc(R, S, _, _), Change) :-
    ( R0 \== R ; S0 \== S ),
    atomic_list_concat([Activity, '_REASSIGNED'], Atom),
    atom_string(Atom, Change).
change(Activity, alloc(_, _, B0, E0), alloc(_, _, B, E), Change) :-
    ( B0 =\= B ; E0 =\= E ),
    atomic_list_concat([Activity, '_RESCHEDULED'], Atom),
    atom_string(Atom, Change).

has_change(_-[_|_]).

affected_json(OldActs, Result, Id-Changes, Json) :-
    Changes = [change(_, Group, _, _, _)|_],
    findall(C, member(change(_, _, _, _, C), Changes), Codes0),
    sort(Codes0, Codes),
    allocation_pair(Id, OldActs, OldJson),
    new_allocation_pair(Id, Result, NewJson),
    Json = _{workItemId: Id, groupId: Group, changes: Codes, old: OldJson, new: NewJson}.

allocation_pair(Id, OldActs, _{assembly: A, cooking: C}) :-
    ( memberchk(old(Id, "ASSEMBLY", _, AA), OldActs) -> alloc_json(AA, A) ; A = null ),
    ( memberchk(old(Id, "COOKING", _, CA), OldActs) -> alloc_json(CA, C) ; C = null ).

new_allocation_pair(Id, Result, _{assembly: A, cooking: C}) :-
    new_activity_json(Id, "ASSEMBLY", Result, A),
    new_activity_json(Id, "COOKING", Result, C).

new_activity_json(Id, Activity, Result, Json) :-
    (   member(X, Result.activities),
        get_dict(workItemId, X, Id),
        get_dict(activity, X, Activity)
    ->  new_alloc(X, Alloc), alloc_json(Alloc, Json)
    ;   Json = null
    ).

alloc_json(alloc(R, Slot, S, E), _{resourceId: R, slot: Slot, startOffsetS: S, endOffsetS: E}).


% ----------------------------------------------------------------------
% Conflitos do plano anterior com a situacao atual
% ----------------------------------------------------------------------

conflicts(Instance, Items, OldActs, Conflicts) :-
    findall(Item-Activity-Code-Alloc,
            ( member(old(Item, Activity, _, Alloc), OldActs),
              item_by_id(Items, Item, Dict),
              unstarted(Dict, Activity),
              conflict(Instance, Activity, Alloc, Code) ),
            Found0),
    sort(Found0, Found),
    maplist(conflict_json, Found, Conflicts).

% Atividades que ainda nao comecaram no novo snapshot.
unstarted(Item, _) :-
    Item.status == 'PENDING'.
unstarted(Item, "COOKING") :-
    Item.status == 'IN_PROGRESS',
    \+ ( member(A, Item.execution), get_dict(activity, A, "COOKING") ).

conflict(Instance, Activity, alloc(R, Slot, _, _), 'RESOURCE_REMOVED') :-
    \+ resource_key(Instance, Activity, R, Slot, _).
conflict(Instance, Activity, alloc(R, Slot, S, E), 'RESOURCE_UNAVAILABLE') :-
    resource_key(Instance, Activity, R, Slot, Key),
    memberchk(Key-Intervals, Instance.blocks),
    once(( member(BS-BE, Intervals), S < BE, E > BS )).
conflict(_, _, alloc(_, _, S, _), 'START_PASSED') :-
    S < 0.

resource_key(Instance, "ASSEMBLY", R, _, R) :-
    memberchk(R, Instance.employees).
resource_key(Instance, "COOKING", R, Slot, slot(R, Slot)) :-
    memberchk(slot(R, Slot), Instance.slots).

conflict_json(Item-Activity-Code-alloc(R, Slot, S, E), Json) :-
    conflict_message(Code, Message),
    atom_string(Code, CodeString),
    Json = _{workItemId: Item, activity: Activity, code: CodeString,
             resourceId: R, slot: Slot, startOffsetS: S, endOffsetS: E,
             message: Message}.

conflict_message('RESOURCE_REMOVED',
                 "O recurso atribuído no plano anterior já não existe na configuração da cozinha.").
conflict_message('RESOURCE_UNAVAILABLE',
                 "O recurso atribuído no plano anterior está indisponível nesse período.").
conflict_message('START_PASSED',
                 "A atividade devia ter começado antes da origem do novo plano e ainda não começou.").


% ----------------------------------------------------------------------
% Composicao e versoes
% ----------------------------------------------------------------------

added_json(Snapshot, GroupId, Json) :-
    member(Group, Snapshot.groups),
    get_dict(groupId, Group, GroupId),
    !,
    findall(W, ( member(I, Group.workItems), get_dict(workItemId, I, W) ), Items),
    ( get_dict(simulation, Group, true) -> Simulation = true ; Simulation = false ),
    (   Simulation == true
    ->  Reason = "Pizza especial simulada acrescentada."
    ;   Reason = "Encomenda confirmada que não estava no plano anterior."
    ),
    Json = _{groupId: GroupId, simulation: Simulation, workItemIds: Items, reason: Reason}.

removed_json(GroupId, _{groupId: GroupId,
                        reason: "O grupo já não está no novo snapshot: as pizzas foram concluídas ou o grupo saiu do horizonte."}).

input_changes(Snapshot, Baseline, _{kitchenConfigurationChanged: Kitchen, timingRulesChanged: Rules}) :-
    (   get_dict(kitchenConfiguration, Baseline, Old),
        get_dict(code, Old, Code), get_dict(revision, Old, Revision),
        Code == Snapshot.kitchenConfiguration.code,
        Revision == Snapshot.kitchenConfiguration.revision
    ->  Kitchen = false
    ;   Kitchen = true
    ),
    (   get_dict(timingRulesVersion, Baseline, Version),
        Version == Snapshot.timingRules.version
    ->  Rules = false
    ;   Rules = true
    ).

invalid(Code, Message) :-
    throw(planning_error(invalid_input, Message, [_{code: Code, message: Message}])).
