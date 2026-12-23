:- module(durations, [pizza_durations/4, assembly_seconds/3, cooking_seconds/3]).

% AI07 - Duracao da montagem e da cozedura de uma pizza.
%
% As duracoes sao calculadas aqui, a partir das regras de tempo guardadas
% e versionadas pelo backend (BCK13) e do snapshot da pizza na encomenda
% (BCK12). Nenhum outro componente as recalcula.
%
%   Montagem = massa (base + por unidade de massa)
%            + molho (base + por unidade de massa), so se houver molho
%            + por entrada de queijo ou cobertura
%   Cozedura = primeira unidade de massa + por unidade adicional
%            + por entrada de cobertura
%
% Cada entrada do BOM conta uma vez (um agregado conta como uma entrada).
% O papel de cada tipo de componente (DOUGH, SAUCE, CHEESE, TOPPING) vem
% de componentTypeRoles das regras de tempo.
%
% As validacoes de quantidades e cardinalidades do catalogo ja foram
% feitas na submissao da encomenda; aqui so se verifica o que as duracoes
% precisam. Dados invalidos lancam planning_error/3 (422).

:- use_module(library(lists)).
:- use_module(library(apply)).

% pizza_durations(+Pizza, +Rules, -AssemblySeconds, -CookingSeconds)
pizza_durations(Pizza, Rules, Assembly, Cooking) :-
    pizza_counts(Pizza, Rules, Counts),
    assembly_from_counts(Counts, Rules, Assembly),
    cooking_from_counts(Counts, Rules, Cooking).

assembly_seconds(Pizza, Rules, Seconds) :-
    pizza_counts(Pizza, Rules, Counts),
    assembly_from_counts(Counts, Rules, Seconds).

cooking_seconds(Pizza, Rules, Seconds) :-
    pizza_counts(Pizza, Rules, Counts),
    cooking_from_counts(Counts, Rules, Seconds).


assembly_from_counts(counts(Dough, HasSauce, Toppings, Cheeses), Rules, Seconds) :-
    parameter(Rules, assembly, doughBaseSeconds, DoughBase),
    parameter(Rules, assembly, doughPerUnitSeconds, DoughPerUnit),
    parameter(Rules, assembly, perToppingOrCheeseEntrySeconds, PerEntry),
    (   HasSauce == true
    ->  parameter(Rules, assembly, sauceBaseSeconds, SauceBase),
        parameter(Rules, assembly, saucePerDoughUnitSeconds, SaucePerUnit),
        Sauce is SauceBase + SaucePerUnit * Dough
    ;   Sauce = 0
    ),
    Seconds is DoughBase + DoughPerUnit * Dough + Sauce + PerEntry * (Toppings + Cheeses).

cooking_from_counts(counts(Dough, _, Toppings, _), Rules, Seconds) :-
    parameter(Rules, cooking, firstDoughUnitSeconds, First),
    parameter(Rules, cooking, perAdditionalDoughUnitSeconds, PerAdditional),
    parameter(Rules, cooking, perToppingEntrySeconds, PerTopping),
    Seconds is First + PerAdditional * (Dough - 1) + PerTopping * Toppings.


% pizza_counts(+Pizza, +Rules, -counts(DoughUnits, HasSauce, Toppings, Cheeses))
pizza_counts(Pizza, Rules, counts(Dough, HasSauce, Toppings, Cheeses)) :-
    dough_units(Pizza, Dough),
    (   get_dict(components, Pizza, Components), is_list(Components), Components \== []
    ->  true
    ;   invalid('PIZZA_COMPONENTS_MISSING', "A pizza não tem componentes.")
    ),
    maplist(component_role(Rules), Components, Roles),
    include(==("DOUGH"), Roles, Doughs),
    length(Doughs, DoughEntries),
    (   DoughEntries =:= 1
    ->  true
    ;   invalid('DOUGH_UNITS_MISSING', "Cada pizza tem de ter exatamente uma entrada de massa.")
    ),
    ( memberchk("SAUCE", Roles) -> HasSauce = true ; HasSauce = false ),
    count_role("TOPPING", Roles, Toppings),
    count_role("CHEESE", Roles, Cheeses).

dough_units(Pizza, Dough) :-
    (   get_dict(doughUnits, Pizza, Dough), integer(Dough), Dough >= 1
    ->  true
    ;   invalid('DOUGH_UNITS_MISSING', "As unidades de massa têm de ser um inteiro positivo.")
    ).

component_role(Rules, Component, Role) :-
    get_dict(pizzaComponentTypeCode, Component, Code),
    atom_string(Key, Code),
    get_dict(componentTypeRoles, Rules, Roles),
    (   get_dict(Key, Roles, Role0)
    ->  string_upper_value(Role0, Role)
    ;   format(string(Message), "O tipo de componente ~w não tem papel nas regras de tempo.", [Code]),
        invalid('COMPONENT_TYPE_ROLE_MISSING', Message)
    ).

string_upper_value(Value, Role) :-
    atom_string(Value, String),
    string_upper(String, Role).

count_role(Role, Roles, Count) :-
    include(==(Role), Roles, Matching),
    length(Matching, Count).

parameter(Rules, Group, Name, Value) :-
    (   get_dict(Group, Rules, Parameters),
        get_dict(Name, Parameters, Value),
        integer(Value),
        Value >= 0
    ->  true
    ;   format(string(Message), "Parâmetro de tempo em falta ou inválido: ~w.~w.", [Group, Name]),
        invalid('INVALID_TIMING_RULES', Message)
    ).

invalid(Code, Message) :-
    throw(planning_error(missing_information, Message, [_{code: Code, message: Message}])).
