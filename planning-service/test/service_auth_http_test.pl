:- use_module(library(plunit)).
:- use_module(library(http/http_open)).
:- use_module(library(http/thread_httpd)).
:- use_module(library(http/http_json)).
:- use_module(library(json)).
:- use_module('../src/http/server').
:- use_module(service_identity).

% AA08 - Os pedidos do backend ao servico de planeamento usam uma identidade
% de servico autenticada (PLANNING_SERVICE_TOKEN). /health fica publico.

:- dynamic port/1.

:- begin_tests(service_auth, [setup(start), cleanup(stop)]).

start :-
    start_server(Port),
    assertz(port(Port)).

stop :-
    retract(port(Port)),
    http_stop_server(Port, []),
    test_planning_service_token(Token),
    setenv('PLANNING_SERVICE_TOKEN', Token).

call_service(Path, Options, Status, Reply) :-
    port(Port),
    format(atom(URL), 'http://localhost:~w~w', [Port, Path]),
    append([method(post), post(json(_{})), status_code(Status)], Options, All),
    setup_call_cleanup(http_open(URL, In, All), json_read_dict(In, Reply), close(In)).

test(calculations_without_credentials_are_rejected,
     [forall(member(Path, ['/bom', '/planning', '/schedule']))]) :-
    call_service(Path, [], Status, Reply),
    assertion(Status == 401),
    assertion(Reply.code == "UNAUTHORIZED").

test(a_wrong_token_is_rejected) :-
    call_service('/schedule', [request_header(authorization='Bearer wrong-token')], Status, Reply),
    assertion(Status == 401),
    assertion(Reply.code == "UNAUTHORIZED").

% O token de leitura do backend nao serve no sentido contrario.
test(the_backend_data_token_is_not_accepted) :-
    setenv('BACKEND_SERVICE_TOKEN', 'backend-data-token'),
    call_service('/schedule', [request_header(authorization='Bearer backend-data-token')], Status, _),
    assertion(Status == 401).

test(the_service_token_reaches_the_handler) :-
    service_identity_option(Identity),
    call_service('/schedule', [Identity], Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "SNAPSHOT_ID_REQUIRED").

test(without_a_configured_token_every_request_is_refused) :-
    unsetenv('PLANNING_SERVICE_TOKEN'),
    service_identity_option(Identity),
    call_service('/bom', [Identity], Status, Reply),
    assertion(Status == 503),
    assertion(Reply.code == "SERVICE_TOKEN_NOT_CONFIGURED"),
    test_planning_service_token(Token),
    setenv('PLANNING_SERVICE_TOKEN', Token).

test(health_stays_public) :-
    port(Port),
    format(atom(URL), 'http://localhost:~w/health', [Port]),
    setup_call_cleanup(http_open(URL, In, [status_code(Status)]), json_read_dict(In, _), close(In)),
    assertion(Status == 200).

:- end_tests(service_auth).
