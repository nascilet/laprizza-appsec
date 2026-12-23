
:- use_module(library(plunit)).
:- use_module('planning_pull_mock_backend').
:- dynamic purchased_test_port/1.

:- use_module(
    '../src/http/server'
).



% --------------------------------------------------
% SERVIDOR HTTP PARA OS TESTES
% --------------------------------------------------

start_purchased_test_server :-
    start_mock_server(Port),
    assertz(purchased_test_port(Port)).

stop_purchased_test_server :-
    retract(purchased_test_port(Port)),
    stop_mock_server(Port).

post_purchased_planning(Body, Status, Reply) :-
    purchased_test_port(Port),
    post_mock_planning(Port, Body, Status, Reply).

purchased_bom([
    _{
        type:"purchased",
        itemId:"dough"
    },
    _{
        type:"raw",
        itemId:"cheese"
    },
    _{
        type:"assembly",
        itemId:"margherita_medium",
        components:[
            _{
                itemId:"dough",
                quantity:1
            },
            _{
                itemId:"cheese",
                quantity:80
            }
        ]
    }
]).


purchased_forecast([
    _{
        type:"pizza",
        date:"2026-11-25",
        product:"margherita",
        size:"medium",
        quantity:10
    }
]).


purchased_offer([
    _{
        offerId:"dough_offer_001",
        itemId:"dough",
        supplierId:"supplier_a",
        packageSize:3,
        availablePackages:10,
        packagePrice:5,
        leadDays:1
    }
]).


purchased_request(Body) :-
    purchased_bom(Bom),
    purchased_forecast(Forecasts),
    purchased_offer(Offers),

    Body = _{
        referenceDate:"2026-11-20",
        forecasts:Forecasts,
        bom:Bom,
        stock:[
            _{
                itemId:"dough",
                quantity:4
            },
            _{
                itemId:"cheese",
                quantity:800
            }
        ],
        deliveries:[],
        offers:Offers
    }.


% --------------------------------------------------
% TESTES HTTP
% --------------------------------------------------

:- begin_tests(
    purchased_http,
    [
        setup(start_purchased_test_server),
        cleanup(stop_purchased_test_server)
    ]
).


% 1. Comprar diretamente um agregado.
%
% Precisamos de 10 dough, temos 4.
% Faltam 6 e cada embalagem tem 3.
% Devem ser compradas 2 embalagens.

test(http_purchase_purchased_assembly) :-
    purchased_request(Body),

    post_purchased_planning(
        Body,
        Status,
        Reply
    ),

    assertion(Status == 200),

    Reply.purchaseProposals = [Proposal],

    assertion(Proposal.itemId == "dough"),
    assertion(Proposal.packages == 2),
    assertion(Proposal.quantity == 6),
    assertion(Proposal.offerId == "dough_offer_001"),

    assertion(Reply.totalPurchaseCost =:= 10),
    assertion(Reply.shortages == []).


% 2. Sem ofertas, a falta deve ser do
% proprio agregado comprado.

test(http_purchased_without_supplier) :-
    purchased_request(Body0),

    Body = Body0.put(offers, []),

    post_purchased_planning(
        Body,
        Status,
        Reply
    ),

    assertion(Status == 200),

    Reply.shortages = [Shortage],

    assertion(Shortage.itemId == "dough"),
    assertion(Shortage.quantity == 6),

    Reply.shortageDiagnostics = [Diagnostic],

    assertion(
        Diagnostic.reason == "NO_SUPPLIER"
    ).


% 3. Uma entrega existente reduz a falta.
%
% Stock inicial: 4
% Entrega existente: 3
% Necessidade: 10
% Falta: 3

test(http_purchased_with_existing_delivery) :-
    purchased_request(Body0),

    Body = Body0.put(_{
        deliveries:[
            _{
                date:"2026-11-25",
                itemId:"dough",
                quantity:3
            }
        ],
        offers:[]
    }),

    post_purchased_planning(
        Body,
        Status,
        Reply
    ),

    assertion(Status == 200),

    Reply.shortages = [Shortage],

    assertion(Shortage.itemId == "dough"),
    assertion(Shortage.quantity == 3).


% 4. Um agregado comprado nao pode
% declarar componentes.

test(http_purchased_with_components_invalid) :-
    purchased_request(Body0),

    InvalidBom = [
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
    ],

    Body = Body0.put(bom, InvalidBom),

    post_purchased_planning(
        Body,
        Status,
        Reply
    ),

    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").


% 5. Uma montagem produzida tem de
% declarar pelo menos um componente.

test(http_empty_assembly_invalid) :-
    purchased_request(Body0),

    InvalidBom = [
        _{
            type:"assembly",
            itemId:"dough",
            components:[]
        }
    ],

    Body = Body0.put(bom, InvalidBom),

    post_purchased_planning(
        Body,
        Status,
        Reply
    ),

    assertion(Status == 400),
    assertion(Reply.code == "INVALID_INPUT").


% 6. Um produto nao pode ser simultaneamente
% comprado e produzido.

test(http_duplicate_purchased_and_assembly) :-
    purchased_request(Body0),

    InvalidBom = [
        _{
            type:"purchased",
            itemId:"dough"
        },
        _{
            type:"assembly",
            itemId:"dough",
            components:[
                _{
                    itemId:"flour",
                    quantity:100
                }
            ]
        },
        _{
            type:"raw",
            itemId:"flour"
        }
    ],

    Body = Body0.put(bom, InvalidBom),

    post_purchased_planning(
        Body,
        Status,
        Reply
    ),

    assertion(Status == 422),
    assertion(
        Reply.code == "MISSING_INFORMATION"
    ).


:- end_tests(purchased_http).
