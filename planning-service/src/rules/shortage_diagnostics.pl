
:- module(shortage_diagnostics, [
    diagnose_shortages/4
]).

:- use_module(library(date)).
:- use_module('multi_supplier_selection', [delivery_date/3]).

% Diagnostico das faltas que permanecem
% depois do planeamento e das compras simuladas.
%
% diagnose_shortages(
%     Shortages,
%     Offers,
%     ReferenceDate,
%     Diagnostics
% ).
%
% Shortages:
%   [need(Date, Item, Quantity), ...]
%
% Offers:
%   offer(Item, Supplier, PackageSize,
%         AvailablePackages, PackagePrice, LeadDays)
%
% O diagnostico nao modifica as ofertas.
% As datas devem estar no formato YYYY-MM-DD.


diagnose_shortages(
    Shortages,
    Offers,
    ReferenceDate,
    Diagnostics
) :-
    maplist(
        diagnose_shortage(Offers, ReferenceDate),
        Shortages,
        Diagnostics
    ).


diagnose_shortage(
    Offers,
    ReferenceDate,
    need(Date, Item, Quantity),
    Diagnostic
) :-
    shortage_reason(
        Date,
        Item,
        Offers,
        ReferenceDate,
        Reason
    ),

    Base = _{
        date: Date,
        itemId: Item,
        quantity: Quantity,
        reason: Reason
    },

    % Numa entrega tardia, indicar quando o material podia chegar.
    ( Reason == "LATE_DELIVERY",
      earliest_delivery(Item, Offers, ReferenceDate, Earliest)
    -> Diagnostic = Base.put(earliestDelivery, Earliest)
    ;  Diagnostic = Base
    ).


% Uma necessidade anterior a data de referencia
% nao pode ser satisfeita por uma nova encomenda.

shortage_reason(
    Date, _, _, ReferenceDate, "PAST_DUE"
) :-
    Date @< ReferenceDate,
    !.


% Nao existe qualquer oferta para o material.

shortage_reason(
    _, Item, Offers, _, "NO_SUPPLIER"
) :-
    \+ member(
        offer(Item, _, _, _, _, _),
        Offers
    ),
    !.
    
% Existem ofertas, mas todas apresentam
% capacidade disponivel igual a zero.

shortage_reason(
    _, Item, Offers, _, "INSUFFICIENT_CAPACITY"
) :-
    \+ (
        member(
            offer(Item, _, _, Available, _, _),
            Offers
        ),
        has_capacity(Available)
    ),
    !.

% Existem ofertas, mas nenhuma tem capacidade
% positiva para entregar ate a data necessaria.

shortage_reason(
    Date, Item, Offers, ReferenceDate,
    "LATE_DELIVERY"
) :-
    \+ (
        member(
            offer(Item, _, _, Available, _, LeadDays),
            Offers
        ),
        has_capacity(Available),
        delivery_on_time(
            ReferenceDate,
            LeadDays,
            Date
        )
    ),
    !.


% Existe pelo menos uma oferta pontual com
% capacidade positiva, mas a necessidade
% continua parcialmente por satisfazer.
%
% Este codigo descreve a situacao observada.
% Nao prova que uma solucao global seria impossivel.

shortage_reason(
    _, _, _, _, "INSUFFICIENT_CAPACITY"
).


% Sem limite indicado (unknown) a capacidade nao e zero.

has_capacity(unknown) :- !.
has_capacity(Available) :- Available > 0.


earliest_delivery(Item, Offers, ReferenceDate, Earliest) :-
    findall(
        Date,
        ( member(offer(Item, _, _, Available, _, LeadDays), Offers),
          has_capacity(Available),
          delivery_date(ReferenceDate, LeadDays, Date)
        ),
        Dates
    ),
    sort(Dates, [Earliest|_]).


% Calcular a data de entrega adicionando
% dias de calendario a data de referencia.
%
% Utilizamos UTC para evitar alteracoes de
% horario de verao na contagem dos dias.

delivery_on_time(
    ReferenceDate,
    LeadDays,
    NeedDate
) :-
    iso_day_stamp(ReferenceDate, ReferenceStamp),

    DeliveryStamp is
        ReferenceStamp + ceiling(LeadDays) * 86400,

    iso_day_stamp(NeedDate, NeedStamp),

    DeliveryStamp =< NeedStamp.


iso_day_stamp(Date, Stamp) :-
    parse_time(Date, iso_8601, Stamp).
