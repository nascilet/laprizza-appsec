% Adaptador HTTP da porta de leitura de snapshots (AI06 Pull).
%
% fetch_planning_snapshot(+ForecastId, -Snapshot)
%
% Le os seis datasets do calculo pedido e devolve um snapshot coerente:
%   snapshotId   o mesmo em todos os datasets (senao inconsistent_snapshot)
%   source       "ACTUAL" so se todos os datasets forem ACTUAL; qualquer
%                dataset simulado (ou sem origem declarada) torna o
%                calculo uma simulacao
%   version      versao dos dados indicada pelo backend (null se nao vier)
%   retrievedAt  instante (UTC, ISO 8601) em que os dados foram lidos
%
% Cada resposta tem de ser do calculo pedido: um forecastId diferente
% do pedido e uma resposta invalida (invalid_backend_data).
:- module(planning_backend_client, [fetch_planning_snapshot/2, fetch_schedule_inputs/2]).

:- use_module(library(http/http_open)).
:- use_module(library(json)).
:- use_module(library(uri)).
:- use_module(unit_normalization, [normalize_planning_body/2]).

fetch_planning_snapshot(ForecastId, Snapshot) :-
    fetch_dataset(forecasts, ForecastId, Forecasts, R1),
    fetch_dataset(bom, ForecastId, Bom, R2),
    fetch_dataset(stock, ForecastId, Stock, R3),
    fetch_dataset(deliveries, ForecastId, Deliveries, R4),
    fetch_dataset(offers, ForecastId, Offers, R5),
    fetch_dataset(itemUnits, ForecastId, ItemUnits, R6),
    retrieved_at(RetrievedAt),
    Reads = [R1, R2, R3, R4, R5, R6],
    consistent_snapshot(Reads, SnapshotId, Version),
    combined_source(Reads, Source),
    normalize_planning_body(_{
        snapshotId:SnapshotId,
        version:Version,
        retrievedAt:RetrievedAt,
        source:Source,
        forecasts:Forecasts,
        bom:Bom,
        stock:Stock,
        deliveries:Deliveries,
        offers:Offers,
        itemUnits:ItemUnits
    }, Snapshot).


% Todos os datasets tem de pertencer ao mesmo snapshot (e versao).
consistent_snapshot([read(SnapshotId, Version, _)|Reads], SnapshotId, Version) :-
    ( forall(member(read(Id, V, _), Reads), (Id == SnapshotId, V == Version))
    -> true
    ;  throw(inconsistent_snapshot)
    ).

% Qualquer dado simulado torna o calculo uma simulacao.
combined_source(Reads, Source) :-
    ( forall(member(read(_, _, S), Reads), S == "ACTUAL")
    -> Source = "ACTUAL"
    ;  Source = "SIMULATED"
    ).

retrieved_at(RetrievedAt) :-
    get_time(Now),
    stamp_date_time(Now, Date, 'UTC'),
    format_time(string(RetrievedAt), '%FT%TZ', Date).


% fetch_dataset(+Kind, +ForecastId, -Data, -read(SnapshotId, Version, Source))
% Source: "ACTUAL" ou "SIMULATED", como declarado pelo backend (AI06).
% Um dataset sem origem declarada e tratado como simulado.
fetch_dataset(Kind, ForecastId, Data, read(SnapshotId, Version, Source)) :-
    backend_url(Kind, ForecastId, URL),
    backend_auth(Authorization),
    catch(
        setup_call_cleanup(
            http_open(URL, Stream,
                [request_header('Authorization'=Authorization),
                 timeout(10), status_code(Status)]),
            ( Status =:= 200
            -> catch(json_read_dict(Stream, Response), _,
                     throw(invalid_backend_data))
            ; Status =:= 404
            -> throw(forecast_not_found)
            ;  throw(backend_unavailable)
            ),
            close(Stream)
        ),
        Error,
        backend_http_error(Error)
    ),
    ( is_dict(Response),
      get_dict(data, Response, Data), is_list(Data),
      get_dict(snapshotId, Response, SnapshotId),
      string(SnapshotId), SnapshotId \= "",
      requested_forecast(Response, ForecastId)
    -> true
    ;  throw(invalid_backend_data)
    ),
    ( get_dict(version, Response, Version0), Version0 \== null
    -> Version = Version0
    ;  Version = null
    ),
    ( get_dict(source, Response, Source0), Source0 == "ACTUAL"
    -> Source = "ACTUAL"
    ;  Source = "SIMULATED"
    ).

% A resposta tem de ser do calculo pedido (quando o backend o indica).
requested_forecast(Response, ForecastId) :-
    ( get_dict(forecastId, Response, Answered)
    -> string(Answered),
       text_to_string(ForecastId, Requested),
       Answered == Requested
    ;  true
    ).

backend_http_error(Error) :-
    ( memberchk(Error, [backend_unavailable, invalid_backend_data, forecast_not_found])
    -> throw(Error)
    ;  throw(backend_unavailable)
    ).

backend_url(Kind, ForecastId, URL) :-
    required_env('BACKEND_BASE_URL', Base0),
    ( sub_atom(Base0, _, 1, 0, '/')
    -> sub_atom(Base0, 0, _, 1, Base)
    ;  Base = Base0
    ),
    dataset_path(Kind, PathEnv, DefaultPath),
    ( getenv(PathEnv, Path), Path \= ''
    -> true
    ;  Path = DefaultPath
    ),
    uri_encoded(query_value, ForecastId, Encoded),
    format(atom(URL), '~w~w?forecastId=~w', [Base, Path, Encoded]).

backend_auth(Authorization) :-
    required_env('BACKEND_SERVICE_TOKEN', Token),
    atom_concat('Bearer ', Token, Authorization).

required_env(Name, Value) :-
    ( getenv(Name, Value), Value \= ''
    -> true
    ;  throw(backend_not_configured)
    ).

dataset_path(forecasts, 'BACKEND_FORECAST_PATH', '/api/planning/forecasts').
dataset_path(bom, 'BACKEND_BOM_PATH', '/api/planning/bom').
dataset_path(stock, 'BACKEND_STOCK_PATH', '/api/planning/stock').
dataset_path(deliveries, 'BACKEND_DELIVERIES_PATH', '/api/planning/deliveries').
dataset_path(offers, 'BACKEND_OFFERS_PATH', '/api/planning/offers').
dataset_path(itemUnits, 'BACKEND_ITEM_UNITS_PATH', '/api/planning/item-units').


% AI07 - Snapshot de entrada do escalonamento (contrato v1, ADR-0025).
%
% fetch_schedule_inputs(+SnapshotId, -Snapshot) le o snapshot imutavel com
% GET /api/planning/schedule-inputs/{snapshotId} e o token de servico. Um
% snapshot e lido de uma so vez, por isso todos os dados sao do mesmo
% instante.
fetch_schedule_inputs(SnapshotId, Snapshot) :-
    schedule_inputs_url(SnapshotId, URL),
    backend_auth(Authorization),
    correlation_headers(Correlation),
    catch(
        setup_call_cleanup(
            http_open(URL, Stream,
                [request_header('Authorization'=Authorization),
                 timeout(10), status_code(Status)
                 | Correlation]),
            ( Status =:= 200
            -> catch(json_read_dict(Stream, Snapshot), _, throw(invalid_backend_data))
            ; Status =:= 404
            -> snapshot_not_found(SnapshotId)
            ;  throw(backend_unavailable)
            ),
            close(Stream)
        ),
        Error,
        schedule_inputs_error(Error)
    ),
    (   is_dict(Snapshot),
        get_dict(snapshotId, Snapshot, Read),
        text_to_string(SnapshotId, Requested),
        Read == Requested
    ->  true
    ;   throw(invalid_backend_data)
    ).

% AA09 (ADR-0037): reenvia o identificador de correlacao do pedido que esta a
% ser tratado (guardado por service_auth), se existir.
correlation_headers([request_header('X-Correlation-Id'=Id)]) :-
    catch(b_getval(correlation_id, Id), _, fail),
    Id \== '',
    !.
correlation_headers([]).

snapshot_not_found(SnapshotId) :-
    format(string(Message), "O snapshot de planeamento ~w não existe.", [SnapshotId]),
    throw(planning_error(not_found, Message,
                         [_{code: 'INPUT_SNAPSHOT_NOT_FOUND', message: Message}])).

schedule_inputs_error(Error) :-
    (   ( Error = planning_error(_, _, _)
        ; memberchk(Error, [backend_unavailable, invalid_backend_data, backend_not_configured]) )
    ->  throw(Error)
    ;   throw(backend_unavailable)
    ).

schedule_inputs_url(SnapshotId, URL) :-
    required_env('BACKEND_BASE_URL', Base0),
    ( sub_atom(Base0, _, 1, 0, '/')
    -> sub_atom(Base0, 0, _, 1, Base)
    ;  Base = Base0
    ),
    ( getenv('BACKEND_SCHEDULE_INPUTS_PATH', Path), Path \= ''
    -> true
    ;  Path = '/api/planning/schedule-inputs'
    ),
    uri_encoded(segment, SnapshotId, Encoded),
    format(atom(URL), '~w~w/~w', [Base, Path, Encoded]).

