:- module(knowledge_base, [
    build_knowledge_base/2,
    forecast_date_and_item/3,
    valid_date/1
]).

% AI06 - Base de conhecimento do planeamento.
%
% build_knowledge_base(+Snapshot, -KB)
%
% Converte os dados lidos do backend (JSON, ja com as unidades
% normalizadas) nos factos usados pelas regras:
%
%   KB = kb{
%       forecasts:  [pizza(Data, Produto, Tamanho, Qtd) | direct(Data, Produto, Qtd)]
%       bom:        [raw(Item) | purchased(Item)
%                    | assembly(Item, [component(Item, QtdPorUnidade), ...])]
%       stock:      [stock(Item, Qtd)]
%       deliveries: [delivery(Data, Item, Qtd)]
%       offers:     [offer(Item, Fornecedor, Embalagem, Disponiveis, Preco, Prazo)
%                    | identified_offer(Id, Item, Fornecedor, Embalagem,
%                                       Disponiveis, Preco, Prazo)]
%   }
%
% Disponiveis = unknown quando o fornecedor nao indicou limite.
%
% A base e construida em cada pedido e passada como argumento: nao se
% usa assert/retract, porque o servidor atende pedidos em paralelo e um
% calculo nunca pode alterar os dados (nem os de outro calculo).
%
% Aqui so se verifica a estrutura (campos, identificadores e datas);
% os valores (quantidades, precos, ciclos, duplicados) sao explicados
% em planning_diagnostics. Estrutura invalida:
%   throw(invalid_planning_input).

:- use_module(library(apply)).
:- use_module(library(date)).

build_knowledge_base(Snapshot, KB) :-
    facts(Snapshot, forecasts, parse_forecast, Forecasts),
    facts(Snapshot, bom, parse_bom, Bom),
    facts(Snapshot, stock, parse_stock, Stock),
    facts(Snapshot, deliveries, parse_delivery, Deliveries),
    facts(Snapshot, offers, parse_offer, Offers),
    KB = kb{
        forecasts: Forecasts,
        bom: Bom,
        stock: Stock,
        deliveries: Deliveries,
        offers: Offers
    }.

facts(Snapshot, Key, Parse, Facts) :-
    ( get_dict(Key, Snapshot, Rows)
    -> list_value(Rows)
    ;  Rows = []
    ),
    maplist(Parse, Rows, Facts).


% Previsoes e linhas de encomenda.

parse_forecast(Json, Forecast) :-
    required_field(Json, type, Type),
    required_field(Json, date, Date),
    required_identifier(Json, product, Product),
    required_field(Json, quantity, Quantity),
    valid_date(Date),
    ( Type == "pizza"
    -> required_identifier(Json, size, Size),
       Forecast = pizza(Date, Product, Size, Quantity)
    ; Type == "direct"
    -> Forecast = direct(Date, Product, Quantity)
    ; throw(invalid_planning_input)
    ).


% Item da BOM pedido por uma previsao: uma pizza de um tamanho e o
% item <produto>_<tamanho>.

forecast_date_and_item(pizza(Date, Product, Size, _), Date, Item) :-
    atomic_list_concat([Product, Size], '_', Item).
forecast_date_and_item(direct(Date, Product, _), Date, Product).


% BOM.

parse_bom(Json, Definition) :-
    required_field(Json, type, Type),
    required_identifier(Json, itemId, Item),
    ( Type == "raw"
    -> no_components(Json),
       Definition = raw(Item)
    ; Type == "purchased"
    -> no_components(Json),
       Definition = purchased(Item)
    ; Type == "assembly"
    -> required_field(Json, components, Rows),
       list_value(Rows),
       maplist(parse_component, Rows, Components),
       Definition = assembly(Item, Components)
    ; throw(invalid_planning_input)
    ).

no_components(Json) :-
    ( get_dict(components, Json, _)
    -> throw(invalid_planning_input)
    ;  true
    ).

parse_component(Json, component(Item, Quantity)) :-
    required_identifier(Json, itemId, Item),
    required_field(Json, quantity, Quantity).


% Stock, entregas e ofertas.

parse_stock(Json, stock(Item, Quantity)) :-
    required_identifier(Json, itemId, Item),
    required_field(Json, quantity, Quantity).

parse_delivery(Json, delivery(Date, Item, Quantity)) :-
    required_field(Json, date, Date),
    required_identifier(Json, itemId, Item),
    required_field(Json, quantity, Quantity),
    valid_date(Date).

parse_offer(Json, Offer) :-
    required_identifier(Json, itemId, Item),
    required_identifier(Json, supplierId, Supplier),
    required_field(Json, packageSize, Size),
    required_field(Json, packagePrice, Price),
    required_field(Json, leadDays, Lead),
    ( get_dict(availablePackages, Json, Available)
    -> true
    ;  Available = unknown
    ),
    ( get_dict(offerId, Json, _)
    -> required_identifier(Json, offerId, Id),
       Offer = identified_offer(Id, Item, Supplier, Size, Available, Price, Lead)
    ;  Offer = offer(Item, Supplier, Size, Available, Price, Lead)
    ).


% Estrutura.

required_field(Dict, Key, Value) :-
    ( is_dict(Dict), get_dict(Key, Dict, Value)
    -> true
    ;  throw(invalid_planning_input)
    ).

required_identifier(Dict, Key, Atom) :-
    required_field(Dict, Key, Value),
    ( string(Value), Value \== ""
    -> atom_string(Atom, Value)
    ;  throw(invalid_planning_input)
    ).

list_value(Value) :-
    ( is_list(Value)
    -> true
    ;  throw(invalid_planning_input)
    ).

valid_date(Date) :-
    ( string(Date),
      catch(
          ( parse_time(Date, iso_8601, Stamp),
            format_time(string(Date), '%Y-%m-%d', Stamp) ),
          _,
          fail
      )
    -> true
    ;  throw(invalid_planning_input)
    ).
