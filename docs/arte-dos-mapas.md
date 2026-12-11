# Arte dos mapas: regras dos assets

Regras para toda imagem que entra no editor de mapas (`/lab/pintar`), venha de um gerador (Nano Banana,
SpriteCook) ou de um artista. Servem para os assets combinarem entre si e funcionarem com a luz e a sombra do editor.

## As regras

1. **Ângulo: exatamente de cima (90°).** Nenhuma face lateral aparece: de chaminé, poço ou barril só se vê o topo;
   rodas aparecem como faixas finas ao lado da caçamba.
2. **Luz neutra e uniforme.** Nenhum lado mais claro que o outro e nenhuma sombra no chão. A luz (hora do dia,
   tochas) e a sombra são do editor; luz pintada briga com elas quando o sol muda de lado.
3. **Mapa de altura alinhado** para cada objeto e cada textura: tons de cinza, claro = alto (a cumeeira do telhado,
   o centro da copa, as pedras da terra). O editor tira dele o volume e a mistura entre terrenos.
4. **Escala: 1 quadrado da grade = 1,5 m = 256 px.** O tamanho de cada asset vem em quadrados (árvore grande 3×3,
   cabana 3×4, carroça 2×3, tufo 0,5×0,5).
5. **Recorte:** PNG com transparência de verdade (sem o xadrez desenhado), borda limpa, sem pontinhos soltos.
6. **Texturas de chão:** emendáveis nos quatro lados, 1024×1024, contraste baixo, nada que denuncie a repetição.
   Detalhes grandes (trevos, flores, pedras) viram carimbos separados. **O chão também é visto de cima:** grama é um
   tapete de pontas e folhinhas em todas as direções; nada de fios em pé, faixas horizontais ou "horizonte" (isso é
   vista de lado e briga com os tufos e as árvores).
7. **Peças separadas:** o que pode existir sozinho é um asset próprio (tapete, móvel, barril). Nada vem colado no chão.
8. **Faixas** (estrada, margem de rio, topo de parede, espuma): 2048 px de comprimento, emendáveis só no comprimento,
   sumindo em transparente nas laterais.
9. **Nomes:** `<bioma>_<tipo>_<nome>_<nn>.png`; o mapa de altura é `..._height.png` com o mesmo nome.
10. **Estados da mesma peça** (fogueira acesa e apagada, lampião aceso e apagado): mesma tela, mesmo tamanho, a peça
    no mesmo lugar e no mesmo ângulo; só muda o que o estado muda. Assim a troca no mapa não "pula". Nome:
    `..._<estado>.png` (`fogueira_lenha_01_acesa.png`, `fogueira_lenha_01_apagada.png`).
11. **Fogo e luz:** a chama é um asset separado da lenha ou do suporte (o editor anima e põe a luz dela). Nada de
    brilho pintado no chão nem halo em volta: a luz no chão é do editor. A chama pode ser clara no miolo, com borda
    suave mas recortada em transparência de verdade. Uma versão em tons de cinza (miolo branco) serve para o editor
    tingir de qualquer cor (fogo mágico, fogo verde).

## Como conferir

O editor corrige sozinho, ao carregar, o que dá para corrigir por código (`apps/web/lib/map/paint/pixels.ts`):
emenda leve das texturas e poeira em volta dos recortes. O resto precisa voltar para o gerador:

- vista inclinada (faces laterais aparecendo);
- luz pintada (um lado visivelmente mais claro);
- tamanho fora da grade;
- detalhe grande demais numa textura de chão.

## Casas

As casas são montadas no editor, não geradas prontas: piso desenhado em qualquer formato, paredes automáticas
pela borda (que viram paredes de verdade na Mesa, bloqueando visão e luz), portas e janelas sobre as paredes, móveis
como assets separados e o telhado gerado pelo editor a partir do formato (com a textura escolhida). Do gerador vêm só
os materiais (pisos, topos de parede, telhados) e as peças (portas, janelas, móveis).
