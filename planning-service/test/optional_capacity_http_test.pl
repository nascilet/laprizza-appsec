:- use_module(library(plunit)).
:- use_module('planning_pull_mock_backend').
:- dynamic optional_capacity_port/1.
:- use_module('../src/http/server').


start_optional_capacity_server :-
    start_mock_server(Port),
    assertz(optional_capacity_port(Port)).

stop_optional_capacity_server :-
    retract(optional_capacity_port(Port)),
    stop_mock_server(Port).

post_optional_capacity(Body, Status, Reply) :-
    optional_capacity_port(Port),
    post_mock_planning(Port, Body, Status, Reply).

optional_capacity_body(Offers, Body) :-
    Body = _{
        referenceDate:"2026-11-20",
        forecasts:[_{type:"direct",date:"2026-11-25",
                    product:"flour",quantity:20}],
        bom:[_{type:"raw",itemId:"flour"}],
        stock:[], deliveries:[], offers:Offers
    }.

:- begin_tests(optional_capacity_http,
    [setup(start_optional_capacity_server),
     cleanup(stop_optional_capacity_server)]).

test(http_missing_capacity_accepted) :-
    optional_capacity_body(
        [_{itemId:"flour",supplierId:"supplier_a",
           packageSize:10,packagePrice:2,leadDays:1}], Body),
    post_optional_capacity(Body, Status, Reply),
    assertion(Status == 200),
    Reply.purchaseProposals = [Proposal],
    assertion(Proposal.packages == 2),
    assertion(Proposal.status == "capacity_unconfirmed"),
    assertion(Proposal.capacityConfirmed == false),
    assertion(Reply.shortages == []),
    assertion(Reply.capacityConfirmationRequired == true),
    assertion(Reply.unknownCapacityItems == ["flour"]),
    Reply.unconfirmedRequirements = [Requirement],
    assertion(Requirement.reason == "CAPACITY_UNKNOWN"),
    assertion(Reply.planStatus == "NEEDS_CONFIRMATION").

test(http_known_zero_remains_zero) :-
    optional_capacity_body(
        [_{itemId:"flour",supplierId:"supplier_a",
           packageSize:10,availablePackages:0,
           packagePrice:2,leadDays:1}], Body),
    post_optional_capacity(Body, Status, Reply),
    assertion(Status == 200),
    assertion(Reply.capacityConfirmationRequired == false),
    assertion(Reply.purchaseProposals == []),
    Reply.shortageDiagnostics = [Diagnostic],
    assertion(Diagnostic.reason == "INSUFFICIENT_CAPACITY").

test(http_invalid_capacity_rejected) :-
    optional_capacity_body(
        [_{itemId:"flour",supplierId:"supplier_a",
           packageSize:10,availablePackages:"unknown",
           packagePrice:2,leadDays:1}], Body),
    post_optional_capacity(Body, Status, Reply),
    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").

:- end_tests(optional_capacity_http).
