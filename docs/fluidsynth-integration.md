# Pesquisa técnica: FluidSynth no Android

Atualizado em 27/11/2026. Esta nota contém evidências consultadas para escolher a integração; não significa que a biblioteca já compile no TinPlayer.

## Evidências verificadas

- O guia Android do projeto FluidSynth descreve a compilação cruzada das fontes upstream junto com dependências nativas e entrega de bibliotecas para arquiteturas Android. O próprio guia avisa que cada arquitetura exige binários nativos próprios e que não oferece garantia de produção. Ele também alerta para LGPL-2.1 da biblioteca e licenças de suas dependências, sobretudo sobre linkagem estática. [1]
- O repositório FluidSynth apresenta o projeto como sintetizador em tempo real para SoundFont 2, aponta o wiki upstream como documentação central e declara licença LGPL-2.1. O repositório possui job de CI Android. [2]
- O Maven Central publica `net.volcanomobile.fluidsynth-android:fluidsynth-android:2.4.6`, em AAR com headers Prefab e `libfluidsynth.so` para `arm64-v8a`, `armeabi-v7a`, `x86` e `x86_64`. A inspeção do ELF arm64 encontrou dependências diretas apenas em `libm`, `libc++_shared`, `libdl` e `libc`; o AAR declara a licença LGPL do FluidSynth e aponta para o repositório VolcanoMobile. Esta é dependência mantida por terceiro, não uma publicação oficial do projeto upstream. [5] [6]
- A API upstream documenta `fluid_synth_sfload` e `fluid_synth_sfunload`; o primeiro retorna ID ou `FLUID_FAILED`. O guia lista eventos Note On/Off, CC e Program Change para endereçamento por canal. [7] [8] [9]
- FluidSynth permite renderização sem driver usando `fluid_synth_write_float`, apropriado para alimentar AudioTrack da aplicação. [10]
- A API de reverb/chorus oferece configuração por grupos FX e as formas simples de setter afetam todos os grupos; esta primeira ponte usa configuração global, portanto não implementa envios independentes por pista, EQ ou delay. [11] [12]
- O wiki upstream descreve SF3 como extensão SF2 com samples comprimidos e registra suporte em FluidSynth; isso não substitui teste dos bancos específicos e das capacidades do binário Android escolhido. [13]

## Decisão provisória

Integração inicial adotada: AAR Maven Central 2.4.6 via Prefab/CMake, mantendo FluidSynth como `.so` dinâmico e chamando API C por JNI. A versão, ABI arm64 e símbolos de carregamento, MIDI, rendering e efeitos foram examinados no artefato. A licença LGPL-2.1 acompanha o pacote; qualquer distribuição futura do APK precisa cumprir avisos, disponibilidade do código-fonte/licenças aplicáveis e condições de relink da LGPL. A renderização atual é um bloco C++ alimentando AudioTrack, não Oboe nem garantia de baixa latência.

O app oferece na página Biblioteca um seletor de arquivo e o módulo copia o SoundFont aceito para `filesDir/soundfonts`, no armazenamento privado persistente. A API retorna ID FluidSynth e caminho privado. A lista/importação persistida na biblioteca/cena e a recarga automática depois de reiniciar o processo ainda precisam ser implementadas.

## Áudio de baixa latência Android

O guia oficial do Android recomenda consultar `PROPERTY_OUTPUT_SAMPLE_RATE` e `PROPERTY_OUTPUT_FRAMES_PER_BUFFER`, gerar blocos alinhados a múltiplos do burst e reduzir a fila de saída; os tamanhos variam por aparelho e build Android. O mesmo guia informa que não existe API de runtime que determine a latência real de uma rota e descreve medição por loopback/medição elétrica como forma de estimá-la. Portanto, tamanho do buffer solicitado não comprova latência de 4 ms. [14]

Para áudio interativo, a checklist oficial do Android recomenda Oboe/AAudio com modo LowLatency, callback de dados e buffer de aproximadamente dois bursts; ela alerta que writes bloqueantes podem apresentar latência maior e que os resultados variam bastante entre dispositivos. O TinPlayer ainda mantém AudioTrack neste incremento, solicita modo de baixa latência quando disponível, consulta a taxa/burst anunciados e reduz a fila para dois bursts. Oboe continua sendo a próxima opção arquitetural se a medição no Moto G54 não for satisfatória. [15] [16]

## Referências

[1]: https://www.fluidsynth.org/wiki/BuildingForAndroid/ "Guia upstream de compilação Android do FluidSynth"
[2]: https://github.com/FluidSynth/fluidsynth "Repositório upstream FluidSynth"
[3]: https://github.com/FluidSynth/fluidsynth/discussions/1441 "Discussão upstream sobre Prefab Android"
[4]: https://www.fluidsynth.org/api/ "Redirecionamento para a documentação atual da API"
[5]: https://central.sonatype.com/artifact/net.volcanomobile.fluidsynth-android/fluidsynth-android "Metadados do artefato Android no Maven Central"
[6]: https://github.com/VolcanoMobile/fluidsynth-android "Repositório e licença do empacotamento Android"
[7]: https://www.fluidsynth.org/wiki/api/soundfont-management/ "API de gerenciamento SoundFont"
[8]: https://www.fluidsynth.org/wiki/usage/sending-midi/ "Guia de eventos MIDI FluidSynth"
[9]: https://www.fluidsynth.org/wiki/api/midi-messages/ "API de mensagens MIDI e seleção de programa"
[10]: https://www.fluidsynth.org/wiki/usage/using-synth/ "Renderização sem driver de áudio"
[11]: https://www.fluidsynth.org/wiki/api/reverb-effect/ "API do efeito reverb"
[12]: https://www.fluidsynth.org/wiki/api/chorus-effect/ "API do efeito chorus"
[13]: https://www.fluidsynth.org/wiki/SoundFont3Format/ "Descrição upstream do formato SF3"
[14]: https://developer.android.com/ndk/guides/audio/audio-latency "Android NDK: latência de áudio e medições"
[15]: https://developer.android.com/games/sdk/oboe/low-latency-audio "Android: checklist de áudio de baixa latência com Oboe"
[16]: https://developer.android.com/ndk/guides/audio/aaudio/aaudio "Android NDK: AAudio e otimização de buffers"
