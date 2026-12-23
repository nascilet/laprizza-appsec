:- module(schedule_fixtures,
          [ spec_rules/1,
            pizza/3,
            work/4,
            work/5,
            table_group/5,
            snapshot/4,
            snapshot/5,
            read_scenario/2,
            check_feasible/2,
            entry_of/3
          ]).

% Dados de teste da AI07 no formato do contrato laprizza.preparation-planning/v1.

:- use_module(library(lists)).
:- use_module(library(apply)).
:- use_module(library(json)).

% Regras de tempo da especificacao (TR-001).
spec_rules(_{
    version: "TR-001",
    assembly: _{doughBaseSeconds: 20, doughPerUnitSeconds: 5, sauceBaseSeconds: 10,
                saucePerDoughUnitSeconds: 3, perToppingOrCheeseEntrySeconds: 3},
    cooking: _{firstDoughUnitSeconds: 60, perAdditionalDoughUnitSeconds: 10, perToppingEntrySeconds: 5},
    componentTypeRoles: _{'BASE_DOUGH': "DOUGH", 'BASE_SAUCE': "SAUCE", 'CHEESE': "CHEESE", 'TOPPING': "TOPPING"},
    activities: [_{code: "ASSEMBLY", resourceType: "ASSEMBLY_EMPLOYEE", dependsOn: []},
                 _{code: "COOKING", resourceType: "OVEN", dependsOn: ["ASSEMBLY"]}]
}).

% pizza(+DoughUnits, +TypeCodes, -Pizza): uma entrada por codigo de tipo.
pizza(Dough, Codes, _{kind: "PREDEFINED", pizzaSizeCode: "MEDIUM", doughUnits: Dough, components: Components}) :-
    findall(_{productId: P, pizzaComponentTypeCode: Code},
            ( nth1(I, Codes, Code), format(string(P), "PRD-~w", [I]) ),
            Components).

% work(+Id, +Sequence, +Pizza, -WorkItem): pizza por iniciar.
work(Id, Sequence, Pizza, Item) :-
    work(Id, Sequence, Pizza, _{}, Item).

% work(+Id, +Sequence, +Pizza, +Extra, -WorkItem): Extra muda o estado, horas e execucao.
work(Id, Sequence, Pizza, Extra, Item) :-
    Item0 = _{workItemId: Id, acceptanceSequence: Sequence, releaseOffsetS: 0,
              status: "PENDING", pizza: Pizza, execution: null},
    Item = Item0.put(Extra).

% table_group(+GroupId, +Marker, +ConfirmedOffset, +WorkItems, -Group)
table_group(Id, Marker, Confirmed, Items0, Group) :-
    maplist(release_at(Confirmed), Items0, Items),
    Group0 = _{groupId: Id, kind: "TABLE_SERVICE", simulation: false,
               confirmedAt: "2026-12-09T19:30:00+00:00", confirmedOffsetS: Confirmed, workItems: Items},
    ( Marker == null -> Group = Group0.put(kind, "NON_TABLE")
    ; Group = Group0.put(_{markerCode: Marker, markerAssignment: "ACTIVE"}) ).

release_at(Confirmed, Item0, Item) :-
    ( Item0.status == "PENDING" -> Item = Item0.put(releaseOffsetS, Confirmed) ; Item = Item0 ).

% snapshot(+Employees, +Ovens, +Groups, -Snapshot) com Ovens = [Id-Capacity].
snapshot(Employees, Ovens, Groups, Snapshot) :-
    snapshot(Employees, Ovens, [], Groups, Snapshot).

snapshot(Employees, Ovens, Blocks, Groups, _{
    contractVersion: "laprizza.preparation-planning/v1",
    snapshotId: "PIS-00000000-0000-0000-0000-000000000001",
    capturedAt: "2026-12-09T19:30:00+00:00",
    planOrigin: "2026-12-09T19:30:00+00:00",
    timeUnit: "SECONDS",
    horizon: _{fromOffsetS: 0, toOffsetS: 1800},
    simulation: false,
    kitchenConfiguration: _{code: "test-kitchen", revision: 1},
    resources: Resources,
    blockingIntervals: Blocks,
    timingRules: Rules,
    groups: Groups
}) :-
    spec_rules(Rules),
    findall(_{id: E, type: "ASSEMBLY_EMPLOYEE", capacity: 1}, member(E, Employees), Es),
    findall(_{id: O, type: "OVEN", capacity: C}, member(O-C, Ovens), Os),
    append(Es, Os, Resources).

% read_scenario(+RelativePath, -Document): ficheiro JSON a partir de planning-service/test.
read_scenario(Relative, Document) :-
    source_file(schedule_fixtures:spec_rules(_), Here),
    file_directory_name(Here, Dir),
    directory_file_path(Dir, Relative, Path),
    setup_call_cleanup(open(Path, read, Stream, [encoding(utf8)]),
                       json_read_dict(Stream, Document),
                       close(Stream)).

entry_of(Schedule, Id, Entry) :-
    member(Entry, Schedule.entries),
    Entry.item == Id,
    !.

% check_feasible(+Instance, +Schedule): duracoes, libertacao, precedencia,
% capacidade e indisponibilidades.
check_feasible(Instance, Schedule) :-
    findall(I, ( member(L, [Instance.pending, Instance.pinned, Instance.completed]), member(I, L) ), Items),
    forall(( member(E, Schedule.entries), E.kind == pending ),
           ( member(Item, Items), Item.id == E.item,
             E.assembly = act(_, null, AS, AE, _),
             E.cooking = act(_, _, CS, CE, _),
             AS >= Item.release,
             AE - AS =:= Item.assembly,
             CS >= AE,
             CE - CS =:= Item.cooking )),
    findall(Key-(S-End), schedule_interval(Schedule, Key, S, End), Used),
    findall(Key-(S-End), ( member(Key-Is, Instance.blocks), member(S-End, Is) ), Blocked),
    append(Used, Blocked, All),
    findall(Key, member(Key-_, All), Keys0), sort(Keys0, Keys),
    forall(member(Key, Keys),
           ( findall(S-End, member(Key-(S-End), All), Is0),
             msort(Is0, Is),
             no_overlap(Is) )).

schedule_interval(Schedule, Key, S, E) :-
    member(Entry, Schedule.entries),
    (   Entry.assembly = act(Key, null, S, E, _)
    ;   Entry.cooking = act(Oven, Slot, S, E, _), Slot \== null, Key = slot(Oven, Slot)
    ).

no_overlap([]).
no_overlap([_]).
no_overlap([_-E1, S2-E2|Rest]) :-
    E1 =< S2,
    no_overlap([S2-E2|Rest]).
