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
    contractId: "CDMWE2ASKZMBTF4UF643SO3S6MQ2FXKQ4GG6NXJU5FXHHTZ24I4K67XM",
    wasmSizeBytes: 28856,
  },
  multisigAccount: {
    contractId: "CCV6PJF2GTKY7ZA64PBUH7Z2NAIGTGRG3A4F4OD2IBEF2HV24LHMLIAM",
    wasmSizeBytes: 6391,
    linkedCommitteeId: 2,
  },
  proofTxs: [
    {
      label: "Committee #1 · Cartel Betrayal: Froze 30 XLM Treasury, Slashed 20 XLM Cartel, Locked 16 XLM Stealth",
      hash: "74ddeaa9290f5b7f7e22cf492e69f3fe51f557a0da01f7768e809f412dfebea8",
      ledger: 6432483,
    },
    {
      label: "Committee #1 · Anonymous Whistleblower claimed 16.00 XLM via Native Protocol 25 BN254 G1 MSM!",
      hash: "afb6279ebe24d73c24f792a382b90213387d1a5f4900d73c91260442c9b2958c",
      ledger: 6432484,
    },
    {
      label: "v2.0 Committee #2 · LIVE SEP-40 Oracle Price Equivocation Slash (BLND/USDC $0.14 vs $14.00) + Atomic Multisig Freeze!",
      hash: "48ad589ef69fe8fd91c61fa7a90e4f9b71b85f795e142551eef86b938d8906f6",
      ledger: 6432489,
    },
    {
      label: "v2.0 Committee #2 · Anonymous Oracle Whistleblower claimed 6.40 XLM via BN254 G1 Pedersen Opening!",
      hash: "68082bdd4c7f5203da44ad58f01903756308f051b5178612cc75a3453ff58ce3",
      ledger: 6432490,
    },
    {
      label: "Committee #3 · Active Live Judge Interactive Bribe & SEP-40 Oracle Arena deployed",
      hash: "1d2e14a8e9fae110db4fe8b73aab1627dfc6cc0ee3ead503e9011337de985003",
      ledger: 6432491,
    },
  ],
} as const;
