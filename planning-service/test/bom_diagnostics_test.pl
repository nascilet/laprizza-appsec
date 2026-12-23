% AI01 - Diagnostico de BOM, pedidos e stock invalidos.
:- use_module(library(plunit)).
:- use_module('../src/rules/bom_diagnostics').

codes(Problems, Codes) :-
    findall(Code, (member(P, Problems), get_dict(code, P, Code)), Codes).

:- begin_tests(bom_diagnostics).

test(valid_inputs_have_no_problems) :-
    bom_problems(
        [request(pizza_m, 2)],
        [assembly(pizza_m, [component(dough, 1), component(cheese, 80)]),
         assembly(dough, [component(flour, 60)]),
         raw(flour), purchased(cheese)],
        [stock(dough, 1), stock(flour, 100)],
        Problems),
    assertion(Problems == []).

test(unknown_requested_item) :-
    bom_problems([request(calzone_l, 1)], [raw(flour)], [], Problems),
    codes(Problems, Codes),
    assertion(Codes == ['UNKNOWN_ITEM']),
    Problems = [P],
    assertion(P.itemId == "calzone_l").

test(incomplete_recipe) :-
    bom_problems([request(pizza_m, 1)],
                 [assembly(pizza_m, [component(dough, 1), component(basil, 2)]),
                  raw(dough)], [], Problems),
    codes(Problems, Codes),
    assertion(Codes == ['INCOMPLETE_RECIPE']),
    Problems = [P],
    assertion(P.itemId == "basil"),
    assertion(sub_string(P.message, _, _, _, "pizza_m")).

test(cyclic_recipe) :-
    bom_problems([request(a, 1)],
                 [assembly(a, [component(b, 1)]), assembly(b, [component(a, 1)])],
                 [], Problems),
    codes(Problems, Codes),
    assertion(Codes == ['CYCLIC_RECIPE']),
    Problems = [P],
    assertion(sub_string(P.message, _, _, _, "a, b")).

test(self_cycle) :-
    bom_problems([request(a, 1)], [assembly(a, [component(a, 1)])], [], Problems),
    codes(Problems, ['CYCLIC_RECIPE']).

test(invalid_quantities) :-
    bom_problems([request(p, -1), request(q, 1.5)],
                 [assembly(p, [component(r, 0)]), raw(q), raw(r)],
                 [stock(r, -3)], Problems),
    codes(Problems, Codes),
    assertion(Codes == ['INVALID_QUANTITY', 'INVALID_QUANTITY',
                        'INVALID_COMPONENT', 'INVALID_STOCK']).

test(empty_recipe_and_duplicates) :-
    bom_problems([request(p, 1)],
                 [assembly(p, []), raw(f), raw(f)],
                 [stock(f, 1), stock(f, 2)], Problems),
    codes(Problems, Codes),
    assertion(Codes == ['EMPTY_RECIPE', 'DUPLICATE_DEFINITION', 'DUPLICATE_STOCK']).

:- end_tests(bom_diagnostics).
