
:- use_module(library(plunit)).

:- use_module('../src/rules/offer_identity').

:- begin_tests(offer_identity).


% 1. Duas ofertas comercialmente identicas,
% mas com IDs diferentes, podem ser utilizadas.

test(distinct_identical_offers, [nondet]) :-
    plan_with_offer_ids(
        [direct("2026-11-25", flour, 50)],
        [raw(flour)],
        [],
        [],
        [
            identified_offer(
                offer_a, flour, supplier_x,
                10, 3, 2, 1
            ),
            identified_offer(
                offer_b, flour, supplier_x,
                10, 3, 2, 1
            )
        ],
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [First, Second],

    assertion(First.offerId == offer_a),
    assertion(Second.offerId == offer_b),

    assertion(First.supplierId == supplier_x),
    assertion(Second.supplierId == supplier_x),

    assertion(First.packages == 3),
    assertion(Second.packages == 2),

    assertion(Result.totalPurchaseCost =:= 10),
    assertion(Result.shortages == []).


% 2. A capacidade de cada oferta e independente
% entre necessidades de dias diferentes.

test(independent_capacities, [nondet]) :-
    plan_with_offer_ids(
        [
            direct("2026-11-25", flour, 30),
            direct("2026-11-26", flour, 30)
        ],
        [raw(flour)],
        [],
        [],
        [
            identified_offer(
                offer_a, flour, supplier_x,
                10, 2, 2, 1
            ),
            identified_offer(
                offer_b, flour, supplier_x,
                10, 3, 2, 1
            )
        ],
        "2026-11-20",
        Result
    ),

    findall(
        Id-Packages,
        (
            member(Proposal, Result.purchaseProposals),
            Id = Proposal.offerId,
            Packages = Proposal.packages
        ),
        Purchases
    ),

    findall(
        N,
        member(offer_a-N, Purchases),
        PackagesA
    ),

    findall(
        N,
        member(offer_b-N, Purchases),
        PackagesB
    ),

    sum_list(PackagesA, TotalA),
    sum_list(PackagesB, TotalB),

    assertion(TotalA =< 2),
    assertion(TotalB =< 3),
    assertion(TotalA + TotalB =:= 5),

    assertion(Result.shortages == [
        need("2026-11-26", flour, 10)
    ]).


% 3. Ofertas antigas continuam a funcionar.

test(legacy_offer_compatibility, [nondet]) :-
    plan_with_offer_ids(
        [direct("2026-11-25", cola, 10)],
        [raw(cola)],
        [],
        [],
        [
            offer(cola, supplier_a, 10, 2, 3, 1)
        ],
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [Proposal],

    assertion(Proposal.supplierId == supplier_a),
    assertion(\+ get_dict(offerId, Proposal, _)),

    assertion(Result.totalPurchaseCost =:= 3),
    assertion(Result.shortages == []).


% 4. A mesma oferta nao pode ser reutilizada
% alem da sua capacidade.

test(identified_offer_capacity_limit, [nondet]) :-
    plan_with_offer_ids(
        [direct("2026-11-25", cheese, 100)],
        [raw(cheese)],
        [],
        [],
        [
            identified_offer(
                cheese_001, cheese, supplier_a,
                10, 4, 2, 1
            )
        ],
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [Proposal],

    assertion(Proposal.offerId == cheese_001),
    assertion(Proposal.packages == 4),

    assertion(Result.shortages == [
        need("2026-11-25", cheese, 60)
    ]).


% 5. IDs duplicados sao rejeitados.

test(duplicate_ids, [fail]) :-
    plan_with_offer_ids(
        [],
        [raw(flour)],
        [],
        [],
        [
            identified_offer(
                repeated, flour, supplier_a,
                10, 2, 2, 1
            ),
            identified_offer(
                repeated, flour, supplier_b,
                10, 2, 3, 1
            )
        ],
        "2026-11-20",
        _
    ).


:- end_tests(offer_identity).
