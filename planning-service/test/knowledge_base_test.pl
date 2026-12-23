
:- use_module(library(plunit)).
:- use_module('../src/knowledge/knowledge_base').

:- begin_tests(knowledge_base).

snapshot(_{
    forecasts: [
        _{type:"pizza", date:"2026-11-25", product:"marg", size:"m", quantity:2},
        _{type:"direct", date:"2026-11-25", product:"cola", quantity:3}
    ],
    bom: [
        _{type:"assembly", itemId:"marg_m",
          components:[_{itemId:"dough", quantity:1},
                      _{itemId:"cheese", quantity:80}]},
        _{type:"assembly", itemId:"dough",
          components:[_{itemId:"flour", quantity:250}]},
        _{type:"purchased", itemId:"cheese"},
        _{type:"raw", itemId:"flour"},
        _{type:"raw", itemId:"cola"}
    ],
    stock: [_{itemId:"flour", quantity:1000}, _{itemId:"cola", quantity:0}],
    deliveries: [_{date:"2026-11-24", itemId:"flour", quantity:500}],
    offers: [
        _{itemId:"flour", supplierId:"sup-1", packageSize:1000,
          packagePrice:2.5, leadDays:2},
        _{offerId:"sup-2:cheese", itemId:"cheese", supplierId:"sup-2",
          packageSize:500, packagePrice:4.75, leadDays:0,
          availablePackages:4}
    ]
}).

build_from(Changes, KB) :-
    snapshot(Snapshot0),
    Snapshot = Snapshot0.put(Changes),
    build_knowledge_base(Snapshot, KB).

test(forecasts_keep_identifiers_and_quantities) :-
    build_from(_{}, KB),
    assertion(KB.forecasts == [pizza("2026-11-25", marg, m, 2),
                               direct("2026-11-25", cola, 3)]).

test(pizza_of_a_size_is_its_bom_item) :-
    forecast_date_and_item(pizza("2026-11-25", marg, m, 2), Date, Item),
    assertion(Date == "2026-11-25"),
    assertion(Item == marg_m).

test(bom_keeps_composition_and_classification) :-
    build_from(_{}, KB),
    assertion(KB.bom == [assembly(marg_m, [component(dough, 1), component(cheese, 80)]),
                         assembly(dough, [component(flour, 250)]),
                         purchased(cheese),
                         raw(flour),
                         raw(cola)]).

test(stock_and_deliveries_are_facts) :-
    build_from(_{}, KB),
    assertion(KB.stock == [stock(flour, 1000), stock(cola, 0)]),
    assertion(KB.deliveries == [delivery("2026-11-24", flour, 500)]).

test(offers_keep_price_quantity_and_lead_time) :-
    build_from(_{}, KB),
    assertion(KB.offers == [offer(flour, 'sup-1', 1000, unknown, 2.5, 2),
                            identified_offer('sup-2:cheese', cheese, 'sup-2',
                                             500, 4, 4.75, 0)]).

test(missing_price_is_refused, [throws(invalid_planning_input)]) :-
    build_from(_{offers:[_{itemId:"flour", supplierId:"sup-1",
                           packageSize:1000, leadDays:2}]}, _).

test(missing_lead_time_is_refused, [throws(invalid_planning_input)]) :-
    build_from(_{offers:[_{itemId:"flour", supplierId:"sup-1",
                           packageSize:1000, packagePrice:2.5}]}, _).

test(missing_quoted_quantity_is_refused, [throws(invalid_planning_input)]) :-
    build_from(_{offers:[_{itemId:"flour", supplierId:"sup-1",
                           packagePrice:2.5, leadDays:2}]}, _).

test(pizza_without_size_is_refused, [throws(invalid_planning_input)]) :-
    build_from(_{forecasts:[_{type:"pizza", date:"2026-11-25",
                              product:"marg", quantity:2}]}, _).

test(empty_identifier_is_refused, [throws(invalid_planning_input)]) :-
    build_from(_{stock:[_{itemId:"", quantity:10}]}, _).

test(unknown_bom_type_is_refused, [throws(invalid_planning_input)]) :-
    build_from(_{bom:[_{type:"other", itemId:"flour"}]}, _).

test(raw_material_with_components_is_refused, [throws(invalid_planning_input)]) :-
    build_from(_{bom:[_{type:"raw", itemId:"flour",
                        components:[_{itemId:"water", quantity:1}]}]}, _).

test(impossible_date_is_refused, [throws(invalid_planning_input)]) :-
    build_from(_{deliveries:[_{date:"2026-02-30", itemId:"flour", quantity:5}]}, _).

test(dataset_that_is_not_a_list_is_refused, [throws(invalid_planning_input)]) :-
    build_from(_{stock:_{itemId:"flour", quantity:10}}, _).

test(building_does_not_assert_facts) :-
    build_from(_{}, _),
    build_from(_{stock:[_{itemId:"flour", quantity:1}]}, KB),
    assertion(KB.stock == [stock(flour, 1)]),
    assertion(\+ current_predicate(knowledge_base:stock/2)),
    assertion(\+ current_predicate(knowledge_base:offer/6)).

:- end_tests(knowledge_base).