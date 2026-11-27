# Plano de implementação — TinPlayer

## Objetivo e escopo
Aplicativo Android de uso pessoal para tocar ao vivo como módulo de som, sampler e mixer. A tela principal seguirá a referência enviada: tema escuro, acentos violeta, barra superior de navegação, bloco de performance/cena/transporte e strips de mixer coloridos. Manus será o repositório canônico; o GitHub fica sem vínculo nesta etapa. Não há objetivo de publicação em lojas ou monetização.

## Abordagem técnica
O starter obrigatório é Expo Router + React Native + TypeScript; usar essa camada para a interface, biblioteca, cenas, performances e estado persistente local. O primeiro incremento oferece um mixer realmente interativo e dados demonstrativos editáveis, com 10 canais, transporte visual, seleção de cena e telas de gerenciamento. Preferir AsyncStorage para estado e documentos de performance enquanto o fluxo de uso local estiver sendo validado; não criar login remoto nem sincronização obrigatória.

A execução de instrumentos em tempo real é separada da UI. Primeiro protótipo local: módulo Expo nativo Kotlin, `AudioTrack` streaming para tom senoidal e Android MIDI API para listar dispositivos/receber mensagens Note On/Off em canal de teste; a ponte TypeScript expõe start/stop/scan/connect e eventos. Isso comprova apenas uma arquitetura de integração inicial: não é engine de instrumentos, não usa Oboe/FluidSynth, não implementa roteamento por pista e não tem garantia de baixa latência. A próxima camada de produção é módulo C++ com Oboe e FluidSynth candidato para SF2/SF3, condicionado a build, teste de bancos e revisão da LGPL-2.1. WAV/AIFF poderão usar carregador próprio; formatos Yamaha e de terceiros entram por adaptadores isolados somente após análise de estrutura/documentação. Split, layers, faixas de nota/velocity, routing, parâmetros por instrumento, buses e cenas devem ser dados serializáveis. A tela lateral oferece apenas um tom via Web Audio; módulo Android precisa de build próprio e instalação em aparelho/emulador.

## Estrutura proposta
- `app/`: tela ao vivo e rotas Mixer, Cenas, Performances, Biblioteca e Configurações.
- `components/mixer/`: channel strips, barra de performance e controles de transporte reutilizáveis.
- `lib/tinplayer/`: modelos, estado inicial, armazenamento, validação de cenas, MIDI mapping e contrato do motor de áudio.
- `modules/tinplayer-native/android/`: protótipo Kotlin de áudio/MIDI para Android; isolado do bundle Expo Web. Planejado: substituir/expandir a engine com Oboe/FluidSynth.
- `tests/`: testes determinísticos de reducers, persistência, roteamento MIDI e contratos de importação.
- `plan.md` e `TODO.md`: arquitetura e critérios completos do produto.

## Sequência
1. Entregar interface ao vivo responsiva com 10 pistas, interação de volume/mute/solo/pan/FX, navegação e estado salvo localmente.
2. Entregar CRUD de performances, músicas e cenas, com snapshot dos parâmetros da mesa e restauração.
3. Implementar importação local de WAV/AIFF e SoundFonts; testar biblioteca e erros sem travar a sessão.
4. Evoluir o protótipo Kotlin de AudioTrack/MIDI para Oboe/FluidSynth, roteamento MIDI por pista e instrumentos; validar build nativo e comportamento em aparelho.
5. Adicionar FX por instrumento/pista e buses compartilhados; validar simultaneidade, consumo e recuperação de cena em dispositivo.
6. Avaliar adaptadores Yamaha/formatos proprietários com arquivos/documentação legais; implementar somente formatos cuja leitura possa ser comprovada.

## Verificação e ambiente de construção
O Preview Expo valida somente interface, navegação e lógica compartilhável; não valida áudio nativo, latência real, MIDI físico, USB Audio ou performance de 10 vozes. Estes exigem build de desenvolvimento Android e teste com telefone/tablet, controlador MIDI e, quando disponível, interface USB. Manter compilação TypeScript, lint e testes como verificações contínuas. Builds Android nativos serão feitos pelo pipeline do Mobile Dev; nunca alegar que um recurso nativo está verificado sem um resultado de build/dispositivo.

## Referências técnicas
- Zynthian é referência de organização de camadas, motores e UI para instrumento de palco, não uma dependência Android direta: https://github.com/zynthian/zynthian-ui
- FluidSynth é candidato ao motor de SoundFont e tem licença LGPL-2.1; integração Android/SF3 precisa ser validada: https://github.com/fluidsynth/fluidsynth
- Oboe é candidato à saída Android de baixa latência e requer validação de stream/callback no hardware-alvo: https://github.com/google/oboe/blob/main/docs/FullGuide.md
- A API Android MIDI cobre USB, BLE e dispositivos virtuais: https://developer.android.com/reference/android/media/midi/package-summary
