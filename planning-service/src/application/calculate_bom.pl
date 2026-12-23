:- module(calculate_bom, [bom_calculate/3]).

% AI01 - Bill of Materials e necessidades de stock para encomendas de pizza.
%
% O backend envia apenas o cenario (scenarioId) e, opcionalmente, as
% encomendas a considerar (orderIds). As encomendas, a BOM e o stock sao
% lidos do snapshot do backend (AI06, modelo pull):
%   - um cenario de demonstracao (dados simulados, reprodutiveis); ou
%   - um calculo BOM guardado pelo backend com dados reais do catalogo.
%
% O calculo usa primeiro o stock de cada item (incluindo agregados),
% expande apenas a quantidade em falta dos agregados produzidos
% internamente e repoe diretamente os agregados comprados
% (hierarchical_bom). Nunca altera stock: o stock restante e hipotetico.

:- use_module(library(date)).
:- use_module(library(apply)).
:- use_module(library(lists)).
:- use_module(library(ugraphs)).
:- use_module(library(aggregate)).
:- use_module('../rules/hierarchical_bom', [plan_bom_requests/4]).
:- use_module('../rules/bom_diagnostics', [bom_problems/4]).
:- use_module('../knowledge/knowledge_base', [build_knowledge_base/2, forecast_date_and_item/3]).

:- meta_predicate bom_calculate(2, +, -).

% FetchSnapshot(+InputId, -Snapshot) fornece um snapshot normalizado e coerente.
bom_calculate(FetchSnapshot, Request, Result) :-
    ( get_dict(scenarioId, Request, Scenario), Scenario \== null, Scenario \== "demo"
    -> ScenarioId = Scenario
    ;  ScenarioId = "forecast-001"
    ),
    call(FetchSnapshot, ScenarioId, Snapshot),
    select_orders(Request, Snapshot.forecasts, Orders),
    build_knowledge_base(Snapshot.put(forecasts, Orders), KB),
    maplist(order_request, KB.forecasts, Requests),
    Bom = KB.bom,
    Stock = KB.stock,
    check_inputs(Requests, Bom, Stock),
    ( plan_bom_requests(Requests, Bom, Stock, Plan)
    -> bom_items(Requests, Bom, Plan, Stock, Snapshot.itemUnits, Items)
    ;  throw(planning_error(
           missing_information,
           "A BOM tem referências em falta, inválidas ou cíclicas.",
           []
       ))
    ),
    source(Snapshot, Source),
    ( Source == "ACTUAL" -> Simulation = false ; Simulation = true ),
    warnings(Simulation, Items, Warnings),
    get_time(Now),
    stamp_date_time(Now, Date, 'UTC'),
    format_time(atom(ExecutedAt), '%FT%TZ', Date),
    Result = _{
        calculation: _{
            id: Request.get(calculationId, null),
            type: "BOM",
            executedAt: ExecutedAt,
            simulation: Simulation,
            source: Source,
            scenarioId: ScenarioId,
            snapshotId: Snapshot.snapshotId,
            % AI06: versao e instante de leitura dos dados usados.
            dataVersion: Snapshot.get(version, null),
            retrievedAt: Snapshot.get(retrievedAt, null)
        },
        orders: Orders,
        items: Items,
        warnings: Warnings
    }.


source(Snapshot, Source) :-
    ( get_dict(source, Snapshot, Source0), Source0 == "ACTUAL"
    -> Source = "ACTUAL"
    ;  Source = "SIMULATED"
    ).


% Explica cada problema dos dados, em vez de um erro generico.
check_inputs(Requests, Bom, Stock) :-
    bom_problems(Requests, Bom, Stock, Problems),
    ( Problems == []
    -> true
    ;  throw(planning_error(
           missing_information,
           "As encomendas, a BOM ou o stock têm dados em falta ou inválidos.",
           Problems
       ))
    ).


select_orders(Request, Rows, Orders) :-
    include(has_order_id, Rows, Available),
    ( Available == []
    -> throw(planning_error(missing_information, "O cenário não contém encomendas de pizza.", []))
    ; get_dict(orderIds, Request, Ids), Ids \== null
    -> maplist(known_order(Available), Ids),
       include(order_selected(Ids), Available, Orders)
    ;  Orders = Available
    ).

has_order_id(Row) :-
    get_dict(orderId, Row, Id),
    string(Id),
    Id \== "".

known_order(Orders, Id) :-
    ( member(Row, Orders), Row.orderId == Id
    -> true
    ;  format(string(Message), "Encomenda não encontrada: ~s.", [Id]),
       throw(planning_error(not_found, Message, []))
    ).

order_selected(Ids, Row) :-
    memberchk(Row.orderId, Ids).

order_request(Pizza, request(Item, Quantity)) :-
    ( Pizza = pizza(_, _, _, Quantity)
    -> forecast_date_and_item(Pizza, _, Item)
    ;  throw(planning_error(missing_information, "O cenário contém uma encomenda de pizza inválida.", []))
    ).


% Um item por produto necessario:
%   required      necessidade total do item nestas encomendas
%   available     stock disponivel antes do calculo
%   withdrawn     quantidade retirada do stock (hipotetica)
%   produced      quantidade de um agregado produzido internamente que
%                 falta em stock e foi expandida nos seus ingredientes
%   replenishment quantidade a repor (materias-primas e agregados comprados)
%   remaining     stock hipotetico restante (nunca negativo)
%
% required = withdrawn + produced + replenishment: a parte produzida de um
% agregado so aparece nos ingredientes, por isso nada e contado duas vezes.
% As pizzas encomendadas (sem stock) nao sao listadas.
bom_items(Requests, Bom, Plan, Stock, Units, Items) :-
    gross_demands(Requests, Bom, Plan.withdrawals, Demands),
    findall(Id,
            ( member(Id-Demand, Demands), Demand > 0,
              \+ ( memberchk(request(Id, _), Requests),
                   \+ memberchk(stock(Id, _), Stock) ) ),
            Ids0),
    sort(Ids0, Ids),
    maplist(bom_item(Plan, Bom, Stock, Units, Demands), Ids, Items).

bom_item(Plan, Bom, Stock, Units, Demands, Id, Item) :-
    ( memberchk(need(Id, Withdrawal), Plan.withdrawals) -> true ; Withdrawal = 0 ),
    ( memberchk(need(Id, Replenishment), Plan.shortages) -> true ; Replenishment = 0 ),
    ( memberchk(stock(Id, Available), Stock) -> true ; Available = 0 ),
    memberchk(Id-Required, Demands),
    ( memberchk(assembly(Id, _), Bom)
    -> Produced is Required - Withdrawal
    ;  Produced = 0
    ),
    Remaining is Available - Withdrawal,
    atom_string(Id, TextId),
    ( member(Definition, Units), Definition.itemId == TextId
    -> Unit = Definition.unit
    ;  Unit = ""
    ),
    Item = _{itemId:Id, required:Required, available:Available,
             withdrawn:Withdrawal, produced:Produced, remaining:Remaining,
             replenishment:Replenishment, unit:Unit}.


% Necessidade total de cada item. Os agregados sao processados dos
% produtos finais para os ingredientes (ordem topologica): so a parte
% de um agregado que nao sai do stock passa para os seus componentes.
% Como o stock e consumido de forma monotona, o total retirado de um
% item e min(stock, necessidade total), qualquer que seja a ordem das
% encomendas, o que coincide com o plano de hierarchical_bom.
gross_demands(Requests, Bom, Withdrawals, Demands) :-
    findall(P-C, ( member(assembly(P, Cs), Bom), member(component(C, _), Cs) ), Edges),
    findall(I, ( member(D, Bom), bom_item_id(D, I) ), Items0),
    findall(I, member(request(I, _), Requests), Requested),
    append(Items0, Requested, Items1),
    sort(Items1, Items),
    vertices_edges_to_ugraph(Items, Edges, Graph),
    top_sort(Graph, Order),
    findall(I-Q, member(request(I, Q), Requests), Direct),
    foldl(propagate(Bom, Withdrawals), Order, Direct, Pairs),
    findall(I-Total,
            ( member(I, Items),
              aggregate_all(sum(Q), member(I-Q, Pairs), Total) ),
            Demands).

propagate(Bom, Withdrawals, Item, Pairs0, Pairs) :-
    aggregate_all(sum(Q), member(Item-Q, Pairs0), Demand),
    ( memberchk(assembly(Item, Components), Bom)
    -> ( memberchk(need(Item, Withdrawn), Withdrawals) -> true ; Withdrawn = 0 ),
       Produced is Demand - Withdrawn,
       findall(C-Q,
               ( member(component(C, PerUnit), Components), Q is Produced * PerUnit ),
               Children),
       append(Pairs0, Children, Pairs)
    ;  Pairs = Pairs0
    ).

bom_item_id(raw(I), I).
bom_item_id(purchased(I), I).
bom_item_id(assembly(I, _), I).


warnings(Simulation, Items, Warnings) :-
    include(needs_replenishment, Items, Short),
    length(Short, NShort),
    ( NShort > 0
    -> format(string(ShortMessage),
              "O stock não chega para estas encomendas: ~d item(ns) precisam de reposição.",
              [NShort]),
       ShortWarnings = [_{code:"REPLENISHMENT_NEEDED", message:ShortMessage}]
    ;  ShortWarnings = []
    ),
    ( Simulation == true
    -> SimWarnings = [_{code:"SIMULATED_INPUTS",
                        message:"Cálculo com dados simulados: o resultado é uma simulação."}]
    ;  SimWarnings = []
    ),
    append(SimWarnings, ShortWarnings, Warnings).

needs_replenishment(Item) :-
    Item.replenishment > 0.