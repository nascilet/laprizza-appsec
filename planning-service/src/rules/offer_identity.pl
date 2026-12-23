
:- module(offer_identity, [
    plan_with_offer_ids/7
]).

:- use_module('hierarchical_integrated_planning').

% Mantem o motor existente e acrescenta identidade
% individual as ofertas.
%
% Formatos aceites:
%
% offer(Item, Supplier, Size, Capacity, Price, Lead)
%
% identified_offer(
%     Id, Item, Supplier, Size, Capacity, Price, Lead
% )
%
% As ofertas identificadas recebem fornecedores
% internos temporarios, distintos entre si.
% Antes de devolver o resultado, restauramos o
% fornecedor original e acrescentamos offerId.
%
% Nao altera a base de conhecimento.


plan_with_offer_ids(
    Forecasts,
    Bom,
    Stock,
    Deliveries,
    Offers,
    ReferenceDate,
    Result
) :-
    unique_offer_ids(Offers),

    original_suppliers(Offers, Suppliers),

    prepare_offers(
        Offers,
        Suppliers,
        1,
        InternalOffers,
        Mapping
    ),

    plan_hierarchical_integrated(
        Forecasts,
        Bom,
        Stock,
        Deliveries,
        InternalOffers,
        ReferenceDate,
        InternalResult
    ),

    restore_proposals(
        InternalResult.purchaseProposals,
        Mapping,
        Proposals
    ),

    Result = InternalResult.put(
        purchaseProposals,
        Proposals
    ).


% Validar que os IDs explicitos nao se repetem.

unique_offer_ids(Offers) :-
    findall(
        Id,
        member(
            identified_offer(Id, _, _, _, _, _, _),
            Offers
        ),
        Ids
    ),

    sort(Ids, Unique),
    length(Ids, Count),
    length(Unique, Count).


% Recolher os fornecedores originais para evitar
% colisoes com os identificadores temporarios.

original_suppliers([], []).

original_suppliers(
    [offer(_, Supplier, _, _, _, _)|Rest],
    [Supplier|Suppliers]
) :-
    !,
    original_suppliers(Rest, Suppliers).

original_suppliers(
    [identified_offer(_, _, Supplier, _, _, _, _)|Rest],
    [Supplier|Suppliers]
) :-
    original_suppliers(Rest, Suppliers).


prepare_offers([], _, _, [], []).

prepare_offers(
    [offer(Item, Supplier, Size, Capacity, Price, Lead)|Rest],
    Suppliers,
    Index,
    [offer(Item, Supplier, Size, Capacity, Price, Lead)|Prepared],
    Mapping
) :-
    !,

    prepare_offers(
        Rest,
        Suppliers,
        Index,
        Prepared,
        Mapping
    ).


prepare_offers(
    [
        identified_offer(
            Id, Item, Supplier,
            Size, Capacity, Price, Lead
        )|Rest
    ],
    Suppliers,
    Index,
    [
        offer(
            Item, InternalSupplier,
            Size, Capacity, Price, Lead
        )|Prepared
    ],
    [
        offer_mapping(InternalSupplier, Supplier, Id)
        |Mapping
    ]
) :-
    temporary_supplier(
        Index,
        Suppliers,
        InternalSupplier
    ),

    NextIndex is Index + 1,

    prepare_offers(
        Rest,
        Suppliers,
        NextIndex,
        Prepared,
        Mapping
    ).


% Gerar um identificador temporario que nao
% corresponda a nenhum fornecedor real.

temporary_supplier(Index, Suppliers, Temporary) :-
    temporary_supplier_suffix(
        Index, 0, Suppliers, Temporary
    ).

temporary_supplier_suffix(Index, Suffix, Suppliers, Temporary) :-
    atomic_list_concat(
        ['__ai02_internal_offer_', Index, '_', Suffix],
        Candidate
    ),

    ( memberchk(Candidate, Suppliers)
    -> NextSuffix is Suffix + 1,
       temporary_supplier_suffix(
           Index, NextSuffix, Suppliers, Temporary
       )
    ;  Temporary = Candidate
    ).


% Restaurar IDs e nomes dos fornecedores.

restore_proposals([], _, []).

restore_proposals(
    [Proposal|Rest],
    Mapping,
    [Restored|RestoredRest]
) :-
    Supplier = Proposal.supplierId,

    ( member(
        offer_mapping(Supplier, OriginalSupplier, Id),
        Mapping
      )
    -> Restored = Proposal.put(_{
           supplierId: OriginalSupplier,
           offerId: Id
       })
    ;  Restored = Proposal
    ),

    restore_proposals(
        Rest,
        Mapping,
        RestoredRest
    ).
