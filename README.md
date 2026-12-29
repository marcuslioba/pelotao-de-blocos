# Pelotão de Blocos

Jogo de tiro em equipe, em visual low-poly, para jogar em casa na mesma Wi-Fi: na TV com os celulares como controle, ou cada um no seu aparelho (PC, tablet ou celular). Ninguém precisa de conta.

## Como jogar no PC (Windows)

1. Baixe o arquivo [casa/PelotaoDeBlocos-casa.zip](casa/PelotaoDeBlocos-casa.zip) e extraia.
2. Dê dois cliques em `PelotaoDeBlocos.exe`.
3. Os outros aparelhos da mesma Wi-Fi abrem o endereço que aparece na janela preta ou leem o QR do menu do jogo.

O programa se atualiza sozinho ao abrir: ele baixa daqui a versão mais nova do jogo (pasta `web/`). Sem internet, ele usa a última versão salva.

## Pastas

- `web/`: os arquivos do jogo e o `manifest.json` com a versão e a impressão digital (SHA-256) de cada arquivo.
- `servidor/`: o código do programa do PC (Go, sem dependências).
- `casa/`: o programa pronto para Windows.

Bibliotecas incluídas: three.js r128 (licença MIT) e qrcode-generator (licença MIT).
