# Plano de implementação — TinPlayer

## Objetivo e escopo
Aplicativo Android de uso pessoal para tocar ao vivo como módulo de som, sampler e mixer. A interface prioriza paisagem: mixer como tela principal, pistas coloridas como área de trabalho e uma barra compacta de navegação/transporte fixa no rodapé. Cada pista identifica o SoundFont atribuído e mostra seu canal/atividade MIDI. Manus continua sendo o repositório canônico; o GitHub não é o remoto canônico do Mobile Dev. Não há objetivo de publicação em lojas ou monetização.

## Abordagem técnica
O starter obrigatório é Expo Router + React Native + TypeScript; usar essa camada para a interface, biblioteca, cenas, performances e estado persistente local. O mixer oferece uma página FX individual dentro de cada pista com subpáginas para Reverb, Delay, Chorus, Compressor e EQ; todos os parâmetros e estados são persistidos por pista e em snapshots de cena. Preferir AsyncStorage para estado e documentos de performance enquanto o fluxo de uso local estiver sendo validado; não criar login remoto nem sincronização obrigatória.

A execução de instrumentos em tempo real é separada da UI. O módulo Android integra FluidSynth 2.4.6 por AAR Prefab/CMake e wrapper JNI C++, renderiza PCM16 estéreo e mantém SF2/SF3 em `filesDir/soundfonts`; uma biblioteca do app permite selecionar cada arquivo por pista após reabrir. O roteamento MIDI terá canal/ativação, oitava, faixa de notas e alcance de pitch bend configuráveis por pista, com estado persistido em cena. AudioTrack solicitará baixa latência, taxa e buffers alinhados ao burst do aparelho; isso é uma otimização, não garantia de 4 ms, que depende de medição em dispositivo. A UI FX e o armazenamento agora são por pista, mas o bridge atual expõe somente reverb/chorus globais; EQ, cortes, delay, compressor e processamento FX isolado por pista permanecem pendentes no motor. Não apresentar esses controles como processados no áudio até implementar buses/DSP por pista. WAV/AIFF poderão usar carregador próprio; formatos Yamaha e de terceiros entram por adaptadores isolados somente após análise de estrutura/documentação. Split e layers permanecem como evolução. A tela lateral oferece apenas um tom via Web Audio; módulo Android precisa de build próprio e instalação em aparelho/emulador. Pesquisa, licença e fontes: `docs/fluidsynth-integration.md`.

Na operação MIDI, Android `MidiManager` e o callback de dispositivos alimentam uma varredura no início, em hot-plug e ao retornar ao primeiro plano; entradas compatíveis são abertas em paralelo. A identidade do dispositivo selecionado por pista é persistida, e o nativo filtra cada Note On/Off pelo controlador e canal escolhidos (ou “todos”). O controle MIDI de master volume usa CC configurável (padrão CC 7), aplica ganho no PCM sem reiniciar AudioTrack e atualiza o estado salvo. Para reduzir o atraso interno, testar buffer de saída de um burst (em vez de dois) e expor buffer/underruns; manter a meta condicionada a medição física e reverter/aumentar se houver estalos. Oboe permanece a evolução arquitetural se AudioTrack ainda não atender.

## Estrutura proposta
- `app/`: tela ao vivo e rotas Mixer, Cenas, Performances, Biblioteca e Configurações.
- `components/mixer/`: channel strips, seletor da biblioteca SoundFont, editor MIDI por pista e barra inferior de transporte.
- `lib/tinplayer/`: modelos, estado inicial, armazenamento, validação de cenas, MIDI mapping e contrato do motor de áudio.
- `modules/tinplayer-native/android/`: módulo Expo Kotlin, Android MIDI, bridge JNI/C++, AAR FluidSynth Prefab/CMake e AudioTrack.
- `tests/`: testes determinísticos de reducers, persistência, roteamento MIDI e contratos de importação.
- `plan.md` e `TODO.md`: arquitetura e critérios completos do produto.

## Sequência
1. Entregar interface ao vivo responsiva com 10 pistas, interação de volume/mute/solo/pan/FX, navegação e estado salvo localmente.
2. Entregar CRUD de performances, músicas e cenas, com snapshot dos parâmetros da mesa e restauração.
3. Implementar importação local de WAV/AIFF e SoundFonts; testar biblioteca e erros sem travar a sessão.
4. Aplicar à saída FluidSynth/AudioTrack a configuração de baixa latência suportada pelo aparelho, biblioteca privada/atribuição SF2 por pista e parâmetros MIDI independentes; medir e validar em aparelho antes de definir latência obtida. Oboe permanece uma evolução separada se AudioTrack não atender.
5. Adicionar FX por instrumento/pista e buses compartilhados; validar simultaneidade, consumo e recuperação de cena em dispositivo.
6. Avaliar adaptadores Yamaha/formatos proprietários com arquivos/documentação legais; implementar somente formatos cuja leitura possa ser comprovada.

## Verificação e ambiente de construção
O Preview Expo valida somente interface, navegação e lógica compartilhável; não valida áudio nativo, latência real, MIDI físico, USB Audio ou performance de 10 vozes. Estes exigem build de desenvolvimento Android e teste com telefone/tablet, controlador MIDI e, quando disponível, interface USB. Manter compilação TypeScript, lint e testes como verificações contínuas. Builds Android nativos serão feitos pelo pipeline do Mobile Dev; nunca alegar que um recurso nativo está verificado sem um resultado de build/dispositivo.

## Estado da implementação (27/11/2026)
Keep-awake, strips compactos, troca de posição adjacente, renomeação de pista/cena, MIDI Learn CC local persistido e favoritos/atribuição de instrumentos demonstrativos foram adicionados. Verificações de TypeScript e Vitest aprovadas (37 aprovados, 1 ignorado). CRUD completo de cenas/músicas/performances e biblioteca customizável real ainda não estão entregues; opção Android de silêncio de notificações e serviço foreground foram deixados de fora. O build Android foi tentado e não prosseguiu por falta de SDK configurado; nenhum APK novo ou validação física deve ser presumido.

## Referências técnicas
- Zynthian é referência de organização de camadas, motores e UI para instrumento de palco, não uma dependência Android direta: https://github.com/zynthian/zynthian-ui
- FluidSynth é candidato ao motor de SoundFont e tem licença LGPL-2.1; integração Android/SF3 precisa ser validada: https://github.com/fluidsynth/fluidsynth
- Oboe é candidato à saída Android de baixa latência e requer validação de stream/callback no hardware-alvo: https://github.com/google/oboe/blob/main/docs/FullGuide.md
- A API Android MIDI cobre USB, BLE e dispositivos virtuais: https://developer.android.com/reference/android/media/midi/package-summary
