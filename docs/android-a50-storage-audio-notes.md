# Notas Android: armazenamento SAF e buffer de áudio

Pesquisado em 29/11/2026 para as correções de compatibilidade do Galaxy A50.

## Storage Access Framework (SAF)

Fontes oficiais:
- https://developer.android.com/training/data-storage/shared/documents-files
- https://developer.android.com/guide/topics/providers/document-provider

O `ACTION_OPEN_DOCUMENT_TREE` concede acesso persistente à árvore de diretórios escolhida pelo usuário, sem permissão global de armazenamento. O app só deve enumerar arquivos nessa árvore; os URIs podem continuar acessíveis após reinicialização se a permissão SAF for persistida. No Android 11+, não se pode solicitar por SAF o root do armazenamento interno, a raiz de volumes SD considerados confiáveis, Downloads, `Android/data` ou `Android/obb`. A busca do TinPlayer deve, portanto, ser descrita como recursiva dentro da pasta escolhida, e não como varredura irrestrita de todo o aparelho.

## AudioTrack e interpretação de frames

Fonte oficial:
- https://developer.android.com/reference/android/media/AudioTrack

`AudioTrack` aceita modo de desempenho de baixa latência e `setBufferSizeInFrames`, mas o tamanho efetivo pode diferir da solicitação. A documentação diz que tamanhos menores reduzem latência potencial ao custo de maior risco de glitches. `write()` em modo bloqueante espera transferir dados para a fila nativa. O valor `frames / sampleRate` representa somente uma duração nominal de fila/bloco; não mede a latência acústica de ida até o alto-falante, que depende também da rota, do mixer/HAL e do aparelho.

## Premissa de teste A50

Desacoplar o quantum de renderização da fila AudioTrack permite que FluidSynth processe eventos em blocos do burst nativo mesmo quando a fila configurada para estabilidade é maior (por exemplo, 512 frames). Isso é uma hipótese de engenharia a validar em aparelho físico; não comprova estabilidade em 512 frames nem garante 4 ms.
