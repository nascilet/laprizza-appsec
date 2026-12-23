:- use_module(library(plunit)).
:- use_module(library(http/thread_httpd)).
:- use_module(library(http/http_dispatch)).
:- use_module(library(http/http_open)).
:- use_module(library(http/http_json)).
:- use_module(library(json)).
:- use_module(service_identity).
:- use_module('../src/http/server').
:- use_module(schedule_fixtures).

% AI07 - POST /schedule: leitura do snapshot no backend (modelo pull, com
% token de servico), resultado do contrato v1 e erros.

:- dynamic server_port/1, example_input/1, seen_correlation/1.

:- http_handler(root('api/planning/schedule-inputs'), mock_schedule_inputs, [prefix]).

% Backend simulado: exige o token de servico e conhece um so snapshot.
mock_schedule_inputs(Request) :-
    % AA09: o identificador de correlacao que o servico reenviou.
    (   memberchk(x_correlation_id(Correlation), Request)
    ->  assertz(seen_correlation(Correlation))
    ;   assertz(seen_correlation(none))
    ),
    (   memberchk(authorization(Auth), Request),
        Auth == 'Bearer test-schedule-token'
    ->  memberchk(path_info(PathInfo), Request),
        atom_concat('/', Id, PathInfo),
        example_input(Input),
        atom_string(Id, IdString),
        (   IdString == Input.snapshotId
        ->  reply_json_dict(Input)
        ;   reply_json_dict(_{code: "NOT_FOUND", message: "Snapshot inexistente."}, [status(404)])
        )
    ;   reply_json_dict(_{code: "UNAUTHORIZED", message: "Token inválido."}, [status(401)])
    ).

:- begin_tests(schedule_http, [setup(start_test_server), cleanup(stop_test_server)]).

start_test_server :-
    read_scenario('../../docs/contracts/preparation-planning-v1.example.json', Doc),
    assertz(user:example_input(Doc.input)),
    http_server(http_dispatch, [port(Port)]),
    assertz(server_port(Port)),
    format(atom(Base), 'http://localhost:~w', [Port]),
    setenv('BACKEND_BASE_URL', Base),
    setenv('BACKEND_SERVICE_TOKEN', 'test-schedule-token').

stop_test_server :-
    retract(server_port(Port)),
    retractall(user:example_input(_)),
    http_stop_server(Port, []).

post_schedule(Body, Status, Reply) :-
    post_schedule(Body, [], Status, Reply).

post_schedule(Body, Headers, Status, Reply) :-
    server_port(Port),
    format(atom(URL), 'http://localhost:~w/schedule', [Port]),
    service_identity_option(Identity),
    append([method(post), post(json(Body)), status_code(Status), Identity], Headers, Options),
    setup_call_cleanup(
        http_open(URL, Stream, Options),
        json_read_dict(Stream, Reply),
        close(Stream)).

% AA09: o que o backend simulado recebeu no ultimo pedido.
last_seen_correlation(Correlation) :-
    findall(C, seen_correlation(C), Seen),
    last(Seen, Correlation).

example_request(Request) :-
    user:example_input(Input),
    Request = _{contractVersion: "laprizza.preparation-planning/v1",
                snapshotId: Input.snapshotId,
                algorithm: _{id: "EXHAUSTIVE", parameters: _{}},
                computationBudget: _{maxMillis: 10000, maxItems: 8}}.

test(schedules_the_snapshot_read_from_the_backend) :-
    example_request(Request),
    post_schedule(Request, Status, Reply),
    assertion(Status == 200),
    assertion(Reply.snapshotId == Request.snapshotId),
    assertion(Reply.objectives.totalTableWaitingS == 702),
    assertion(Reply.objectives.totalReadinessGapS == 0),
    assertion(Reply.objectives.makespanS == 238),
    assertion(Reply.kitchenConfiguration.revision == 3),
    assertion(Reply.timingRulesVersion == "TR-001"),
    assertion(Reply.feasible == true).

test(baseline_through_the_api) :-
    example_request(Request0),
    Request = Request0.put(algorithm, _{id: "BASELINE"}),
    post_schedule(Request, 200, Reply),
    assertion(Reply.objectives.totalTableWaitingS == 872),
    assertion(Reply.algorithm.optimality == "NOT_CLAIMED").

test(snapshot_id_is_required) :-
    post_schedule(_{algorithm: _{id: "BASELINE"}}, Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "SNAPSHOT_ID_REQUIRED").

test(unknown_snapshot_is_404) :-
    example_request(Request0),
    post_schedule(Request0.put(snapshotId, "PIS-00000000-0000-0000-0000-000000000000"), Status, Reply),
    assertion(Status == 404),
    assertion(Reply.code == "INPUT_SNAPSHOT_NOT_FOUND").

test(exhaustive_without_budget_is_400) :-
    example_request(Request0),
    del_dict(computationBudget, Request0, _, Request),
    post_schedule(Request, Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "COMPUTATION_BUDGET_REQUIRED").

test(budget_exceeded_is_422) :-
    example_request(Request0),
    post_schedule(Request0.put(computationBudget, _{maxMillis: 10000, maxItems: 3}), Status, Reply),
    assertion(Status == 422),
    assertion(Reply.code == "SEARCH_BUDGET_EXCEEDED").

test(wrong_contract_version_is_400) :-
    example_request(Request0),
    post_schedule(Request0.put(contractVersion, "v0"), Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "INVALID_CONTRACT_VERSION").

test(service_token_is_required_to_read_the_snapshot,
     [cleanup(setenv('BACKEND_SERVICE_TOKEN', 'test-schedule-token'))]) :-
    setenv('BACKEND_SERVICE_TOKEN', 'wrong-token'),
    example_request(Request),
    post_schedule(Request, Status, Reply),
    assertion(Status == 503),
    assertion(Reply.code == "BACKEND_UNAVAILABLE").

test(body_must_be_json_object) :-
    post_schedule([1, 2], Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").

% AI08: o pedido com o resultado anterior devolve tambem a comparacao.
test(revision_through_the_api) :-
    example_request(Request0),
    Request1 = Request0.put(algorithm, _{id: "BASELINE"}),
    post_schedule(Request1, 200, Previous),
    post_schedule(Request0.put(baseline, Previous), Status, Reply),
    assertion(Status == 200),
    Revision = Reply.revision,
    assertion(Revision.baselineSnapshotId == Previous.snapshotId),
    assertion(Revision.comparedGroups == ["ORD-000101", "ORD-000102", "ORD-000103"]),
    assertion(Revision.old.totalTableWaitingS == 872),
    assertion(Revision.new.totalTableWaitingS == 702),
    assertion(Revision.difference.verdict == "BETTER"),
    assertion(Revision.baselineValid == true).

test(invalid_baseline_is_rejected_through_the_api) :-
    example_request(Request0),
    post_schedule(Request0.put(baseline, _{activities: []}), Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "INVALID_BASELINE").

% AA09 (ADR-0037): o identificador de correlacao do backend volta ao backend
% quando o servico le o snapshot, para ligar os registos de auditoria.
test(forwards_the_correlation_id_when_reading_the_snapshot,
     [setup(retractall(user:seen_correlation(_)))]) :-
    example_request(Request),
    post_schedule(Request, [request_header('X-Correlation-Id'='aa09-corr-0001')], 200, _),
    last_seen_correlation(Seen),
    assertion(Seen == 'aa09-corr-0001').

test(sends_no_correlation_id_when_none_was_received,
     [setup(retractall(user:seen_correlation(_)))]) :-
    example_request(Request),
    post_schedule(Request, [], 200, _),
    last_seen_correlation(Seen),
    assertion(Seen == none).

test(does_not_forward_an_invalid_correlation_id,
     [setup(retractall(user:seen_correlation(_)))]) :-
    example_request(Request),
    post_schedule(Request, [request_header('X-Correlation-Id'='bad id with spaces')], 200, _),
    last_seen_correlation(Seen),
    assertion(Seen == none).

:- end_tests(schedule_http).
