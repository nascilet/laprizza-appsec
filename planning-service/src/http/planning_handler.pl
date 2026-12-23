% Interface HTTP do Requirements Planning (AI02, AI05).
%
% POST /planning {"forecastId": "...", "referenceDate": "YYYY-MM-DD"}

:- module(planning_handler, [planning_handler/2]).

:- use_module(library(http/http_json)).
:- use_module('../application/plan_requirements', [plan_requirements/4]).
:- use_module('../knowledge/knowledge_base', [valid_date/1]).

:- meta_predicate planning_handler(2, +).

planning_handler(FetchSnapshot, Request) :-
    catch(
        handle_planning(FetchSnapshot, Request),
        Error,
        planning_error_response(Error)
    ).

handle_planning(FetchSnapshot, Request) :-
    read_request(Request, ForecastId, ReferenceDate),
    plan_requirements(FetchSnapshot, ForecastId, ReferenceDate, Result),
    json_ready(Result, JsonResult),
    reply_json_dict(JsonResult).

read_request(Request, ForecastId, ReferenceDate) :-
    catch(http_read_json_dict(Request, Input), _, throw(invalid_planning_input)),
    ( is_dict(Input),
      get_dict(forecastId, Input, ForecastId),
      string(ForecastId), ForecastId \= "",
      get_dict(referenceDate, Input, ReferenceDate)
    -> valid_date(ReferenceDate)
    ;  throw(invalid_planning_input)
    ).

% Converter termos Prolog para estruturas JSON.

json_ready(need(Date, Item, Quantity), Json) :-
    !,
    Json = _{
        date: Date,
        itemId: Item,
        quantity: Quantity
    }.

json_ready(need(Item, Quantity), Json) :-
    !,
    Json = _{
        itemId: Item,
        quantity: Quantity
    }.

json_ready(stock(Item, Quantity), Json) :-
    !,
    Json = _{
        itemId: Item,
        quantity: Quantity
    }.

json_ready(delivery(Date, Item, Quantity), Json) :-
    !,
    Json = _{
        date: Date,
        itemId: Item,
        quantity: Quantity
    }.

json_ready(request(Item, Quantity), Json) :-
    !,
    Json = _{
        itemId: Item,
        quantity: Quantity
    }.

json_ready(Value, Json) :-
    is_dict(Value),
    !,
    dict_pairs(Value, Tag, Pairs),
    convert_pairs(Pairs, JsonPairs),
    dict_pairs(Json, Tag, JsonPairs).

json_ready([], []) :-
    !.

json_ready([Head|Tail], [JsonHead|JsonTail]) :-
    !,
    json_ready(Head, JsonHead),
    json_ready(Tail, JsonTail).

json_ready(Value, Value).


convert_pairs([], []).

convert_pairs(
    [Key-Value|Rest],
    [Key-JsonValue|JsonRest]
) :-
    json_ready(Value, JsonValue),
    convert_pairs(Rest, JsonRest).


% Respostas de erro.

planning_error_response(invalid_planning_input) :-
    !,
    reply_json_dict(
        _{
            code: "INVALID_INPUT",
            message: "Dados JSON invalidos para o planeamento."
        },
        [status(400)]
    ).

planning_error_response(invalid_planning_data(Problems)) :-
    !,
    reply_json_dict(
        _{
            code: "INVALID_INPUT",
            message: "Os dados do planeamento têm valores inválidos.",
            problems: Problems
        },
        [status(400)]
    ).

planning_error_response(missing_planning_information(Problems)) :-
    !,
    reply_json_dict(
        _{
            code: "MISSING_INFORMATION",
            message: "A BOM ou os dados de planeamento estão incompletos.",
            problems: Problems
        },
        [status(422)]
    ).

planning_error_response(forecast_not_found) :-
    !,
    reply_json_dict(
        _{code:"FORECAST_NOT_FOUND",message:"Previsao nao encontrada no Backend."},
        [status(404)]
    ).

planning_error_response(backend_not_configured) :-
    !,
    reply_json_dict(
        _{code:"NOT_CONFIGURED",message:"Integracao Backend nao configurada."},
        [status(503)]
    ).

planning_error_response(backend_unavailable) :-
    !,
    reply_json_dict(
        _{code:"BACKEND_UNAVAILABLE",message:"Backend indisponivel."},
        [status(503)]
    ).

planning_error_response(invalid_backend_data) :-
    !,
    reply_json_dict(
        _{code:"INVALID_BACKEND_DATA",message:"Resposta do Backend invalida."},
        [status(503)]
    ).

planning_error_response(inconsistent_snapshot) :-
    !,
    reply_json_dict(
        _{code:"INCONSISTENT_SNAPSHOT",message:"Snapshots do Backend diferentes."},
        [status(503)]
    ).

planning_error_response(Error) :-
    print_message(error, Error),

    reply_json_dict(
        _{
            code: "INTERNAL_ERROR",
            message: "Erro interno no planeamento."
        },
        [status(500)]
    ).
