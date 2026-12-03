# 7 Days to Die Fantasfor Wiki

Site estático da wiki do 7 Days to Die (SPA com roteamento por hash), com o mesmo visual da Soulmask Fantasfor Wiki, em vermelho. Pronto para GitHub Pages.

> **Todos os direitos reservados.** Veja [LICENSE](LICENSE). 7 Days to Die e seus dados, imagens e ícones pertencem à The Fun Pimps; este é um site de fã sem vínculo oficial.

## Páginas

Mapa interativo (Navezgane, com zumbis, containers e chance de loot de cada POI) · Bancada de armas (montar arma com mods) · Itens e Receitas · Bancada de trabalho (árvore de fabricação) · Armas · Armaduras · Comidas e remédios · Zumbis · Animais · Habilidades (Perks) · Revistas · Livros · Mods

## Estrutura

- `index.html`: entrada do site
- `assets/css/`: estilos (`style.css` importa tudo; `pages/sevendays.css` tem as peças próprias do 7DTD)
- `assets/js/main.js`: roteador, busca global e página inicial
- `assets/js/i18n.js`: textos da interface em PT e EN
- `assets/js/data.js`: carregamento dos dados e janela de detalhes do item
- `assets/js/pages/*.js`: uma página por arquivo
- `assets/data/*.json`: dados do jogo, gerados por `tools/build_data.py`
- `assets/img/game/`: ícones do jogo (WebP), gerados pelo mesmo script
- `pages/`: HTML de cada página (`#itens`, `#armas`...)

## Atualizar os dados (depois de um patch do jogo)

```bash
python tools/build_data.py
```

O script lê os XML de `Data/Config` e o `Localization.csv` (colunas `english` e `brazilian`) da instalação da Steam, e os ícones de `Data/ItemIcons`. Precisa do Pillow (`pip install pillow`).
Se o jogo estiver em outra pasta, passe o caminho:

```bash
python tools/build_data.py "D:\SteamLibrary\steamapps\common\7 Days To Die"
```

### Mapa interativo

```bash
python tools/build_map.py
```

Desenha o mapa em 1 metro por pixel a partir de `Data/Worlds/Navezgane` (biomas, relevo do `dtm.raw`, água, estradas, radiação e **cada prédio visto de cima**, lido dos blocos `.tts` de cada prefab) e corta em tiles com zoom em `assets/img/map/tiles/{z}/{x}/{y}.webp`. Os nomes das cidades vêm das quadras do `prefabs.xml`. Também gera `assets/data/map-pois.json` e gera `assets/data/map-pois.json` com os POIs do `prefabs.xml` (nome oficial, dificuldade e tipo de cada um, lidos de `Data/Prefabs/POIs`). Também gera `assets/data/map-poi-details.json`: zumbis de cada POI (`SleeperVolumeGroup`), containers de loot contados no `.tts`/`.blocks.nim` do prédio e a chance aproximada de cada item (`loot.xml`, nível de loot 50), além da foto de cada POI em `assets/img/poi/`. Use `--no-image` para não redesenhar o mapa. Precisa de Pillow, numpy e scipy.

Rode `build_data.py` antes do `build_map.py` (o mapa usa a lista de itens).

### Fotos dos zumbis e animais (modelos 3D do jogo)

```bash
python tools/build_creature_photos.py            # todas
python tools/build_creature_photos.py zombieBoe  # só uma
```

Abre os modelos 3D de `Data/Addressables/Standalone` (um pacote por zumbi + `animals.bundle`), aplica a textura e desenha uma foto com `tools/render3d.py` (renderizador simples em numpy). Zumbis em busto, animais de lado. Gera `assets/img/creatures/<id>.webp`; rode `build_data.py` depois para ligar as fotos. Precisa de UnityPy.

### Personagem com cada conjunto (centro do Builder Maker)

```bash
python tools/build_outfits.py
```

Renderiza o personagem masculino do jogo vestindo cada conjunto de armadura (a roupa vem do `SDCS > Prefab` de cada peça) em `assets/img/outfits/<conjunto>.webp`, mais `none.webp` sem armadura.

### Ícones da interface do jogo

```bash
python tools/build_icons.py
```

Recorta os ícones do `UIAtlas` do jogo (marcadores de mapa como comerciante, cidade e casa, caveira de dificuldade, zumbi, saco de loot...) de `7DaysToDie_Data/data.unity3d` para `assets/img/ui/`. Precisa de UnityPy (`pip install UnityPy`). Para usar outro ícone, acrescente o nome na lista `WANTED` do script.

### Arquivos leves (rode depois de atualizar os dados)

```bash
python tools/build_stats.py   # números da página inicial (stats.json), depois de build_data.py
python tools/split_data.py    # divide map-poi-details.json e pois.json em pedaços, depois de build_map.py e build_pois.py
```

Sem eles o site continua funcionando (usa os arquivos inteiros), só fica mais pesado.

## Rodar localmente

```bash
python tools/dev_server.py 8790
# http://localhost:8790
```

## Publicar

O workflow `.github/workflows/gh-pages.yml` publica no GitHub Pages a cada push na branch `main`.
