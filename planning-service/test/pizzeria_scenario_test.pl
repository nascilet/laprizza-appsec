
:- use_module(library(plunit)).
:- use_module(library(apply)).
:- use_module(library(lists)).
:- use_module('../demo/pizzeria').
:- use_module('../src/http/unit_normalization', [normalize_planning_body/2]).
:- use_module('../src/knowledge/knowledge_base', [build_knowledge_base/2]).

:- begin_tests(pizzeria_scenario).

knowledge_base(KB) :-
    pizzeria_scenario(Snapshot),
    normalize_planning_body(Snapshot, Normalized),
    build_knowledge_base(Normalized, KB).

buys_from(Result, Supplier) :-
    atom_string(SupplierAtom, Supplier),
    get_dict(purchaseProposals, Result, Proposals),
    member(Proposal, Proposals),
    get_dict(supplierId, Proposal, SupplierAtom),
    !.

pizza_recipe(KB, Pizza, Size) :-
    member(assembly(Item, _), KB.bom),
    atomic_list_concat(Parts, '_', Item),
    append(Name, [Size], Parts),
    memberchk(Size, [s, m, l]),
    atomic_list_concat(Name, '_', Pizza).

test(eight_pizzas_in_three_sizes) :-
    knowledge_base(KB),
    findall(P, pizza_recipe(KB, P, _), Ps0), sort(Ps0, Pizzas),
    length(Pizzas, NP),
    assertion(NP >= 8),
    forall(member(P, Pizzas),
           forall(member(S, [s, m, l]), assertion(pizza_recipe(KB, P, S)))).

test(doughs_are_sets_of_parts) :-
    knowledge_base(KB),
    forall(member(Dough, [traditional_dough, wholemeal_dough]),
           ( memberchk(assembly(Dough, Components), KB.bom),
             findall(I, member(component(I, _), Components), Items),
             assertion(memberchk(water, Items)),
             assertion(memberchk(fresh_yeast, Items)),
             assertion(memberchk(olive_oil, Items)),
             assertion(memberchk(sea_salt, Items)),
             assertion((memberchk(wheat_flour, Items) ; memberchk(wholemeal_flour, Items))) )),
    assertion(memberchk(purchased(gluten_free_dough), KB.bom)).

test(at_least_twenty_ingredients_with_three_suppliers) :-
    knowledge_base(KB),
    findall(I, member(identified_offer(_, I, _, _, _, _, _), KB.offers), Is0),
    sort(Is0, Purchased),
    length(Purchased, NI),
    assertion(NI >= 20),
    forall(member(I, Purchased),
           ( findall(S, member(identified_offer(_, I, S, _, _, _, _), KB.offers), Ss0),
             sort(Ss0, Ss), length(Ss, NS),
             assertion(NS >= 3) )).

test(every_ingredient_has_a_recipe_or_supplier) :-
    knowledge_base(KB),
    forall(( member(assembly(_, Components), KB.bom), member(component(I, _), Components) ),
           assertion(( memberchk(assembly(I, _), KB.bom)
                     ; memberchk(raw(I), KB.bom)
                     ; memberchk(purchased(I), KB.bom) ))).

test(plan_without_unmet_needs) :-
    pizzeria_scenario(Snapshot),
    pizzeria_plan(Snapshot, Result),
    assertion(Result.shortages == []),
    assertion(Result.purchaseProposals \== []),
    assertion(memberchk(Result.planStatus, ["COMPLETE", "NEEDS_CONFIRMATION"])).

test(rupture_of_any_supplier_is_completed_by_the_others) :-
    pizzeria_scenario(Snapshot),
    suppliers(Snapshot, Suppliers),
    length(Suppliers, NS),
    assertion(NS >= 10),
    forall(member(Supplier, Suppliers),
           ( without_supplier(Supplier, Snapshot, Ruptured),
             pizzeria_plan(Ruptured, Result),
             assertion(Result.shortages == []),
             assertion(\+ buys_from(Result, Supplier)) )).

test(rupture_moves_the_purchases_to_other_suppliers) :-
    pizzeria_scenario(Snapshot),
    pizzeria_plan(Snapshot, Before),
    assertion(buys_from(Before, "grossista-total")),
    without_supplier('grossista-total', Snapshot, Ruptured),
    pizzeria_plan(Ruptured, After),
    assertion(After.shortages == []),
    assertion(After.totalPurchaseCost > Before.totalPurchaseCost).

test(order_uses_dough_in_stock_first) :-
    encomenda(10, margherita_m, LWS, LOS),
    assertion(memberchk((12, traditional_dough), LWS)),
    assertion(memberchk((1080, wheat_flour), LWS)),
    assertion(memberchk((648, water), LWS)),
    assertion(LOS == []).

:- end_tests(pizzeria_scenario).