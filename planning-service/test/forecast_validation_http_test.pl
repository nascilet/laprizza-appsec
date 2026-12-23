:- use_module(library(plunit)).
:- use_module('planning_pull_mock_backend').
:- dynamic forecast_validation_port/1.
:- use_module('../src/http/server').


start_forecast_validation_server :-
    start_mock_server(Port),
    assertz(forecast_validation_port(Port)).

stop_forecast_validation_server :-
    retract(forecast_validation_port(Port)),
    stop_mock_server(Port).

post_forecast_validation(Body, Status, Reply) :-
    forecast_validation_port(Port),
    post_mock_planning(Port, Body, Status, Reply).

forecast_validation_body(Forecasts, Body) :-
    Body = _{
        referenceDate:"2026-11-20",
        forecasts:Forecasts,
        bom:[
            _{type:"raw", itemId:"flour"},
            _{type:"purchased", itemId:"dough"},
            _{type:"assembly", itemId:"margherita_medium",
              components:[_{itemId:"dough",quantity:1}]},
            _{type:"assembly", itemId:"margherita_large",
              components:[_{itemId:"dough",quantity:2}]}
        ],
        stock:[],
        deliveries:[],
        offers:[]
    }.

pizza_forecast(Date, Size, Quantity, Forecast) :-
    Forecast = _{type:"pizza",date:Date,
                 product:"margherita",size:Size,quantity:Quantity}.

direct_forecast(Date, Product, Quantity, Forecast) :-
    Forecast = _{type:"direct",date:Date,
                 product:Product,quantity:Quantity}.

:- begin_tests(forecast_validation_http,
    [setup(start_forecast_validation_server),
     cleanup(stop_forecast_validation_server)]).

% Mesma data, produto e tamanho: duplicado, mesmo com quantidades distintas.
test(duplicate_pizza_rejected) :-
    pizza_forecast("2026-11-25", "medium", 2, A),
    pizza_forecast("2026-11-25", "medium", 3, B),
    forecast_validation_body([A,B], Body),
    post_forecast_validation(Body, Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").

% Mesma data e produto direto: duplicado.
test(duplicate_direct_rejected) :-
    direct_forecast("2026-11-25", "flour", 2, A),
    direct_forecast("2026-11-25", "flour", 3, B),
    forecast_validation_body([A,B], Body),
    post_forecast_validation(Body, Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").

% Variantes distintas da mesma pizza sao previsoes diferentes.
test(different_sizes_accepted) :-
    pizza_forecast("2026-11-25", "medium", 2, A),
    pizza_forecast("2026-11-25", "large", 3, B),
    forecast_validation_body([A,B], Body),
    post_forecast_validation(Body, Status, _),
    assertion(Status == 200).

% Mesmo produto em dias diferentes nao e duplicado.
test(different_dates_accepted) :-
    direct_forecast("2026-11-25", "flour", 2, A),
    direct_forecast("2026-11-26", "flour", 3, B),
    forecast_validation_body([A,B], Body),
    post_forecast_validation(Body, Status, _),
    assertion(Status == 200).

test(past_shortage_is_reported_without_a_retroactive_purchase) :-
    direct_forecast("2026-11-19", "flour", 2, A),
    forecast_validation_body([A], Body),
    post_forecast_validation(Body, Status, Reply),
    assertion(Status == 200),
    assertion(Reply.purchaseProposals == []),
    assertion(Reply.shortageDiagnostics = [_{date:"2026-11-19",itemId:"flour",quantity:2,reason:"PAST_DUE"}]).

% O proprio dia de referencia e valido.
test(reference_date_accepted) :-
    direct_forecast("2026-11-20", "flour", 2, A),
    forecast_validation_body([A], Body),
    post_forecast_validation(Body, Status, _),
    assertion(Status == 200).

% Produto direto inexistente na BOM.
test(undefined_direct_product_rejected) :-
    direct_forecast("2026-11-25", "unknown_product", 2, A),
    forecast_validation_body([A], Body),
    post_forecast_validation(Body, Status, Reply),
    assertion(Status == 422),
    assertion(Reply.code == "MISSING_INFORMATION").

% Tamanho sem variante correspondente na BOM.
test(undefined_pizza_size_rejected) :-
    pizza_forecast("2026-11-25", "small", 2, A),
    forecast_validation_body([A], Body),
    post_forecast_validation(Body, Status, Reply),
    assertion(Status == 422),
    assertion(Reply.code == "MISSING_INFORMATION").

% Um agregado comprado pode ser previsto diretamente.
test(purchased_direct_accepted) :-
    direct_forecast("2026-11-25", "dough", 2, A),
    forecast_validation_body([A], Body),
    post_forecast_validation(Body, Status, _),
    assertion(Status == 200).

% Quantidade negativa continua a ser erro de formato.
test(negative_quantity_rejected) :-
    direct_forecast("2026-11-25", "flour", -1, A),
    forecast_validation_body([A], Body),
    post_forecast_validation(Body, Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").

% Data malformada continua a ser erro de formato.
test(invalid_date_rejected) :-
    direct_forecast("2026-99-99", "flour", 2, A),
    forecast_validation_body([A], Body),
    post_forecast_validation(Body, Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").

% Quantidade zero continua a ser permitida.
test(zero_quantity_accepted) :-
    direct_forecast("2026-11-25", "flour", 0, A),
    forecast_validation_body([A], Body),
    post_forecast_validation(Body, Status, _),
    assertion(Status == 200).

:- end_tests(forecast_validation_http).
