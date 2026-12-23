
:- use_module(library(plunit)).
:- use_module('../src/rules/multi_supplier_selection').

:- begin_tests(multi_supplier_selection).


% Exemplo do Moodle:
% 5010 g nao devem obrigar a comprar 10000 g.
test(moodle_example_5010, [nondet]) :-
    Offers = [
        offer(ham, supplier_a, 5000, 10, 75, 2),
        offer(ham, supplier_a, 2000, 20, 31, 2),
        offer(ham, supplier_a, 1000, 50, 16, 2),
        offer(ham, supplier_a, 500, 70, 8.5, 2),
        offer(ham, supplier_a, 250, 200, 5, 2)
    ],

    select_purchase_plan(
        [shortage("2026-11-25", ham, 5010)],
        Offers,
        "2026-11-20",
        Proposals,
        Unmet
    ),

    Proposals = [First, Second],

    assertion(First.packageSize == 5000),
    assertion(First.packages == 1),
    assertion(First.totalCost == 75),

    assertion(Second.packageSize == 250),
    assertion(Second.packages == 1),
    assertion(Second.totalCost == 5),

    assertion(Unmet == []).


% Dividir uma necessidade entre fornecedores.
test(multiple_suppliers, [nondet]) :-
    Offers = [
        offer(flour, supplier_a, 10, 4, 20, 1),
        offer(flour, supplier_b, 10, 5, 30, 1),
        offer(flour, supplier_c, 10, 3, 40, 1)
    ],

    select_purchase_plan(
        [shortage("2026-11-25", flour, 100)],
        Offers,
        "2026-11-20",
        Proposals,
        Unmet
    ),

    Proposals = [A, B, C],

    assertion(A.supplierId == supplier_a),
    assertion(A.quantity == 40),

    assertion(B.supplierId == supplier_b),
    assertion(B.quantity == 50),

    assertion(C.supplierId == supplier_c),
    assertion(C.quantity == 10),

    assertion(Unmet == []).


% Capacidade insuficiente.
test(insufficient_supplier_capacity, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", flour, 100)],
        [
            offer(flour, supplier_a, 10, 2, 20, 1),
            offer(flour, supplier_b, 10, 3, 30, 1)
        ],
        "2026-11-20",
        Proposals,
        Unmet
    ),

    Proposals = [A, B],

    assertion(A.quantity == 20),
    assertion(B.quantity == 30),

    assertion(Unmet == [
        shortage("2026-11-25", flour, 50)
    ]).


% Fornecedor com entrega tardia nao e utilizado.
test(late_supplier_is_excluded, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-21", flour, 20)],
        [
            offer(flour, supplier_a, 10, 5, 20, 5),
            offer(flour, supplier_b, 10, 5, 30, 1)
        ],
        "2026-11-20",
        Proposals,
        Unmet
    ),

    Proposals = [Proposal],

    assertion(Proposal.supplierId == supplier_b),
    assertion(Proposal.deliveryDate == "2026-11-21"),
    assertion(Unmet == []).


% O stock dos fornecedores nao pode ser reutilizado
% em necessidades de dias diferentes.
test(shared_capacity_across_days, [nondet]) :-
    select_purchase_plan(
        [
            shortage("2026-11-25", flour, 30),
            shortage("2026-11-26", flour, 30)
        ],
        [
            offer(flour, supplier_a, 10, 4, 20, 1)
        ],
        "2026-11-20",
        Proposals,
        Unmet
    ),

    Proposals = [First, Second],

    assertion(First.packages == 3),
    assertion(Second.packages == 1),

    assertion(Unmet == [
        shortage("2026-11-26", flour, 20)
    ]).


% Comprar uma embalagem inteira quando a
% quantidade necessaria e inferior ao seu tamanho.
test(whole_package_and_surplus, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", ham, 120)],
        [
            offer(ham, supplier_a, 250, 5, 5, 1)
        ],
        "2026-11-20",
        [Proposal],
        Unmet
    ),

    assertion(Proposal.packages == 1),
    assertion(Proposal.quantity == 250),
    assertion(Proposal.totalCost == 5),
    assertion(Unmet == []).


% Nao existem fornecedores.
test(no_suppliers, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", flour, 20)],
        [],
        "2026-11-20",
        Proposals,
        Unmet
    ),

    assertion(Proposals == []),
    assertion(Unmet == [
        shortage("2026-11-25", flour, 20)
    ]).


% Sem necessidades, nao ha compras.
test(empty_shortages, [nondet]) :-
    select_purchase_plan(
        [],
        [],
        "2026-11-20",
        Proposals,
        Unmet
    ),

    assertion(Proposals == []),
    assertion(Unmet == []).


% Rejeitar embalagens com tamanho invalido.
test(invalid_package_size, [fail]) :-
    select_purchase_plan(
        [],
        [
            offer(flour, supplier_a, 0, 5, 20, 1)
        ],
        "2026-11-20",
        _,
        _
    ).


% Rejeitar quantidades negativas em stock.
test(invalid_available_packages, [fail]) :-
    select_purchase_plan(
        [],
        [
            offer(flour, supplier_a, 10, -1, 20, 1)
        ],
        "2026-11-20",
        _,
        _
    ).


% Rejeitar precos negativos.
test(invalid_price, [fail]) :-
    select_purchase_plan(
        [],
        [
            offer(flour, supplier_a, 10, 5, -2, 1)
        ],
        "2026-11-20",
        _,
        _
    ).


% Rejeitar prazos negativos.
test(invalid_lead_days, [fail]) :-
    select_purchase_plan(
        [],
        [
            offer(flour, supplier_a, 10, 5, 20, -1)
        ],
        "2026-11-20",
        _,
        _
    ).


% A simulacao nao modifica as ofertas originais.
test(no_side_effects, [nondet]) :-
    Offers = [
        offer(flour, supplier_a, 10, 5, 20, 1)
    ],

    Shortages = [
        shortage("2026-11-25", flour, 30)
    ],

    select_purchase_plan(
        Shortages,
        Offers,
        "2026-11-20",
        First,
        Unmet1
    ),

    select_purchase_plan(
        Shortages,
        Offers,
        "2026-11-20",
        Second,
        Unmet2
    ),

    assertion(First =@= Second),
    assertion(Unmet1 =@= Unmet2),

    assertion(Offers == [
        offer(flour, supplier_a, 10, 5, 20, 1)
    ]).


% Custo minimo: a estrategia gulosa propunha 2 x 5000
% (150 EUR); 1 x 5000 + 2 x 2000 custa 137 EUR.
test(cheaper_combination_than_greedy, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", ham, 9000)],
        [
            offer(ham, supplier_a, 5000, 10, 75, 2),
            offer(ham, supplier_a, 2000, 20, 31, 2)
        ],
        "2026-11-20",
        Proposals,
        Unmet
    ),
    proposals_summary(Proposals, Summary, Cost),
    assertion(Summary == [5000-1, 2000-2]),
    assertion(Cost =:= 137),
    assertion(Unmet == []).


% Exemplo do Moodle: para 9750 g compensa comprar
% 2 x 5000 g (150 EUR) em vez de 5000+2x2000+1000+500+250
% (175.5 EUR).
test(moodle_example_9750, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", ham, 9750)],
        [
            offer(ham, supplier_a, 5000, 10, 75, 2),
            offer(ham, supplier_a, 2000, 20, 31, 2),
            offer(ham, supplier_a, 1000, 50, 16, 2),
            offer(ham, supplier_a, 500, 70, 8.5, 2),
            offer(ham, supplier_a, 250, 200, 5, 2)
        ],
        "2026-11-20",
        Proposals,
        Unmet
    ),
    proposals_summary(Proposals, Summary, Cost),
    assertion(Summary == [5000-2]),
    assertion(Cost =:= 150),
    assertion(Unmet == []).


% A combinacao mais barata pode juntar fornecedores
% diferentes, mesmo que nenhum seja o mais barato por
% unidade para toda a quantidade.
test(cheapest_mix_of_suppliers, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", cheese, 1200)],
        [
            offer(cheese, bulk, 1000, 5, 9, 1),
            offer(cheese, small, 200, 10, 2.5, 1)
        ],
        "2026-11-20",
        Proposals,
        Unmet
    ),
    % 1000 + 200 = 11.5 EUR < 2 x 1000 = 18 EUR.
    Proposals = [A, B],
    assertion(A.supplierId == bulk),
    assertion(A.packages == 1),
    assertion(B.supplierId == small),
    assertion(B.packages == 1),
    assertion(Unmet == []).


% Em empate de custo, preferir o menor excedente.
test(tie_prefers_less_surplus, [nondet]) :-
    select_purchase_plan(
        [shortage("2026-11-25", flour, 100)],
        [
            offer(flour, supplier_a, 150, 5, 3, 1),
            offer(flour, supplier_b, 100, 5, 3, 1)
        ],
        "2026-11-20",
        [Proposal],
        Unmet
    ),
    assertion(Proposal.supplierId == supplier_b),
    assertion(Proposal.quantity == 100),
    assertion(Unmet == []).


% Quantidades grandes terminam rapidamente.
test(large_quantity_is_fast, [nondet]) :-
    statistics(cputime, T0),
    select_purchase_plan(
        [shortage("2026-11-25", flour, 123457)],
        [
            offer(flour, a, 25000, 10, 20, 1),
            offer(flour, b, 10000, 20, 9, 1),
            offer(flour, c, 5000, 40, 4.6, 1),
            offer(flour, d, 1000, 200, 1, 1),
            offer(flour, e, 500, 400, 0.55, 1)
        ],
        "2026-11-20",
        Proposals,
        Unmet
    ),
    statistics(cputime, T1),
    assertion(T1 - T0 < 2),
    sum_field(quantity, Proposals, Total),
    assertion(Total >= 123457),
    assertion(Unmet == []).


proposals_summary(Proposals, Summary, Cost) :-
    maplist(size_packages, Proposals, Summary),
    sum_field(totalCost, Proposals, Cost).

size_packages(Proposal, Size-Packages) :-
    get_dict(packageSize, Proposal, Size),
    get_dict(packages, Proposal, Packages).

sum_field(Field, Proposals, Sum) :-
    foldl(add_field(Field), Proposals, 0, Sum).

add_field(Field, Proposal, S0, S) :-
    get_dict(Field, Proposal, Value),
    S is S0 + Value.


:- end_tests(multi_supplier_selection).
