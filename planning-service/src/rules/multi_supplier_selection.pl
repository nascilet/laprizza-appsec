:- module(multi_supplier_selection, [select_purchase_plan/5, delivery_date/3, euros/2]).

:- use_module(library(date)).
:- use_module(library(apply)).
:- use_module(library(lists)).

% AI02 - Selecao de varios fornecedores e embalagens.
%
% Entrada:
%   Shortages = [shortage(Date, Item, Quantity), ...]
%
%   Offers = [
%       offer(Item, Supplier, PackageSize,
%             AvailablePackages, PackagePrice, LeadDays),
%       ...
%   ]
%
%   ReferenceDate = "YYYY-MM-DD"
%
% Saida:
%   Proposals = lista de propostas de compra
%   Unmet = lista de necessidades nao satisfeitas
%
% Todas as quantidades de um mesmo material devem
% estar na mesma unidade de stock.
%
% Nao altera factos nem cria encomendas reais.
%
% Estrategia (por necessidade, por ordem cronologica):
% - Candidatas: ofertas do material que chegam a tempo e
%   com capacidade diferente de zero.
% - Limite de fornecimento: so se aplica quando e indicado.
%   Capacidade unknown nao equivale a zero (a oferta concorre
%   em custo com as outras) nem a disponibilidade ilimitada
%   confirmada: a proposta fica com capacityConfirmed = false
%   e status = capacity_unconfirmed, para o gestor confirmar
%   com o fornecedor. Pressuposto: o fornecedor consegue
%   entregar a quantidade proposta.
% - Se a capacidade das candidatas nao cobre a necessidade,
%   compra-se tudo o que existe e o resto fica por satisfazer.
% - Caso contrario, procura-se a combinacao de embalagens
%   inteiras (de um ou varios fornecedores) que cobre a
%   necessidade com o MENOR CUSTO TOTAL. Empates: menos
%   embalagens por confirmar, menor excedente, menos
%   embalagens.
% - A procura e um branch-and-bound em profundidade:
%     * as ofertas sao ordenadas por preco por unidade;
%     * para cada oferta tenta-se do maior numero de
%       embalagens util para o menor;
%     * limite inferior = custo atual + quantidade em falta
%       x preco por unidade da oferta mais barata restante;
%       ramos cujo limite excede o melhor custo sao cortados;
%     * ramos sem capacidade restante suficiente sao cortados.
%   A primeira solucao encontrada e a de "encher" as ofertas
%   mais baratas por unidade (a estrategia gulosa); a procura
%   so a substitui por solucoes estritamente melhores.
% - A procura tem um limite de nos (max_search_nodes/1); se
%   for atingido, devolve-se a melhor solucao encontrada.
% - As embalagens usadas sao descontadas das ofertas antes
%   das necessidades seguintes.
%
% Exemplo: 9000 unidades com ofertas de 5000 (75 EUR) e
% 2000 (31 EUR): a estrategia gulosa propunha 2 x 5000
% (150 EUR); a procura propoe 1 x 5000 + 2 x 2000 (137 EUR).


max_search_nodes(50000).


select_purchase_plan(
    Shortages,
    Offers,
    ReferenceDate,
    Proposals,
    Unmet
) :-
    valid_date(ReferenceDate),
    validate_shortages(Shortages),
    validate_offers(Offers),

    order_shortages(Shortages, Ordered),

    process_shortages(
        Ordered,
        Offers,
        ReferenceDate,
        Proposals,
        Unmet
    ).


% Validacao.

validate_shortages([]).

validate_shortages([shortage(Date, Item, Quantity)|Rest]) :-
    valid_date(Date),
    nonvar(Item),
    integer(Quantity),
    Quantity > 0,
    validate_shortages(Rest).


validate_offers([]).

validate_offers([
    offer(Item, Supplier, PackageSize,
          AvailablePackages, PackagePrice, LeadDays)
    | Rest
]) :-
    nonvar(Item),
    nonvar(Supplier),
    integer(PackageSize),
    PackageSize > 0,
    ( AvailablePackages == unknown
    -> true
    ;  integer(AvailablePackages),
       AvailablePackages >= 0
    ),
    number(PackagePrice),
    PackagePrice >= 0,
    number(LeadDays),
    LeadDays >= 0,
    validate_offers(Rest).


valid_date(Date) :-
    string(Date),
    catch(
        (
            parse_time(Date, iso_8601, Stamp),
            format_time(string(Date), '%Y-%m-%d', Stamp)
        ),
        _,
        fail
    ).


% Ordenar necessidades cronologicamente.

order_shortages(Shortages, Ordered) :-
    findall(
        Date-shortage(Date, Item, Quantity),
        member(
            shortage(Date, Item, Quantity),
            Shortages
        ),
        Pairs
    ),
    keysort(Pairs, Sorted),
    pairs_values(Sorted, Ordered).


% Processar necessidades, transportando a capacidade
% hipotetica dos fornecedores entre chamadas.

process_shortages([], _, _, [], []).

process_shortages(
    [shortage(Date, Item, Quantity)|Rest],
    Offers0,
    ReferenceDate,
    Proposals,
    Unmet
) :-
    buy_material(
        Date,
        Item,
        Quantity,
        Offers0,
        ReferenceDate,
        CurrentProposals,
        Offers1,
        Missing
    ),

    process_shortages(
        Rest,
        Offers1,
        ReferenceDate,
        OtherProposals,
        OtherUnmet
    ),

    append(CurrentProposals, OtherProposals, Proposals),

    (   Missing > 0
    ->  Unmet = [shortage(Date, Item, Missing)|OtherUnmet]
    ;   Unmet = OtherUnmet
    ).


% Comprar uma necessidade: escolher as embalagens,
% gerar as propostas e descontar a capacidade usada.

buy_material(
    Date,
    Item,
    Quantity,
    Offers0,
    ReferenceDate,
    Proposals,
    Offers1,
    Missing
) :-
    candidate_offers(Date, Item, Quantity, Offers0, ReferenceDate, Candidates),
    allocate(Quantity, Candidates, Allocation, Missing),
    maplist(proposal(Date, ReferenceDate), Allocation, Proposals),
    foldl(consume_offer, Allocation, Offers0, Offers1).


% Ofertas que chegam a tempo, ordenadas por preco por unidade e,
% em empate, primeiro as de capacidade confirmada e depois por prazo.
%
% Candidata = cand(Oferta, Limite): Limite e o numero maximo de
% embalagens a considerar. Sem limite indicado, basta o numero de
% embalagens que cobre sozinho a necessidade.

candidate_offers(Date, Item, Quantity, Offers, ReferenceDate, Candidates) :-
    findall(
        key(PricePerUnit, Rank, LeadDays, Index)-cand(Offer, Limit),
        (
            nth1(Index, Offers, Offer),
            Offer = offer(Item, _, PackageSize, Available,
                          PackagePrice, LeadDays),
            package_limit(Available, PackageSize, Quantity, Limit, Rank),
            Limit > 0,
            delivery_date(ReferenceDate, LeadDays, DeliveryDate),
            DeliveryDate @=< Date,
            PricePerUnit is PackagePrice / PackageSize
        ),
        Keyed
    ),
    keysort(Keyed, Sorted),
    pairs_values(Sorted, Candidates).

package_limit(unknown, Size, Quantity, Limit, 1) :-
    !,
    Limit is (Quantity + Size - 1) // Size.
package_limit(Available, _, _, Available, 0).


% allocate(+Quantity, +Candidates, -Allocation, -Missing)
%
% Allocation = [Offer-Packages, ...], so com Packages > 0,
% pela ordem das candidatas (preco por unidade crescente).

allocate(Quantity, Candidates, Allocation, Missing) :-
    total_capacity(Candidates, Capacity),
    Capacity =< Quantity,
    !,
    % A capacidade nao chega (ou chega a justa):
    % comprar tudo o que existe.
    findall(Offer-Limit, member(cand(Offer, Limit), Candidates), Allocation),
    Missing is Quantity - Capacity.

allocate(Quantity, Candidates, Allocation, 0) :-
    max_search_nodes(Limit),
    search(Candidates, Quantity, 0, [], none, Best, Limit, _),
    Best = best(_, Reversed),
    reverse(Reversed, Allocation).


total_capacity(Candidates, Capacity) :-
    foldl(add_capacity, Candidates, 0, Capacity).

add_capacity(cand(offer(_, _, Size, _, _, _), Limit), C0, C) :-
    C is C0 + Size * Limit.


% search(+Candidates, +Remaining, +Cost, +Chosen,
%        +Best0, -Best, +Budget0, -Budget)
%
% Best = none | best(Score, Allocation)
% Score = score(CostKey, Unconfirmed, Surplus, Packages),
% comparado pela ordem standard (lexicografica).

% Orcamento de nos esgotado: manter a melhor solucao.
search(_, _, _, _, Best, Best, Budget, Budget) :-
    Budget =< 0,
    !.

% Necessidade coberta: avaliar a solucao.
search(_, Remaining, Cost, Chosen, Best0, Best, Budget0, Budget) :-
    Remaining =< 0,
    !,
    Budget is Budget0 - 1,
    Surplus is -Remaining,
    foldl(add_packages, Chosen, 0, Packages),
    foldl(add_unconfirmed, Chosen, 0, Unconfirmed),
    cost_key(Cost, CostKey),
    Score = score(CostKey, Unconfirmed, Surplus, Packages),
    (   better(Score, Best0)
    ->  Best = best(Score, Chosen)
    ;   Best = Best0
    ).

% Sem mais ofertas e ainda em falta: ramo impossivel.
search([], _, _, _, Best, Best, Budget0, Budget) :-
    !,
    Budget is Budget0 - 1.

search([Candidate|Rest], Remaining, Cost, Chosen,
       Best0, Best, Budget0, Budget) :-
    Budget1 is Budget0 - 1,
    Candidate = cand(offer(_, _, Size, _, Price, _), Limit),
    LowerBound is Cost + Remaining * Price / Size,
    (   pruned(LowerBound, Best0)
    ->  Best = Best0,
        Budget = Budget1
    ;   total_capacity(Rest, RestCapacity),
        Max is min(Limit, (Remaining + Size - 1) // Size),
        Min is max(0, (Remaining - RestCapacity + Size - 1) // Size),
        try_counts(Max, Min, Candidate, Rest, Remaining, Cost, Chosen,
                   Best0, Best, Budget1, Budget)
    ).


% Tentar K embalagens da oferta, de Max ate Min.

try_counts(K, Min, _, _, _, _, _, Best, Best, Budget, Budget) :-
    K < Min,
    !.

try_counts(_, _, _, _, _, _, _, Best, Best, Budget, Budget) :-
    Budget =< 0,
    !.

try_counts(K, Min, Candidate, Rest, Remaining, Cost, Chosen,
           Best0, Best, Budget0, Budget) :-
    Candidate = cand(Offer, _),
    Offer = offer(_, _, Size, _, Price, _),
    Remaining1 is Remaining - K * Size,
    Cost1 is Cost + K * Price,
    (   K > 0
    ->  Chosen1 = [Offer-K|Chosen]
    ;   Chosen1 = Chosen
    ),
    search(Rest, Remaining1, Cost1, Chosen1,
           Best0, Best1, Budget0, Budget1),
    K1 is K - 1,
    try_counts(K1, Min, Candidate, Rest, Remaining, Cost, Chosen,
               Best1, Best, Budget1, Budget).


add_packages(_-K, P0, P) :-
    P is P0 + K.

add_unconfirmed(offer(_, _, _, Available, _, _)-K, P0, P) :-
    (   Available == unknown
    ->  P is P0 + K
    ;   P = P0
    ).

% Custos em decimas de milesimo de euro, para evitar
% erros de arredondamento de virgula flutuante.
cost_key(Cost, Key) :-
    Key is round(Cost * 10000).

% Valor em euros com duas casas decimais (7.199999... -> 7.2).
euros(Value, Value) :-
    integer(Value),
    !.
euros(Value, Rounded) :-
    Rounded is round(Value * 100) / 100.

better(_, none) :- !.
better(Score, best(BestScore, _)) :-
    Score @< BestScore.

% Cortar so quando o limite inferior e estritamente pior
% do que o melhor custo: um empate ainda pode melhorar o
% excedente ou o numero de embalagens.
pruned(_, none) :- !, fail.
pruned(LowerBound, best(score(BestKey, _, _, _), _)) :-
    cost_key(LowerBound, Key),
    Key > BestKey.


% Proposta de compra para uma oferta escolhida.

proposal(
    Date,
    ReferenceDate,
    offer(Item, Supplier, PackageSize, Available, PackagePrice, LeadDays)-Packages,
    Proposal
) :-
    delivery_date(ReferenceDate, LeadDays, DeliveryDate),
    Supplied is Packages * PackageSize,
    Cost is Packages * PackagePrice,
    euros(Cost, TotalCost),
    (   Available == unknown
    ->  Confirmed = false, Status = capacity_unconfirmed
    ;   Confirmed = true, Status = on_time
    ),
    Proposal = _{
        date: Date,
        itemId: Item,
        supplierId: Supplier,
        packages: Packages,
        packageSize: PackageSize,
        quantity: Supplied,
        packagePrice: PackagePrice,
        totalCost: TotalCost,
        orderDate: ReferenceDate,
        deliveryDate: DeliveryDate,
        leadDays: LeadDays,
        status: Status,
        capacityConfirmed: Confirmed,
        simulation: true
    }.


% Atualizar apenas a lista hipotetica de ofertas. Sem limite
% indicado, nao ha capacidade a descontar.

consume_offer(offer(_, _, _, unknown, _, _)-_, Offers, Offers) :-
    !.

consume_offer(Offer-Packages, Offers0, Offers1) :-
    Offer = offer(Item, Supplier, Size, Available, Price, LeadDays),
    NewAvailable is Available - Packages,
    replace_offer(
        Offer,
        offer(Item, Supplier, Size, NewAvailable, Price, LeadDays),
        Offers0,
        Offers1
    ).


replace_offer(Old, New, [Old|Rest], [New|Rest]) :-
    !.

replace_offer(Old, New, [Offer|Rest], [Offer|Updated]) :-
    replace_offer(Old, New, Rest, Updated).


% Calcular a data de entrega em dias de calendario.

delivery_date(ReferenceDate, LeadDays, DeliveryDate) :-
    parse_time(ReferenceDate, iso_8601, ReferenceStamp),
    DeliveryStamp is ReferenceStamp + ceiling(LeadDays) * 86400,
    format_time(string(DeliveryDate), '%Y-%m-%d', DeliveryStamp).
