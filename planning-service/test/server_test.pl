% Tests of the HTTP interface of the AI Planning Service (AI05).
% Run from the repository root (as the CI does):
%   swipl -q -s planning-service/test/server_test.pl -g run_tests -t halt

:- use_module(library(plunit)).
:- use_module(library(http/http_open)).
:- use_module(library(http/http_json)).
:- use_module(service_identity).
:- use_module('../src/http/server').
:- use_module('planning_pull_mock_backend', [set_mock_datasets/1]).

:- dynamic test_port/1.

% Starts the server once, on a free port chosen by the system.
start_test_server :-
    (   test_port(_)
    ->  true
    ;   start_server(Port),
        assertz(test_port(Port))
    ).

% request(+Method, +Path, +Body, -Status, -Reply)
% Body is a dict (sent as JSON), raw(Text) (sent as is) or none.
request(Method, Path, Body, Status, Reply) :-
    test_port(Port),
    format(atom(Url), "http://localhost:~w~w", [Port, Path]),
    post_options(Body, PostOptions),
    service_identity_option(Identity),
    append([method(Method), status_code(Status), Identity], PostOptions, Options),
    setup_call_cleanup(
        http_open(Url, In, Options),
        read_reply(In, Reply),
        close(In)
    ).

post_options(none, []) :- !.
post_options(raw(Text), [post(atom('application/json', Text))]) :- !.
post_options(Dict, [post(json(Dict))]) :-
    is_dict(Dict).

read_reply(In, Reply) :-
    catch(json_read_dict(In, Reply), _, Reply = none).

:- begin_tests(health, [setup(start_test_server)]).

test(health_ok) :-
    request(get, '/health', none, Status, Reply),
    assertion(Status == 200),
    assertion(Reply.status == "OK").

test(unknown_path) :-
    request(get, '/unknown', none, Status, _),
    assertion(Status == 404).

:- end_tests(health).

setup_bom_test :-
    start_test_server,
    test_port(Port),
    format(atom(Base), 'http://localhost:~w', [Port]),
    setenv('BACKEND_BASE_URL', Base),
    setenv('BACKEND_SERVICE_TOKEN', 'test-service-token'),
    set_mock_datasets(_{
        forecasts:[_{type:"pizza", date:"2026-11-25", product:"pizza", size:"medium",
                     quantity:5, orderId:"demo-order-001"}],
        bom:[_{type:"assembly", itemId:"pizza_medium",
               components:[_{itemId:"dough", quantity:1}]},
             _{type:"assembly", itemId:"dough",
               components:[_{itemId:"flour", quantity:100}]},
             _{type:"raw", itemId:"flour"}],
        stock:[_{itemId:"dough",quantity:2},_{itemId:"flour",quantity:200}]
    }).

:- begin_tests(bom, [setup(setup_bom_test)]).

test(calculates_the_materials_for_selected_orders) :-
    request(post, '/bom', _{scenarioId:"bom-demo", calculationId:"c1",
                          orderIds:["demo-order-001"]}, Status, Reply),
    assertion(Status == 200),
    assertion(Reply.calculation.type == "BOM"),
    assertion(Reply.calculation.id == "c1"),
    assertion(Reply.calculation.scenarioId == "bom-demo"),
    assertion(Reply.calculation.snapshotId == "test-snapshot-001"),
    Reply.orders = [Order],
    assertion(Order.orderId == "demo-order-001"),
    member(Flour, Reply.items), Flour.itemId == "flour",
    assertion(Flour.required == 300),
    assertion(Flour.available == 200),
    assertion(Flour.remaining == 0),
    assertion(Flour.replenishment == 100), !.

test(empty_request_uses_default_scenario) :-
    request(post, '/bom', _{}, Status, Reply),
    assertion(Status == 200),
    assertion(Reply.calculation.scenarioId == "forecast-001").

test(unknown_order_is_reported) :-
    request(post, '/bom', _{orderIds:["unknown-order"]}, Status, Reply),
    assertion(Status == 404),
    assertion(Reply.code == "ORDER_NOT_FOUND").

test(get_not_allowed) :-
    request(get, '/bom', none, Status, _),
    assertion(Status == 405).

test(invalid_json) :-
    request(post, '/bom', raw('{not json'), Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").

test(body_not_an_object) :-
    request(post, '/bom', raw('[1,2]'), Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").

test(invalid_order_ids) :-
    request(post, '/bom', _{orderIds: "o-1"}, Status, Reply),
    assertion(Status == 400),
    assertion(Reply.details == ["\"orderIds\" must be a list of strings."]).

test(requirements_route_removed) :-
    request(post, '/requirements', _{}, Status, _),
    assertion(Status == 404).

:- end_tests(bom).

:- begin_tests(error_mapping).

test(missing_information_is_422) :-
    Problems = [_{code: "MISSING_BOM", itemId: "p-calzone", message: "Sem BOM."}],
    server:error_response(planning_error(missing_information, "Faltam dados.", Problems),
                          Status, Reply),
    assertion(Status == 422),
    assertion(Reply.code == "MISSING_INFORMATION"),
    assertion(Reply.problems == Problems).

test(unexpected_error_is_500) :-
    server:error_response(error(type_error(integer, abc), _), Status, Reply),
    assertion(Status == 500),
    assertion(Reply.code == "INTERNAL_ERROR").

:- end_tests(error_mapping).
