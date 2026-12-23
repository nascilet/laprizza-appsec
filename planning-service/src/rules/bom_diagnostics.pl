:- module(bom_diagnostics, [bom_problems/4]).

:- use_module(library(apply)).
:- use_module(library(lists)).
:- use_module(library(ugraphs)).

% AI01 - Diagnostico de pedidos, BOM e stock invalidos.
%
% bom_problems(+Requests, +Bom, +Stock, -Problems)
%
% Usa as mesmas representacoes de hierarchical_bom:
%   Requests = [request(Item, Quantity), ...]
%   Bom      = [raw(Item) | purchased(Item)
%               | assembly(Item, [component(Item, Qty), ...]), ...]
%   Stock    = [stock(Item, Quantity), ...]
%
% Problems e uma lista de _{code, itemId, message}, vazia
% quando os dados sao validos. Serve para explicar porque o
% calculo nao pode ser feito, em vez de devolver um erro
% generico ou um resultado aparentemente valido.
%
% Codigos:
%   INVALID_QUANTITY       pedido sem quantidade inteira >= 0
%   INVALID_COMPONENT      componente sem quantidade inteira > 0
%   INVALID_STOCK          stock sem quantidade inteira >= 0
%   EMPTY_RECIPE           agregado produzido sem componentes
%   DUPLICATE_DEFINITION   item definido mais do que uma vez
%   DUPLICATE_STOCK        item com mais do que um registo de stock
%   UNKNOWN_ITEM           item pedido sem definicao na BOM
%   INCOMPLETE_RECIPE      componente de uma receita sem definicao
%   CYCLIC_RECIPE          receitas que dependem de si proprias

bom_problems(Requests, Bom, Stock, Problems) :-
    phrase(problems(Requests, Bom, Stock), Problems).


problems(Requests, Bom, Stock) -->
    request_problems(Requests),
    definition_problems(Bom),
    stock_problems(Stock),
    duplicate_definitions(Bom),
    duplicate_stock(Stock),
    unknown_requests(Requests, Bom),
    incomplete_recipes(Bom),
    cycles(Bom).


% Pedidos.

request_problems([]) --> [].
request_problems([request(Item, Quantity)|Rest]) -->
    (   { integer(Quantity), Quantity >= 0 }
    ->  []
    ;   [Problem],
        { problem('INVALID_QUANTITY', Item, Problem,
                  "A quantidade pedida de ~w tem de ser um inteiro não negativo (recebido: ~w).",
                  [Item, Quantity]) }
    ),
    request_problems(Rest).


% Definicoes da BOM.

definition_problems([]) --> [].
definition_problems([assembly(Item, Components)|Rest]) -->
    !,
    (   { Components == [] }
    ->  [Problem],
        { problem('EMPTY_RECIPE', Item, Problem,
                  "A receita de ~w não tem componentes.", [Item]) }
    ;   component_problems(Item, Components)
    ),
    definition_problems(Rest).
definition_problems([_|Rest]) -->
    definition_problems(Rest).

component_problems(_, []) --> [].
component_problems(Parent, [component(Item, Quantity)|Rest]) -->
    (   { integer(Quantity), Quantity > 0 }
    ->  []
    ;   [Problem],
        { problem('INVALID_COMPONENT', Item, Problem,
                  "A quantidade de ~w na receita de ~w tem de ser um inteiro positivo (recebido: ~w).",
                  [Item, Parent, Quantity]) }
    ),
    component_problems(Parent, Rest).


% Stock.

stock_problems([]) --> [].
stock_problems([stock(Item, Quantity)|Rest]) -->
    (   { integer(Quantity), Quantity >= 0 }
    ->  []
    ;   [Problem],
        { problem('INVALID_STOCK', Item, Problem,
                  "O stock de ~w tem de ser um inteiro não negativo (recebido: ~w).",
                  [Item, Quantity]) }
    ),
    stock_problems(Rest).


% Duplicados.

duplicate_definitions(Bom) -->
    { maplist(defined_item, Bom, Items),
      duplicates(Items, Duplicated) },
    duplicate_messages(Duplicated, 'DUPLICATE_DEFINITION',
                       "O item ~w tem mais do que uma definição na BOM.").

duplicate_stock(Stock) -->
    { findall(Item, member(stock(Item, _), Stock), Items),
      duplicates(Items, Duplicated) },
    duplicate_messages(Duplicated, 'DUPLICATE_STOCK',
                       "O item ~w tem mais do que um registo de stock.").

duplicate_messages([], _, _) --> [].
duplicate_messages([Item|Rest], Code, Format) -->
    [Problem],
    { problem(Code, Item, Problem, Format, [Item]) },
    duplicate_messages(Rest, Code, Format).

duplicates(Items, Duplicated) :-
    msort(Items, Sorted),
    findall(Item, nextto(Item, Item, Sorted), Repeated),
    sort(Repeated, Duplicated).


% Itens pedidos sem definicao: por exemplo, uma pizza cujo
% componente nao tem configuracao para o tamanho pedido,
% ou que refere um produto inativo ou removido.

unknown_requests(Requests, Bom) -->
    { maplist(defined_item, Bom, Defined),
      findall(Item,
              ( member(request(Item, _), Requests),
                \+ memberchk(Item, Defined) ),
              Items0),
      sort(Items0, Items) },
    unknown_messages(Items).

unknown_messages([]) --> [].
unknown_messages([Item|Rest]) -->
    [Problem],
    { problem('UNKNOWN_ITEM', Item, Problem,
              "O item pedido ~w não tem definição na BOM (pizza sem configuração para o tamanho, ou produto inativo ou desconhecido).",
              [Item]) },
    unknown_messages(Rest).


% Componentes sem definicao.

incomplete_recipes(Bom) -->
    { maplist(defined_item, Bom, Defined),
      findall(Parent-Child,
              ( member(assembly(Parent, Components), Bom),
                member(component(Child, _), Components),
                \+ memberchk(Child, Defined) ),
              Pairs0),
      sort(Pairs0, Pairs) },
    incomplete_messages(Pairs).

incomplete_messages([]) --> [].
incomplete_messages([Parent-Child|Rest]) -->
    [Problem],
    { problem('INCOMPLETE_RECIPE', Child, Problem,
              "A receita de ~w usa ~w, que não tem definição na BOM.",
              [Parent, Child]) },
    incomplete_messages(Rest).


% Ciclos: um item que se alcanca a si proprio atraves
% das suas receitas.

cycles(Bom) -->
    { findall(Parent-Child,
              ( member(assembly(Parent, Components), Bom),
                member(component(Child, _), Components) ),
              Edges),
      findall(V, (member(A-B, Edges), member(V, [A, B])), Vertices0),
      sort(Vertices0, Vertices),
      vertices_edges_to_ugraph(Vertices, Edges, Graph),
      transitive_closure(Graph, Closure),
      findall(V,
              ( member(V-Reachable, Closure), memberchk(V, Reachable) ),
              InCycle) },
    (   { InCycle == [] }
    ->  []
    ;   [Problem],
        { atomic_list_concat(InCycle, ', ', Names),
          InCycle = [First|_],
          problem('CYCLIC_RECIPE', First, Problem,
                  "As receitas são cíclicas (um item depende de si próprio): ~w.",
                  [Names]) }
    ).


defined_item(raw(Item), Item).
defined_item(purchased(Item), Item).
defined_item(assembly(Item, _), Item).


problem(Code, Item, _{code: Code, itemId: ItemText, message: Message}, Format, Args) :-
    format(string(ItemText), "~w", [Item]),
    format(string(Message), Format, Args).
