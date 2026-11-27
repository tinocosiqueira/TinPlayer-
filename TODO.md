# Entregas do TinPlayer

> Estado do marco atual: o módulo Expo Android passou a integrar FluidSynth via AAR/Prefab e JNI, com carregamento local de SF2/SF3, renderização PCM em AudioTrack, roteamento de Note On/Off/CC/Program Change por canal configurado e setters globais de reverb/chorus. TypeScript, lint, testes e autolinking passaram. Ainda não foi compilado nem executado em Android; não marcar itens de motor, importação, estabilidade, FX individuais ou compatibilidade como concluídos até validação no build/aparelho. Preview web segue apenas com Web Audio.

## 1. Mixer ao vivo de dez pistas
- A tela principal mostra até 10 pistas independentes, com identificação e nome editável.
- Cada pista permite selecionar instrumento/banco, controlar volume, MUTE, PAN, EQ, DELAY e REVERB, inclusive nível individual dos efeitos.
- Cada pista pode executar instrumento/sample de forma independente; estado da pista é preservado ao trocar de tela/cena.
- Controles importantes permanecem acessíveis durante apresentação e respondem a toque/controle MIDI quando o suporte nativo correspondente estiver implementado.

## 2. Biblioteca, importação e formatos
- O usuário pode escolher arquivos de banco/sample, identificar formato quando reconhecível e guardar instrumentos numa biblioteca organizada por categorias.
- Suporte desejado: SoundFont SF2 e SF3, WAV, AIFF e bancos baseados em samples.
- Importador identifica fabricante/formato e registra se leitura é direta ou se exige conversão.
- Quando tecnicamente possível, extração preserva samples, mapa de notas, zonas, camadas de velocity, afinação, loops, envelopes e parâmetros necessários à reprodução.
- Formato interno de instrumento guarda nome, origem/fabricante/modelo, samples, mapeamento, regiões, camadas, afinação, envelope, loop e parâmetros extensíveis.
- Yamaha PSR antigo e formatos de outros fabricantes devem ser analisados individualmente; não prometer compatibilidade automática universal nem contornar proteções/licenças.

## 3. Controle MIDI e roteamento
- Dispositivos MIDI compatíveis podem ser descobertos e mensagens recebidas/encaminhadas para uma ou várias pistas.
- Cada pista pode receber canal MIDI independente, inclusive configuração multitimbral de até 10 pistas.
- Roteamento pode definir pistas que recebem Note On/Off, filtros, canais, Program Change e Control Change.
- MIDI Learn associa parâmetro selecionado a um controle físico recebido e permite salvar, editar, remover e reutilizar associação.
- Volume, mute, seleção de pista/instrumento/timbre, EQ, delay, reverb, pan, cena, música, performance e transporte podem receber mapeamento MIDI.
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
- Gerenciar memória/carregamento de bancos e reduzir estalos, travamentos e interrupções.
- Efeitos por instrumento e por pista: equalização, delay, reverb, pan, volume/envios e ativação.
- Buses auxiliares compartilhados incluem exemplos Reverb Hall, Reverb Room, Delay Stereo e Delay Ping Pong; reutilizar instâncias de efeitos quando possível.
- Configurações e roteamentos são salvos nas cenas.

## 7. Experiência ao vivo
- Interface adequada a palco, com navegação rápida para mixer, cenas, performances, biblioteca e configurações.
- Referência visual: fundo escuro, acentos violeta, cabeçalho e barra de transporte, indicação de performance/cena/BPM e strips coloridos com instrumento, medidor, fader, solo e mute.
- Mixer adapta-se a telefone e tablet; operação principal evita menus profundos.
- A aparência não deve prometer indicadores de áudio reais enquanto não houver motor nativo ligado.

## 8. Construção pessoal e testes
- O projeto mantém o fluxo Mobile Dev gerenciado e Manus como repositório canônico; publicação em loja e venda não são objetivos.
- Preview valida UI e fluxos compartilháveis; testes unitários cobrem modelos, persistência, MIDI routing e restauração de cena.
- Áudio nativo, latência, MIDI físico, USB/interface externa, arquivos de banco e carga simultânea precisam de build Android e testes em aparelho/controlador reais.
- Relatar claramente recursos implementados, validados em Preview, validados apenas por build e ainda pendentes de verificação em hardware.
