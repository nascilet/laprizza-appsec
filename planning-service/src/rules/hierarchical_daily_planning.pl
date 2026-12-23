
:- module(hierarchical_daily_planning, [
    plan_hierarchical_days/6
]).

:- use_module(library(date)).
:- use_module('hierarchical_bom').

% AI02 - BOM hierarquica com previsoes por dia.
%
% plan_hierarchical_days(
%     Forecasts, Bom, InitialStock,
%     Deliveries, ReferenceDate, Result
% ).
%
% Previsoes:
%   pizza(Date, Product, Size, Quantity)
%   direct(Date, Product, Quantity)
%
% Convencao para identificar pizzas na BOM:
%   margherita + medium -> margherita_medium
%
% Entregas:
%   delivery(Date, Product, Quantity)
%
% Resultado:
%   requirements - necessidades liquidas por data
%   days         - consumo, faltas e stock por dia
%   remainingStock - stock hipotetico final
%
% As entregas ficam disponiveis no inicio do dia.
% O stock e transportado entre os dias.
% Nao sao criadas encomendas nem alterados factos.


plan_hierarchical_days(
    Forecasts,
    Bom,
    InitialStock,
    Deliveries,
    ReferenceDate,
    Result
) :-
    valid_date(ReferenceDate),
    valid_forecasts(Forecasts),
    valid_deliveries(Deliveries),

    % Validar a BOM e o stock inicial.
    plan_bom_requests(
        [],
        Bom,
        InitialStock,
        _
    ),

    collect_dates(Forecasts, Deliveries, Dates),

    process_days(
        Dates,
        Forecasts,
        Bom,
        Deliveries,
        InitialStock,
        Days,
        Requirements,
        RemainingStock
    ),

    Result = _{
        referenceDate: ReferenceDate,
        requirements: Requirements,
        days: Days,
        remainingStock: RemainingStock,
        simulation: true
    }.


% Validacao das previsoes.

valid_forecasts([]).

valid_forecasts([
    pizza(Date, Product, Size, Quantity)|Rest
]) :-
    valid_date(Date),
    atom(Product),
    atom(Size),
    integer(Quantity),
    Quantity >= 0,
    valid_forecasts(Rest).

valid_forecasts([
    direct(Date, Product, Quantity)|Rest
]) :-
    valid_date(Date),
    atom(Product),
    integer(Quantity),
    Quantity >= 0,
    valid_forecasts(Rest).


% Validacao das entregas.

valid_deliveries([]).

valid_deliveries([
    delivery(Date, Product, Quantity)|Rest
]) :-
    valid_date(Date),
    atom(Product),
    integer(Quantity),
    Quantity >= 0,
    valid_deliveries(Rest).


valid_date(Date) :-
    string(Date),
    catch(
        (
            parse_time(Date, iso_8601, Stamp),
            format_time(
                string(Date),
                '%Y-%m-%d',
                Stamp
            )
        ),
        _,
        fail
    ).


% Recolher todas as datas relevantes.
% sort/2 ordena e remove repeticoes.

collect_dates(Forecasts, Deliveries, Dates) :-
    findall(
        Date,
        (
            member(Forecast, Forecasts),
            forecast_date(Forecast, Date)
        ;
            member(delivery(Date, _, _), Deliveries)
        ),
        AllDates
    ),
    sort(AllDates, Dates).


forecast_date(pizza(Date, _, _, _), Date).
forecast_date(direct(Date, _, _), Date).


% Processar os dias cronologicamente.

process_days(
    [],
    _, _, _, Stock,
    [], [], Stock
).

process_days(
    [Date|Rest],
    Forecasts,
    Bom,
    Deliveries,
    Stock0,
    [Day|Days],
    Requirements,
    FinalStock
) :-
    % Primeiro, adicionar entregas desse dia.
    apply_day_deliveries(
        Date,
        Deliveries,
        Stock0,
        Stock1,
        Delivered
    ),

    % Converter previsoes desse dia em pedidos.
    day_requests(
        Date,
        Forecasts,
        Requests
    ),

    % A BOM utiliza o stock disponivel e
    % calcula apenas as necessidades em falta.
    plan_bom_requests(
        Requests,
        Bom,
        Stock1,
        BomResult
    ),

    Withdrawals = BomResult.withdrawals,
    Shortages = BomResult.shortages,
    Stock2 = BomResult.remainingStock,

    add_date_to_needs(
        Date,
        Shortages,
        CurrentRequirements
    ),

    Day = _{
        date: Date,
        requests: Requests,
        delivered: Delivered,
        withdrawals: Withdrawals,
        shortages: Shortages,
        remainingStock: Stock2
    },

    process_days(
        Rest,
        Forecasts,
        Bom,
        Deliveries,
        Stock2,
        Days,
        OtherRequirements,
        FinalStock
    ),

    append(
        CurrentRequirements,
        OtherRequirements,
        Requirements
    ).


% Converter previsoes em pedidos da BOM.

day_requests(Date, Forecasts, Requests) :-
    findall(
        request(Product, Quantity),
        (
            member(Forecast, Forecasts),
            forecast_request(
                Date,
                Forecast,
                Product,
                Quantity
            )
        ),
        Requests
    ).


% Pizza: usar identificador composto por
% produto e tamanho, como margherita_medium.

forecast_request(
    Date,
    pizza(Date, Product, Size, Quantity),
    BomProduct,
    Quantity
) :-
    atomic_list_concat(
        [Product, Size],
        '_',
        BomProduct
    ).


% Produto vendido diretamente.

forecast_request(
    Date,
    direct(Date, Product, Quantity),
    Product,
    Quantity
).


% Aplicar entregas existentes no inicio do dia.

apply_day_deliveries(
    Date,
    Deliveries,
    Stock0,
    StockFinal,
    Delivered
) :-
    findall(
        delivery(Date, Product, Quantity),
        member(
            delivery(Date, Product, Quantity),
            Deliveries
        ),
        Delivered
    ),

    add_deliveries_to_stock(
        Delivered,
        Stock0,
        StockFinal
    ).


add_deliveries_to_stock([], Stock, Stock).

add_deliveries_to_stock(
    [delivery(_, Product, Quantity)|Rest],
    Stock0,
    StockFinal
) :-
    add_stock(
        Product,
        Quantity,
        Stock0,
        Stock1
    ),

    add_deliveries_to_stock(
        Rest,
        Stock1,
        StockFinal
    ).


% Somar quantidade ao stock hipotetico.

add_stock(
    Product,
    Quantity,
    [],
    [stock(Product, Quantity)]
).

add_stock(
    Product,
    Quantity,
    [stock(Product, Current)|Rest],
    [stock(Product, Updated)|Rest]
) :-
    !,
    Updated is Current + Quantity.

add_stock(
    Product,
    Quantity,
    [Other|Rest],
    [Other|Updated]
) :-
    add_stock(
        Product,
        Quantity,
        Rest,
        Updated
    ).


% Converter necessidades da BOM em
% necessidades associadas a uma data.

add_date_to_needs(_, [], []).

add_date_to_needs(
    Date,
    [need(Product, Quantity)|Rest],
    [need(Date, Product, Quantity)|Needs]
) :-
    add_date_to_needs(
        Date,
        Rest,
        Needs
    ).
