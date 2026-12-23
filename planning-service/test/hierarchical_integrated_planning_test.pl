
:- use_module(library(plunit)).
:- use_module(
    '../src/rules/hierarchical_integrated_planning'
).

:- begin_tests(hierarchical_integrated_planning).


% Comprar apenas ingredientes para as bases
% que nao existem em stock.
test(prepared_dough_and_supplier, [nondet]) :-
    Bom = [
        raw(flour),
        raw(cheese),

        assembly(dough, [
            component(flour, 100)
        ]),

        assembly(margherita_medium, [
            component(dough, 1),
            component(cheese, 80)
        ])
    ],

    plan_hierarchical_integrated(
        [
            pizza(
                "2026-11-25",
                margherita,
                medium,
                10
            )
        ],
        Bom,
        [stock(dough, 4)],
        [],
        [
            offer(flour, supplier_a, 100, 10, 2, 1),
            offer(cheese, supplier_b, 100, 10, 3, 1)
        ],
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [First, Second],

    assertion(First.itemId == cheese),
    assertion(First.quantity == 800),

    assertion(Second.itemId == flour),
    assertion(Second.quantity == 600),

    assertion(Result.shortages == []).


% Uma embalagem maior do que a falta
% deixa excedente para o dia seguinte.
test(package_surplus_between_days, [nondet]) :-
    plan_hierarchical_integrated(
        [
            direct("2026-11-25", ham, 120),
            direct("2026-11-26", ham, 100)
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
        Result.remainingStock == [stock(ham, 30)]
    ).


% A capacidade e partilhada entre varios dias.
test(shared_supplier_capacity, [nondet]) :-
    plan_hierarchical_integrated(
        [
            direct("2026-11-25", flour, 30),
            direct("2026-11-26", flour, 30)
        ],
        [raw(flour)],
        [],
        [],
        [
            offer(flour, supplier_a, 10, 4, 20, 1)
        ],
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [First, Second],

    assertion(First.packages == 3),
    assertion(Second.packages == 1),

    assertion(Result.shortages == [
        need("2026-11-26", flour, 20)
    ]).


% Uma entrega existente reduz a quantidade
% que precisa de ser comprada.
test(existing_delivery_reduces_purchase, [nondet]) :-
    plan_hierarchical_integrated(
        [
            direct("2026-11-25", flour, 30)
        ],
        [raw(flour)],
        [stock(flour, 5)],
        [
            delivery("2026-11-25", flour, 15)
        ],
        [
            offer(flour, supplier_a, 10, 5, 20, 1)
        ],
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [Proposal],

    assertion(Proposal.packages == 1),
    assertion(Proposal.quantity == 10),
    assertion(Result.shortages == []).


% Varios fornecedores satisfazem uma necessidade.
test(multiple_suppliers, [nondet]) :-
    plan_hierarchical_integrated(
        [
            direct("2026-11-25", flour, 100)
        ],
        [raw(flour)],
        [],
        [],
        [
            offer(flour, supplier_a, 10, 4, 20, 1),
            offer(flour, supplier_b, 10, 5, 30, 1),
            offer(flour, supplier_c, 10, 3, 40, 1)
        ],
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [A, B, C],

    assertion(A.quantity == 40),
    assertion(B.quantity == 50),
    assertion(C.quantity == 10),

    assertion(Result.shortages == []).


% Uma entrega de um componente agregado
% reduz as necessidades de materias-primas.
test(existing_assembly_delivery, [nondet]) :-
    Bom = [
        raw(flour),

        assembly(dough, [
            component(flour, 100)
        ]),

        assembly(margherita_medium, [
            component(dough, 1)
        ])
    ],

    plan_hierarchical_integrated(
        [
            pizza(
                "2026-11-25",
                margherita,
                medium,
                5
            )
        ],
        Bom,
        [],
        [
            delivery("2026-11-24", dough, 3)
        ],
        [
            offer(flour, supplier_a, 100, 5, 2, 1)
        ],
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [Proposal],

    assertion(Proposal.itemId == flour),
    assertion(Proposal.quantity == 200),
    assertion(Result.shortages == []).


% Sem fornecedores, as faltas permanecem.
test(no_supplier, [nondet]) :-
    plan_hierarchical_integrated(
        [
            direct("2026-11-25", cola, 10)
        ],
        [raw(cola)],
        [],
        [],
        [],
        "2026-11-20",
        Result
    ),

    assertion(Result.purchaseProposals == []),

    assertion(Result.shortages == [
        need("2026-11-25", cola, 10)
    ]).


% A simulacao nao altera as entradas.
test(no_side_effects, [nondet]) :-
    Forecasts = [
        direct("2026-11-25", flour, 30)
    ],

    Bom = [raw(flour)],

    Stock = [stock(flour, 5)],

    Offers = [
        offer(flour, supplier_a, 10, 4, 20, 1)
    ],

    plan_hierarchical_integrated(
        Forecasts,
        Bom,
        Stock,
        [],
        Offers,
        "2026-11-20",
        First
    ),

    plan_hierarchical_integrated(
        Forecasts,
        Bom,
        Stock,
        [],
        Offers,
        "2026-11-20",
        Second
    ),

    assertion(First =@= Second),

    assertion(Stock == [stock(flour, 5)]),

    assertion(Offers == [
        offer(flour, supplier_a, 10, 4, 20, 1)
    ]).


:- end_tests(hierarchical_integrated_planning).
