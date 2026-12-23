% Backend HTTP simulado para testar o contrato Pull (AI06).
% Nao necessita do Backend Node nem de MongoDB.
:- module(planning_pull_mock_backend,
    [start_mock_server/1, stop_mock_server/1, post_mock_planning/4, set_mock_datasets/1]).

:- use_module(library(http/thread_httpd)).
:- use_module(library(http/http_dispatch)).
:- use_module(library(http/http_open)).
:- use_module(library(http/http_json)).
:- use_module(library(json)).
:- use_module(service_identity).

:- dynamic mock_dataset/2.

:- http_handler(root('api/planning/forecasts'), mock_forecasts, []).
:- http_handler(root('api/planning/bom'), mock_bom, []).
:- http_handler(root('api/planning/stock'), mock_stock, []).
:- http_handler(root('api/planning/deliveries'), mock_deliveries, []).
:- http_handler(root('api/planning/offers'), mock_offers, []).
:- http_handler(root('api/planning/item-units'), mock_item_units, []).

mock_forecasts(_) :- respond_dataset(forecasts).
mock_bom(_) :- respond_dataset(bom).
mock_stock(_) :- respond_dataset(stock).
mock_deliveries(_) :- respond_dataset(deliveries).
mock_offers(_) :- respond_dataset(offers).
mock_item_units(_) :- respond_dataset(itemUnits).

respond_dataset(Kind) :-
    mock_dataset(Kind, Data),
    ( mock_dataset(source, Source)
    -> reply_json_dict(_{snapshotId:"test-snapshot-001",source:Source,data:Data})
    ;  reply_json_dict(_{snapshotId:"test-snapshot-001",data:Data})
    ).

start_mock_server(Port) :-
    http_server(http_dispatch, [port(Port)]),
    format(atom(Base), 'http://localhost:~w', [Port]),
    setenv('BACKEND_BASE_URL', Base),
    setenv('BACKEND_SERVICE_TOKEN', 'test-service-token').

stop_mock_server(Port) :-
    http_stop_server(Port, []),
    retractall(mock_dataset(_, _)).

post_mock_planning(Port, OldBody, Status, Reply) :-
    set_mock_datasets(OldBody),
    ( get_dict(referenceDate, OldBody, ReferenceDate)
    -> RequestBody = _{forecastId:"test-forecast-001",
                       referenceDate:ReferenceDate}
    ;  RequestBody = _{forecastId:"test-forecast-001"}
    ),
    format(atom(URL), 'http://localhost:~w/planning', [Port]),
    atom_json_dict(JsonAtom, RequestBody, []),
    service_identity_option(Identity),
    setup_call_cleanup(
        http_open(URL, Stream,
            [method(post), post(atom(JsonAtom)), Identity,
             request_header('Content-Type'='application/json'),
             status_code(Status)]),
        json_read_dict(Stream, Reply),
        close(Stream)
    ).

set_mock_datasets(Body) :-
    retractall(mock_dataset(_, _)),
    forall(member(Kind, [forecasts,bom,stock,deliveries,offers,itemUnits]),
        ( (get_dict(Kind, Body, Data) -> true ; Data = []),
          assertz(mock_dataset(Kind, Data))
        )),
    ( get_dict(source, Body, Source)
    -> assertz(mock_dataset(source, Source))
    ;  true
    ).