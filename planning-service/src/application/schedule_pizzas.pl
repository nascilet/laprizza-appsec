:- module(schedule_pizzas, [schedule_pizzas/3]).

% AI07 - Caso de uso do escalonamento de pizzas (POST /schedule).
%
% O backend envia so o identificador do snapshot de entrada, o algoritmo e
% o orcamento (contrato laprizza.preparation-planning/v1). O snapshot e
% lido pelo leitor injetado (modelo pull, ADR-0013 e ADR-0025); os testes
% podem injetar um leitor em memoria.
%
% O calculo nao altera encomendas, execucoes nem stock.

:- use_module('../scheduling/schedule', [schedule_snapshot/3]).

:- meta_predicate schedule_pizzas(2, +, -).

% FetchSnapshot(+SnapshotId, -Snapshot)
schedule_pizzas(FetchSnapshot, Request, Result) :-
    request_snapshot_id(Request, SnapshotId),
    call(FetchSnapshot, SnapshotId, Snapshot),
    schedule_snapshot(Snapshot, Request, Result).

request_snapshot_id(Request, SnapshotId) :-
    (   get_dict(contractVersion, Request, Version),
        Version \== "laprizza.preparation-planning/v1"
    ->  invalid('INVALID_CONTRACT_VERSION', "O pedido não segue o contrato laprizza.preparation-planning/v1.")
    ;   true
    ),
    (   get_dict(snapshotId, Request, SnapshotId),
        string(SnapshotId),
        SnapshotId \== ""
    ->  true
    ;   invalid('SNAPSHOT_ID_REQUIRED', "O pedido tem de indicar o snapshot de entrada (snapshotId).")
    ).

invalid(Code, Message) :-
    throw(planning_error(invalid_input, Message, [_{code: Code, message: Message}])).
