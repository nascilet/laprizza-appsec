:- module(hierarchical_integrated_planning, [
    plan_hierarchical_integrated/7
]).

:- use_module(library(apply)).
:- use_module('hierarchical_daily_planning').
:- use_module('multi_supplier_selection').
:- use_module('shortage_diagnostics').

% AI02 - Integracao completa do planeamento.
%
% plan_hierarchical_integrated(
%     Forecasts,
%     Bom,
%     InitialStock,
%     ExistingDeliveries,
%     Offers,
%     ReferenceDate,
%     Result
% ).
%
% Forecasts:
%   pizza(Date, Product, Size, Quantity)
%   direct(Date, Product, Quantity)
%
% Bom:
%   raw(Item)
%   assembly(Item, [component(Item, Quantity), ...])
%
% Offers:
%   offer(Item, Supplier, PackageSize,
%         AvailablePackages, PackagePrice, LeadDays)
%
% O resultado contem:
%   referenceDate
%   initialRequirements
%   requirements
%   days
%   purchaseProposals
%   totalPurchaseCost
%   shortages
%   shortageDiagnostics
%   unconfirmedRequirements
%   remainingStock
%   simulation
%
% Todas as operacoes sao hipoteticas.
% Nao sao alterados factos nem criadas encomendas.



plan_hierarchical_integrated(
    Forecasts,
    Bom,
    InitialStock,
    ExistingDeliveries,
    Offers,
    ReferenceDate,
    Result
) :-
    % Calcular as faltas antes das compras.
    plan_hierarchical_days(
        Forecasts,
        Bom,
        InitialStock,
        ExistingDeliveries,
        ReferenceDate,
        InitialPlan
    ),

    % Validar as ofertas e a data de referencia.
    select_purchase_plan(
        [],
        Offers,
        ReferenceDate,
        [],
        []
    ),

    % Simular compras e respetivas entregas.
    plan_purchases(
        Forecasts,
        Bom,
        InitialStock,
        ExistingDeliveries,
        Offers,
        ReferenceDate,
        [],
        [],
        [],
        PlannedDeliveries,
        Proposals
    ),

    % Recalcular com todas as entregas.
    append(
        ExistingDeliveries,
        PlannedDeliveries,
        AllDeliveries
    ),

    plan_hierarchical_days(
        Forecasts,
        Bom,
        InitialStock,
        AllDeliveries,
        ReferenceDate,
        FinalPlan
    ),

    enrich_days(
        FinalPlan.days,
        ExistingDeliveries,
        PlannedDeliveries,
        Days
    ),

    total_purchase_cost(
        Proposals,
        TotalCost
    ),

    diagnose_shortages(
        FinalPlan.requirements,
        Offers,
        ReferenceDate,
        ShortageDiagnostics
    ),

    unconfirmed_requirements(Proposals, Unconfirmed, UnknownItems),

    ( Unconfirmed == []
    -> ConfirmationRequired = false
    ;  ConfirmationRequired = true
    ),

    Result = _{
        referenceDate: ReferenceDate,
        initialRequirements: InitialPlan.requirements,
        requirements: FinalPlan.requirements,
        days: Days,
        purchaseProposals: Proposals,
        totalPurchaseCost: TotalCost,
        shortages: FinalPlan.requirements,
        shortageDiagnostics: ShortageDiagnostics,
        unconfirmedRequirements: Unconfirmed,
        unknownCapacityItems: UnknownItems,
        capacityConfirmationRequired: ConfirmationRequired,
        remainingStock: FinalPlan.remainingStock,
        simulation: true
    }.


% Somar o custo de todas as compras simuladas.

total_purchase_cost(Proposals, Total) :-
    foldl(add_cost, Proposals, 0, Sum),
    euros(Sum, Total).

add_cost(Proposal, Sum0, Sum) :-
    Sum is Sum0 + Proposal.totalCost.


% Processar faltas sucessivamente.
%
% Depois de cada selecao de fornecedores:
% - atualizar ofertas restantes;
% - adicionar entregas hipoteticas;
% - recalcular a BOM;
% - procurar a proxima falta ainda nao analisada.


plan_purchases(
    Forecasts,
    Bom,
    InitialStock,
    ExistingDeliveries,
    Offers0,
    ReferenceDate,
    Planned0,
    Processed0,
    Proposals0,
    PlannedFinal,
    ProposalsFinal
) :-
    append(
        ExistingDeliveries,
        Planned0,
        AllDeliveries
    ),

    plan_hierarchical_days(
        Forecasts,
        Bom,
        InitialStock,
        AllDeliveries,
        ReferenceDate,
        CurrentPlan
    ),

    next_shortage(
        CurrentPlan.requirements,
        Processed0,
        need(Date, Item, Quantity)
    ),
    !,

    select_purchase_plan(
        [shortage(Date, Item, Quantity)],
        Offers0,
        ReferenceDate,
        CurrentProposals,
        _
    ),

    % A mesma falta nao deve ser processada
    % repetidamente se continuar sem solucao.
    Processed1 = [Date-Item|Processed0],

    update_offers(
        CurrentProposals,
        Offers0,
        Offers1
    ),

    proposals_to_deliveries(
        CurrentProposals,
        NewDeliveries
    ),

    append(
        Planned0,
        NewDeliveries,
        Planned1
    ),

    append(
        Proposals0,
        CurrentProposals,
        Proposals1
    ),

    plan_purchases(
        Forecasts,
        Bom,
        InitialStock,
        ExistingDeliveries,
        Offers1,
        ReferenceDate,
        Planned1,
        Processed1,
        Proposals1,
        PlannedFinal,
        ProposalsFinal
    ).


% Caso base: nao existem mais faltas por analisar.

plan_purchases(
    _, _, _, _, _, _,
    Planned, _, Proposals,
    Planned, Proposals
).


% Encontrar a primeira necessidade ainda nao
% analisada, por ordem cronologica.

next_shortage(
    [need(Date, Item, Quantity)|_],
    Processed,
    need(Date, Item, Quantity)
) :-
    Quantity > 0,
    \+ member(Date-Item, Processed),
    !.

next_shortage([_|Rest], Processed, Need) :-
    next_shortage(Rest, Processed, Need).


% Atualizar a capacidade hipotetica dos fornecedores.

update_offers([], Offers, Offers).

update_offers(
    [Proposal|Rest],
    Offers0,
    OffersFinal
) :-
    decrement_offer(
        Proposal,
        Offers0,
        Offers1
    ),

    update_offers(
        Rest,
        Offers1,
        OffersFinal
    ).


% Identificar a oferta pela combinacao de campos.
%
% Pressuposto: nao existem ofertas duplicadas
% com a mesma combinacao de identificadores,
% tamanho, preco e prazo.

decrement_offer(
    Proposal,
    [
        offer(
            Item,
            Supplier,
            Size,
            Available,
            Price,
            LeadDays
        )|Rest
    ],
    [
        offer(
            Item,
            Supplier,
            Size,
            Remaining,
            Price,
            LeadDays
        )|Rest
    ]
) :-
    Item == Proposal.itemId,
    Supplier == Proposal.supplierId,
    Size =:= Proposal.packageSize,
    Price =:= Proposal.packagePrice,
    LeadDays =:= Proposal.leadDays,
    !,

    % Sem limite indicado, nao ha capacidade a descontar.
    ( Available == unknown
    -> Remaining = unknown
    ;  Remaining is Available - Proposal.packages,
       Remaining >= 0
    ).


decrement_offer(
    Proposal,
    [Offer|Rest],
    [Offer|Updated]
) :-
    decrement_offer(
        Proposal,
        Rest,
        Updated
    ).


% Converter compras em entregas hipoteticas.
% Usar a quantidade total das embalagens,
% incluindo eventuais excedentes.

proposals_to_deliveries([], []).

proposals_to_deliveries(
    [Proposal|Rest],
    [delivery(Date, Item, Quantity)|Deliveries]
) :-
    Date = Proposal.deliveryDate,
    Item = Proposal.itemId,
    Quantity = Proposal.quantity,

    proposals_to_deliveries(
        Rest,
        Deliveries
    ).


% Enriquecer o relatorio diario.
% O planeamento ja calculou o stock com todas
% as entregas; aqui apenas as identificamos.

enrich_days([], _, _, []).

enrich_days(
    [Day0|Rest],
    ExistingDeliveries,
    PlannedDeliveries,
    [Day|Days]
) :-
    Date = Day0.date,

    deliveries_on_date(
        Date,
        ExistingDeliveries,
        Existing
    ),

    deliveries_on_date(
        Date,
        PlannedDeliveries,
        Planned
    ),

    Day = Day0.put(_{
        existingDeliveries: Existing,
        plannedDeliveries: Planned
    }),

    enrich_days(
        Rest,
        ExistingDeliveries,
        PlannedDeliveries,
        Days
    ).


deliveries_on_date(Date, Deliveries, Matching) :-
    findall(
        delivery(Date, Item, Quantity),
        member(
            delivery(Date, Item, Quantity),
            Deliveries
        ),
        Matching
    ).


% Necessidades que o plano cobre com ofertas sem limite de fornecimento
% indicado: so ficam garantidas depois de o fornecedor confirmar.

unconfirmed_requirements(Proposals, Unconfirmed, Items) :-
    findall(
        _{date: Date, itemId: Item, quantity: Quantity, reason: "CAPACITY_UNKNOWN"},
        ( member(Proposal, Proposals),
          Proposal.capacityConfirmed == false,
          Date = Proposal.date,
          Item = Proposal.itemId,
          Quantity = Proposal.quantity
        ),
        Unconfirmed
    ),
    findall(Item, ( member(U, Unconfirmed), Item = U.itemId ), All),
    sort(All, Items).
