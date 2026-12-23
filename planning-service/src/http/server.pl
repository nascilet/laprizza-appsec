% HTTP interface of the AI Planning Service (AI05, AI07).
% AA08: calculation and scheduling require the back-end service identity.

:- module(server, [start_server/1]).

:- use_module(library(http/thread_httpd)).
:- use_module(library(http/http_dispatch)).
:- use_module(library(http/http_json)).

:- use_module(validation, [validate_bom_request/1]).
:- use_module('../application/calculate_bom', [bom_calculate/3]).
:- use_module(planning_handler, [planning_handler/2]).
:- use_module(schedule_handler, [schedule_handler/2]).
:- use_module(planning_backend_client, []).
:- use_module(service_auth, [require_backend_identity/2]).

:- meta_predicate bom_handler(2, +).

:- http_handler(
    root(health),
    health_handler,
    [method(get)]
).

:- http_handler(
    root(bom),
    require_backend_identity(bom_handler(planning_backend_client:fetch_planning_snapshot)),
    [method(post)]
).

:- http_handler(
    root(planning),
    require_backend_identity(planning_handler(planning_backend_client:fetch_planning_snapshot)),
    [method(post)]
).


:- http_handler(
    root(schedule),
    require_backend_identity(schedule_handler(planning_backend_client:fetch_schedule_inputs)),
    [method(post)]
).


health_handler(_Request) :-
    reply_json_dict(_{status: "OK"}).


start_server(Port) :-
    http_server(http_dispatch, [port(Port)]).


bom_handler(FetchSnapshot, Request) :-
    catch(
        (
            read_body(Request, Body),
            validate_bom_request(Body),
            bom_calculate(FetchSnapshot, Body, Result)
        ),
        Error,
        true
    ),

    ( var(Error)
    -> reply_json_dict(Result)
    ;  error_response(Error, Status, Reply),
       reply_json_dict(Reply, [status(Status)])
    ).


read_body(Request, Body) :-
    catch(
        http_read_json_dict(Request, Body),
        _,
        throw(
            planning_error(
                invalid_input,
                "O corpo do pedido nao e JSON valido.",
                []
            )
        )
    ),

    ( is_dict(Body)
    -> true
    ;  throw(
           planning_error(
               invalid_input,
               "O corpo do pedido deve ser um objeto JSON.",
               []
           )
       )
    ).


error_response(
    planning_error(invalid_input, Message, Details),
    400,
    _{
        code: "INVALID_INPUT",
        message: Message,
        details: Details
    }
) :-
    !.


error_response(
    planning_error(missing_information, Message, Problems),
    422,
    _{
        code: "MISSING_INFORMATION",
        message: Message,
        problems: Problems
    }
) :-
    !.


error_response(planning_error(not_found, Message, _), 404,
               _{code:"ORDER_NOT_FOUND", message:Message}) :- !.
error_response(forecast_not_found, 404,
               _{code:"BOM_SCENARIO_NOT_FOUND", message:"Cenário de BOM não encontrado."}) :- !.
error_response(invalid_planning_input, 422,
               _{code:"MISSING_INFORMATION", message:"Dados de BOM inválidos."}) :- !.
error_response(invalid_planning_data(Problems), 422,
               _{code:"MISSING_INFORMATION", message:"Dados de BOM inválidos.",
                 problems:Problems}) :- !.
error_response(Error, 503, _{code:Code, message:"Dados de BOM indisponíveis."}) :-
    memberchk(Error-Code,
        [backend_not_configured-"NOT_CONFIGURED",
         backend_unavailable-"BACKEND_UNAVAILABLE",
         invalid_backend_data-"INVALID_BACKEND_DATA",
         inconsistent_snapshot-"INCONSISTENT_SNAPSHOT"]),
    !.

error_response(
    Error,
    500,
    _{
        code: "INTERNAL_ERROR",
        message: "Ocorreu um erro interno no servico."
    }
) :-
    print_message(error, Error).
