
:- use_module(library(plunit)).
:- use_module('../src/rules/hierarchical_bom').

:- begin_tests(hierarchical_bom).


% BOM simples sem stock.
test(simple_bom, [nondet]) :-
    Bom = [
        raw(flour),
        raw(water),
        assembly(dough, [
            component(flour, 100),
            component(water, 50)
        ])
    ],

    plan_bom(dough, 2, Bom, [], Result),

    assertion(Result.shortages == [
        need(flour, 200),
        need(water, 100)
    ]).


% Usar bases existentes antes de decompor.
test(use_prepared_dough_first, [nondet]) :-
    Bom = [
        raw(flour),
        raw(water),
        raw(cheese),

        assembly(dough, [
            component(flour, 100),
            component(water, 50)
        ]),

        assembly(pizza, [
            component(dough, 1),
            component(cheese, 80)
        ])
    ],

    Stock = [
        stock(dough, 4)
    ],

    plan_bom(pizza, 10, Bom, Stock, Result),

    assertion(Result.shortages == [
        need(cheese, 800),
        need(flour, 600),
        need(water, 300)
    ]),

    assertion(Result.withdrawals == [
        need(dough, 4)
    ]).


% Stock de ingredientes reduz as compras.
test(raw_material_stock, [nondet]) :-
    Bom = [
        raw(flour),
        raw(water),

        assembly(dough, [
            component(flour, 100),
            component(water, 50)
        ])
    ],

    Stock = [
        stock(flour, 250),
        stock(water, 60)
    ],

    plan_bom(dough, 3, Bom, Stock, Result),

    assertion(Result.shortages == [
        need(flour, 50),
        need(water, 90)
    ]),

    assertion(Result.withdrawals == [
        need(flour, 250),
        need(water, 60)
    ]).


% Produto final em stock evita decomposicao.
test(finished_product_stock, [nondet]) :-
    Bom = [
        raw(flour),

        assembly(pizza, [
            component(flour, 100)
        ])
    ],

    Stock = [
        stock(pizza, 3)
    ],

    plan_bom(pizza, 3, Bom, Stock, Result),

    assertion(Result.shortages == []),

    assertion(Result.withdrawals == [
        need(pizza, 3)
    ]).


% Varios pedidos partilham o mesmo stock.
test(shared_stock_between_requests, [nondet]) :-
    Bom = [
        raw(flour),

        assembly(dough, [
            component(flour, 100)
        ])
    ],

    plan_bom_requests(
        [
            request(dough, 2),
            request(dough, 3)
        ],
        Bom,
        [stock(flour, 350)],
        Result
    ),

    assertion(Result.shortages == [
        need(flour, 150)
    ]),

    assertion(Result.withdrawals == [
        need(flour, 350)
    ]).


% Ingrediente repetido na mesma receita.
test(repeated_component, [nondet]) :-
    Bom = [
        raw(cheese),

        assembly(pizza, [
            component(cheese, 20),
            component(cheese, 30)
        ])
    ],

    plan_bom(pizza, 2, Bom, [], Result),

    assertion(Result.shortages == [
        need(cheese, 100)
    ]).


% Dois niveis de componentes agregados.
test(multiple_assembly_levels, [nondet]) :-
    Bom = [
        raw(flour),

        assembly(dough, [
            component(flour, 100)
        ]),

        assembly(base, [
            component(dough, 1)
        ]),

        assembly(pizza, [
            component(base, 1)
        ])
    ],

    plan_bom(
        pizza,
        5,
        Bom,
        [stock(base, 2), stock(dough, 1)],
        Result
    ),

    assertion(Result.shortages == [
        need(flour, 200)
    ]),

    assertion(Result.withdrawals == [
        need(base, 2),
        need(dough, 1)
    ]).


% Stock inicial nao e alterado.
test(no_side_effects, [nondet]) :-
    Bom = [
        raw(flour),

        assembly(dough, [
            component(flour, 100)
        ])
    ],

    Stock = [stock(flour, 150)],

    plan_bom(dough, 2, Bom, Stock, First),
    plan_bom(dough, 2, Bom, Stock, Second),

    assertion(First =@= Second),
    assertion(Stock == [stock(flour, 150)]).


% BOM circular deve ser rejeitada.
test(circular_bom, [fail]) :-
    Bom = [
        assembly(a, [component(b, 1)]),
        assembly(b, [component(a, 1)])
    ],

    plan_bom(a, 1, Bom, [], _).


% Componente sem definicao deve ser rejeitado.
test(undefined_component, [fail]) :-
    Bom = [
        assembly(pizza, [
            component(unknown_ingredient, 1)
        ])
    ],

    plan_bom(pizza, 1, Bom, [], _).


% Nao aceitar quantidades negativas.
test(negative_quantity, [fail]) :-
    plan_bom(
        flour,
        -1,
        [raw(flour)],
        [],
        _
    ).


% Nao aceitar definicoes duplicadas.
test(duplicate_definition, [fail]) :-
    plan_bom(
        flour,
        1,
        [raw(flour), raw(flour)],
        [],
        _
    ).


% Nao aceitar stock duplicado.
test(duplicate_stock, [fail]) :-
    plan_bom(
        flour,
        1,
        [raw(flour)],
        [stock(flour, 2), stock(flour, 3)],
        _
    ).


% Sem pedidos, nao existem faltas.
test(empty_requests, [nondet]) :-
    plan_bom_requests(
        [],
        [],
        [],
        Result
    ),

    assertion(Result.withdrawals == []),
    assertion(Result.shortages == []),
    assertion(Result.remainingStock == []).


:- end_tests(hierarchical_bom).
