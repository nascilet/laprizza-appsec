:- use_module(library(plunit)).
:- use_module(library(http/thread_httpd)).
:- use_module(library(http/http_dispatch)).
:- use_module(library(http/http_open)).
:- use_module(library(http/http_json)).
:- use_module(service_identity).
:- use_module('../src/http/server').

:- dynamic server_port/1.

:- begin_tests(pull_errors, [
    setup(start_test_server),
    cleanup(stop_test_server)
]).

start_test_server :-
    http_server(http_dispatch, [port(Port)]),
    assertz(server_port(Port)),
    setenv('BACKEND_SERVICE_TOKEN', 'test-service-token').

stop_test_server :-
    retract(server_port(Port)),
    http_stop_server(Port, []).

use_backend_on_port(BackendPort) :-
    format(atom(Base), 'http://localhost:~w', [BackendPort]),
    setenv('BACKEND_BASE_URL', Base).

post_planning(Status, Reply) :-
    server_port(Port),
    format(atom(URL), 'http://localhost:~w/planning', [Port]),
    service_identity_option(Identity),
    setup_call_cleanup(
        http_open(URL, Stream,
            [method(post), Identity,
             post(json(_{forecastId:"unknown", referenceDate:"2026-11-20"})),
             status_code(Status)]),
        json_read_dict(Stream, Reply),
        close(Stream)
    ).

test(unknown_forecast_is_404) :-
    server_port(Port),
    use_backend_on_port(Port),
    post_planning(Status, Reply),
    assertion(Status == 404),
    assertion(Reply.code == "FORECAST_NOT_FOUND").

test(backend_down_is_503) :-
    tcp_socket(Socket),
    tcp_bind(Socket, FreePort),
    tcp_close_socket(Socket),
    use_backend_on_port(FreePort),
    post_planning(Status, Reply),
    assertion(Status == 503),
    assertion(Reply.code == "BACKEND_UNAVAILABLE").

test(backend_not_configured_is_503) :-
    unsetenv('BACKEND_BASE_URL'),
    post_planning(Status, Reply),
    assertion(Status == 503),
    assertion(Reply.code == "NOT_CONFIGURED").

:- end_tests(pull_errors).
