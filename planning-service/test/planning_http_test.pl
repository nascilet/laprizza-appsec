
:- use_module(library(plunit)).
:- use_module('planning_pull_mock_backend').
:- dynamic test_server_port/1.

:- use_module('../src/http/server').



:- begin_tests(planning_http, [
    setup(start_test_server),
    cleanup(stop_test_server)
]).


% Criar um servidor HTTP numa porta livre.

start_test_server :-
    start_mock_server(Port),
    assertz(test_server_port(Port)).

stop_test_server :-
    retract(test_server_port(Port)),
    stop_mock_server(Port).

post_planning(Body, Status, Reply) :-
    test_server_port(Port),
    post_mock_planning(Port, Body, Status, Reply).

sample_bom([
    _{type:"raw", itemId:"flour"},
    _{type:"raw", itemId:"cheese"},

    _{
        type:"assembly",
        itemId:"dough",
        components:[
            _{itemId:"flour", quantity:100}
        ]
    },

    _{
        type:"assembly",
        itemId:"margherita_medium",
        components:[
            _{itemId:"dough", quantity:1},
            _{itemId:"cheese", quantity:80}
        ]
    }
]).


sample_request(Request) :-
    sample_bom(Bom),

    Request = _{
        referenceDate:"2026-11-20",

        forecasts:[
            _{
                type:"pizza",
                date:"2026-11-25",
                product:"margherita",
                size:"medium",
                quantity:10
            }
        ],

        bom:Bom,

        stock:[
            _{itemId:"dough", quantity:4}
        ],

        deliveries:[],

        offers:[
            _{
                itemId:"flour",
                supplierId:"supplier_a",
                packageSize:100,
                availablePackages:10,
                packagePrice:2,
                leadDays:1
            },

            _{
                itemId:"cheese",
                supplierId:"supplier_b",
                packageSize:100,
                availablePackages:10,
                packagePrice:3,
                leadDays:1
            }
        ]
    }.


% 1. Planeamento completo com compras.

test(valid_planning, [nondet]) :-
    sample_request(Request),

    post_planning(Request, Status, Reply),

    assertion(Status == 200),
    assertion(Reply.simulation == true),

    assertion(Reply.initialRequirements \== []),
    assertion(Reply.shortages == []),

    assertion(Reply.totalPurchaseCost =:= 36),

    length(Reply.purchaseProposals, Count),
    assertion(Count == 2).


% 2. Dados com tipo incorreto.

test(invalid_forecasts, [nondet]) :-
    post_planning(
        _{
            referenceDate:"2026-11-20",
            forecasts:"invalido",
            bom:[]
        },
        Status,
        Reply
    ),

    assertion(Status == 503),
    assertion(Reply.code == "INVALID_BACKEND_DATA").


% 3. Campo obrigatorio em falta.

test(missing_reference_date, [nondet]) :-
    post_planning(
        _{
            forecasts:[],
            bom:[]
        },
        Status,
        Reply
    ),

    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").


% 4. Sem fornecedores: faltas permanecem.

test(no_suppliers, [nondet]) :-
    post_planning(
        _{
            referenceDate:"2026-11-20",

            forecasts:[
                _{
                    type:"direct",
                    date:"2026-11-25",
                    product:"cola",
                    quantity:10
                }
            ],

            bom:[
                _{type:"raw", itemId:"cola"}
            ],

            stock:[],
            deliveries:[],
            offers:[]
        },
        Status,
        Reply
    ),

    assertion(Status == 200),

    assertion(Reply.purchaseProposals == []),
    assertion(Reply.totalPurchaseCost =:= 0),

    Reply.shortages = [Shortage],

    assertion(Shortage.itemId == "cola"),
    assertion(Shortage.quantity == 10).


% 5. Oferta duplicada deve ser rejeitada.

test(duplicate_offers, [nondet]) :-
    sample_request(Request0),

    Request0.offers = [Offer|_],

    Request = Request0.put(
        offers,
        [Offer, Offer]
    ),

    post_planning(Request, Status, Reply),

    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").


% 6. BOM sem definicao do produto.

test(undefined_product, [nondet]) :-
    post_planning(
        _{
            referenceDate:"2026-11-20",

            forecasts:[
                _{
                    type:"direct",
                    date:"2026-11-25",
                    product:"unknown",
                    quantity:10
                }
            ],

            bom:[
                _{type:"raw", itemId:"flour"}
            ],

            stock:[],
            deliveries:[],
            offers:[]
        },
        Status,
        Reply
    ),

    assertion(Status == 422),
    assertion(Reply.code == "MISSING_INFORMATION").


% 7. O endpoint converte embalagens em kg
% para a unidade interna em gramas.

test(http_package_unit_conversion, [nondet]) :-
    post_planning(
        _{
            referenceDate:"2026-11-20",

            itemUnits:[
                _{itemId:"flour", unit:"g"}
            ],

            forecasts:[
                _{
                    type:"direct",
                    date:"2026-11-25",
                    product:"flour",
                    quantity:1500,
                    unit:"g"
                }
            ],

            bom:[
                _{type:"raw", itemId:"flour"}
            ],

            stock:[],
            deliveries:[],

            offers:[
                _{
                    itemId:"flour",
                    supplierId:"supplier_a",
                    packageSize:2,
                    packageUnit:"kg",
                    availablePackages:3,
                    packagePrice:5,
                    leadDays:1
                }
            ]
        },
        Status,
        Reply
    ),

    assertion(Status == 200),

    Reply.purchaseProposals = [Proposal],

    assertion(Proposal.packageSize =:= 2000),
    assertion(Proposal.packages == 1),
    assertion(Proposal.quantity =:= 2000),

    assertion(Reply.totalPurchaseCost =:= 5),
    assertion(Reply.shortages == []).

% 8. O HTTP aceita ofertas iguais com IDs diferentes.

test(http_distinct_offer_ids, [nondet]) :-
    OfferA = _{
        offerId:"offer_001",
        itemId:"flour",
        supplierId:"supplier_a",
        packageSize:10,
        availablePackages:2,
        packagePrice:2,
        leadDays:1
    },

    OfferB = OfferA.put(
        offerId,
        "offer_002"
    ),

    post_planning(
        _{
            referenceDate:"2026-11-20",

            forecasts:[
                _{
                    type:"direct",
                    date:"2026-11-25",
                    product:"flour",
                    quantity:40
                }
            ],

            bom:[
                _{type:"raw", itemId:"flour"}
            ],

            stock:[],
            deliveries:[],
            offers:[OfferA, OfferB]
        },
        Status,
        Reply
    ),

    assertion(Status == 200),

    Reply.purchaseProposals = [First, Second],

    assertion(First.offerId == "offer_001"),
    assertion(Second.offerId == "offer_002"),

    assertion(First.supplierId == "supplier_a"),
    assertion(Second.supplierId == "supplier_a"),

    assertion(Reply.shortages == []).


% 9. O HTTP rejeita identificadores repetidos.

test(http_duplicate_offer_ids, [nondet]) :-
    Offer = _{
        offerId:"repeated",
        itemId:"flour",
        supplierId:"supplier_a",
        packageSize:10,
        availablePackages:2,
        packagePrice:2,
        leadDays:1
    },

    post_planning(
        _{
            referenceDate:"2026-11-20",
            forecasts:[],
            bom:[],
            stock:[],
            deliveries:[],
            offers:[Offer, Offer]
        },
        Status,
        Reply
    ),

    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").


% 10. O endpoint explica a ausencia de fornecedor.

test(http_shortage_no_supplier, [nondet]) :-
    post_planning(
        _{
            referenceDate:"2026-11-20",

            forecasts:[
                _{
                    type:"direct",
                    date:"2026-11-25",
                    product:"cola",
                    quantity:10
                }
            ],

            bom:[
                _{type:"raw", itemId:"cola"}
            ],

            stock:[],
            deliveries:[],
            offers:[]
        },
        Status,
        Reply
    ),

    assertion(Status == 200),

    Reply.shortageDiagnostics = [Diagnostic],

    assertion(Diagnostic.itemId == "cola"),
    assertion(Diagnostic.quantity == 10),
    assertion(Diagnostic.reason == "NO_SUPPLIER").


% 11. O endpoint identifica entregas tardias.

test(http_shortage_late_delivery, [nondet]) :-
    post_planning(
        _{
            referenceDate:"2026-11-20",

            forecasts:[
                _{
                    type:"direct",
                    date:"2026-11-22",
                    product:"cheese",
                    quantity:100
                }
            ],

            bom:[
                _{type:"raw", itemId:"cheese"}
            ],

            stock:[],
            deliveries:[],

            offers:[
                _{
                    offerId:"late_001",
                    itemId:"cheese",
                    supplierId:"supplier_a",
                    packageSize:100,
                    availablePackages:5,
                    packagePrice:2,
                    leadDays:5
                }
            ]
        },
        Status,
        Reply
    ),

    assertion(Status == 200),

    Reply.shortageDiagnostics = [Diagnostic],

    assertion(Diagnostic.reason == "LATE_DELIVERY"),
    assertion(Diagnostic.quantity == 100),

    assertion(Reply.purchaseProposals == []).


:- end_tests(planning_http).
