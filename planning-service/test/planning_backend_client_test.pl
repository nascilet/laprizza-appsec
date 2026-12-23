
:- use_module(library(plunit)).
:- use_module(library(http/thread_httpd)).
:- use_module(library(http/http_dispatch)).
:- use_module(library(http/http_json)).
:- use_module(library(lists)).
:- use_module('../src/http/planning_backend_client').
:- use_module('../src/application/plan_requirements').
:- use_module('../src/application/calculate_bom').

:- dynamic fake_port/1.
:- dynamic fake_override/3.     % fake_override(Dataset, Status, Body)
:- dynamic fake_request/3.      % fake_request(Dataset, ForecastId, Authorization)

:- http_handler(root('api/planning/'), fake_planning_dataset, [prefix]).


start_fake_backend :-
    http_server(http_dispatch, [port(Port)]),
    assertz(fake_port(Port)).

stop_fake_backend :-
    retract(fake_port(Port)),
    http_stop_server(Port, []),
    retractall(fake_override(_, _, _)),
    retractall(fake_request(_, _, _)).

reset_fake_backend :-
    retractall(fake_override(_, _, _)),
    retractall(fake_request(_, _, _)),
    fake_port(Port),
    format(atom(Base), 'http://localhost:~w/', [Port]),
    setenv('BACKEND_BASE_URL', Base),
    setenv('BACKEND_SERVICE_TOKEN', 'test-service-token').


fake_planning_dataset(Request) :-
    memberchk(path_info(Dataset), Request),
    ( memberchk(search(Query), Request),
      memberchk(forecastId=ForecastId, Query)
    -> true
    ;  ForecastId = none
    ),
    ( memberchk(authorization(Authorization), Request)
    -> true
    ;  Authorization = none
    ),
    assertz(fake_request(Dataset, ForecastId, Authorization)),
    ( Authorization \== 'Bearer test-service-token'
    -> reply_json_dict(_{code:"UNAUTHORIZED", message:"Invalid service credentials"},
                       [status(401)])
    ; fake_override(Dataset, Status, Body)
    -> reply_json_dict(Body, [status(Status)])
    ;  dataset_rows(Dataset, Rows),
       reply_json_dict(_{snapshotId:"execution-e1-abc", version:"abc",
                         source:"ACTUAL", forecastId:ForecastId, data:Rows})
    ).

dataset_rows(forecasts, [_{type:"pizza", date:"2026-11-25", product:"marg",
                           size:"m", quantity:2, orderId:"order-1"}]).
dataset_rows(bom, [_{type:"assembly", itemId:"marg_m",
                     components:[_{itemId:"flour", quantity:250}]},
                   _{type:"raw", itemId:"flour"}]).
dataset_rows(stock, [_{itemId:"flour", quantity:1000}]).
dataset_rows(deliveries, []).
dataset_rows(offers, [_{offerId:"sup-1:flour", itemId:"flour", supplierId:"sup-1",
                        packageSize:1000, packagePrice:2.5, leadDays:2}]).
dataset_rows('item-units', [_{itemId:"flour", unit:"g"}]).

override(Dataset, Status, Body) :-
    assertz(fake_override(Dataset, Status, Body)).

requested_datasets(Datasets) :-
    findall(D, fake_request(D, _, _), Datasets0),
    msort(Datasets0, Datasets).


:- begin_tests(planning_backend_client, [
    setup(start_fake_backend),
    cleanup(stop_fake_backend)
]).

test(reads_the_six_datasets_with_the_service_token,
     [setup(reset_fake_backend)]) :-
    fetch_planning_snapshot("e1", Snapshot),
    requested_datasets(Datasets),
    assertion(Datasets == [bom, deliveries, forecasts, 'item-units', offers, stock]),
    forall(fake_request(_, ForecastId, Authorization),
           ( assertion(ForecastId == e1),
             assertion(Authorization == 'Bearer test-service-token') )),
    assertion(Snapshot.snapshotId == "execution-e1-abc"),
    assertion(Snapshot.source == "ACTUAL").

test(keeps_the_business_data_read, [setup(reset_fake_backend)]) :-
    fetch_planning_snapshot("e1", Snapshot),
    Snapshot.offers = [Offer],
    assertion(Offer.itemId == "flour"),
    assertion(Offer.supplierId == "sup-1"),
    assertion(Offer.packageSize =:= 1000),
    assertion(Offer.packagePrice =:= 2.5),
    assertion(Offer.leadDays =:= 2),
    Snapshot.stock = [Stock],
    assertion(Stock.quantity =:= 1000).

test(identifier_is_url_encoded, [setup(reset_fake_backend)]) :-
    fetch_planning_snapshot("a&b c", _),
    forall(fake_request(_, ForecastId, _),
           assertion(ForecastId == 'a&b c')).

test(mixed_snapshot_is_refused,
     [setup(reset_fake_backend), throws(inconsistent_snapshot)]) :-
    dataset_rows(stock, Rows),
    override(stock, 200, _{snapshotId:"execution-e1-def", version:"abc",
                           source:"ACTUAL", data:Rows}),
    fetch_planning_snapshot("e1", _).

test(undeclared_source_is_a_simulation, [setup(reset_fake_backend)]) :-
    dataset_rows(forecasts, Rows),
    override(forecasts, 200, _{snapshotId:"execution-e1-abc", version:"abc", data:Rows}),
    fetch_planning_snapshot("e1", Snapshot),
    assertion(Snapshot.source == "SIMULATED").

test(simulated_source_is_kept, [setup(reset_fake_backend)]) :-
    dataset_rows(forecasts, Rows),
    override(forecasts, 200, _{snapshotId:"execution-e1-abc", version:"abc",
                                source:"SIMULATED", data:Rows}),
    fetch_planning_snapshot("e1", Snapshot),
    assertion(Snapshot.source == "SIMULATED").

test(dataset_without_snapshot_is_invalid,
     [setup(reset_fake_backend), throws(invalid_backend_data)]) :-
    override(offers, 200, _{source:"ACTUAL", data:[]}),
    fetch_planning_snapshot("e1", _).

test(data_that_is_not_a_list_is_invalid,
     [setup(reset_fake_backend), throws(invalid_backend_data)]) :-
    override(stock, 200, _{snapshotId:"execution-e1-abc", source:"ACTUAL",
                           data:_{itemId:"flour", quantity:1000}}),
    fetch_planning_snapshot("e1", _).

test(unknown_forecast_is_not_found,
     [setup(reset_fake_backend), throws(forecast_not_found)]) :-
    override(forecasts, 404, _{code:"SCENARIO_NOT_FOUND", message:"Forecast scenario not found"}),
    fetch_planning_snapshot("e1", _).

test(refused_token_is_unavailable,
     [setup(reset_fake_backend), throws(backend_unavailable)]) :-
    setenv('BACKEND_SERVICE_TOKEN', 'wrong-token'),
    fetch_planning_snapshot("e1", _).

test(backend_error_is_unavailable,
     [setup(reset_fake_backend), throws(backend_unavailable)]) :-
    override(bom, 503, _{code:"DEMO_DISABLED", message:"Demo planning data is disabled"}),
    fetch_planning_snapshot("e1", _).

test(missing_token_is_not_configured,
     [setup(reset_fake_backend), throws(backend_not_configured)]) :-
    unsetenv('BACKEND_SERVICE_TOKEN'),
    fetch_planning_snapshot("e1", _).

test(missing_base_url_is_not_configured,
     [setup(reset_fake_backend), throws(backend_not_configured)]) :-
    unsetenv('BACKEND_BASE_URL'),
    fetch_planning_snapshot("e1", _).

test(one_simulated_dataset_makes_a_simulation, [setup(reset_fake_backend)]) :-
    dataset_rows(offers, Rows),
    override(offers, 200, _{snapshotId:"execution-e1-abc", version:"abc",
                            source:"SIMULATED", data:Rows}),
    fetch_planning_snapshot("e1", Snapshot),
    assertion(Snapshot.source == "SIMULATED").

test(records_version_and_retrieval_time, [setup(reset_fake_backend)]) :-
    get_time(Before),
    fetch_planning_snapshot("e1", Snapshot),
    assertion(Snapshot.version == "abc"),
    assertion(string(Snapshot.retrievedAt)),
    parse_time(Snapshot.retrievedAt, iso_8601, Stamp),
    assertion(Stamp >= floor(Before)).

test(different_versions_are_refused,
     [setup(reset_fake_backend), throws(inconsistent_snapshot)]) :-
    dataset_rows(bom, Rows),
    override(bom, 200, _{snapshotId:"execution-e1-abc", version:"def",
                         source:"ACTUAL", data:Rows}),
    fetch_planning_snapshot("e1", _).

test(answer_of_another_calculation_is_invalid,
     [setup(reset_fake_backend), throws(invalid_backend_data)]) :-
    dataset_rows(stock, Rows),
    override(stock, 200, _{snapshotId:"execution-e1-abc", version:"abc",
                           source:"ACTUAL", forecastId:"e2", data:Rows}),
    fetch_planning_snapshot("e1", _).

test(requirements_result_identifies_the_data_used, [setup(reset_fake_backend)]) :-
    plan_requirements(fetch_planning_snapshot, "e1", "2026-11-20", Result),
    assertion(Result.snapshotId == "execution-e1-abc"),
    assertion(Result.dataVersion == "abc"),
    assertion(string(Result.retrievedAt)),
    assertion(Result.source == "ACTUAL"),
    assertion(Result.simulation == false).

test(bom_result_identifies_the_data_used, [setup(reset_fake_backend)]) :-
    bom_calculate(fetch_planning_snapshot, _{scenarioId:"e1"}, Result),
    Calculation = Result.calculation,
    assertion(Calculation.snapshotId == "execution-e1-abc"),
    assertion(Calculation.dataVersion == "abc"),
    assertion(string(Calculation.retrievedAt)),
    assertion(Calculation.source == "ACTUAL"),
    assertion(Calculation.simulation == false).

:- end_tests(planning_backend_client).