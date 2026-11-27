# TinPlayer

Módulo de som Android em desenvolvimento para uso pessoal em apresentações ao vivo. O visual acompanha a referência enviada: tema escuro, acentos violeta e mixer de canais acessível no palco. O projeto é Mobile Dev gerenciado pelo Manus; o repositório canônico permanece no Manus, e não há publicação em loja como objetivo.

## Ambiente de desenvolvimento

O workspace é `/home/ubuntu/tinplayer`. O Preview web é servido pelo Metro na porta 8081 e a API de desenvolvimento na 3000, iniciados pelo gerenciador de serviços do projeto. Abra o Preview pelo painel do projeto no Manus; não inicie os processos residentes manualmente no terminal.

Verificações na raiz do projeto:

```sh
pnpm check
pnpm lint
pnpm test
```

O Preview web toca um tom simples via Web Audio sem instalação; ele valida apenas a demonstração sonora do navegador, não APIs Android. O módulo Android local já está descoberto pelo Expo Autolinking e contém um protótipo Kotlin de saída mono PCM por `AudioTrack` e descoberta/entrada MIDI pelo Android `MidiManager`. Ele ainda não usa FluidSynth/Oboe, não carrega SF2/SF3 e não está validado para baixa latência.

## Gerar e testar APK Android

Para incluir o módulo Kotlin, é necessário gerar um build Android próprio no fluxo de build do Mobile Dev após criar uma versão aceita/checkpoint do código. Instale esse APK em aparelho Android ou emulador para exercitar APIs nativas. APK não executa dentro do Preview web lateral. Se a prioridade for evitar instalação inicialmente, use o Preview para layout, fluxos e o tom de demonstração. MIDI USB/BLE, USB Audio, latência, SoundFonts e estabilidade multipista exigem dispositivo/controlador/interface físicos.

## Estado atual

O app inclui navegação Mixer/Cenas/Performances/Biblioteca/Configurações; dez strips; controles demonstrativos de volume, mute, solo, pan e FX; BPM, cenas, performances e persistência local. O Preview produz um tom de teste senoidal, sem representar instrumento/sample. O protótipo Android implementa `AudioTrack`, varredura MIDI e recepção de mensagens Note On/Off; ainda não foi compilado em APK nem testado em hardware.

**Limite importante:** ainda faltam Oboe e FluidSynth, SF2/SF3 e WAV/AIFF, MIDI Learn e roteamento por pista/cena, split/layers/racks, EQ/FX reais, importação local, formatos Yamaha/proprietários e validação de latência/multitimbral. O transporte visual ainda não sequencia/reproduz músicas. Não chamar este estado de produto final.

## Referências de arquitetura

O plano está em [`plan.md`](./plan.md) e os critérios completos de produto em [`TODO.md`](./TODO.md). Zynthian serve como referência de organização de camadas e operação ao vivo. FluidSynth e Oboe são candidatos para a engine Android; a integração e licenças precisam ser validadas antes de distribuir qualquer build.
