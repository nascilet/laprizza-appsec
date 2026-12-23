% AI01 - POST /bom contra um backend simulado (contrato pull, AI06).
% Run from the repository root:
%   swipl -q -s planning-service/test/bom_http_test.pl -g run_tests -t halt

:- use_module(library(plunit)).
:- use_module(library(http/http_open)).
:- use_module(library(http/http_json)).
:- use_module(service_identity).
:- use_module('../src/http/server').
:- use_module('planning_pull_mock_backend', [set_mock_datasets/1]).

:- dynamic test_port/1.

start_test_server :-
    (   test_port(_)
    ->  true
    ;   start_server(Port),
        assertz(test_port(Port)),
        format(atom(Base), 'http://localhost:~w', [Port]),
        setenv('BACKEND_BASE_URL', Base),
        setenv('BACKEND_SERVICE_TOKEN', 'test-service-token')
    ).

post_bom(Body, Status, Reply) :-
    test_port(Port),
    format(atom(Url), "http://localhost:~w/bom", [Port]),
    service_identity_option(Identity),
    setup_call_cleanup(
        http_open(Url, In, [method(post), status_code(Status), post(json(Body)), Identity]),
        json_read_dict(In, Reply),
        close(In)
    ).

item(Reply, Id, Item) :-
    member(Item, Reply.items),
    Item.itemId == Id,
    !.

% Encomenda: 10 pizzas medias. Por pizza: 1 massa (produzida: 60 farinha),
% 1 molho comprado e 80 queijo. Stock: 4 massas, 3 molhos, 300 farinha,
% 2000 queijo.
pizzeria(Extra) :-
    Base = _{
        forecasts:[_{type:"pizza", date:"2026-11-25", product:"marg", size:"m",
                     quantity:10, orderId:"o-1"}],
        bom:[_{type:"assembly", itemId:"marg_m",
               components:[_{itemId:"dough", quantity:1},
                           _{itemId:"sauce", quantity:1},
                           _{itemId:"cheese", quantity:80}]},
             _{type:"assembly", itemId:"dough",
               components:[_{itemId:"flour", quantity:60}]},
             _{type:"purchased", itemId:"sauce"},
             _{type:"raw", itemId:"flour"},
             _{type:"raw", itemId:"cheese"}],
        stock:[_{itemId:"dough", quantity:4}, _{itemId:"sauce", quantity:3},
               _{itemId:"flour", quantity:300}, _{itemId:"cheese", quantity:2000}]
    },
    put_dict(Extra, Base, Body),
    set_mock_datasets(Body).

:- begin_tests(bom_http, [setup(start_test_server)]).

% Massa parcialmente em stock: usa 4, expande so as 6 em falta (360 farinha,
% 300 em stock -> 60 a repor). O molho comprado e reposto diretamente (7),
% sem expandir ingredientes. Nao ha contagem dupla da farinha.
test(partial_aggregate_and_purchased_aggregate) :-
    pizzeria(_{}),
    post_bom(_{scenarioId:"calc-1"}, Status, Reply),
    assertion(Status == 200),
    item(Reply, "dough", Dough),
    assertion(Dough.required == 10),
    assertion(Dough.withdrawn == 4),
    assertion(Dough.produced == 6),
    assertion(Dough.remaining == 0),
    assertion(Dough.replenishment == 0),
    item(Reply, "flour", Flour),
    assertion(Flour.required == 360),
    assertion(Flour.withdrawn == 300),
    assertion(Flour.replenishment == 60),
    assertion(Flour.remaining == 0),
    item(Reply, "sauce", Sauce),
    assertion(Sauce.required == 10),
    assertion(Sauce.withdrawn == 3),
    assertion(Sauce.produced == 0),
    assertion(Sauce.replenishment == 7),
    % Every item: required = withdrawn + produced + replenishment.
    forall(member(I, Reply.items),
           assertion(I.required =:= I.withdrawn + I.produced + I.replenishment)),
    % The ordered pizza itself is not listed.
    assertion(\+ item(Reply, "marg_m", _)),
    item(Reply, "cheese", Cheese),
    assertion(Cheese.required == 800),
    assertion(Cheese.remaining == 1200),
    assertion(Cheese.replenishment == 0),
    assertion(Reply.calculation.simulation == true),
    findall(C, (member(W, Reply.warnings), C = W.code), Codes),
    assertion(Codes == ["SIMULATED_INPUTS", "REPLENISHMENT_NEEDED"]).

test(sufficient_stock_needs_no_replenishment) :-
    pizzeria(_{stock:[_{itemId:"dough", quantity:20}, _{itemId:"sauce", quantity:20},
                      _{itemId:"flour", quantity:1000}, _{itemId:"cheese", quantity:2000}]}),
    post_bom(_{scenarioId:"calc-2"}, 200, Reply),
    forall(member(I, Reply.items), assertion(I.replenishment == 0)),
    item(Reply, "dough", Dough),
    assertion(Dough.remaining == 10),
    assertion(\+ item(Reply, "flour", _)).

test(actual_data_is_not_a_simulation) :-
    pizzeria(_{source:"ACTUAL"}),
    post_bom(_{scenarioId:"calc-3"}, 200, Reply),
    assertion(Reply.calculation.simulation == false),
    assertion(Reply.calculation.source == "ACTUAL"),
    findall(C, (member(W, Reply.warnings), C = W.code), Codes),
    assertion(\+ memberchk("SIMULATED_INPUTS", Codes)).

test(pizza_without_definition_is_explained) :-
    pizzeria(_{forecasts:[_{type:"pizza", date:"2026-11-25", product:"calzone",
                            size:"l", quantity:1, orderId:"o-2"}]}),
    post_bom(_{scenarioId:"calc-4"}, Status, Reply),
    assertion(Status == 422),
    assertion(Reply.code == "MISSING_INFORMATION"),
    Reply.problems = [Problem],
    assertion(Problem.code == "UNKNOWN_ITEM"),
    assertion(Problem.itemId == "calzone_l").

test(cyclic_recipe_is_explained) :-
    pizzeria(_{bom:[_{type:"assembly", itemId:"marg_m",
                      components:[_{itemId:"dough", quantity:1}]},
                    _{type:"assembly", itemId:"dough",
                      components:[_{itemId:"marg_m", quantity:1}]}]}),
    post_bom(_{scenarioId:"calc-5"}, 422, Reply),
    findall(C, (member(P, Reply.problems), C = P.code), Codes),
    assertion(memberchk("CYCLIC_RECIPE", Codes)).

test(incomplete_recipe_is_explained) :-
    pizzeria(_{bom:[_{type:"assembly", itemId:"marg_m",
                      components:[_{itemId:"dough", quantity:1}]}]}),
    post_bom(_{scenarioId:"calc-6"}, 422, Reply),
    Reply.problems = [Problem],
    assertion(Problem.code == "INCOMPLETE_RECIPE"),
    assertion(Problem.itemId == "dough").

% Valores invalidos chegam ao diagnostico, com o item e o motivo.
test(invalid_values_are_explained) :-
    pizzeria(_{forecasts:[_{type:"pizza", date:"2026-11-25", product:"marg", size:"m",
                            quantity: -1, orderId:"o-1"}],
               stock:[_{itemId:"flour", quantity: -5}]}),
    post_bom(_{scenarioId:"calc-7"}, Status, Reply),
    assertion(Status == 422),
    findall(C, (member(P, Reply.problems), C = P.code), Codes),
    assertion(Codes == ["INVALID_QUANTITY", "INVALID_STOCK"]).

test(empty_recipe_and_invalid_component_are_explained) :-
    pizzeria(_{bom:[_{type:"assembly", itemId:"marg_m",
                      components:[_{itemId:"dough", quantity:0}]},
                    _{type:"assembly", itemId:"dough", components:[]}]}),
    post_bom(_{scenarioId:"calc-8"}, 422, Reply),
    findall(C, (member(P, Reply.problems), C = P.code), Codes),
    assertion(Codes == ["INVALID_COMPONENT", "EMPTY_RECIPE"]).

:- end_tests(bom_http).
