export const DEPLOYMENT = {
  version: "2.0.0",
  network: "Stellar Protocol 30 Testnet",
  rpcUrl: "https://soroban-testnet.stellar.org",
  mainnetHorizonUrl: "https://horizon.stellar.org",
  xlmSacAddress: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  funderAddress: "GDB2OET2UCBNNMNBL6YJI767FAU4H4M5ACVXYEHBB3YAWSV3NHIPIVNH",
  guardianAddress: "GBSSUTZRKW3DWVIR3H24E4MKDHV7VH4KYOSXQPUPYY4RPRIVXQ7I23EU",
  anonClaimerAddress: "GA5EJV4MTL2ETOFK7SGW5SY4IY2X5KMHOCUH66GPOIWRH27ZADC32UQ5",
  attackerDestAddress: "GCO5ZFTGYLWGGH2PSPPGN7QIW46NBTQFIOZUHDYWYXIQLFO3JKC7HTLA",
  publicDemoSigners: [
    {
      index: 0,
      label: "Signer #0 (Bridge Validator Alpha)",
      publicKey: "GD5LB3OAGFJCGGQ5WDNZBWX46WJXRIVAG46Y6KGWAYUE3YL7KIYTAHZW",
      secretKey: "SALIIV3ZPZBR2OF2UPE7ZQG3E6Q6WOHYNB2WL3SNIVWHAXDCF65W23TO",
    },
    {
      index: 1,
      label: "Signer #1 (Bridge Validator Beta)",
      publicKey: "GDEXNDGVDD7UFWCJZGRCNDAD5FDIPTG2BBIZKQS4ACQPYKQWZYHQWLOD",
      secretKey: "SD2VRYCDGRXTBAQEAHJOUQ4XHYIW74U6RYVKWLYY6K3CZPITQGZAXG4J",
    },
    {
      index: 2,
      label: "Signer #2 (SEP-40 Oracle Guard Gamma)",
      publicKey: "GCRLJUWI65SVYC23CXSMUY3VX3BRQW5GG7IRGLZV5KNVVFXWBP67GRNJ",
      secretKey: "SBLIGRHK5VFMF2KJ2QY7FCPINZYZULAM3YRYNQ773H5MXELQHQWXM4EM",
    },
  ],
  contract: {
    contractId: "CAQOA5G6K7GSCDFS3YCSICNBOUYX2CT5RVWIJAOBLBGCJUCICYJK6JQR",
    wasmSizeBytes: 28856,
  },
  multisigAccount: {
    contractId: "CCVG4MH7LROR2JIYBDTRCB7UF7HF24VJQEXVC5NP3V77G6UXDHJH55YY",
    wasmSizeBytes: 6391,
    linkedCommitteeId: 2,
  },
  proofTxs: [
    {
      label: "Committee #1 · Cartel Betrayal: Froze 30 XLM Treasury, Slashed 20 XLM Cartel, Locked 16 XLM Stealth",
      hash: "ad34266f3c578316fe009e9467cfc348c518f384bf3153db6ce8aeedd54b362a",
      ledger: 6432791,
    },
    {
      label: "Committee #1 · Anonymous Whistleblower claimed 16.00 XLM via Native Protocol 25 BN254 G1 MSM!",
      hash: "7cc25f779d9dde8e2b0d073b62452282593b5090c3c153b28047cf5da977fd4c",
      ledger: 6432792,
    },
    {
      label: "v2.0 Committee #2 · LIVE SEP-40 Oracle Price Equivocation Slash (BLND/USDC $0.14 vs $14.00) + Atomic Multisig Freeze!",
      hash: "f97967bd832adc4d4caf01abd40fcd303a5ac098dfdba41319e68c93ca696715",
      ledger: 6432797,
    },
    {
      label: "v2.0 Committee #2 · Anonymous Oracle Whistleblower claimed 6.40 XLM via BN254 G1 Pedersen Opening!",
      hash: "4b9e9ab8aef7dbcf1ac257458d18198ddbb1b073b0111cd39b89f1f28a28face",
      ledger: 6432798,
    },
    {
      label: "Committee #3 · Active Live Judge Interactive Bribe & SEP-40 Oracle Arena deployed",
      hash: "972c5377a4cf7bcf00f4474fb5039d8634a92077f4bca9b3326b67238f82d144",
      ledger: 6432799,
    },
  ],
} as const;
