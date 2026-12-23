
:- use_module(library(plunit)).

:- use_module(
    '../src/rules/hierarchical_integrated_planning'
).

:- begin_tests(hierarchical_integrated_edge).


% 1. Um fornecedor nao pode vender mais embalagens
% do que as que tem disponiveis.

test(capacity_never_exceeded, [nondet]) :-
    plan_hierarchical_integrated(
        [
            direct("2026-11-25", flour, 80)
        ],
        [raw(flour)],
        [],
        [],
        [
            offer(flour, supplier_a, 10, 3, 2, 1)
        ],
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [Proposal],

    assertion(Proposal.packages == 3),
    assertion(Proposal.quantity == 30),

    assertion(Result.shortages == [
        need("2026-11-25", flour, 50)
    ]),

    assertion(Result.totalPurchaseCost =:= 6).


% 2. A capacidade restante deve ser partilhada
% entre necessidades de dias diferentes.

test(capacity_across_three_days, [nondet]) :-
    plan_hierarchical_integrated(
        [
            direct("2026-11-25", flour, 20),
            direct("2026-11-26", flour, 20),
            direct("2026-11-27", flour, 20)
        ],
        [raw(flour)],
        [],
        [],
        [
            offer(flour, supplier_a, 10, 5, 2, 1)
        ],
        "2026-11-20",
        Result
    ),

    findall(
        Packages,
        (
            member(
                Proposal,
                Result.purchaseProposals
            ),
            Packages = Proposal.packages
        ),
        PackageCounts
    ),

    sum_list(PackageCounts, TotalPackages),

    assertion(TotalPackages =:= 5),

    assertion(Result.shortages == [
        need("2026-11-27", flour, 10)
    ]),

    assertion(Result.totalPurchaseCost =:= 10).


% 3. Um fornecedor com prazo demasiado longo
% nao pode satisfazer uma necessidade anterior
% a sua data de entrega.

test(late_supplier_does_not_satisfy, [nondet]) :-
    plan_hierarchical_integrated(
        [
            direct("2026-11-22", cheese, 100)
        ],
        [raw(cheese)],
        [],
        [],
        [
            offer(cheese, slow_supplier, 100, 5, 2, 5)
        ],
        "2026-11-20",
        Result
    ),

    assertion(Result.purchaseProposals == []),

    assertion(Result.shortages == [
        need("2026-11-22", cheese, 100)
    ]).


% 4. Uma oferta pontual deve poder ser escolhida
% mesmo quando existe outra mais barata,
% mas que chegaria demasiado tarde.

test(choose_on_time_supplier, [nondet]) :-
    plan_hierarchical_integrated(
        [
            direct("2026-11-22", cheese, 100)
        ],
        [raw(cheese)],
        [],
        [],
        [
            offer(cheese, slow_supplier, 100, 5, 1, 5),
            offer(cheese, fast_supplier, 100, 5, 3, 1)
        ],
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [Proposal],

    assertion(
        Proposal.supplierId == fast_supplier
    ),

    assertion(Proposal.quantity == 100),
    assertion(Result.totalPurchaseCost =:= 3),
    assertion(Result.shortages == []).


% 5. O excedente de uma embalagem deve ser
% transportado para varios dias seguintes.

test(package_surplus_three_days, [nondet]) :-
    plan_hierarchical_integrated(
        [
            direct("2026-11-25", ham, 60),
            direct("2026-11-26", ham, 70),
            direct("2026-11-27", ham, 80)
        ],
        [raw(ham)],
        [],
        [],
        [
            offer(ham, supplier_a, 250, 2, 5, 1)
        ],
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [Proposal],

    assertion(Proposal.packages == 1),
    assertion(Proposal.quantity == 250),

    assertion(Result.shortages == []),

    assertion(
        Result.remainingStock == [stock(ham, 40)]
    ).


% 6. Quando o stock inicial e suficiente,
% nao devem ser propostas compras.

test(no_unnecessary_purchase, [nondet]) :-
    plan_hierarchical_integrated(
        [
            direct("2026-11-25", cola, 10)
        ],
        [raw(cola)],
        [stock(cola, 20)],
        [],
        [
            offer(cola, supplier_a, 10, 10, 2, 1)
        ],
        "2026-11-20",
        Result
    ),

    assertion(Result.initialRequirements == []),
    assertion(Result.purchaseProposals == []),
    assertion(Result.shortages == []),
    assertion(Result.totalPurchaseCost =:= 0),

    assertion(
        Result.remainingStock == [stock(cola, 10)]
    ).


:- end_tests(hierarchical_integrated_edge).
