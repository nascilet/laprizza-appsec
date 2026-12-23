:- use_module(library(plunit)).
:- use_module('../demo/manage_stock').

% Exemplos dos slides das aulas (Support to IARTI Sprint B, 1 e 2).

:- begin_tests(manage_stock_demo).

test(sixty_briefcases) :-
    manage_stock(60, briefcase, LWS, LOS, Remaining),
    msort(LWS, Withdraw),
    msort([(10,briefcase),(20,bottom),(30,lower_frame),(45,lock),(25,handle),
           (30,lid),(20,upper_frame),(40,metal_latch),(50,steel_bar)], Expected),
    assertion(Withdraw == Expected),
    msort(LOS, Order),
    assertion(Order == [(5,handle),(15,lock)]),
    msort(Remaining, Stock),
    msort([stock(lower_frame,20),stock(lock,0),stock(handle,0),stock(bottom,0),
           stock(upper_frame,10),stock(metal_latch,60),stock(lid,0),
           stock(steel_bar,50),stock(briefcase,0)], ExpectedStock),
    assertion(Stock == ExpectedStock).

% Ao contrario do retract/asserta dos slides, repetir da o mesmo resultado.
test(query_does_not_change_the_facts) :-
    manage_stock(60, briefcase, LWS, LOS),
    manage_stock(60, briefcase, LWS2, LOS2),
    assertion(LWS == LWS2),
    assertion(LOS == LOS2).

test(ham_5010) :-
    buy(ham, 5010, LBuy, _, WMiss),
    assertion(LBuy == [(ham,1,5000,75),(ham,1,250,5)]),
    assertion(WMiss == 0).

test(ham_9750) :-
    buy(ham, 9750, LBuy, _, 0),
    assertion(LBuy == [(ham,2,5000,75)]).

% O codigo dos slides propoe 10 x 5000 + 1 x 2000 (781 EUR).
test(ham_51000_is_cheaper_than_the_slides) :-
    buy(ham, 51000, LBuy, LAfter, 0),
    assertion(LBuy == [(ham,10,5000,75),(ham,1,1000,16)]),
    assertion(memberchk((ham,49,1000,16), LAfter)).

test(ham_225327_is_not_enough) :-
    buy(ham, 225327, _, _, WMiss),
    assertion(WMiss == 327).

:- end_tests(manage_stock_demo).
