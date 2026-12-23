% Demonstracao na consola da pizzaria (AI01, AI02, AI06):
%
%   swipl planning-service/demo/pizzeria.pl
%   ?- catalogo.                              % pizzas, massas, molho e ingredientes
%   ?- encomenda(10, margherita_m, LWS, LOS). % BOM ao estilo de manage_stock/4
%   ?- fornecedores(mozzarella).              % ofertas de um ingrediente
%   ?- plano.                                 % plano de compras de 4 dias
%   ?- rutura('grossista-total').             % o fornecedor deixa de ter stock
%
% Os dados sao os do cenario de demonstracao do backend (bom-pizzeria e
% forecast-pizzeria): 8 pizzas em 3 tamanhos, duas massas feitas na
% cozinha (farinha, agua, azeite, sal e fermento), uma massa sem gluten
% comprada, o molho da casa, 24 ingredientes comprados e pelo menos 3
% fornecedores para cada um. A base de conhecimento e construida com
% knowledge_base (AI06) e o calculo usa as regras do servico
% (hierarchical_bom e plan_requirements). Nada e alterado: cada consulta
% pode ser repetida com o mesmo resultado.

:- module(pizzeria_demo, [
    catalogo/0,
    encomenda/4,
    fornecedores/1,
    plano/0,
    rutura/1,
    pizzeria_scenario/1,
    pizzeria_plan/2,
    without_supplier/3,
    suppliers/2
]).

:- use_module(library(apply)).
:- use_module(library(lists)).
:- use_module(library(http/json)).
:- use_module('../src/http/unit_normalization', [normalize_planning_body/2]).
:- use_module('../src/knowledge/knowledge_base', [build_knowledge_base/2]).
:- use_module('../src/rules/hierarchical_bom', [plan_bom_requests/4]).
:- use_module('../src/application/plan_requirements', [plan_requirements/4]).

:- prolog_load_context(directory, Dir),
   asserta(user:file_search_path(pizzeria_data,
           Dir/'../../backend/src/infrastructure/planning/repositories')).

reference_date("2026-11-20").


% Dados do cenario: receitas e stock de bom-pizzeria, previsao de 4 dias
% e ofertas de forecast-pizzeria (como JsonPlanningScenarioRepository).

pizzeria_scenario(Snapshot) :-
    read_json(pizzeria_data('bom-scenarios.json'), Boms),
    member(Pizzeria, Boms.scenarios),
    Pizzeria.id == "bom-pizzeria",
    !,
    read_json(pizzeria_data('forecast-pizzeria.json'), Forecast),
    Snapshot = _{
        snapshotId: "demo-pizzeria",
        source: "SIMULATED",
        forecasts: Forecast.forecasts,
        bom: Pizzeria.bom,
        stock: Pizzeria.stock,
        deliveries: Pizzeria.deliveries,
        offers: Forecast.offers,
        itemUnits: Pizzeria.itemUnits
    }.

read_json(Spec, Dict) :-
    absolute_file_name(Spec, Path, [access(read)]),
    setup_call_cleanup(open(Path, read, In, [encoding(utf8)]),
                       json_read_dict(In, Dict),
                       close(In)).

knowledge_base(Snapshot, KB) :-
    normalize_planning_body(Snapshot, Normalized),
    build_knowledge_base(Normalized, KB).

unit(Snapshot, Item, Unit) :-
    atom_string(Item, Id),
    (   member(Row, Snapshot.itemUnits), Row.itemId == Id
    ->  Unit = Row.unit
    ;   Unit = "unit"
    ).

% suppliers(+Snapshot, -Fornecedores): fornecedores com ofertas no cenario.
suppliers(Snapshot, Suppliers) :-
    findall(S, (member(Offer, Snapshot.offers), S = Offer.supplierId), Ss),
    sort(Ss, Suppliers).


% catalogo/0: o que a pizzaria vende e como cada pizza e feita.

catalogo :-
    pizzeria_scenario(Snapshot),
    knowledge_base(Snapshot, KB),
    Bom = KB.bom,
    findall(P, (member(assembly(P, _), Bom), pizza(P)), Pizzas),
    findall(A, (member(assembly(A, _), Bom), \+ pizza(A)), Aggregates),
    findall(I, (member(D, Bom), (D = raw(I) ; D = purchased(I))), Items),
    length(Pizzas, NP), length(Aggregates, NA), length(Items, NI),
    format("~nPizzas por tamanho (~d receitas):~n", [NP]),
    forall(member(P, Pizzas), recipe_line(Snapshot, Bom, P, "")),
    format("~nAgregados produzidos na cozinha (~d):~n", [NA]),
    forall(member(A, Aggregates), recipe_line(Snapshot, Bom, A, " (1 porcao)")),
    format("~nMaterias-primas e agregados comprados (~d):~n", [NI]),
    forall(member(I, Items), item_line(Snapshot, KB, I)).

pizza(Item) :-
    sub_atom(Item, _, 2, 0, Suffix),
    memberchk(Suffix, ['_s', '_m', '_l']).

recipe_line(Snapshot, Bom, Item, Note) :-
    memberchk(assembly(Item, Components), Bom),
    maplist(component_text(Snapshot), Components, Texts),
    atomic_list_concat(Texts, ', ', Text),
    format("  ~w~w: ~w~n", [Item, Note, Text]).

component_text(Snapshot, component(Item, Q), Text) :-
    unit(Snapshot, Item, U),
    format(atom(Text), "~w ~w ~w", [Q, U, Item]).

item_line(Snapshot, KB, Item) :-
    unit(Snapshot, Item, U),
    ( memberchk(stock(Item, Q), KB.stock) -> true ; Q = 0 ),
    findall(S, member(identified_offer(_, Item, S, _, _, _, _), KB.offers), Ss0),
    sort(Ss0, Ss),
    length(Ss, NS),
    (   NS =:= 0
    ->  format("  ~w: stock ~w ~w, nao e comprado (abastecimento da rede)~n", [Item, Q, U])
    ;   format("  ~w: stock ~w ~w, ~d fornecedores~n", [Item, Q, U, NS])
    ).


% encomenda(+Q, +Pizza, -LWS, -LOS): como manage_stock/4 das aulas.
% LWS: (Quantidade, Item) a retirar do stock; LOS: (Quantidade, Item) a
% encomendar. Usa primeiro o stock dos agregados (massas, molho) e so
% expande a parte em falta nos seus ingredientes.

encomenda(Q, Pizza, LWS, LOS) :-
    pizzeria_scenario(Snapshot),
    knowledge_base(Snapshot, KB),
    (   memberchk(assembly(Pizza, _), KB.bom)
    ->  true
    ;   format("Pizza desconhecida: ~w (ver catalogo/0).~n", [Pizza]),
        fail
    ),
    once(plan_bom_requests([request(Pizza, Q)], KB.bom, KB.stock, Plan)),
    maplist(pair, Plan.withdrawals, LWS),
    maplist(pair, Plan.shortages, LOS).

pair(need(Item, Q), (Q, Item)).


% fornecedores(+Item): ofertas de um ingrediente, com o preco por kg, litro
% ou unidade para as comparar.

fornecedores(Item) :-
    pizzeria_scenario(Snapshot),
    knowledge_base(Snapshot, KB),
    unit(Snapshot, Item, U),
    format("~nOfertas de ~w:~n", [Item]),
    forall(member(identified_offer(_, Item, S, Size, Available, Price, Lead), KB.offers),
           ( unit_price(U, Size, Price, UnitPrice, Per),
             format("  ~w: embalagem de ~w ~w a ~2f EUR (~2f EUR/~w), entrega em ~w dia(s), disponiveis: ~w~n",
                    [S, Size, U, Price, UnitPrice, Per, Lead, Available]) )).

unit_price(U, Size, Price, UnitPrice, Per) :-
    (   U == "g"  -> UnitPrice is Price / Size * 1000, Per = kg
    ;   U == "ml" -> UnitPrice is Price / Size * 1000, Per = 'L'
    ;   UnitPrice is Price / Size, Per = unidade
    ).


% plano/0: plano de compras dos 4 dias de previsao.

plano :-
    pizzeria_scenario(Snapshot),
    show_plan(Snapshot, _).

% rutura(+Fornecedor): o mesmo plano com o fornecedor sem stock. O que lhe
% era comprado passa para os outros fornecedores.

rutura(Supplier0) :-
    atom_string(Supplier0, Supplier),
    pizzeria_scenario(Snapshot),
    suppliers(Snapshot, Suppliers),
    (   memberchk(Supplier, Suppliers)
    ->  true
    ;   format("Fornecedor desconhecido: ~w. Fornecedores: ~w~n", [Supplier0, Suppliers]),
        fail
    ),
    pizzeria_plan(Snapshot, Before),
    bought_from(Before, Supplier, Items),
    format("~nSem rutura: ~2f EUR, estado ~w; comprado a ~w: ~w~n",
           [Before.totalPurchaseCost, Before.planStatus, Supplier, Items]),
    without_supplier(Supplier, Snapshot, Ruptured),
    format("~n=== Rutura: ~w sem stock ===~n", [Supplier]),
    show_plan(Ruptured, After),
    bought_from(After, Supplier, Left),
    format("~nComprado a ~w durante a rutura: ~w~n", [Supplier, Left]),
    forall(member(Item, Items), replaced(After, Item)),
    format("Custo: ~2f EUR sem rutura, ~2f EUR com rutura~n",
           [Before.totalPurchaseCost, After.totalPurchaseCost]).

% without_supplier(+Fornecedor, +Snapshot, -SnapshotSemFornecedor):
% todas as ofertas do fornecedor passam a ter 0 embalagens disponiveis.
without_supplier(Supplier0, Snapshot, Ruptured) :-
    atom_string(Supplier0, Supplier),
    maplist(out_of_stock(Supplier), Snapshot.offers, Offers),
    Ruptured = Snapshot.put(offers, Offers).

out_of_stock(Supplier, Offer, Changed) :-
    (   Offer.supplierId == Supplier
    ->  Changed = Offer.put(availablePackages, 0)
    ;   Changed = Offer
    ).

bought_from(Result, Supplier, Items) :-
    atom_string(SupplierAtom, Supplier),
    findall(I, (member(P, Result.purchaseProposals),
                P.supplierId == SupplierAtom, I = P.itemId), Items0),
    sort(Items0, Items).

replaced(Result, Item) :-
    findall(S, (member(P, Result.purchaseProposals), P.itemId == Item,
                S = P.supplierId), Ss0),
    sort(Ss0, Ss),
    (   Ss == []
    ->  format("  ~w: sem fornecedor alternativo~n", [Item])
    ;   format("  ~w: agora comprado a ~w~n", [Item, Ss])
    ).


% pizzeria_plan(+Snapshot, -Resultado): o planeamento le o cenario atraves
% da mesma porta que o servico usa para ler o backend (FetchSnapshot).
pizzeria_plan(Snapshot, Result) :-
    reference_date(Date),
    plan_requirements(snapshot_of(Snapshot), "demo-pizzeria", Date, Result).

snapshot_of(Snapshot, _Id, Normalized) :-
    normalize_planning_body(Snapshot, Normalized).

show_plan(Snapshot, Result) :-
    pizzeria_plan(Snapshot, Result),
    reference_date(Date),
    format("~nPlano de compras (data de referencia ~w):~n", [Date]),
    format("  ~w~t~14|~w~t~33|~w~t~52|~w~t~77|~w~n",
           [necessidade, item, fornecedor, compra, entrega]),
    forall(member(P, Result.purchaseProposals), proposal_line(Snapshot, P)),
    summary(Result).

proposal_line(Snapshot, P) :-
    unit(Snapshot, P.itemId, U),
    format(atom(Buy), "~w x ~w ~w = ~2f EUR", [P.packages, P.packageSize, U, P.totalCost]),
    format("  ~w~t~14|~w~t~33|~w~t~52|~w~t~77|~w~n",
           [P.date, P.itemId, P.supplierId, Buy, P.deliveryDate]).

summary(Result) :-
    format("Custo total: ~2f EUR; estado do plano: ~w~n",
           [Result.totalPurchaseCost, Result.planStatus]),
    forall(member(D, Result.shortageDiagnostics),
           format("  Em falta: ~w ~w em ~w (~w)~n",
                  [D.quantity, D.itemId, D.date, D.reason])),
    forall(member(U, Result.unconfirmedRequirements),
           format("  Por confirmar: ~w ~w em ~w (~w: o fornecedor nao indicou limite)~n",
                  [U.quantity, U.itemId, U.date, U.reason])).