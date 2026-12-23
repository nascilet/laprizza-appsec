
:- use_module(library(plunit)).

:- use_module(
    '../src/rules/hierarchical_bom'
).

:- use_module(
    '../src/rules/hierarchical_daily_planning'
).

:- use_module(
    '../src/rules/hierarchical_integrated_planning'
).

:- begin_tests(purchased_assemblies).


% 1. Um agregado comprado gera uma necessidade
% de compra do proprio produto.

test(purchased_without_stock, [nondet]) :-
    plan_bom(
        dough,
        10,
        [purchased(dough)],
        [],
        Result
    ),

    assertion(
        Result.shortages == [need(dough, 10)]
    ),

    assertion(Result.withdrawals == []).


% 2. O stock existente do agregado comprado
% deve ser utilizado antes de gerar a falta.

test(purchased_with_partial_stock, [nondet]) :-
    plan_bom(
        dough,
        10,
        [purchased(dough)],
        [stock(dough, 4)],
        Result
    ),

    assertion(
        Result.withdrawals == [need(dough, 4)]
    ),

    assertion(
        Result.shortages == [need(dough, 6)]
    ),

    assertion(
        member(stock(dough, 0), Result.remainingStock)
    ).


% 3. Um agregado produzido deve continuar
% a expandir os seus componentes.

test(produced_assembly_expands_components, [nondet]) :-
    Bom = [
        raw(flour),
        raw(water),

        assembly(dough, [
            component(flour, 100),
            component(water, 50)
        ])
    ],

    plan_bom(
        dough,
        3,
        Bom,
        [],
        Result
    ),

    assertion(
        Result.shortages == [
            need(flour, 300),
            need(water, 150)
        ]
    ).


% 4. Uma pizza pode utilizar um agregado comprado.
%
% A massa nao deve ser decomposta em farinha
% ou agua. A necessidade e diretamente dough.

test(pizza_with_purchased_dough, [nondet]) :-
    Bom = [
        purchased(dough),
        raw(cheese),

        assembly(margherita_medium, [
            component(dough, 1),
            component(cheese, 80)
        ])
    ],

    plan_bom(
        margherita_medium,
        10,
        Bom,
        [stock(dough, 4)],
        Result
    ),

    assertion(
        Result.shortages == [
            need(cheese, 800),
            need(dough, 6)
        ]
    ).


% 5. Dois pedidos partilham o mesmo stock
% do agregado comprado.

test(shared_purchased_stock, [nondet]) :-
    plan_bom_requests(
        [
            request(dough, 5),
            request(dough, 7)
        ],
        [purchased(dough)],
        [stock(dough, 8)],
        Result
    ),

    assertion(
        Result.withdrawals == [need(dough, 8)]
    ),

    assertion(
        Result.shortages == [need(dough, 4)]
    ).


% 6. Nao permitir definir o mesmo produto
% como comprado e produzido ao mesmo tempo.

test(duplicate_purchased_and_assembly, [fail]) :-
    plan_bom_requests(
        [],
        [
            purchased(dough),
            assembly(dough, [
                component(flour, 100)
            ]),
            raw(flour)
        ],
        [],
        _
    ).


% 7. O planeamento diario deve reconhecer
% agregados comprados sem alteracoes ao modulo.

test(daily_purchased_assembly, [nondet]) :-
    Bom = [
        purchased(dough),
        raw(cheese),

        assembly(margherita_medium, [
            component(dough, 1),
            component(cheese, 80)
        ])
    ],

    plan_hierarchical_days(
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
        "2026-11-20",
        Result
    ),

    assertion(
        Result.requirements == [
            need("2026-11-25", cheese, 800),
            need("2026-11-25", dough, 6)
        ]
    ).


% 8. Uma entrega existente do agregado
% comprado reduz as necessidades de compra.

test(existing_delivery_of_purchased_assembly) :-
    plan_hierarchical_days(
        [
            direct("2026-11-25", dough, 10)
        ],
        [purchased(dough)],
        [stock(dough, 2)],
        [
            delivery("2026-11-25", dough, 5)
        ],
        "2026-11-20",
        Result
    ),

    assertion(
        Result.requirements == [
            need("2026-11-25", dough, 3)
        ]
    ).


% 9. O planeamento integrado deve conseguir
% comprar o agregado diretamente.

test(integrated_purchase_of_assembly, [nondet]) :-
    Bom = [
        purchased(dough),
        raw(cheese),

        assembly(margherita_medium, [
            component(dough, 1),
            component(cheese, 80)
        ])
    ],

    Forecasts = [
        pizza(
            "2026-11-25",
            margherita,
            medium,
            10
        )
    ],

    Stock = [
        stock(dough, 4),
        stock(cheese, 800)
    ],

    Offers = [
        offer(
            dough,
            supplier_a,
            3,
            10,
            5,
            1
        )
    ],

    plan_hierarchical_integrated(
        Forecasts,
        Bom,
        Stock,
        [],
        Offers,
        "2026-11-20",
        Result
    ),

    Result.purchaseProposals = [Proposal],

    assertion(Proposal.itemId == dough),
    assertion(Proposal.packages == 2),
    assertion(Proposal.quantity == 6),

    assertion(Result.totalPurchaseCost =:= 10),
    assertion(Result.shortages == []).


% 10. Um agregado comprado pode aparecer
% dentro de outro agregado produzido.

test(multilevel_purchased_component, [nondet]) :-
    Bom = [
        purchased(sauce),
        raw(cheese),

        assembly(topping, [
            component(sauce, 2),
            component(cheese, 10)
        ]),

        assembly(pizza, [
            component(topping, 1)
        ])
    ],

    plan_bom(
        pizza,
        5,
        Bom,
        [],
        Result
    ),

    assertion(
        Result.shortages == [
            need(cheese, 50),
            need(sauce, 10)
        ]
    ).


:- end_tests(purchased_assemblies).
