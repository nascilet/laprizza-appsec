
:- use_module(library(plunit)).

:- use_module(
    '../src/rules/shortage_diagnostics'
).

:- begin_tests(shortage_diagnostics).


% 1. Necessidade anterior a referencia.

test(past_due) :-
    diagnose_shortages(
        [need("2026-11-18", flour, 100)],
        [],
        "2026-11-20",
        [Diagnostic]
    ),

    assertion(Diagnostic.reason == "PAST_DUE"),
    assertion(Diagnostic.quantity == 100).


% 2. Nenhum fornecedor para o material.

test(no_supplier) :-
    diagnose_shortages(
        [need("2026-11-25", cheese, 80)],
        [],
        "2026-11-20",
        [Diagnostic]
    ),

    assertion(Diagnostic.reason == "NO_SUPPLIER").


% 3. Fornecedor entrega depois da necessidade.

test(late_delivery) :-
    diagnose_shortages(
        [need("2026-11-22", cheese, 100)],
        [
            offer(cheese, supplier_a, 100, 5, 2, 5)
        ],
        "2026-11-20",
        [Diagnostic]
    ),

    assertion(Diagnostic.reason == "LATE_DELIVERY").


% 4. Todas as ofertas sem capacidade.

test(zero_capacity) :-
    diagnose_shortages(
        [need("2026-11-25", flour, 50)],
        [
            offer(flour, supplier_a, 10, 0, 2, 1)
        ],
        "2026-11-20",
        [Diagnostic]
    ),

    assertion(
        Diagnostic.reason == "INSUFFICIENT_CAPACITY"
    ).


% 5. Existe oferta pontual, mas a falta
% permanece depois da simulacao.

test(partial_capacity) :-
    diagnose_shortages(
        [need("2026-11-25", flour, 50)],
        [
            offer(flour, supplier_a, 10, 3, 2, 1)
        ],
        "2026-11-20",
        [Diagnostic]
    ),

    assertion(
        Diagnostic.reason == "INSUFFICIENT_CAPACITY"
    ).


% 6. Entrega exatamente no dia necessario
% e considerada pontual.

test(delivery_on_need_date) :-
    diagnose_shortages(
        [need("2026-11-25", flour, 20)],
        [
            offer(flour, supplier_a, 10, 1, 2, 5)
        ],
        "2026-11-20",
        [Diagnostic]
    ),

    assertion(
        Diagnostic.reason == "INSUFFICIENT_CAPACITY"
    ).


% 7. Sem faltas, sem diagnosticos.

test(no_shortages) :-
    diagnose_shortages(
        [],
        [
            offer(flour, supplier_a, 10, 5, 2, 1)
        ],
        "2026-11-20",
        Diagnostics
    ),

    assertion(Diagnostics == []).


:- end_tests(shortage_diagnostics).
