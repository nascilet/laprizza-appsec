
:- use_module(library(plunit)).

:- use_module(
    '../src/http/unit_normalization'
).

:- begin_tests(unit_normalization).


% 1. Converter quilogramas para gramas.

test(kilograms_to_grams) :-
    normalize_planning_body(
        _{
            itemUnits:[
                _{itemId:"flour", unit:"g"}
            ],
            stock:[
                _{
                    itemId:"flour",
                    quantity:2,
                    unit:"kg"
                }
            ]
        },
        Result
    ),

    Result.stock = [Stock],

    assertion(Stock.quantity =:= 2000).


% 2. Converter litros para mililitros.

test(liters_to_milliliters) :-
    normalize_planning_body(
        _{
            itemUnits:[
                _{itemId:"milk", unit:"ml"}
            ],
            deliveries:[
                _{
                    date:"2026-11-25",
                    itemId:"milk",
                    quantity:3,
                    unit:"l"
                }
            ]
        },
        Result
    ),

    Result.deliveries = [Delivery],

    assertion(Delivery.quantity =:= 3000).


% 3. Converter tamanho das embalagens,
% mantendo o preco inalterado.

test(supplier_package_conversion) :-
    normalize_planning_body(
        _{
            itemUnits:[
                _{itemId:"flour", unit:"g"}
            ],
            offers:[
                _{
                    itemId:"flour",
                    supplierId:"supplier_a",
                    packageSize:2,
                    packageUnit:"kg",
                    availablePackages:5,
                    packagePrice:7,
                    leadDays:1
                }
            ]
        },
        Result
    ),

    Result.offers = [Offer],

    assertion(Offer.packageSize =:= 2000),
    assertion(Offer.packagePrice =:= 7).


% 4. Rejeitar mistura de massa com volume.

test(incompatible_units, [throws(invalid_planning_data(_))]) :-
    normalize_planning_body(
        _{
            itemUnits:[
                _{itemId:"flour", unit:"g"}
            ],
            stock:[
                _{
                    itemId:"flour",
                    quantity:2,
                    unit:"l"
                }
            ]
        },
        _
    ).


% 5. Rejeitar unidades desconhecidas.

test(unknown_unit, [throws(invalid_planning_data(_))]) :-
    normalize_planning_body(
        _{
            itemUnits:[
                _{itemId:"flour", unit:"g"}
            ],
            stock:[
                _{
                    itemId:"flour",
                    quantity:2,
                    unit:"boxes"
                }
            ]
        },
        _
    ).


% 6. Rejeitar definicoes duplicadas.

test(duplicate_unit_definition,
     [throws(invalid_planning_input)]) :-
    normalize_planning_body(
        _{
            itemUnits:[
                _{itemId:"flour", unit:"g"},
                _{itemId:"flour", unit:"g"}
            ]
        },
        _
    ).


% 7. Preservar quantidades ja normalizadas.

test(legacy_contract) :-
    normalize_planning_body(
        _{
            stock:[
                _{itemId:"flour", quantity:500}
            ]
        },
        Result
    ),

    Result.stock = [Stock],

    assertion(Stock.quantity =:= 500).


% 8. Converter componentes da BOM.

test(bom_component_conversion) :-
    normalize_planning_body(
        _{
            itemUnits:[
                _{itemId:"flour", unit:"g"}
            ],
            bom:[
                _{
                    type:"assembly",
                    itemId:"dough",
                    components:[
                        _{
                            itemId:"flour",
                            quantity:1,
                            unit:"kg"
                        }
                    ]
                }
            ]
        },
        Result
    ),

    Result.bom = [Assembly],
    Assembly.components = [Component],

    assertion(Component.quantity =:= 1000).


% 9. Converter previsoes de produtos diretos.

test(direct_forecast_conversion) :-
    normalize_planning_body(
        _{
            itemUnits:[
                _{itemId:"milk", unit:"ml"}
            ],
            forecasts:[
                _{
                    type:"direct",
                    date:"2026-11-25",
                    product:"milk",
                    quantity:2,
                    unit:"l"
                }
            ]
        },
        Result
    ),

    Result.forecasts = [Forecast],

    assertion(Forecast.quantity =:= 2000).


% 10. Rejeitar unidade explicita sem definicao.

test(missing_unit_definition,
     [throws(invalid_planning_data(_))]) :-
    normalize_planning_body(
        _{
            stock:[
                _{
                    itemId:"flour",
                    quantity:2,
                    unit:"kg"
                }
            ]
        },
        _
    ).


:- end_tests(unit_normalization).
