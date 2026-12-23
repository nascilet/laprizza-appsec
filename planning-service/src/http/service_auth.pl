% AA08 - Identidade de servico do backend no servico de planeamento.
%
% Os pedidos de calculo e de escalonamento so sao aceites com
% "Authorization: Bearer <PLANNING_SERVICE_TOKEN>". O token e diferente do
% BACKEND_SERVICE_TOKEN (com que este servico le os dados do backend): cada
% sentido tem o seu segredo, o menor privilegio e rotacao independente.
%
% Sem token configurado, os pedidos sao recusados (503); um token em falta
% ou errado da 401. /health continua publico, para as verificacoes de saude.

:- module(service_auth, [require_backend_identity/2, valid_correlation_id/1]).

:- use_module(library(http/http_json)).
:- use_module(library(sha)).

:- meta_predicate require_backend_identity(1, +).

require_backend_identity(Handler, Request) :-
    (   expected_token(Expected)
    ->  (   supplied_token(Request, Supplied),
            same_secret(Supplied, Expected)
        ->  remember_correlation_id(Request),
            call(Handler, Request)
        ;   reply_json_dict(_{code: "UNAUTHORIZED",
                              message: "Credenciais de serviço inválidas."},
                            [status(401)])
        )
    ;   reply_json_dict(_{code: "SERVICE_TOKEN_NOT_CONFIGURED",
                          message: "A autenticação do serviço não está configurada."},
                        [status(503)])
    ).

expected_token(Token) :-
    getenv('PLANNING_SERVICE_TOKEN', Token),
    Token \== ''.

supplied_token(Request, Token) :-
    memberchk(authorization(Header), Request),
    atom_concat('Bearer ', Token, Header).

% AA09 (ADR-0037) - Identificador de correlacao.
%
% O backend envia "X-Correlation-Id" em cada pedido. O valor fica guardado
% (b_setval) enquanto o pedido e tratado, para o cliente do backend o
% reenviar quando le os dados: os registos de auditoria do backend ligam
% assim o pedido do Manager a leitura feita por este servico.
remember_correlation_id(Request) :-
    (   memberchk(x_correlation_id(Id), Request),
        valid_correlation_id(Id)
    ->  b_setval(correlation_id, Id)
    ;   b_setval(correlation_id, '')
    ).

% Mesmas regras do backend: 8 a 64 letras, digitos ou . _ : -
valid_correlation_id(Id) :-
    atom(Id),
    atom_length(Id, Length),
    between(8, 64, Length),
    atom_codes(Id, Codes),
    forall(member(C, Codes), correlation_code(C)).

correlation_code(C) :- code_type(C, alnum), C < 128, !.
correlation_code(C) :- memberchk(C, `._:-`).

% Compara os resumos SHA-256: o tempo nao depende do prefixo em comum.
same_secret(A, B) :-
    sha_hash(A, HA, [algorithm(sha256)]),
    sha_hash(B, HB, [algorithm(sha256)]),
    HA == HB.
