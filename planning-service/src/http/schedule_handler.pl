% Interface HTTP do escalonamento de pizzas (AI07).
%
% POST /schedule {"contractVersion": "laprizza.preparation-planning/v1",
%                 "snapshotId": "PIS-...", "algorithm": {"id": "EXHAUSTIVE"},
%                 "computationBudget": {"maxMillis": 10000, "maxItems": 8}}
%
% Responde com o resultado do contrato v1. Os erros indicam em `code` a
% causa concreta (por exemplo SEARCH_BUDGET_EXCEEDED), que o backend
% devolve ao cliente.

:- module(schedule_handler, [schedule_handler/2]).

:- use_module(library(http/http_json)).
:- use_module('../application/schedule_pizzas', [schedule_pizzas/3]).

:- meta_predicate schedule_handler(2, +).

schedule_handler(FetchSnapshot, Request) :-
    catch(
        ( read_request(Request, Body),
          schedule_pizzas(FetchSnapshot, Body, Result),
          Reply = Result,
          Status = 200
        ),
        Error,
        error_reply(Error, Status, Reply)
    ),
    reply_json_dict(Reply, [status(Status)]).

read_request(Request, Body) :-
    catch(http_read_json_dict(Request, Body), _, fail),
    is_dict(Body),
    !.
read_request(_, _) :-
    Message = "O corpo do pedido tem de ser um objeto JSON.",
    throw(planning_error(invalid_input, Message, [_{code: 'INVALID_INPUT', message: Message}])).

error_reply(planning_error(Kind, Message, Problems), Status, Reply) :-
    kind_status(Kind, Status, DefaultCode),
    !,
    first_code(Problems, DefaultCode, Code),
    Reply = _{code: Code, message: Message, problems: Problems}.
error_reply(Error, 503, _{code: Code, message: "Os dados de planeamento não estão disponíveis."}) :-
    memberchk(Error-Code,
              [ backend_not_configured-"NOT_CONFIGURED",
                backend_unavailable-"BACKEND_UNAVAILABLE",
                invalid_backend_data-"INVALID_BACKEND_DATA" ]),
    !.
error_reply(Error, 500, _{code: "INTERNAL_ERROR", message: "Ocorreu um erro interno no serviço."}) :-
    print_message(error, Error).

kind_status(invalid_input, 400, "INVALID_INPUT").
kind_status(not_found, 404, "NOT_FOUND").
kind_status(missing_information, 422, "MISSING_INFORMATION").

first_code([Problem|_], _, Code) :-
    is_dict(Problem),
    get_dict(code, Problem, Code0),
    !,
    atom_string(Code0, Code).
first_code(_, Default, Default).
