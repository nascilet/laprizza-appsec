
:- module(hierarchical_bom, [
    plan_bom/5,
    plan_bom_requests/4
]).

:- use_module(library(ugraphs)).

% AI02 - BOM hierarquica com stock hipotetico.
%
% Tipos de produto:
%
% raw(flour)
%   Materia-prima comprada.
%
% purchased(dough)
%   Agregado comprado ao fornecedor.
%   Nao se decompõe em ingredientes.
%
% assembly(dough, [
%     component(flour, 100),
%     component(water, 50)
% ])
%   Agregado produzido internamente.
%   Se faltar stock, expande os componentes.
%
% Exemplo de pizza:
%
% assembly(margherita_medium, [
%     component(dough, 1),
%     component(cheese, 80)
% ])
%
% Stock:
%   [stock(dough, 4), stock(flour, 1000)]
%
% Pedidos:
%   [request(margherita_medium, 10)]
%
% As quantidades dos componentes sao expressas
% nas respetivas unidades de stock.
%
% O stock e transportado entre chamadas recursivas.
% Nao se usam assert/retract.
%
% Restricoes:
% - Quantidades inteiras nao negativas.
% - Componentes com quantidades positivas.
% - Uma unica definicao por produto.
% - Ciclos na BOM nao sao permitidos.
% - Nao existem perdas de producao.


% --------------------------------------------------
% ENTRADAS PUBLICAS
% --------------------------------------------------

% Planeamento de um unico produto.

plan_bom(Product, Quantity, Bom, Stock, Result) :-
    plan_bom_requests(
        [request(Product, Quantity)],
        Bom,
        Stock,
        Result
    ).


% Planeamento de varios produtos com stock partilhado.
%
% Resultado:
% - withdrawals: stock efetivamente consumido
% - shortages: necessidades de compra
% - remainingStock: stock hipotetico final
% - simulation: true

plan_bom_requests(Requests, Bom, Stock, Result) :-
    valid_requests(Requests),
    valid_bom(Bom),
    valid_stock(Stock),
    unique_definitions(Bom),
    complete_acyclic_bom(Bom),
    unique_stock_items(Stock),

    process_requests(
        Requests,
        Bom,
        Stock,
        RemainingStock,
        Withdrawals0,
        Shortages0
    ),

    group_quantities(Withdrawals0, Withdrawals),
    group_quantities(Shortages0, Shortages),

    Result = _{
        withdrawals: Withdrawals,
        shortages: Shortages,
        remainingStock: RemainingStock,
        simulation: true
    }.


% --------------------------------------------------
% VALIDACAO DOS PEDIDOS
% --------------------------------------------------

valid_requests([]).

valid_requests([request(Product, Quantity)|Rest]) :-
    valid_id(Product),
    integer(Quantity),
    Quantity >= 0,
    valid_requests(Rest).


% --------------------------------------------------
% VALIDACAO DA BOM
% --------------------------------------------------

valid_bom([]).

% Materia-prima.

valid_bom([raw(Product)|Rest]) :-
    valid_id(Product),
    valid_bom(Rest).

% NOVO: agregado comprado.
%
% Um produto purchased nao tem componentes
% para expandir durante o planeamento.

valid_bom([purchased(Product)|Rest]) :-
    valid_id(Product),
    valid_bom(Rest).

% Agregado produzido internamente.

valid_bom([assembly(Product, Components)|Rest]) :-
    valid_id(Product),
    Components \= [],
    valid_components(Components),
    valid_bom(Rest).


valid_components([]).

valid_components([component(Product, Quantity)|Rest]) :-
    valid_id(Product),
    integer(Quantity),
    Quantity > 0,
    valid_components(Rest).


% --------------------------------------------------
% VALIDACAO DO STOCK
% --------------------------------------------------

valid_stock([]).

valid_stock([stock(Product, Quantity)|Rest]) :-
    valid_id(Product),
    integer(Quantity),
    Quantity >= 0,
    valid_stock(Rest).


valid_id(Id) :-
    atom(Id),
    !.

valid_id(Id) :-
    string(Id).


% --------------------------------------------------
% DEFINICOES UNICAS
% --------------------------------------------------

unique_definitions([]).

unique_definitions([Definition|Rest]) :-
    definition_product(Definition, Product),

    \+ (
        member(Other, Rest),
        definition_product(Other, Product)
    ),

    unique_definitions(Rest).


definition_product(raw(Product), Product).

% NOVO: identificar produtos comprados.

definition_product(purchased(Product), Product).

definition_product(assembly(Product, _), Product).


% Validate every referenced component, even when existing stock covers demand.
complete_acyclic_bom(Bom) :-
    maplist(definition_product, Bom, Products),
    findall(Parent-Child,
        ( member(assembly(Parent, Parts), Bom),
          member(component(Child, _), Parts)
        ),
        Edges),
    forall(member(_-Child, Edges), memberchk(Child, Products)),
    vertices_edges_to_ugraph(Products, Edges, Graph),
    top_sort(Graph, _).


% --------------------------------------------------
% STOCK SEM DUPLICADOS
% --------------------------------------------------

unique_stock_items([]).

unique_stock_items([stock(Product, _)|Rest]) :-
    \+ member(stock(Product, _), Rest),
    unique_stock_items(Rest).


% --------------------------------------------------
% PROCESSAR PEDIDOS
% --------------------------------------------------

process_requests([], _, Stock, Stock, [], []).

process_requests(
    [request(Product, Quantity)|Rest],
    Bom,
    Stock0,
    StockFinal,
    Withdrawals,
    Shortages
) :-
    expand_product(
        Product,
        Quantity,
        Bom,
        Stock0,
        Stock1,
        [],
        CurrentWithdrawals,
        CurrentShortages
    ),

    process_requests(
        Rest,
        Bom,
        Stock1,
        StockFinal,
        OtherWithdrawals,
        OtherShortages
    ),

    append(
        CurrentWithdrawals,
        OtherWithdrawals,
        Withdrawals
    ),

    append(
        CurrentShortages,
        OtherShortages,
        Shortages
    ).


% --------------------------------------------------
% EXPANDIR PRODUTO
% --------------------------------------------------

% Um pedido de quantidade zero nao consome stock.

expand_product(
    _, 0, _, Stock, Stock, _, [], []
) :-
    !.


% Detetar ciclos na BOM.

expand_product(
    Product, _, _, _, _, Path, _, _
) :-
    member(Product, Path),
    !,
    fail.


% Primeiro utilizar stock do proprio produto.
%
% Apenas a quantidade em falta e processada:
%
% raw       -> necessidade de compra
% purchased -> necessidade de compra
% assembly  -> decomposicao dos componentes

expand_product(
    Product,
    Quantity,
    Bom,
    Stock0,
    StockFinal,
    Path,
    Withdrawals,
    Shortages
) :-
    product_defined(Product, Bom),

    stock_quantity(Product, Stock0, Available),

    Used is min(Quantity, Available),
    Missing is Quantity - Used,
    Remaining is Available - Used,

    update_stock(
        Product,
        Remaining,
        Stock0,
        Stock1
    ),

    withdrawal_list(
        Product,
        Used,
        CurrentWithdrawals
    ),

    expand_missing(
        Product,
        Missing,
        Bom,
        Stock1,
        StockFinal,
        [Product|Path],
        OtherWithdrawals,
        Shortages
    ),

    append(
        CurrentWithdrawals,
        OtherWithdrawals,
        Withdrawals
    ).


% --------------------------------------------------
% PRODUTOS DEFINIDOS
% --------------------------------------------------

product_defined(Product, Bom) :-
    member(raw(Product), Bom),
    !.

% NOVO: agregado comprado.

product_defined(Product, Bom) :-
    member(purchased(Product), Bom),
    !.

product_defined(Product, Bom) :-
    member(assembly(Product, _), Bom).


% --------------------------------------------------
% PROCESSAR QUANTIDADE EM FALTA
% --------------------------------------------------

% Nao existe falta.

expand_missing(
    _, 0, _, Stock, Stock, _, [], []
) :-
    !.


% Materia-prima:
% criar necessidade de compra.

expand_missing(
    Product,
    Quantity,
    Bom,
    Stock,
    Stock,
    _,
    [],
    [need(Product, Quantity)]
) :-
    member(raw(Product), Bom),
    !.


% NOVO: agregado comprado.
%
% Mesmo que o produto seja usado dentro de
% outra montagem, nao expandimos ingredientes.
%
% A falta e do proprio agregado comprado.

expand_missing(
    Product,
    Quantity,
    Bom,
    Stock,
    Stock,
    _,
    [],
    [need(Product, Quantity)]
) :-
    member(purchased(Product), Bom),
    !.


% Agregado produzido:
% decompor apenas a quantidade em falta.

expand_missing(
    Product,
    Quantity,
    Bom,
    Stock0,
    StockFinal,
    Path,
    Withdrawals,
    Shortages
) :-
    member(assembly(Product, Components), Bom),

    expand_components(
        Components,
        Quantity,
        Bom,
        Stock0,
        StockFinal,
        Path,
        Withdrawals,
        Shortages
    ).


% --------------------------------------------------
% EXPANDIR COMPONENTES
% --------------------------------------------------

expand_components(
    [], _, _, Stock, Stock, _, [], []
).

expand_components(
    [component(Product, PerUnit)|Rest],
    Quantity,
    Bom,
    Stock0,
    StockFinal,
    Path,
    Withdrawals,
    Shortages
) :-
    Required is Quantity * PerUnit,

    expand_product(
        Product,
        Required,
        Bom,
        Stock0,
        Stock1,
        Path,
        CurrentWithdrawals,
        CurrentShortages
    ),

    expand_components(
        Rest,
        Quantity,
        Bom,
        Stock1,
        StockFinal,
        Path,
        OtherWithdrawals,
        OtherShortages
    ),

    append(
        CurrentWithdrawals,
        OtherWithdrawals,
        Withdrawals
    ),

    append(
        CurrentShortages,
        OtherShortages,
        Shortages
    ).


% --------------------------------------------------
% CONSULTAR STOCK
% --------------------------------------------------

% Se nao existe entrada, o stock e zero.

stock_quantity(Product, Stock, Quantity) :-
    member(stock(Product, Quantity), Stock),
    !.

stock_quantity(_, _, 0).


% --------------------------------------------------
% ATUALIZAR STOCK HIPOTETICO
% --------------------------------------------------

update_stock(
    Product,
    Quantity,
    [],
    [stock(Product, Quantity)]
).

update_stock(
    Product,
    Quantity,
    [stock(Product, _)|Rest],
    [stock(Product, Quantity)|Rest]
) :-
    !.

update_stock(
    Product,
    Quantity,
    [Other|Rest],
    [Other|Updated]
) :-
    update_stock(
        Product,
        Quantity,
        Rest,
        Updated
    ).


% --------------------------------------------------
% REGISTAR CONSUMOS
% --------------------------------------------------

% Nao registar consumos de quantidade zero.

withdrawal_list(_, 0, []) :-
    !.

withdrawal_list(
    Product,
    Quantity,
    [need(Product, Quantity)]
).


% --------------------------------------------------
% AGRUPAR QUANTIDADES
% --------------------------------------------------

% Agrupar necessidades ou levantamentos
% do mesmo produto.

group_quantities(Needs, Grouped) :-
    needs_to_pairs(Needs, Pairs),
    keysort(Pairs, Sorted),
    group_pairs(Sorted, Grouped).


needs_to_pairs([], []).

needs_to_pairs(
    [need(Product, Quantity)|Rest],
    [Product-Quantity|Pairs]
) :-
    needs_to_pairs(Rest, Pairs).


group_pairs([], []).

group_pairs(
    [Product-Quantity|Rest],
    [need(Product, Total)|Grouped]
) :-
    sum_same_product(
        Product,
        Rest,
        Quantity,
        Total,
        Remaining
    ),

    group_pairs(Remaining, Grouped).


sum_same_product(
    Product,
    [Product-Quantity|Rest],
    Acc,
    Total,
    Remaining
) :-
    !,

    Next is Acc + Quantity,

    sum_same_product(
        Product,
        Rest,
        Next,
        Total,
        Remaining
    ).


sum_same_product(
    _, Rest, Total, Total, Rest
).
