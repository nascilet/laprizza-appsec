:- module(decoder, [decode/3]).

% AI07 - Decoder serial partilhado por todos os algoritmos (AI07, AI10, AI12).
%
% decode(+Instance, +Sequence, -Schedule) transforma uma sequencia de
% pizzas por iniciar (itens da instancia) num escalonamento viavel:
%
%   1. As pizzas concluidas mantem a hora real em que ficaram prontas.
%      As pizzas em curso mantem as atividades registadas; sem registo,
%      a montagem comeca na hora de inicio registada e ocupa um empregado
%      e um slot (tempos estimados).
%   2. Cada pizza da sequencia e montada pelo empregado que a pode comecar
%      mais cedo, a partir da libertacao, em qualquer periodo livre que
%      chegue (tambem entre atividades ja colocadas) e fora das
%      indisponibilidades. Empate: menor identificador.
%   3. A cozedura e colocada da mesma forma no slot de forno que a pode
%      comecar mais cedo depois da montagem. Empate: forno, depois slot.
%   4. Alinhamento de prontidao: em cada grupo, a cozedura das pizzas que
%      acabam antes da ultima e atrasada, no mesmo slot, para o tempo
%      livre que se lhe segue, acabando o mais perto possivel da ultima;
%      depois, a montagem de cada pizza por iniciar e atrasada, no mesmo
%      empregado, para acabar o mais perto possivel do inicio da cozedura.
%      Uma pizza em curso com a cozedura ainda por iniciar (AI08) tambem
%      pode ter a cozedura atrasada; a montagem registada nunca muda.
%      O alinhamento repete-se sobre todos os grupos ate nada mudar.
%      So usa tempo livre: nenhuma outra atividade muda, nenhum tempo de
%      espera muda e o intervalo de prontidao so pode diminuir.
%
% Schedule = schedule{entries: [Entry], blocked: [WorkItemId-Reason]}
% Entry    = entry{item, group, kind, assembly, cooking, ready}
%   kind     completed | pinned | pending
%   assembly act(Resource, null, Start, End, Origin) ou none
%   cooking  act(OvenId, Slot, Start, End, Origin) ou none
%   Origin   recorded | estimated | planned
%
% Uma pizza que nao cabe antes de uma indisponibilidade sem fim fica
% bloqueada: nunca se inventam recursos nem duracoes.

:- use_module(library(lists)).
:- use_module(library(apply)).
:- use_module(library(assoc)).
:- use_module(library(pairs)).
:- use_module(instance, [far_time/1]).

decode(Instance, Sequence, schedule{entries: Entries, blocked: Blocked}) :-
    initial_busy(Instance, Busy0),
    State0 = st(Busy0, [], []),
    foldl(place_completed, Instance.completed, State0, State1),
    foldl(place_pinned(Instance), Instance.pinned, State1, State2),
    foldl(place_pending(Instance), Sequence, State2, st(Busy3, EntriesRev, BlockedRev)),
    reverse(EntriesRev, Entries0),
    reverse(BlockedRev, Blocked),
    align(Instance.groups, Entries0, Busy3, Entries).


% ----------------------------------------------------------------------
% Linhas de tempo dos recursos
% ----------------------------------------------------------------------

initial_busy(Instance, Busy) :-
    Keys0 = Instance.employees,
    append(Keys0, Instance.slots, Keys),
    findall(Key-Intervals,
            ( member(Key, Keys),
              ( memberchk(Key-Intervals, Instance.blocks) -> true ; Intervals = [] ) ),
            Pairs),
    list_to_assoc(Pairs, Busy).

intervals(Busy, Key, Intervals) :-
    ( get_assoc(Key, Busy, Intervals) -> true ; Intervals = [] ).

occupy(Key, Start, End, Busy0, Busy) :-
    intervals(Busy0, Key, Intervals),
    put_assoc(Key, Busy0, [Start-End|Intervals], Busy).

% fit(+Earliest, +Duration, +Intervals, -Start): primeiro inicio >= Earliest
% em que [Start, Start+Duration) nao se sobrepoe a nenhum intervalo.
fit(T, Duration, Intervals, Start) :-
    (   member(S-E, Intervals), T < E, T + Duration > S
    ->  fit(E, Duration, Intervals, Start)
    ;   Start = T
    ).

% Recurso (de Keys) que permite comecar mais cedo; empate pela ordem padrao
% das chaves (identificador, depois slot).
earliest(Keys, Earliest, Duration, Busy, Start, Key) :-
    findall(S-K, ( member(K, Keys), intervals(Busy, K, Is), fit(Earliest, Duration, Is, S) ), Options),
    msort(Options, [Start-Key|_]).

fits_in_time(Start) :-
    far_time(Far),
    Start < Far.


% ----------------------------------------------------------------------
% Pizzas concluidas e em curso
% ----------------------------------------------------------------------

place_completed(Item, st(Busy0, Entries, Blocked), st(Busy, [Entry|Entries], Blocked)) :-
    recorded(Item, "ASSEMBLY", Item.assembly, Assembly),
    recorded(Item, "COOKING", Item.cooking, Cooking),
    occupy_act(Assembly, Busy0, Busy1),
    occupy_act(Cooking, Busy1, Busy),
    (   Cooking = act(_, _, _, Ready, _)
    ->  true
    ;   Item.completed \== null
    ->  Ready = Item.completed
    ;   throw(planning_error(missing_information,
                             "Uma pizza concluída não tem hora de conclusão.",
                             [_{code: 'EXECUTION_TIME_MISSING', workItemId: Item.id,
                                message: "Uma pizza concluída não tem hora de conclusão."}]))
    ),
    Entry = entry{item: Item.id, group: Item.group, kind: completed,
                  assembly: Assembly, cooking: Cooking, ready: Ready}.

place_pinned(Instance, Item, st(Busy0, Entries, Blocked0), st(Busy, Entries1, Blocked)) :-
    recorded(Item, "ASSEMBLY", Item.assembly, RecordedAssembly),
    (   RecordedAssembly = act(_, _, _, AssemblyEnd, recorded)
    ->  Assembly = RecordedAssembly,
        CookingFrom is max(0, AssemblyEnd),
        CookingOrigin = planned
    ;   ( Item.started == null -> From = Item.release ; From = Item.started ),
        earliest(Instance.employees, From, Item.assembly, Busy0, AStart, Employee),
        AEnd is AStart + Item.assembly,
        Assembly = act(Employee, null, AStart, AEnd, estimated),
        CookingFrom = AEnd,
        CookingOrigin = estimated
    ),
    occupy_act(Assembly, Busy0, Busy1),
    recorded(Item, "COOKING", Item.cooking, RecordedCooking),
    (   RecordedCooking \== none
    ->  Cooking = RecordedCooking
    ;   earliest(Instance.slots, CookingFrom, Item.cooking, Busy1, CStart, slot(Oven, Slot)),
        CEnd is CStart + Item.cooking,
        Cooking = act(Oven, Slot, CStart, CEnd, CookingOrigin)
    ),
    Assembly = act(_, _, AS, _, _),
    Cooking = act(_, _, CS, CE, _),
    (   fits_in_time(AS), fits_in_time(CS)
    ->  occupy_act(Cooking, Busy1, Busy),
        Entries1 = [entry{item: Item.id, group: Item.group, kind: pinned,
                          assembly: Assembly, cooking: Cooking, ready: CE}|Entries],
        Blocked = Blocked0
    ;   Busy = Busy0, Entries1 = Entries,
        Blocked = [Item.id-"Nenhum recurso disponível antes de uma indisponibilidade sem fim."|Blocked0]
    ).

% Atividade registada (BCK16/BCK17) com o recurso e os tempos reais.
% Sem fim registado, o fim e estimado pela duracao planeada.
recorded(Item, Activity, Duration, Act) :-
    (   member(A, Item.execution),
        get_dict(activity, A, Activity)
    ->  get_dict(resourceId, A, Resource),
        get_dict(startOffsetS, A, Start),
        ( get_dict(slot, A, Slot0), integer(Slot0) -> Slot = Slot0 ; Slot = null ),
        (   get_dict(endOffsetS, A, End0), integer(End0)
        ->  End = End0, Origin = recorded
        ;   End is Start + Duration, Origin = recorded
        ),
        Act = act(Resource, Slot, Start, End, Origin)
    ;   Act = none
    ).

occupy_act(none, Busy, Busy).
occupy_act(act(Resource, null, Start, End, _), Busy0, Busy) :-
    !,
    occupy(Resource, Start, End, Busy0, Busy).
occupy_act(act(Oven, Slot, Start, End, _), Busy0, Busy) :-
    occupy(slot(Oven, Slot), Start, End, Busy0, Busy).


% ----------------------------------------------------------------------
% Pizzas por iniciar
% ----------------------------------------------------------------------

place_pending(Instance, Item, st(Busy0, Entries, Blocked0), st(Busy, Entries1, Blocked)) :-
    earliest(Instance.employees, Item.release, Item.assembly, Busy0, AStart, Employee),
    AEnd is AStart + Item.assembly,
    occupy(Employee, AStart, AEnd, Busy0, Busy1),
    earliest(Instance.slots, AEnd, Item.cooking, Busy1, CStart, slot(Oven, Slot)),
    CEnd is CStart + Item.cooking,
    (   fits_in_time(AStart), fits_in_time(CStart)
    ->  occupy(slot(Oven, Slot), CStart, CEnd, Busy1, Busy),
        Entry = entry{item: Item.id, group: Item.group, kind: pending,
                      assembly: act(Employee, null, AStart, AEnd, planned),
                      cooking: act(Oven, Slot, CStart, CEnd, planned),
                      ready: CEnd},
        Entries1 = [Entry|Entries],
        Blocked = Blocked0
    ;   Busy = Busy0,
        Entries1 = Entries,
        Blocked = [Item.id-"Nenhum recurso disponível antes de uma indisponibilidade sem fim."|Blocked0]
    ).


% ----------------------------------------------------------------------
% Alinhamento de prontidao
% ----------------------------------------------------------------------

% Repete-se ate nada mudar: alinhar um grupo pode libertar tempo que um
% grupo ja alinhado passa a poder usar. Cada passagem so atrasa atividades
% para tempo livre, sem passar da ultima pizza do grupo, por isso termina.
align(Groups, Entries0, Busy0, Entries) :-
    foldl(align_group, Groups, Entries0-Busy0, Entries1-Busy1),
    (   Entries1 == Entries0
    ->  Entries = Entries1
    ;   align(Groups, Entries1, Busy1, Entries)
    ).

align_group(Group, Entries0-Busy0, Entries-Busy) :-
    GroupId = Group.id,
    include(in_group(GroupId), Entries0, Members),
    (   Members == []
    ->  Entries = Entries0, Busy = Busy0
    ;   maplist(ready_of, Members, Readies),
        max_list(Readies, Target),
        include(movable(Target), Members, Movable),
        map_list_to_pairs(alignment_key, Movable, Keyed),
        keysort(Keyed, Sorted),
        pairs_values(Sorted, Ordered),
        foldl(align_entry(Target), Ordered, Entries0-Busy0, Entries-Busy)
    ).

in_group(GroupId, Entry) :- Entry.group == GroupId.
ready_of(Entry, Entry.ready).
movable(_, Entry) :- Entry.kind == pending, !.
movable(_, Entry) :-
    Entry.kind == pinned,
    Entry.assembly = act(_, _, _, _, recorded),
    Entry.cooking = act(_, _, _, _, planned).
alignment_key(Entry, k(Negative, Entry.item)) :- Negative is -Entry.ready.

% O item e procurado pelo identificador na lista atual de entradas.
align_entry(Target, Planned, Entries0-Busy0, Entries-Busy) :-
    Id = Planned.item,
    nth0(Index, Entries0, Entry, Rest),
    Entry.item == Id,
    !,
    Entry.cooking = act(Oven, Slot, CS, CE, Origin),
    SlotKey = slot(Oven, Slot),
    release_interval(SlotKey, CS, CE, Busy0, Busy1, Others),
    next_start(Others, CS, Next),
    (   CE < Target
    ->  NewCE is max(CE, min(Target, Next))
    ;   NewCE = CE
    ),
    NewCS is CS + NewCE - CE,
    occupy(SlotKey, NewCS, NewCE, Busy1, Busy2),
    align_assembly(Entry, NewCS, Busy2, Busy, Assembly),
    Moved = Entry.put(_{cooking: act(Oven, Slot, NewCS, NewCE, Origin),
                        assembly: Assembly,
                        ready: NewCE}),
    nth0(Index, Entries, Moved, Rest).

% A montagem de uma pizza por iniciar acaba o mais perto possivel do inicio
% da cozedura; a de uma pizza em curso ja aconteceu e fica como esta.
align_assembly(Entry, _, Busy, Busy, Entry.assembly) :-
    Entry.kind == pinned,
    !.
align_assembly(Entry, CookingStart, Busy0, Busy, act(Employee, null, NewAS, NewAE, AOrigin)) :-
    Entry.assembly = act(Employee, null, AS, AE, AOrigin),
    release_interval(Employee, AS, AE, Busy0, Busy1, AOthers),
    next_start(AOthers, AS, ANext),
    NewAE is max(AE, min(CookingStart, ANext)),
    NewAS is AS + NewAE - AE,
    occupy(Employee, NewAS, NewAE, Busy1, Busy).

release_interval(Key, Start, End, Busy0, Busy, Others) :-
    intervals(Busy0, Key, Intervals),
    selectchk(Start-End, Intervals, Others),
    put_assoc(Key, Busy0, Others, Busy).

% Inicio do primeiro intervalo ocupado que comeca em After ou depois.
next_start(Intervals, After, Next) :-
    far_time(Far),
    foldl(earlier_start(After), Intervals, Far, Next).

earlier_start(After, S-_, Next0, Next) :-
    ( S >= After, S < Next0 -> Next = S ; Next = Next0 ).
