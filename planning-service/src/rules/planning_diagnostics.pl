:- module(planning_diagnostics, [
    planning_problems/2,
    invalid_problem/1
]).

:- use_module(library(apply)).
:- use_module(library(lists)).
:- use_module(bom_diagnostics).
:- use_module('../knowledge/knowledge_base', [forecast_date_and_item/3]).

% AI02 - Diagnostico dos dados de um planeamento.
%
% planning_problems(+KB, -Problems)
%
% Problems e uma lista de _{code, itemId, message}, vazia quando os
% dados sao validos. Inclui os problemas da BOM e do stock (AI01,
% bom_diagnostics) e ainda:
%   DUPLICATE_FORECAST   mesma data, produto e tamanho
%   INVALID_DELIVERY     entrega sem quantidade inteira >= 0
%   INVALID_OFFER        embalagem, capacidade, preco ou prazo invalidos
%   DUPLICATE_OFFER      ofertas que nao se distinguem

planning_problems(KB, Problems) :-
    maplist(forecast_request, KB.forecasts, Requests),
    bom_problems(Requests, KB.bom, KB.stock, BomProblems),
    findall(P, duplicate_forecast(KB.forecasts, P), Duplicates),
    findall(P, invalid_delivery(KB.deliveries, P), Deliveries),
    findall(P, invalid_offer(KB.offers, P), Offers),
    findall(P, duplicate_offer(KB.offers, P), SameOffers),
    append([BomProblems, Duplicates, Deliveries, Offers, SameOffers], Problems).


% Dados errados (pedido invalido), por oposicao a dados em falta.

invalid_problem(Problem) :-
    memberchk(Problem.code, [
        'INVALID_QUANTITY', 'INVALID_COMPONENT', 'INVALID_STOCK',
        'EMPTY_RECIPE', 'DUPLICATE_FORECAST', 'INVALID_DELIVERY', 'INVALID_OFFER',
        'DUPLICATE_OFFER', 'INCOMPATIBLE_UNIT'
    ]).


forecast_request(Forecast, request(Item, Quantity)) :-
    forecast_date_and_item(Forecast, _, Item),
    ( Forecast = pizza(_, _, _, Quantity)
    ; Forecast = direct(_, _, Quantity)
    ),
    !.


duplicate_forecast(Forecasts, Problem) :-
    maplist(forecast_key, Forecasts, Keys),
    repeated(Keys, key(_, Date, Item)),
    problem('DUPLICATE_FORECAST', Item, Problem,
            "A previsão de ~w para ~w está repetida.", [Item, Date]).

forecast_key(Forecast, key(Type, Date, Item)) :-
    functor(Forecast, Type, _),
    forecast_date_and_item(Forecast, Date, Item).


invalid_delivery(Deliveries, Problem) :-
    member(delivery(Date, Item, Quantity), Deliveries),
    \+ nonneg_integer(Quantity),
    problem('INVALID_DELIVERY', Item, Problem,
            "A entrega de ~w em ~w tem de ter uma quantidade inteira não negativa (recebido: ~w).",
            [Item, Date, Quantity]).


invalid_offer(Offers, Problem) :-
    member(Offer, Offers),
    offer_values(Offer, Item, Supplier, Size, Available, Price, Lead),
    ( \+ ( integer(Size), Size > 0 ),
      Field = "o número de unidades por embalagem tem de ser um inteiro positivo", Value = Size
    ; \+ ( Available == unknown ; nonneg_integer(Available) ),
      Field = "as embalagens disponíveis têm de ser um inteiro não negativo", Value = Available
    ; \+ ( number(Price), Price >= 0 ),
      Field = "o preço tem de ser um número não negativo", Value = Price
    ; \+ ( number(Lead), Lead >= 0 ),
      Field = "o prazo de entrega tem de ser um número não negativo", Value = Lead
    ),
    problem('INVALID_OFFER', Item, Problem,
            "Oferta de ~w por ~w: ~s (recebido: ~w).",
            [Item, Supplier, Field, Value]).


% Com identificador, as ofertas distinguem-se por ele; sem identificador,
% pelos campos comerciais.

duplicate_offer(Offers, Problem) :-
    maplist(offer_key, Offers, Keys),
    repeated(Keys, Key),
    ( Key = id(Id, Item)
    -> Text = Id
    ;  Key = legacy(Item, Text, _, _, _)
    ),
    problem('DUPLICATE_OFFER', Item, Problem,
            "A oferta de ~w (~w) está repetida.", [Item, Text]).

offer_key(identified_offer(Id, Item, _, _, _, _, _), id(Id, Item)).
offer_key(offer(Item, Supplier, Size, _, Price, Lead),
          legacy(Item, Supplier, Size, Price, Lead)).

offer_values(identified_offer(_, I, S, P, A, C, L), I, S, P, A, C, L).
offer_values(offer(I, S, P, A, C, L), I, S, P, A, C, L).


repeated(Keys, Key) :-
    msort(Keys, Sorted),
    findall(K, nextto(K, K, Sorted), Repeated),
    sort(Repeated, Unique),
    member(Key, Unique).

nonneg_integer(Value) :-
    integer(Value),
    Value >= 0.

problem(Code, Item, _{code: Code, itemId: ItemText, message: Message}, Format, Args) :-
    format(string(ItemText), "~w", [Item]),
    format(string(Message), Format, Args).
