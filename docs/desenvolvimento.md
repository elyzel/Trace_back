# Desenvolvimento

## Executar localmente

Use Node.js 24 e pnpm 10.26 ou superior. Execute os comandos a partir da raiz.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Abra o endereço exibido pelo Vite, normalmente `http://localhost:5173/`. No Windows, após instalar as dependências, abra o Traceback com [Abrir NexusLog.cmd](../Abrir%20NexusLog.cmd). O atalho reutiliza um servidor local quando ele já serve a build correspondente aos arquivos atuais do projeto. Depois de uma alteração, ele prepara uma build nova e escolhe outra porta se a padrão estiver ocupada. Use o endereço **Local** exibido na janela do atalho e mantenha essa janela aberta enquanto usa a aplicação. Para acompanhar alterações no código em tempo real, use `pnpm dev`.

## Validar alterações

```sh
pnpm test
pnpm build
pnpm preview
```

O Vitest verifica os fluxos de importação, parsers, regras, agregações e componentes. O build verifica os tipos e gera os arquivos estáticos em `dist/`. O preview serve esse build para conferir a aplicação no navegador.

Faça uma importação com [windows-suspeito.csv](../fixtures/analysis/windows-suspeito.csv) no preview e confira a linha do tempo, os filtros e a evidência detalhada. Use a [pasta de exemplos](../fixtures/) para reproduzir casos de importação sem incluir logs reais no repositório.

Para verificar a tela inicial, abra o preview em 1920 px e 390 px. Confira a ordem do título, subtítulo, avisos e cartão. Os avisos formam uma linha a partir de 720 px e podem ocupar mais de uma linha abaixo dessa largura.

Para testar o primeiro clique de **Importar do LogHarvest**, use um perfil novo ou remova a chave `traceback:logharvest-guide-seen` do armazenamento local do site e recarregue a página. Confira que **Cancelar** e **Esc** fecham o diálogo sem abrir o seletor. O segundo clique e os cliques após recarregar a página devem abrir o seletor diretamente. Repita o teste com a chave removida para conferir a abertura do seletor via **Confirmar**.

Para validar o inventário, o pivô e a cobertura, selecione **Importar do LogHarvest** e importe [fase5-caso-inventario.zip](../fixtures/analysis/fase5-caso-inventario.zip). Se o diálogo de orientação aparecer, clique em **Confirmar** para abrir o seletor. Siga os passos nos [arquivos de exemplo do guia de uso](uso-e-analise.md#arquivos-de-exemplo). Em desktop e tablet, confira a navegação por teclado nas tabelas e nos filtros. Na aba Rede das ferramentas do navegador, a importação deve permanecer local, com requisições apenas para os recursos da aplicação.

O teste de importação em `src/features/log-analysis/workers/read-case.test.ts` cobre os inventários de proteção de endpoint, tráfego do firewall e mapeamentos SMB com dados sintéticos. Para verificar somente o leitor de pacotes, execute `pnpm exec vitest run src/features/log-analysis/workers/read-case.test.ts`.

## Recompilar o leitor EVTX

O build web usa o módulo WebAssembly versionado em `src/features/log-analysis/parsers/evtx-wasm/`. Rust é necessário ao alterar o leitor nativo. O código-fonte em [wasm/evtx/](../wasm/evtx/) usa o crate [evtx 0.15.1](https://crates.io/crates/evtx/0.15.1).

Com Rust instalado, execute:

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.114 --locked
cargo build --manifest-path wasm/evtx/Cargo.toml --target wasm32-unknown-unknown --release --locked
wasm-bindgen --target web --out-dir src/features/log-analysis/parsers/evtx-wasm wasm/evtx/target/wasm32-unknown-unknown/release/evtx_wasm.wasm
```

Inclua os artefatos regenerados na mesma alteração do código Rust e execute `pnpm test` e `pnpm build`.
