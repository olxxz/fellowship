# Arte em ASCII para as aventuras

`converter.py` transforma uma imagem em ASCII escolhendo, para cada pedaço, o caractere de formato mais parecido.

```bash
pip install pillow numpy
python3 tools/ascii-art/converter.py ilustracao.png 60            # tons (preenchido)
python3 tools/ascii-art/converter.py ilustracao.png 60 --bordas   # só contornos
```

Imprime o texto e salva `previa-ascii.png` para conferir.

O que aprendemos testando com o farol:
- Conversão automática fica boa com **traço forte e alto contraste** e com **60 colunas ou mais**. Abaixo disso
  (o que cabe no celular, ~40–48), o objeto principal vira poucas letras e perde a forma.
- Braille (⣿) tem mais detalhe, mas a largura dos caracteres varia entre fontes de celular e o desenho desalinha.
- O que funcionou melhor: gerar a imagem como referência, converter para ver as proporções e **desenhar à mão** por
  cima (como a capa do Farol de Vel). Use até ~48 colunas para caber no celular.
