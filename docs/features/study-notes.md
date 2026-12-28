# Métodos de estudo

## Ciclo de vida normal

Ao abrir um método, o controlador lê os itens individuais e as preferências/progresso do vault. A lista de fontes vem dos resumos das notas; antes do sorteio, o backend filtra notas sem conteúdo estudável. A origem sorteada e as referências são verificadas e podem ser seguidas até três níveis. Só depois da preparação do snapshot o texto é enviado à IA.

Gerar cria um item por solicitação; o modo contínuo repete uma geração individual por vez e pode ser desligado durante o pedido. A pessoa escolhe quantidade, vidas e tempo ao iniciar o estudo; a fila seleciona itens salvos, priorizando os que foram errados. Encerrar mostra o resultado parcial. Questões e cards são itens independentes; o conjunto não é salvo como uma sessão.

Falha por conteúdo insuficiente repete a preparação e geração até três tentativas dentro do mesmo tempo estimado. A IA não recebe conteúdo se as fontes falharem em todas as tentativas.

## Estado e persistência

Itens e progresso pertencem ao vault; preferências de quantidade, vidas e tempo pertencem à instalação. Desligar Recursos de IA limpa históricos e workspaces dos provedores, mas mantém os itens de estudo e seus dados de progresso. Navegar de um estudo para uma nota mantém o controlador montado e retorna ao método anterior.

Cobertura de regressão: [geração](../../apps/desktop/frontend/test/study/study-generation.test.mjs), [itens](../../apps/desktop/frontend/test/study/study-items.test.mjs), [fila](../../apps/desktop/frontend/test/study/study-queue.test.mjs) e [barra](../../apps/desktop/frontend/test/study/study-toolbar.test.mjs).

