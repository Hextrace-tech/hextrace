# HEXTRACE

**Launch facts for Ethereum, pinned to a block.** HEXTRACE reads every new Uniswap pool and CCA sale on Ethereum
mainnet, simulates a buy and a sell, and reports what the chain shows: who bought first, what the hook can do, where
the creator's ETH came from. Every fact names the block it was read at and the node that answered, so anyone can ask
the chain the same question. Facts, not verdicts.

- **Website:** https://hextrace.tech
- **Telegram bot:** [@HextraceWatchBot](https://t.me/HextraceWatchBot)
- **Contact:** dev@hextrace.tech

## What is in this repository

| Folder | What it is |
|---|---|
| [`engine/`](engine) | The fact engine: follows new blocks, detects launches (Uniswap v2, v3, v4 and CCA), writes block-pinned reports into SQLite, serves a read-only API, and runs the Telegram bot. TypeScript on Node 22, [viem](https://viem.sh), no framework. |
| [`web/`](web) | The website (Next.js 16): live launches, launch reports, proof cards, docs, and **HEXTRACE Launch**. |
| [`launch/`](launch) | HEXTRACE Launch: the ABIs of the Uniswap contracts it calls, the compiled contracts it deployed, and the deploy scripts. |

## How a report is made

Each fact is one of three states, never a score:

| State | Meaning |
|---|---|
| `read` | Read from the chain at the pinned block. |
| `unknown` | Could not be read (method missing, node down, pattern not found). Never shown as "clear". |
| `revert` | A simulated call reverted; the step and the reason are kept. |

A report holds, among others:

- **Test trade.** A buy, an approve and a sell of 0.05 ETH through Uniswap's Universal Router in `eth_simulateV1`, in the next block and 5, 10 and 20 blocks later. No signature, no funds.
- **Pool.** The active liquidity and the fee at the current price.
- **First three blocks.** The wallets that bought, and their share of the supply.
- **Hook.** The 14 permission flags of a v4 hook address, the hook's code and any proxy.
- **Token.** Its contract code and proxy slots.
- **Funding trail.** Where the creator's first ETH came from, back to a named exchange or bridge when there is one.

## HEXTRACE Launch

HEXTRACE Launch launches a token on Uniswap's own contracts, in one of two ways:

- **Instant launch.** The token trades in the transaction that creates it.
- **Fair launch.** A Continuous Clearing Auction (CCA) sale runs first. If it reaches its target, the money raised becomes a full-range pool. If it misses, every bidder takes back 100% of their ETH.

In both cases the liquidity is locked for good, the swap fees go to the creator, and HEXTRACE takes 0%. Before the creator signs, a **pre-sign check** simulates the exact launch transaction and the first trades.

### Contracts (Ethereum mainnet)

**Uniswap's own contracts**

| Contract | Address |
|---|---|
| LiquidityLauncher v3.2.0 | `0x0000FffFBE8efE702c8703aE3477FF5dE3d319C0` |
| LBPStrategy v4.0.0 | `0x00EEF584dB27dF0Ca0eC54EFDb4Ea360B5cb2000` |
| CCA factory v2.1.0 | `0x000000001F26a0044BaA66024e7b6599c61963F8` |
| UERC20Factory v2.0.0 | `0x000000e200088D55C39a11F609E5F667729ad49b` |

**Deployed by HEXTRACE**

These are Uniswap's liquidity-launcher v3.3.0 code, unchanged, deployed through the public CREATE2 deployer. They have no owner and no admin key.

| Contract | Address | Block |
|---|---|---|
| Creator vault (UERC20BeneficiaryVault) | `0x67C08807cf307ce4ee778d5AABCD25Bf25C666C6` | 26,658,692 |
| FeeSplitter | `0x38b3EAb1Dd9aC3a3089BBC29545F924f33cdd8f1` | 26,658,693 |
| InstantLaunchStrategy | `0x04368ff2083177b1c429a8FEf36Da5CC18E86955` | 26,658,694 |

## Run it

You need Node.js 22 or newer.

```bash
# The engine. Its API runs on :4700; the Telegram bot starts when TELEGRAM_BOT_TOKEN is set.
cd engine
npm ci
cp .env.example .env    # then fill in your own RPC URLs and keys
npm test
npm run serve

# The website, on :4600
cd ../web
npm ci
npm run dev
```

The engine's settings are read from `engine/.env`:

| Setting | What it is |
|---|---|
| `HEXTRACE_RPCS` | Comma-separated Ethereum RPC URLs. Free public ones work. |
| `ETHERSCAN_API_KEY` | Needed for the funding trail. |
| `TELEGRAM_BOT_TOKEN` | Needed for the bot. |
| `HEXTRACE_WEB_URL` | The website's public address, used in the bot's links. |

## Not advice

HEXTRACE reports what the chain shows at a block. It does not say a token is safe, and it does not label people. The decision stays with the reader.

## License

MIT, see [LICENSE](LICENSE). Uniswap's contracts, the paintings and third-party logos keep their own licenses.
