
:- use_module(library(plunit)).
:- use_module(
    '../src/rules/hierarchical_daily_planning'
).

:- begin_tests(hierarchical_daily_planning).


% Quatro bases prontas para dez pizzas:
% apenas seis bases precisam de ingredientes.
test(prepared_components_reduce_needs, [nondet]) :-
    Bom = [
        raw(flour),
        raw(water),
        raw(cheese),

        assembly(dough, [
            component(flour, 100),
            component(water, 50)
        ]),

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

    assertion(Result.requirements == [
        need("2026-11-25", cheese, 800),
        need("2026-11-25", flour, 600),
        need("2026-11-25", water, 300)
    ]),

    Result.days = [Day],

    assertion(Day.withdrawals == [
        need(dough, 4)
    ]).


% Stock transportado para o dia seguinte.
test(stock_carries_between_days, [nondet]) :-
    Bom = [raw(cola)],

    plan_hierarchical_days(
        [
            direct("2026-11-25", cola, 6),
            direct("2026-11-26", cola, 7)
        ],
        Bom,
        [stock(cola, 10)],
        [],
        "2026-11-20",
        Result
    ),

    assertion(Result.requirements == [
        need("2026-11-26", cola, 3)
    ]),

    Result.days = [Day25, Day26],

    assertion(Day25.withdrawals == [
        need(cola, 6)
    ]),

    assertion(Day26.withdrawals == [
        need(cola, 4)
    ]).


% Uma entrega no dia 24 fica disponivel no dia 25.
test(delivery_before_need, [nondet]) :-
    plan_hierarchical_days(
        [direct("2026-11-25", cola, 10)],
        [raw(cola)],
        [],
        [delivery("2026-11-24", cola, 8)],
        "2026-11-20",
        Result
    ),

    assertion(Result.requirements == [
        need("2026-11-25", cola, 2)
    ]),

    Result.days = [Day24, Day25],

    assertion(Day24.delivered == [
        delivery("2026-11-24", cola, 8)
    ]),

    assertion(Day25.withdrawals == [
        need(cola, 8)
    ]).


% Uma entrega no proprio dia e utilizada
% antes do consumo desse dia.
test(delivery_on_need_date, [nondet]) :-
    plan_hierarchical_days(
        [direct("2026-11-25", cola, 10)],
        [raw(cola)],
        [stock(cola, 2)],
        [delivery("2026-11-25", cola, 8)],
        "2026-11-20",
        Result
    ),

    assertion(Result.requirements == []),

    Result.days = [Day],

    assertion(Day.withdrawals == [
        need(cola, 10)
    ]).


% Varios produtos partilham ingredientes
% sem utilizar o mesmo stock duas vezes.
test(shared_ingredient_without_double_counting, [nondet]) :-
    Bom = [
        raw(cheese),

        assembly(margherita_medium, [
            component(cheese, 80)
        ]),

        assembly(quattro_medium, [
            component(cheese, 120)
        ])
    ],

    plan_hierarchical_days(
        [
            pizza("2026-11-25", margherita, medium, 2),
            pizza("2026-11-25", quattro, medium, 1)
        ],
        Bom,
        [stock(cheese, 200)],
        [],
        "2026-11-20",
        Result
    ),

    assertion(Result.requirements == [
        need("2026-11-25", cheese, 80)
    ]),

    Result.days = [Day],

    assertion(Day.withdrawals == [
        need(cheese, 200)
    ]).


% Uma base preparada recebida no dia anterior
% evita comprar os ingredientes dessa base.
test(delivered_assembly_reduces_raw_needs, [nondet]) :-
    Bom = [
        raw(flour),

        assembly(dough, [
            component(flour, 100)
        ]),

        assembly(margherita_medium, [
            component(dough, 1)
        ])
    ],

    plan_hierarchical_days(
        [
            pizza("2026-11-25", margherita, medium, 5)
        ],
        Bom,
        [],
        [
            delivery("2026-11-24", dough, 3)
        ],
        "2026-11-20",
        Result
    ),

    assertion(Result.requirements == [
        need("2026-11-25", flour, 200)
    ]).


% Vendas diretas e pizzas no mesmo dia.
test(pizzas_and_direct_products, [nondet]) :-
    Bom = [
        raw(cheese),
        raw(cola),

        assembly(margherita_medium, [
            component(cheese, 80)
        ])
    ],

    plan_hierarchical_days(
        [
            pizza("2026-11-25", margherita, medium, 2),
            direct("2026-11-25", cola, 5)
        ],
        Bom,
        [stock(cola, 2)],
        [],
        "2026-11-20",
        Result
    ),

    assertion(Result.requirements == [
        need("2026-11-25", cheese, 160),
        need("2026-11-25", cola, 3)
    ]).


% As chamadas repetidas produzem o mesmo resultado
% e nao alteram o stock inicial.
test(no_side_effects, [nondet]) :-
    Forecasts = [
        direct("2026-11-25", cola, 10)
    ],

    Bom = [raw(cola)],
    Stock = [stock(cola, 4)],

    plan_hierarchical_days(
        Forecasts,
        Bom,
        Stock,
        [],
        "2026-11-20",
        First
    ),

    plan_hierarchical_days(
        Forecasts,
        Bom,
        Stock,
        [],
        "2026-11-20",
        Second
    ),

    assertion(First =@= Second),
    assertion(Stock == [stock(cola, 4)]).


% Uma variante sem definicao na BOM e rejeitada.
test(undefined_pizza_variant, [fail]) :-
    plan_hierarchical_days(
        [
            pizza("2026-11-25", margherita, large, 1)
        ],
        [raw(cheese)],
        [],
        [],
        "2026-11-20",
        _
    ).


% Quantidades negativas nao sao aceites.
test(negative_forecast, [fail]) :-
    plan_hierarchical_days(
        [
            direct("2026-11-25", cola, -2)
        ],
        [raw(cola)],
        [],
        [],
        "2026-11-20",
        _
    ).


% Sem previsoes nem entregas, nao ha necessidades.
test(empty_planning, [nondet]) :-
    plan_hierarchical_days(
        [],
        [],
        [],
        [],
        "2026-11-20",
        Result
    ),

    assertion(Result.requirements == []),
    assertion(Result.days == []),
    assertion(Result.remainingStock == []).


:- end_tests(hierarchical_daily_planning).
