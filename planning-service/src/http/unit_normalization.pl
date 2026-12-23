
:- module(unit_normalization, [
    normalize_planning_body/2
]).

% AI02 - Normalizacao de unidades no pedido JSON.
%
% Unidades internas:
%   g     - massa
%   ml    - volume
%   unit  - unidades individuais
%
% Se itemUnits nao existir, mantemos o contrato
% anterior, com quantidades ja normalizadas.
%
% Quando uma quantidade declara uma unidade
% explicita, o material deve estar definido
% em itemUnits com uma dimensao compativel.
%
% Tipos de BOM suportados:
%   raw
%   purchased
%   assembly
%
% raw e purchased nao possuem componentes.
% assembly possui componentes normalizaveis.


% --------------------------------------------------
% ENTRADA PRINCIPAL
% --------------------------------------------------

normalize_planning_body(Body, Normalized) :-
    ( is_dict(Body)
    -> true
    ;  throw(invalid_planning_input)
    ),

    ( get_dict(itemUnits, Body, JsonUnits)
    -> validate_unit_definitions(JsonUnits, Units)
    ;  Units = []
    ),

    normalize_field(
        Body,
        forecasts,
        Units,
        normalize_forecast,
        Body1
    ),

    normalize_field(
        Body1,
        bom,
        Units,
        normalize_bom,
        Body2
    ),

    normalize_field(
        Body2,
        stock,
        Units,
        normalize_stock,
        Body3
    ),

    normalize_field(
        Body3,
        deliveries,
        Units,
        normalize_delivery,
        Body4
    ),

    normalize_field(
        Body4,
        offers,
        Units,
        normalize_offer,
        Normalized
    ).


% --------------------------------------------------
% DEFINICOES DE UNIDADES
% --------------------------------------------------

validate_unit_definitions(JsonUnits, Units) :-
    must_be_list(JsonUnits),

    maplist(
        parse_unit_definition,
        JsonUnits,
        Units
    ),

    findall(
        Item,
        member(item_unit(Item, _), Units),
        Items
    ),

    sort(Items, UniqueItems),

    length(Items, Count),
    length(UniqueItems, Count),
    !.


validate_unit_definitions(_, _) :-
    throw(invalid_planning_input).


parse_unit_definition(
    Json,
    item_unit(Item, Base)
) :-
    required(Json, itemId, Item),
    required(Json, unit, Unit),

    valid_identifier(Item),

    ( base_unit(Unit, Base)
    -> true
    ;  throw(invalid_planning_input)
    ).


% A unidade interna depende da dimensao.
% kg e l sao convertidos para g e ml.

base_unit("g", g).
base_unit("kg", g).

base_unit("ml", ml).
base_unit("l", ml).

base_unit("unit", unit).


% --------------------------------------------------
% FATORES DE CONVERSAO
% --------------------------------------------------

unit_factor("g", g, 1).
unit_factor("kg", g, 1000).

unit_factor("ml", ml, 1).
unit_factor("l", ml, 1000).

unit_factor("unit", unit, 1).


% --------------------------------------------------
% NORMALIZACAO DE LISTAS JSON
% --------------------------------------------------

normalize_field(
    Body,
    Key,
    Units,
    Predicate,
    Result
) :-
    ( get_dict(Key, Body, Values)
    -> must_be_list(Values),

       maplist(
           call_normalizer(Predicate, Units),
           Values,
           NormalizedValues
       ),

       Result = Body.put(
           Key,
           NormalizedValues
       )

    ;  Result = Body
    ).


call_normalizer(
    Predicate,
    Units,
    Input,
    Output
) :-
    call(
        Predicate,
        Units,
        Input,
        Output
    ).


% --------------------------------------------------
% PREVISOES
% --------------------------------------------------

% Pizzas sao contadas individualmente.
% Nao podem declarar uma unidade fisica.
%
% Produtos diretos podem declarar unidade.

normalize_forecast(Units, Input, Output) :-
    required(Input, type, Type),

    ( Type == "pizza"
    -> ( get_dict(unit, Input, _)
       -> throw(invalid_planning_input)
       ;  Output = Input
       )

    ; Type == "direct"
    -> normalize_quantity(
           Units,
           Input,
           product,
           quantity,
           unit,
           Output
       )

    ;  throw(invalid_planning_input)
    ).


% --------------------------------------------------
% BOM
% --------------------------------------------------

% raw:
%   Materia-prima, sem componentes.
%
% purchased:
%   Agregado comprado, sem componentes.
%   A quantidade em falta e comprada diretamente.
%
% assembly:
%   Agregado produzido, com componentes.
%   As quantidades pertencem aos componentes,
%   nao ao produto pai.

normalize_bom(Units, Input, Output) :-
    required(Input, type, Type),

    ( Type == "raw"
    -> reject_components(Input),
       Output = Input

    ; Type == "purchased"
    -> reject_components(Input),
       Output = Input

    ; Type == "assembly"
    -> required(
           Input,
           components,
           Components
       ),

       must_be_list(Components),

       % Uma receita vazia e explicada em bom_diagnostics.
       maplist(
           normalize_component(Units),
           Components,
           NewComponents
       ),

       Output = Input.put(
           components,
           NewComponents
       )

    ;  throw(invalid_planning_input)
    ).


% raw e purchased nao podem declarar componentes.
% Mesmo uma lista vazia nao e aceite.

reject_components(Input) :-
    ( get_dict(components, Input, _)
    -> throw(invalid_planning_input)
    ;  true
    ).


normalize_component(Units, Input, Output) :-
    normalize_quantity(
        Units,
        Input,
        itemId,
        quantity,
        unit,
        Output
    ).


% --------------------------------------------------
% STOCK INICIAL
% --------------------------------------------------

normalize_stock(Units, Input, Output) :-
    normalize_quantity(
        Units,
        Input,
        itemId,
        quantity,
        unit,
        Output
    ).


% --------------------------------------------------
% ENTREGAS EXISTENTES
% --------------------------------------------------

normalize_delivery(Units, Input, Output) :-
    normalize_quantity(
        Units,
        Input,
        itemId,
        quantity,
        unit,
        Output
    ).


% --------------------------------------------------
% OFERTAS DOS FORNECEDORES
% --------------------------------------------------

% packageUnit e convertido para a unidade
% interna do material.
%
% packagePrice permanece inalterado.

normalize_offer(Units, Input, Output) :-
    normalize_quantity(
        Units,
        Input,
        itemId,
        packageSize,
        packageUnit,
        Output
    ).


% --------------------------------------------------
% CONVERTER QUANTIDADES
% --------------------------------------------------

% Sem unidade explicita:
%   a quantidade ja esta normalizada.
%
% Com unidade explicita:
%   verificar dimensao e converter.
%
% Exemplos:
%   2 kg -> 2000 g
%   3 l  -> 3000 ml
%   5 unit -> 5 unit

normalize_quantity(
    Units,
    Input,
    ItemKey,
    QuantityKey,
    UnitKey,
    Output
) :-
    required(Input, ItemKey, Item),
    required(Input, QuantityKey, Quantity),

    valid_identifier(Item),

    ( get_dict(UnitKey, Input, Unit)
    -> check_unit(Units, Item, Unit, Factor),

       integer(Quantity),
       Quantity >= 0,

       Converted is Quantity * Factor,

       Output = Input.put(
           QuantityKey,
           Converted
       )

    ;  Output = Input
    ),
    !.


normalize_quantity(
    _, _, _, _, _, _
) :-
    throw(invalid_planning_input).


% Fator de conversao de uma unidade explicita. Uma unidade desconhecida,
% ou de outra dimensao (por exemplo litros para um item em gramas), e
% assinalada com o item a que pertence.

check_unit(Units, Item, Unit, Factor) :-
    ( unit_factor(Unit, Dimension, Factor0),
      memberchk(item_unit(Item, Dimension), Units)
    -> Factor = Factor0
    ;  ( memberchk(item_unit(Item, Base), Units)
       -> format(string(Expected), "o item é contado em ~w", [Base])
       ;  Expected = "o item não tem unidade definida"
       ),
       format(string(Message),
              "A unidade ~w não é compatível com ~w: ~s.",
              [Unit, Item, Expected]),
       throw(invalid_planning_data([
           _{code:'INCOMPATIBLE_UNIT', itemId:Item, message:Message}
       ]))
    ).


% --------------------------------------------------
% VALIDACOES AUXILIARES
% --------------------------------------------------

required(Dict, Key, Value) :-
    ( is_dict(Dict),
      get_dict(Key, Dict, Value)
    -> true
    ;  throw(invalid_planning_input)
    ).


must_be_list(Value) :-
    ( is_list(Value)
    -> true
    ;  throw(invalid_planning_input)
    ).


valid_identifier(Value) :-
    ( string(Value),
      Value \= ""
    -> true
    ;  throw(invalid_planning_input)
    ).
