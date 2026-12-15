# Sobre Smart Contracts

Rust / Soroban smart contract workspace (`soroban-sdk` v25, `blend-contract-sdk` v2.25.0) targeting `wasm32v1-none`.

## Workspace Crates

```text
contract/
├── Cargo.toml
└── contracts/
    ├── sobre/      # Per-family envelope wallet (envelopes, Earn, Grow, sub-accounts, multi-admin)
    ├── factory/    # SobreFactory — deploys and tracks per-family Sobre instances via deploy_v2
    ├── launcher/   # SobreLauncher — stateless single-tx deploy + Grow/Earn initializer
    └── mock-usdy/  # Testnet MockUSDY stand-in matching Ondo USDY interface (5% simulated linear APY)
```

## Prerequisites

- Rust toolchain (`rustup target add wasm32v1-none`)
- Stellar CLI (`stellar-cli` v26+)

## Testing

```bash
cargo test
```

## Building

```bash
stellar contract build
```

Compiled `.wasm` artifacts are written to `target/wasm32v1-none/release/`:
- `sobre.wasm`
- `sobre_factory.wasm`
- `sobre_launcher.wasm`
- `mock_usdy.wasm`

Note: When invoking `stellar contract` commands against Stellar Testnet, pass explicit `--rpc-url https://soroban-testnet.stellar.org` and `--network-passphrase "Test SDF Network ; September 2015"` flags.
