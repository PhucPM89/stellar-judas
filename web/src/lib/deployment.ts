export const DEPLOYMENT = {
  version: "1.0.0",
  network: "Stellar Protocol 30 Testnet",
  rpcUrl: "https://soroban-testnet.stellar.org",
  mainnetHorizonUrl: "https://horizon.stellar.org",
  xlmSacAddress: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  funderAddress: "GDB2OET2UCBNNMNBL6YJI767FAU4H4M5ACVXYEHBB3YAWSV3NHIPIVNH",
  guardianAddress: "GBSSUTZRKW3DWVIR3H24E4MKDHV7VH4KYOSXQPUPYY4RPRIVXQ7I23EU",
  anonClaimerAddress: "GA5EJV4MTL2ETOFK7SGW5SY4IY2X5KMHOCUH66GPOIWRH27ZADC32UQ5",
  attackerDestAddress: "GCO5ZFTGYLWGGH2PSPPGN7QIW46NBTQFIOZUHDYWYXIQLFO3JKC7HTLA",
  // INTENTIONALLY PUBLIC TESTNET DEMO COMMITTEE KEYS — ZERO PRIVILEGE — LIVE INTERACTIVE ARENA ONLY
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
      label: "Signer #2 (Oracle Guard Gamma)",
      publicKey: "GCRLJUWI65SVYC23CXSMUY3VX3BRQW5GG7IRGLZV5KNVVFXWBP67GRNJ",
      secretKey: "SBLIGRHK5VFMF2KJ2QY7FCPINZYZULAM3YRYNQ773H5MXELQHQWXM4EM",
    },
  ],
  contract: {
    contractId: "CCIIMSQKGQJA4HWRGYIFZYMRNK7YM3BUA4YHY44DDN2MSOWB7MDF4ZWE",
    wasmSizeBytes: 23049,
  },
  proofTxs: [
    {
      label: "Committee #1 (2-of-3 Bridge · 30 XLM Bonds + 30 XLM Treasury) deployed",
      hash: "b8038d97e82a4adbc66e0bd88cb90763f5fef8e6a5c59d819c077d37bebef253",
      ledger: 6418997,
    },
    {
      label: "Judas Betrayal on #1: Froze 30 XLM Treasury, Slashed 20 XLM Cartel, Locked 16 XLM in BN254 Stealth Commitment",
      hash: "b239b13746088122c6749792511e16e23108b473d620e982720401b1a151aa36",
      ledger: 6418999,
    },
    {
      label: "Anonymous Whistleblower claimed 16.00 XLM from zero-history wallet via Protocol 25 BN254 G1 MSM!",
      hash: "e4e0bbdadf9bc44dee48d83467947e48e7a4e66a567d868dbe7c5bce6d386cd5",
      ledger: 6419000,
    },
    {
      label: "Oracle Double-Sign Equivocation Slash on #2: Signer #2 slashed 5 XLM (4 XLM BN254 Stealth Bounty)",
      hash: "cd724590cb00dd25e40af4eeb682a7ca3edb008af7656330a09a65185cfda035",
      ledger: 6419003,
    },
    {
      label: "Committee #3 (Live Judge Interactive Bribe & Betrayal Arena) deployed",
      hash: "721da816c65665f37c44848b7779675cb0937f0451948d163bde9dda12fd0918",
      ledger: 6419004,
    },
  ],
} as const;
