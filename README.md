# Traceback

O Traceback é uma aplicação web para investigar arquivos de log. Os arquivos selecionados são analisados no navegador, sem envio a servidores. O relatório reúne uma linha do tempo, os usuários, IPs e hosts mais frequentes e os indícios detectados com seus registros de evidência. O MITRE ATT&CK fornece referências para interpretar eventos e achados quando há um mapeamento aplicável.

## Início rápido

Use Node.js 24 e pnpm 10.26 ou superior. A partir da raiz do repositório, execute:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Abra o endereço exibido pelo Vite. No Windows, após a instalação, também é possível iniciar o Traceback com [Abrir NexusLog.cmd](Abrir%20NexusLog.cmd).

- Para experimentar o relatório com um log avulso, selecione **Importar Logs Padrão** e abra [windows-suspeito.csv](fixtures/analysis/windows-suspeito.csv).
- Para investigar um pacote forense, selecione **Importar do LogHarvest** e abra [fase5-caso-inventario.zip](fixtures/analysis/fase5-caso-inventario.zip). No primeiro clique, selecione **Confirmar** no diálogo de orientação. Nos cliques seguintes, o seletor de arquivos abre diretamente.

## Documentação

| Guia | Conteúdo |
| --- | --- |
| [Guia prático de investigação](docs/guia-de-investigacao.md) | Passo a passo para ler o relatório, conferir evidências e escrever uma conclusão |
| [Uso e análise de logs](docs/uso-e-analise.md) | Formatos, interpretação do relatório e exemplos |
| [Importar do LogHarvest](docs/uso-e-analise.md#importar-do-logharvest) | Exportação no Windows e Ubuntu, diálogo inicial e seleção de arquivos |
| [Onde encontrar as evidências do LogHarvest](docs/uso-e-analise.md#onde-encontrar-as-evidências-do-logharvest) | Correspondência entre a coleta e as abas do Traceback, com motivos comuns de ausência |
| [Arquitetura](docs/arquitetura.md) | Pastas, fluxo dos dados e evolução do produto |
| [Desenvolvimento](docs/desenvolvimento.md) | Instalação, testes e recompilação do leitor EVTX |
| [Publicação na Vercel](docs/deploy-vercel.md) | Configuração do projeto e validação do deploy |
