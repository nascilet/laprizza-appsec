:- module(service_identity, [service_identity_option/1, test_planning_service_token/1]).

% AA08 - Identidade de servico do backend nos testes HTTP.
%
% Os pedidos a /bom, /planning e /schedule exigem o PLANNING_SERVICE_TOKEN.
% Carregar este modulo configura o token de teste; os testes enviam-no com
% service_identity_option/1.

test_planning_service_token('test-planning-service-token').

:- test_planning_service_token(Token), setenv('PLANNING_SERVICE_TOKEN', Token).

service_identity_option(request_header(authorization=Header)) :-
    test_planning_service_token(Token),
    atom_concat('Bearer ', Token, Header).
