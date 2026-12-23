
:- use_module(library(plunit)).

:- use_module(
    '../src/http/unit_normalization'
).

:- begin_tests(purchased_normalization).


% 1. Aceitar um agregado comprado.

test(accept_purchased) :-
    Body = _{
        bom:[
            _{
                type:"purchased",
                itemId:"dough"
            }
        ]
    },

    normalize_planning_body(
        Body,
        Normalized
    ),

    assertion(
        Normalized.bom == Body.bom
    ).


% 2. Manter uma materia-prima.

test(accept_raw) :-
    Body = _{
        bom:[
            _{
                type:"raw",
                itemId:"flour"
            }
        ]
    },

    normalize_planning_body(
        Body,
        Normalized
    ),

    assertion(
        Normalized.bom == Body.bom
    ).


% 3. Rejeitar componentes num agregado comprado.

test(reject_purchased_components, [throws(invalid_planning_input)]) :-
    Body = _{
        bom:[
            _{
                type:"purchased",
                itemId:"dough",
                components:[
                    _{
                        itemId:"flour",
                        quantity:100
                    }
                ]
            }
        ]
    },

    normalize_planning_body(Body, _).


% 4. Rejeitar componentes numa materia-prima.

test(reject_raw_components, [throws(invalid_planning_input)]) :-
    Body = _{
        bom:[
            _{
                type:"raw",
                itemId:"flour",
                components:[]
            }
        ]
    },

    normalize_planning_body(Body, _).


% 5. Uma montagem sem componentes passa na normalizacao: o problema
% (EMPTY_RECIPE) e explicado no diagnostico da BOM.

test(empty_assembly_is_left_to_the_diagnostics) :-
    Body = _{
        bom:[
            _{
                type:"assembly",
                itemId:"dough",
                components:[]
            }
        ]
    },

    normalize_planning_body(Body, Normalized),

    assertion(Normalized.bom == Body.bom).


% 6. Converter uma oferta de agregado comprado
% de kg para g.

test(purchased_offer_kg_to_g) :-
    Body = _{
        itemUnits:[
            _{
                itemId:"dough",
                unit:"g"
            }
        ],

        bom:[
            _{
                type:"purchased",
                itemId:"dough"
            }
        ],

        offers:[
            _{
                itemId:"dough",
                packageSize:2,
                packageUnit:"kg",
                packagePrice:5
            }
        ]
    },

    normalize_planning_body(
        Body,
        Normalized
    ),

    Normalized.offers = [Offer],

    assertion(Offer.packageSize == 2000),
    assertion(Offer.packagePrice == 5).


% 7. Converter stock de agregado comprado
% de kg para g.

test(purchased_stock_kg_to_g) :-
    Body = _{
        itemUnits:[
            _{
                itemId:"dough",
                unit:"g"
            }
        ],

        bom:[
            _{
                type:"purchased",
                itemId:"dough"
            }
        ],

        stock:[
            _{
                itemId:"dough",
                quantity:3,
                unit:"kg"
            }
        ]
    },

    normalize_planning_body(
        Body,
        Normalized
    ),

    Normalized.stock = [Stock],

    assertion(Stock.quantity == 3000).


% 8. Rejeitar unidades incompativeis.

test(reject_incompatible_unit, [throws(invalid_planning_data(_))]) :-
    Body = _{
        itemUnits:[
            _{
                itemId:"dough",
                unit:"g"
            }
        ],

        bom:[
            _{
                type:"purchased",
                itemId:"dough"
            }
        ],

        stock:[
            _{
                itemId:"dough",
                quantity:2,
                unit:"l"
            }
        ]
    },

    normalize_planning_body(Body, _).


:- end_tests(purchased_normalization).
