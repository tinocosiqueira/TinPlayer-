# Entregas do TinPlayer

> Estado do marco em 29/11/2026: `pnpm check` passou; `pnpm test` passou (40 aprovados, 1 ignorado); `:app:assembleDebug` compilou Kotlin e bundle Expo com sucesso; APK debug verificado com assinatura v2 em `dist/TinPlayer-debug.apk`. Os filtros `ACTION_VIEW`/`ACTION_SEND` para SoundFont e MIME genérico aparecem no manifesto mesclado. Não houve teste funcional em aparelho Android; confirmação de abertura pelo WhatsApp, importação SF2/SF3, layout no Moto G54, latência, MIDI USB e reprodução dos bancos depende de validação física.

## Estado desta rodada (27/11/2026)
- Implementado nesta revisão: manter a tela ativa com `expo-keep-awake`; registrar o canal e ícone monocromático da notificação de sessão; pedir permissão de notificação quando necessária; oferecer fluxo para o acesso especial de Não Perturbe e restaurar o filtro anterior ao encerrar o módulo nativo; compactar o cabeçalho e usar fader horizontal único por pista em paisagem, com faixa rolável apenas na horizontal; remover do JSX e dos estilos a antiga barra inferior duplicada. Em Android, manter tela ligada não requer diálogo de permissão; silenciar notificações requer aprovação manual em Configurações do sistema.
- Exclusão/duplicação/renomeação completa de músicas e performances, exclusão/duplicação de cenas, edição de presets reais da biblioteca e gestos de reordenação drag-and-drop seguem pendentes. A adequação visual final e o comportamento da permissão especial DND precisam ser conferidos no dispositivo.
- Nesta correção: em paisagem, as pistas usam fader numa lateral e os controles na outra; as pistas ficaram mais largas para alvos de toque utilizáveis. O nome SoundFont vindo do provedor Android é normalizado; nome, MIME conhecido e cabeçalho binário RIFF/sfbk são considerados para identificar SF2/SF3.
- Build Android debug configurado com bundle JavaScript embutido para abertura sem Metro; artefato `dist/TinPlayer-debug.apk` foi compilado, verificado e está pronto para instalação. Nenhum teste em aparelho foi realizado.

## 1. Mixer ao vivo de dez pistas
- A tela principal mostra até 10 pistas independentes, com identificação e nome editável.
- Cada pista permite selecionar instrumento/banco SF2/SF3 de forma explícita e mostrar o nome do arquivo atribuído, além de controlar volume, MUTE, PAN, EQ, DELAY e REVERB, inclusive nível individual dos efeitos.
- Cada pista pode executar instrumento/sample de forma independente; estado da pista é preservado ao trocar de tela/cena.
- Controles importantes permanecem acessíveis durante apresentação e respondem a toque/controle MIDI quando o suporte nativo correspondente estiver implementado.

## 2. Biblioteca, importação e formatos
- O usuário pode escolher arquivos de banco/sample, identificar formato quando reconhecível e guardar instrumentos numa biblioteca organizada por categorias.
- Arquivos SF2/SF3 importados ficam no diretório privado persistente do app `filesDir/soundfonts`; ao reabrir o app, a biblioteca local lista esses arquivos e, ao escolher um SF2 numa pista, abre primeiro essa lista interna. O seletor Android importa arquivos novos para a pasta do app; abrir um SF2/SF3 recebido de outro app também copia o arquivo para essa biblioteca persistente.
- Suporte desejado: SoundFont SF2 e SF3, WAV, AIFF e bancos baseados em samples.
- Importador identifica fabricante/formato e registra se leitura é direta ou se exige conversão.
- Quando tecnicamente possível, extração preserva samples, mapa de notas, zonas, camadas de velocity, afinação, loops, envelopes e parâmetros necessários à reprodução.
- Formato interno de instrumento guarda nome, origem/fabricante/modelo, samples, mapeamento, regiões, camadas, afinação, envelope, loop e parâmetros extensíveis.
- Yamaha PSR antigo e formatos de outros fabricantes devem ser analisados individualmente; não prometer compatibilidade automática universal nem contornar proteções/licenças.

## 3. Controle MIDI e roteamento
- Dispositivos MIDI compatíveis podem ser descobertos e mensagens recebidas/encaminhadas para uma ou várias pistas.
- Ao abrir o aplicativo, os controladores MIDI são buscados automaticamente; durante o uso, adição/remoção física e retorno do app ao primeiro plano atualizam a lista sem exigir navegação até Configurações.
- Controladores MIDI compatíveis encontrados podem ser conectados simultaneamente, e cada pista oferece escolha persistente do controlador de entrada específico ou de todos os controladores.
- Cada pista pode receber canal MIDI independente, inclusive configuração multitimbral de até 10 pistas.
- Cada pista permite ativar/desativar recepção e ajustar canal de entrada, oitava/transposição, primeira e última tecla aceitas e alcance de pitch bend; cada parâmetro atua somente na pista e permanece salvo em cena.
- Mixer e pistas mostram se há dispositivo MIDI conectado, mensagens chegando e o canal atribuído/recebido, sem apresentar atividade fictícia.
- Roteamento pode definir pistas que recebem Note On/Off, filtros, canais, Program Change e Control Change.
- MIDI Learn associa parâmetro selecionado a um controle físico recebido e permite salvar, editar, remover e reutilizar associação.
- Volume, mute, seleção de pista/instrumento/timbre, EQ, delay, reverb, pan, cena, música, performance e transporte podem receber mapeamento MIDI.
- O volume master possui mapeamento de Control Change configurável (padrão CC 7), recebe valores MIDI de qualquer canal/controlador compatível e aplica o ganho no áudio sem reiniciar o motor.
- Configurações MIDI são salvas em performances/cenas.
- Zonas de teclado, Split, Layer, faixas de notas e velocity, transposição e oitavas independentes são configuráveis por pista/instrumento.

## 4. Performances, músicas e cenas
- Hierarquia: PERFORMANCE → MÚSICAS → CENAS.
- Uma performance agrupa várias músicas e cada música contém várias cenas.
- Cada cena guarda estado completo: instrumentos/bancos, racks, volume, mute, EQ, pan, delay/reverb, roteamento de áudio, atribuições MIDI e outros parâmetros necessários.
- Selecionar cena restaura automaticamente os parâmetros salvos.
- Criar, renomear, duplicar, remover e navegar performances/músicas/cenas sem perda de configuração.
- Trocar música/cena pela tela e, após suporte MIDI, por comando MIDI sem navegar menus.

## 5. Racks de instrumentos e zonas
- Cada pista pode conter um ou vários instrumentos simultâneos, selecionáveis individualmente.
- Instrumentos podem ser combinados em layers ou distribuídos em zonas de teclado.
- Cada elemento de rack permite ativar/desativar e ajustar volume, transposição, oitava, PAN, região de notas, faixa de velocity e afinação.
- O processamento da pista inclui EQ, volume, pan, delay e reverb; processamento individual pré-mix pode ser configurado quando necessário.
- Racks, layers, zonas, instrumentos e parâmetros são persistidos/restaurados nas cenas.

## 6. Motor de áudio, mixer e efeitos
- Saída prioritária de áudio; gravação multipista não é requisito.
- Arquitetura Android busca baixa latência, estabilidade, baixo consumo, compatibilidade com USB Audio/interfaces externas/taxas de amostragem e reprodução simultânea de até 10 pistas.
- O caminho de saída pede o modo de baixa latência, usa taxa de amostragem e bursts anunciados pelo dispositivo e reduz buffers/blocos; a meta de aproximadamente 4 ms só pode ser declarada após medição física da rota usada, e não é garantida por este ajuste.
- Reduzir a fila interna de áudio para um burst do sistema quando viável, expor underruns/buffer para diagnóstico e manter configuração mais estável se a menor fila causar estalos; a latência percebida pelo usuário continua pendente de medição no Moto G54.
- Gerenciar memória/carregamento de bancos e reduzir estalos, travamentos e interrupções.
- Efeitos por instrumento e por pista: equalização, delay, reverb, pan, volume/envios e ativação.
- Buses auxiliares compartilhados incluem exemplos Reverb Hall, Reverb Room, Delay Stereo e Delay Ping Pong; reutilizar instâncias de efeitos quando possível.
- Configurações e roteamentos são salvos nas cenas.

## 7. Experiência ao vivo
- Interface adequada a palco, com navegação rápida para mixer, cenas, performances, biblioteca e configurações.
- A interface Android prioriza orientação horizontal e mantém o mixer como tela principal; BPM e volume master ficam no cabeçalho e não há barra de transporte inferior redundante.
- Performance, cenas e strips coloridos ficam visíveis no mesmo quadro paisagem sem rolagem vertical; apenas as pistas deslizam horizontalmente, cada uma com fader vertical numa lateral e controles de SoundFont, MIDI, PAN, Solo/Mute e FX na coluna oposta, com áreas de toque ampliadas.
- A cena ativa tem acesso à cena anterior/próxima e pode ser escolhida por carrossel horizontal.
- Durante a sessão, o app mostra uma notificação persistente com ícone de status. Solicita permissão Android de notificações quando necessário e explica que silenciar as demais exige conceder manualmente o acesso especial de Não Perturbe em Configurações; a tela permanece acordada enquanto o app está aberto.
- Referência visual: fundo escuro, acentos violeta, cabeçalho, indicação de performance/cena/BPM e strips coloridos com instrumento, medidor/fader, solo e mute.
- Mixer adapta-se a telefone e tablet; operação principal evita menus profundos.
- A aparência não deve prometer indicadores de áudio reais enquanto não houver motor nativo ligado.

## 9. Páginas de efeitos independentes por pista
- Implementado nesta rodada: ao tocar em FX, abre-se uma página sobreposta dentro da própria pista com navegação entre os cinco efeitos, controles paramétricos e retorno aos controles da pista; modelo/defaults, snapshots e AsyncStorage guardam os valores por pista. As sessões antigas migram seus níveis de delay/reverb e bandas EQ.
- Ainda pendente: processamento audível por pista no motor nativo e validação em telefone; os controles mostram aviso na própria página e não são apresentados como efeitos já aplicados ao áudio.
- Investigação para a integração nativa (FluidSynth 2.4.6): o bridge atual tem um único `fluid_synth_t`; os setters globais de reverb/chorus afetam a mistura toda. Existem setters de parâmetros por FX group, mas os headers públicos examinados não confirmam uma API pública para atribuir cada canal MIDI a um grupo FX diferente. Não assumir que grupos resolvem roteamento por pista.
- Arquitetura a implementar: preservar áudio separado antes da soma, com DSP por pista no thread de renderização e soma final apenas após a cadeia. Validar compartilhamento seguro de SoundFont entre synths antes de escolhê-lo; se não for comprovadamente seguro, preferir instâncias sob demanda com limite explícito de recursos e falha controlada a duplicar 16 SoundFonts sem limite. Não fazer processamento após o bloco `fluid_synth_write_float()` atual como se fosse isolamento: nessa etapa os canais já foram somados.
- Integração nativa deve manter estado FX indexado pelo mesmo índice da pista usado pelo roteamento MIDI e aplicar updates sem alocar memória no callback de áudio. Testes devem verificar que alterar FX de uma pista não altera áudio nem parâmetros das demais.
- Critérios de aceite: mapear e validar ranges/unidades de todos os parâmetros Reverb, Delay, Chorus, Compressor e EQ; tratar pista sem SoundFont; testar Android em aparelho real quanto a CPU/RAM/underruns e áudio; somente então remover o aviso de “não ligado” da UI e gerar APK novo.
- Ao tocar em FX numa pista, abrir uma segunda página dentro da própria pista; permitir voltar aos controles normais da pista sem navegar para outra tela global.
- Disponibilizar páginas individuais de Reverb, Delay, Chorus, Compressor e equalizador básico; manter os ajustes separados entre pistas e incluí-los nos snapshots de cenas e na persistência da sessão.
- Reverb: oferecer três tipos (Room, Hall e Plate) e parâmetros de mix, tamanho, decay, damping e pré-delay.
- Delay: oferecer três tipos (Stereo, Ping-Pong e Tape) e parâmetros de mix, tempo, feedback e tone.
- Chorus: oferecer controles de ativação, mix, rate, depth e número de vozes.
- Compressor: oferecer controles de ativação, threshold, ratio, attack, release e make-up gain.
- EQ: oferecer ativação, corte de baixo (high-pass), grave, médio, agudo e corte de alto (low-pass).
- Migração deve preservar os valores escalares delay/reverb e EQ low/mid/high das sessões existentes.
- Limitação atual declarada: o bridge Android FluidSynth tem efeitos globais, não processamento FX por pista; estes controles estão salvos e visíveis, mas não devem ser anunciados como efeito audível por pista até existir DSP/roteamento nativo independente.

## 10. Compatibilidade A50, armazenamento e compartilhamento de SoundFonts
- Compatibilidade de áudio: buscar operação estável no Galaxy A50 também em buffers menores; separar o quantum de renderização do limite de fila no AudioTrack para reduzir espera de eventos MIDI, expor em diagnóstico taxa, burst nativo, bloco de renderização, buffer solicitado/efetivo e sua duração nominal; não apresentar essa duração como latência acústica total nem garantir 4 ms sem medição física.
- A interface deve permitir selecionar 512 frames e exibir o buffer que Android realmente aceitou; o modo automático deve usar o burst do dispositivo. Mudança de buffer deve reiniciar a rota de áudio de forma controlada e os erros/underruns não devem ser ocultados.
- Compartilhamento: o app deve receber arquivos SF2/SF3 enviados por outros apps (incluindo WhatsApp), aceitar `ACTION_VIEW` e `ACTION_SEND` quando o provedor conceder URI `content://`, validar assinatura/conteúdo e importar o arquivo sem abrir uma página/URL do Manus. MIME genérico não deve levar à aceitação silenciosa de arquivos inválidos.
- Armazenamento: na primeira execução, oferecer ao usuário escolha do diretório persistente da biblioteca, incluindo memória interna ou volume SD disponibilizado pelo seletor do Android; permitir criar uma pasta pelo seletor, salvar ali SoundFonts, cenas e performances, reabrir a biblioteca e procurar SF2/SF3 dentro do diretório escolhido (incluindo subpastas). O usuário também pode continuar no armazenamento privado do app.
- Usar permissões persistentes e SAF para pastas selecionadas, com indicação clara de acesso revogado/volume indisponível. No Android 11+, não prometer acesso ao root do armazenamento, raiz confiável do SD, Downloads, `Android/data` ou varredura irrestrita de todo o telefone: a busca alcança somente a árvore escolhida pelo usuário.
- Backups JSON de sessão são gravados sem truncar arquivos do usuário; a tela Configurações permite localizar e restaurar o backup TinPlayer válido mais recente da árvore escolhida, com confirmação antes de substituir a sessão atual. Confirmar em aparelho a disponibilidade e legibilidade dos documentos SAF após reinstalação/reseleção da pasta.
- Não substituir a persistência já existente ao escolher diretório; sincronizar/backup dos dados existentes sem sobrescrever silenciosamente arquivos escolhidos pelo usuário. Confirmar teste em A50 e Moto G54 com um Android debug build, porque testes de Preview não validam AudioTrack nem intents Android.

## 8. Construção pessoal e testes
- O projeto mantém o fluxo Mobile Dev gerenciado e Manus como repositório canônico; publicação em loja e venda não são objetivos.
- Preview valida UI e fluxos compartilháveis; testes unitários cobrem modelos, persistência, MIDI routing e restauração de cena.
- Áudio nativo, latência, MIDI físico, USB/interface externa, arquivos de banco e carga simultânea precisam de build Android e testes em aparelho/controlador reais.
- Relatar claramente recursos implementados, validados em Preview, validados apenas por build e ainda pendentes de verificação em hardware.
