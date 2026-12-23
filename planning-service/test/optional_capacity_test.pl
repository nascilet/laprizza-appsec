:- use_module(library(plunit)).
:- use_module('../src/rules/multi_supplier_selection').
:- use_module('../src/rules/hierarchical_integrated_planning').

% Limite de fornecimento opcional: so se aplica quando e indicado.
% Sem limite, a oferta concorre em custo, mas a proposta fica por confirmar
% (nem zero, nem disponibilidade ilimitada confirmada).

:- begin_tests(optional_capacity).

test(unknown_offer_is_proposed_as_unconfirmed, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", flour, 25)],
        [offer(flour, supplier_a, 10, unknown, 2, 1)],
        "2026-11-20", Proposals, Unmet
    ),
    assertion(Unmet == []),
    Proposals = [Proposal],
    assertion(Proposal.packages == 3),
    assertion(Proposal.capacityConfirmed == false),
    assertion(Proposal.status == capacity_unconfirmed).

test(known_offer_is_confirmed, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", flour, 20)],
        [offer(flour, supplier_a, 10, 2, 2, 1)],
        "2026-11-20", [Proposal], []
    ),
    assertion(Proposal.capacityConfirmed == true),
    assertion(Proposal.status == on_time).

test(known_zero_not_available, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", flour, 20)],
        [offer(flour, supplier_a, 10, 0, 2, 1)],
        "2026-11-20", Proposals, Unmet
    ),
    assertion(Proposals == []),
    assertion(Unmet == [shortage("2026-11-25", flour, 20)]).

% Sem limite nao significa zero: a oferta mais barata e escolhida.
test(cheaper_unknown_offer_competes_on_cost, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", flour, 20)],
        [offer(flour, known_supplier, 10, 5, 3, 1),
         offer(flour, unknown_supplier, 10, unknown, 1, 1)],
        "2026-11-20", Proposals, Unmet
    ),
    assertion(Unmet == []),
    Proposals = [Proposal],
    assertion(Proposal.supplierId == unknown_supplier),
    assertion(Proposal.packages == 2).

% Com o mesmo custo, prefere-se capacidade confirmada.
test(confirmed_capacity_breaks_the_tie, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", flour, 20)],
        [offer(flour, unknown_supplier, 10, unknown, 2, 1),
         offer(flour, known_supplier, 20, 5, 4, 3)],
        "2026-11-20", [Proposal], []
    ),
    assertion(Proposal.supplierId == known_supplier).

% A capacidade conhecida que nao chega e completada pela desconhecida.
test(unknown_offer_completes_a_limited_one, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", flour, 30)],
        [offer(flour, known_supplier, 10, 2, 1, 1),
         offer(flour, unknown_supplier, 10, unknown, 3, 1)],
        "2026-11-20", Proposals, Unmet
    ),
    assertion(Unmet == []),
    Proposals = [Known, Unknown],
    assertion(Known.supplierId == known_supplier),
    assertion(Known.packages == 2),
    assertion(Unknown.packages == 1),
    assertion(Unknown.capacityConfirmed == false).

test(plan_reports_what_must_be_confirmed, [nondet]) :-
    plan_hierarchical_integrated(
        [direct("2026-11-25", flour, 20), direct("2026-11-26", flour, 20)],
        [raw(flour)], [], [],
        [offer(flour, supplier_a, 10, unknown, 2, 1)],
        "2026-11-20", Result
    ),
    length(Result.purchaseProposals, 2),
    assertion(Result.shortages == []),
    assertion(Result.unknownCapacityItems == [flour]),
    assertion(Result.capacityConfirmationRequired == true),
    Result.unconfirmedRequirements = [First, _],
    assertion(First.reason == "CAPACITY_UNKNOWN"),
    assertion(First.date == "2026-11-25"),
    assertion(First.quantity == 20).

% Uma oferta sem limite que nao e usada nao pede confirmacao.
test(unused_unknown_offer_needs_no_confirmation, [nondet]) :-
    plan_hierarchical_integrated(
        [direct("2026-11-25", flour, 20)],
        [raw(flour)], [stock(flour, 100)], [],
        [offer(flour, supplier_a, 10, unknown, 2, 1)],
        "2026-11-20", Result
    ),
    assertion(Result.capacityConfirmationRequired == false),
    assertion(Result.unknownCapacityItems == []).

test(unknown_late_offer_not_on_time, [nondet]) :-
    plan_hierarchical_integrated(
        [direct("2026-11-21", flour, 20)],
        [raw(flour)], [], [],
        [offer(flour, supplier_a, 10, unknown, 2, 5)],
        "2026-11-20", Result
    ),
    Result.shortageDiagnostics = [Diagnostic],
    assertion(Diagnostic.reason == "LATE_DELIVERY"),
    assertion(Diagnostic.earliestDelivery == "2026-11-25").

test(unknown_on_time_offer_replaces_a_late_known_one, [nondet]) :-
    plan_hierarchical_integrated(
        [direct("2026-11-21", flour, 20)],
        [raw(flour)], [], [],
        [offer(flour, known_late, 10, 10, 2, 5),
         offer(flour, unknown_on_time, 10, unknown, 3, 1)],
        "2026-11-20", Result
    ),
    assertion(Result.shortages == []),
    Result.purchaseProposals = [Proposal],
    assertion(Proposal.supplierId == unknown_on_time),
    assertion(Proposal.capacityConfirmed == false).

:- end_tests(optional_capacity).
