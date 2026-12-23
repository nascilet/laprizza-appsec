:- use_module(library(plunit)).
:- use_module('../src/scheduling/durations').
:- use_module(schedule_fixtures).

% AI07 - Duracoes de montagem e cozedura (exemplos e tabela do enunciado).

:- begin_tests(schedule_durations).

durations(Dough, Codes, A, C) :-
    spec_rules(R),
    pizza(Dough, Codes, P),
    pizza_durations(P, R, A, C).

classic(['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE', 'TOPPING', 'TOPPING']).

test(spec_example_two_dough_units) :-
    classic(Codes),
    durations(2, Codes, A, C),
    assertion(A == 55),
    assertion(C == 80).

test(spec_example_extra_topping) :-
    classic(Codes),
    append(Codes, ['TOPPING'], Extra),
    durations(2, Extra, A, C),
    assertion(A == 58),
    assertion(C == 85).

test(spec_example_three_dough_units) :-
    classic(Codes),
    durations(3, Codes, A, C),
    assertion(A == 63),
    assertion(C == 90).

% Tabela de cozedura: 1 a 4 unidades de massa x 0 a 3 entradas de cobertura.
test(cooking_table, all(D-T-C == [1-0-60, 1-1-65, 1-2-70, 1-3-75,
                                   2-0-70, 2-1-75, 2-2-80, 2-3-85,
                                   3-0-80, 3-1-85, 3-2-90, 3-3-95,
                                   4-0-90, 4-1-95, 4-2-100, 4-3-105])) :-
    between(1, 4, D),
    between(0, 3, T),
    length(Toppings, T),
    maplist(=('TOPPING'), Toppings),
    append(['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE'], Toppings, Codes),
    durations(D, Codes, _, C).

test(cheese_adds_assembly_only) :-
    durations(1, ['BASE_DOUGH', 'BASE_SAUCE'], A0, C0),
    durations(1, ['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE'], A1, C1),
    assertion(A1 - A0 =:= 3),
    assertion(C1 == C0).

test(sauce_adds_assembly_only) :-
    durations(2, ['BASE_DOUGH', 'CHEESE'], A0, C0),
    durations(2, ['BASE_DOUGH', 'BASE_SAUCE', 'CHEESE'], A1, C1),
    assertion(A1 - A0 =:= 16),
    assertion(C1 == C0).

test(pizza_without_sauce_has_no_sauce_step) :-
    durations(2, ['BASE_DOUGH', 'CHEESE', 'TOPPING'], A, C),
    assertion(A =:= 30 + 6),
    assertion(C =:= 75).

% Um agregado (por exemplo uma mistura de coberturas) conta como uma entrada.
test(aggregate_topping_counts_once) :-
    spec_rules(R),
    pizza(1, ['BASE_DOUGH', 'BASE_SAUCE'], P0),
    Aggregate = _{productId: "PRD-ANTIPASTI-MIX", pizzaComponentTypeCode: "TOPPING", isAggregate: true},
    append(P0.components, [Aggregate], Components),
    pizza_durations(P0.put(components, Components), R, A, C),
    assertion(A =:= 25 + 13 + 3),
    assertion(C =:= 65).

test(missing_dough_rejected, throws(planning_error(missing_information, _, [_{code: 'DOUGH_UNITS_MISSING', message: _}]))) :-
    durations(2, ['BASE_SAUCE', 'CHEESE'], _, _).

test(two_doughs_rejected, throws(planning_error(missing_information, _, [_{code: 'DOUGH_UNITS_MISSING', message: _}]))) :-
    durations(2, ['BASE_DOUGH', 'BASE_DOUGH', 'CHEESE'], _, _).

test(non_positive_dough_units_rejected, throws(planning_error(missing_information, _, [_{code: 'DOUGH_UNITS_MISSING', message: _}]))) :-
    durations(0, ['BASE_DOUGH', 'CHEESE'], _, _).

test(component_type_without_role_rejected,
     throws(planning_error(missing_information, _, [_{code: 'COMPONENT_TYPE_ROLE_MISSING', message: _}]))) :-
    durations(1, ['BASE_DOUGH', 'GARNISH'], _, _).

test(missing_timing_parameter_rejected,
     throws(planning_error(missing_information, _, [_{code: 'INVALID_TIMING_RULES', message: _}]))) :-
    spec_rules(R0),
    del_dict(perToppingEntrySeconds, R0.cooking, _, Cooking),
    pizza(1, ['BASE_DOUGH'], P),
    pizza_durations(P, R0.put(cooking, Cooking), _, _).

:- end_tests(schedule_durations).
