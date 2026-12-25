export const DEPLOYMENT = {
  version: "3.0.0",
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
    contractId: "CDFNGNTPKDOAEE4ME4J3WM5UTJBSVA333FEWOTPVXFRB5ROKHAYI2UEE",
    wasmSizeBytes: 40931,
  },
  multisigAccount: {
    contractId: "CBRCKKARRU3MAYMW4FEBESSNFTD5J6CG4IGFH5UBGS34PCLJHO2Z2KXL",
    wasmSizeBytes: 6391,
    linkedCommitteeId: 2,
  },
  proofTxs: [
    {
      label: "Committee #1 · Cartel Betrayal: Froze 30 XLM Treasury, Slashed 20 XLM Cartel, Locked 16 XLM Stealth",
      hash: "45bc23b222e3189edbdcd9685a9ccd917dbb5028ff4c5ede8825963076ec3557",
      ledger: 6433300,
    },
    {
      label: "Committee #1 · Anonymous Whistleblower claimed 16.00 XLM via Native Protocol 25 BN254 G1 MSM!",
      hash: "8ed1534cd7804f2133e5eb202291f1bb9fccd7f9bf706bbce3a21a902f6e9625",
      ledger: 6433301,
    },
    {
      label: "v2.0 Committee #2 · LIVE SEP-40 Oracle Equivocation Slash (BLND/USDC $0.14 vs $14.00) + Atomic Multisig Freeze!",
      hash: "a08f9cc0e6211aa614b04fdb32069d4b3e809c938806c513ce832b833d9cc03c",
      ledger: 6433306,
    },
    {
      label: "v3.0 Committee #3 · LIVE YieldBlox Single-Price Outlier Slash (BLND/USDC $10.00 = 98x EWMA) + Circuit-Breaker Tripped!",
      hash: "07fc4b0cd322b43af4d66545f20fcffad2e42949f24a7a3f7bcd3f517cc53626",
      ledger: 6433312,
    },
    {
      label: "v3.0 Committee #3 · Front-Run-Proof Relayer-Sponsored BN254-G1 Schnorr Claim (7.80 XLM + 0.20 XLM Relayer, 0 Secret On-Chain!)",
      hash: "1015e0e3e3365a8c2cbc47b5a163ffda43e0510254d96ee0b29cabd8038f5bcc",
      ledger: 6433313,
    },
  ],
} as const;
