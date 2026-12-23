% Demonstracao na consola do exemplo das aulas (Support to IARTI Sprint B):
%
%   swipl planning-service/demo/manage_stock.pl
%   ?- manage_stock(60, briefcase, LWS, LOS).
%   ?- buy(ham, 9000, LBuy, LAfterBuy, WMiss).
%
% Usa exatamente as regras do servico (hierarchical_bom e
% multi_supplier_selection). Os factos sao os dos slides; no servico, os
% factos vem do backend (knowledge_base).
%
% Correspondencia com os slides:
%   part(P)                       -> raw(P)
%   setp(P, [a, b, b])            -> assembly(P, [component(a,1), component(b,2)])
%   stock(P, Q)                   -> stock(P, Q)
%   stock_supplier(P, N, W, Cost) -> offer(P, Fornecedor, W, N, Cost, Prazo)
%
% Os slides alteram o stock com retract/asserta. Aqui o stock e
% transportado como argumento: uma consulta nunca altera os factos, por
% isso pode ser repetida com o mesmo resultado.

:- module(manage_stock, [manage_stock/4, manage_stock/5, buy/5]).

:- use_module(library(apply)).
:- use_module(library(lists)).
:- use_module(library(pairs)).
:- use_module('../src/rules/hierarchical_bom').
:- use_module('../src/rules/multi_supplier_selection').

part(lock).
part(handle).
part(metal_latch).
part(steel_bar).
part(lower_frame).
part(upper_frame).

setp(bottom, [lower_frame, lock, lock, handle]).
setp(lid, [upper_frame, metal_latch, metal_latch]).
setp(briefcase, [bottom, lid, steel_bar]).

stock(lock, 45).
stock(handle, 25).
stock(metal_latch, 100).
stock(steel_bar, 100).
stock(lower_frame, 50).
stock(upper_frame, 30).
stock(lid, 30).
stock(bottom, 20).
stock(briefcase, 10).

stock_supplier(ham, 10, 5000, 75).
stock_supplier(ham, 20, 2000, 31).
stock_supplier(ham, 50, 1000, 16).
stock_supplier(ham, 70, 500, 8.5).
stock_supplier(ham, 200, 250, 5).


% manage_stock(+Q, +P, -LWS, -LOS)
% LWS: pares (Q, P) a retirar do stock; LOS: pares (Q, P) a encomendar.

manage_stock(Q, P, LWS, LOS) :-
    manage_stock(Q, P, LWS, LOS, _).

% Remaining: stock hipotetico depois do pedido.
manage_stock(Q, P, LWS, LOS, Remaining) :-
    findall(Definition, definition(Definition), Bom),
    findall(stock(Item, Quantity), stock(Item, Quantity), Stock),
    once(plan_bom(P, Q, Bom, Stock, Plan)),
    maplist(quantity_pair, Plan.withdrawals, LWS),
    maplist(quantity_pair, Plan.shortages, LOS),
    Remaining = Plan.remainingStock.

definition(raw(P)) :-
    part(P).
definition(assembly(P, Components)) :-
    setp(P, Parts),
    msort(Parts, Sorted),
    maplist(single, Sorted, Pairs),
    group_pairs_by_key(Pairs, Groups),
    maplist(component, Groups, Components).

single(Part, Part-1).

component(Part-Ones, component(Part, Quantity)) :-
    sum_list(Ones, Quantity).

quantity_pair(need(P, Q), (Q, P)).


% buy(+Product, +W, -LBuy, -LAfterBuy, -WMiss)
% Combinacao mais barata de embalagens inteiras que cobre W.

buy(Product, W, LBuy, LAfterBuy, WMiss) :-
    findall(offer(Product, supplier, Size, N, Cost, 0),
            stock_supplier(Product, N, Size, Cost),
            Offers),
    once(select_purchase_plan(
        [shortage("2026-11-25", Product, W)], Offers, "2026-11-25",
        Proposals, Unmet)),
    maplist(bought, Proposals, LBuy),
    maplist(left(Proposals), Offers, LAfterBuy),
    ( Unmet = [shortage(_, _, WMiss)] -> true ; WMiss = 0 ).

bought(Proposal, (P, N, Size, Cost)) :-
    P = Proposal.itemId,
    N = Proposal.packages,
    Size = Proposal.packageSize,
    Cost = Proposal.packagePrice.

left(Proposals, offer(P, _, Size, N, Cost, _), (P, Left, Size, Cost)) :-
    ( member(Proposal, Proposals), Proposal.packageSize =:= Size
    -> Left is N - Proposal.packages
    ;  Left = N
    ).
