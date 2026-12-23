% AI02 / AI06 - /planning explica os dados em falta ou invalidos e
% identifica os dados usados.

:- use_module(library(plunit)).
:- use_module('planning_pull_mock_backend').
:- use_module('../src/http/server').

:- dynamic diagnostics_port/1.

start_diagnostics_server :-
    start_mock_server(Port),
    assertz(diagnostics_port(Port)).

stop_diagnostics_server :-
    retract(diagnostics_port(Port)),
    stop_mock_server(Port).

post(Extra, Status, Reply) :-
    Base = _{
        referenceDate:"2026-11-20",
        forecasts:[_{type:"pizza", date:"2026-11-25", product:"marg", size:"m", quantity:10}],
        bom:[_{type:"assembly", itemId:"marg_m",
               components:[_{itemId:"dough", quantity:1}]},
             _{type:"assembly", itemId:"dough",
               components:[_{itemId:"flour", quantity:60}]},
             _{type:"raw", itemId:"flour"}],
        stock:[], deliveries:[],
        offers:[_{itemId:"flour", supplierId:"a", packageSize:100,
                  availablePackages:10, packagePrice:2, leadDays:1}]
    },
    put_dict(Extra, Base, Body),
    diagnostics_port(Port),
    post_mock_planning(Port, Body, Status, Reply).

codes(Reply, Codes) :-
    findall(C, ( member(P, Reply.problems), C = P.code ), Codes).

warning_codes(Reply, Codes) :-
    findall(C, ( member(W, Reply.warnings), C = W.code ), Codes).

:- begin_tests(planning_diagnostics_http,
    [setup(start_diagnostics_server), cleanup(stop_diagnostics_server)]).

test(unknown_item) :-
    post(_{forecasts:[_{type:"pizza", date:"2026-11-25", product:"calzone",
                        size:"l", quantity:1}]}, Status, Reply),
    assertion(Status == 422),
    Reply.problems = [Problem],
    assertion(Problem.code == "UNKNOWN_ITEM"),
    assertion(Problem.itemId == "calzone_l").

test(cyclic_recipe) :-
    post(_{bom:[_{type:"assembly", itemId:"marg_m",
                  components:[_{itemId:"marg_m", quantity:1}]}]}, 422, Reply),
    assertion(codes(Reply, ["CYCLIC_RECIPE"])).

test(incomplete_recipe) :-
    post(_{bom:[_{type:"assembly", itemId:"marg_m",
                  components:[_{itemId:"dough", quantity:1}]}]}, 422, Reply),
    assertion(codes(Reply, ["INCOMPLETE_RECIPE"])).

test(invalid_values_are_all_explained) :-
    post(_{forecasts:[_{type:"pizza", date:"2026-11-25", product:"marg", size:"m", quantity: -1}],
           stock:[_{itemId:"flour", quantity: -5}],
           deliveries:[_{date:"2026-11-21", itemId:"flour", quantity:1.5}],
           offers:[_{itemId:"flour", supplierId:"a", packageSize:0,
                     packagePrice:2, leadDays:1}]},
         Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT"),
    assertion(codes(Reply, ["INVALID_QUANTITY", "INVALID_STOCK",
                            "INVALID_DELIVERY", "INVALID_OFFER"])).

test(duplicates) :-
    F = _{type:"pizza", date:"2026-11-25", product:"marg", size:"m", quantity:1},
    O = _{itemId:"flour", supplierId:"a", packageSize:100, packagePrice:2, leadDays:1},
    post(_{forecasts:[F, F], offers:[O, O]}, 400, Reply),
    assertion(codes(Reply, ["DUPLICATE_FORECAST", "DUPLICATE_OFFER"])).

test(incompatible_unit_of_an_offer) :-
    post(_{itemUnits:[_{itemId:"flour", unit:"g"}],
           offers:[_{itemId:"flour", supplierId:"a", packageSize:1, packageUnit:"l",
                     packagePrice:2, leadDays:1}]}, 400, Reply),
    Reply.problems = [Problem],
    assertion(Problem.code == "INCOMPATIBLE_UNIT"),
    assertion(Problem.itemId == "flour").

test(simulated_inputs_make_a_simulation) :-
    post(_{source:"SIMULATED"}, 200, Reply),
    assertion(Reply.simulation == true),
    assertion(Reply.source == "SIMULATED"),
    assertion(Reply.snapshotId == "test-snapshot-001"),
    assertion(Reply.planStatus == "COMPLETE"),
    assertion(warning_codes(Reply, ["SIMULATED_INPUTS"])).

test(actual_inputs_are_not_a_simulation) :-
    post(_{source:"ACTUAL"}, 200, Reply),
    assertion(Reply.simulation == false),
    assertion(Reply.warnings == []).

test(plan_with_shortages_is_incomplete) :-
    post(_{source:"ACTUAL", offers:[]}, 200, Reply),
    assertion(Reply.planStatus == "INCOMPLETE"),
    assertion(warning_codes(Reply, ["UNMET_REQUIREMENTS"])).

test(plan_on_unknown_capacity_needs_confirmation) :-
    post(_{source:"ACTUAL",
           offers:[_{itemId:"flour", supplierId:"a", packageSize:100,
                     packagePrice:2, leadDays:1}]}, 200, Reply),
    assertion(Reply.planStatus == "NEEDS_CONFIRMATION"),
    assertion(warning_codes(Reply, ["CAPACITY_UNCONFIRMED"])).

:- end_tests(planning_diagnostics_http).
