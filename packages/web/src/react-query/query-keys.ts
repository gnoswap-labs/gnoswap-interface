export enum QUERY_KEY {
  // common
  avgBlockTime = "avgBlockTime",
  notifications = "notifications",
  transactionEvents = "transactionEvents",
  createTransactionDocument = "createTransactionDocuments",
  // address
  username = "username",
  accountGnotTokenBalance = "accountGnotTokenBalance",
  // dashboard
  dashboardToken = "dashboardToken",
  dashboardGovernanceOverview = "dashboardGovernanceOverview",
  dashboardTvl = "dashboardTvl",
  dashboardVolume = "dashboardVolume",
  dashboardActivities = "dashboardActivities",
  // governance
  governanceSummary = "governanceSummary",
  governanceMyDelegation = "governanceMyDelegation",
  governanceProposals = "governanceProposals",
  governanceExecutableFunctions = "governanceExecutableFunctions",
  governanceCommunityPoolBalances = "governanceCommunityPoolBalances",
  governanceMyDelegates = "governanceMyDelegates",
  governanceMyUnDelegates = "governanceMyUnDelegates",
  governanceProposalDetails = "governanceProposalDetails",
  governanceProposalParameters = "governanceProposalParameters",
  governanceVerifiedDelegates = "governanceVerifiedDelegates",

  // leaderboard
  leaderboardList = "leaderboardList",
  leaderboardListByAddress = "leaderboardListByAddress",
  updateLeaderboardHiddenState = "updateLeaderboardHiddenState",
  leaderboardNextUpdate = "leaderboardNextUpdate",
  leaderboard = "leaderboard",
  // pools
  pools = "pools",
  rpcPools = "rpcPools",
  poolCreationFee = "poolCreationFee",
  incentiveCreationDeposit = "incentiveCreationDeposit",
  poolDetail = "pool_details",
  prices = "prices",
  incentivizePools = "incentivizePools",
  allowedExternalRewardTokenPaths = "allowed_external_reward_token_paths",
  poolWithdrawalFee = "pool_withdrawal_fee",
  unstakingFee = "unstaking_fee",
  poolStakingList = "pool_staking_list",
  poolStakingSummary = "pool_staking_summary",
  lastedBlockHeight = "lasted_block_height",
  removeExternalIncentive = "remove_external_incentive",
  poolLiquidity = "pool_liquidity",
  poolLiquidityTicks = "pool_liquidity_ticks",
  poolTicks = "pool_ticks",
  poolTickSpacing = "pool_tick_spacing",
  poolSqrtPriceX96 = "pool_sqrt_price_x96",
  poolFromDb = "pool_from_db",
  // positions
  positions = "positions",
  confirmedPositionRemovals = "confirmedPositionRemovals",
  positionRewards = "positionRewards",
  positionSummary = "positionSummary",
  positionHistory = "positionHistory",
  poolPositions = "poolPositions",
  estimateReposition = "estimateReposition",
  positionDetail = "positionDetail",
  // portfolio
  portfolioRewards = "portfolioRewards",
  // swap
  swapHistory = "swap-history",
  // router
  router = "swap-estimate-router",
  swapFee = "swap-fee",
  // token
  tokens = "tokens",
  tradableTokens = "tradable_tokens",
  marketTokens = "market_tokens",
  tokenPrices = "token_prices",
  tokenPricesByPath = "token_prices_by_path",
  tokenDetails = "token_details",
  chain = "chain",
  tokenByPath = "token",
  tokenBalancesByAddress = "balances",
  swapExtensionBalance = "swap_extension_balance",

  // launchpad
  launchpadSummary = "launchpad_summary",
  launchpadActiveProjects = "launchpad_active_projects",
  launchpadProjects = "launchpad_projects",
  launchpadProjectDetails = "launchpad_project_details",
  launchpadParticipationInfos = "launchpad_participation_infos",

  // order
  dcaConfig = "dca_config",
  dcaPair = "dca_pair",
  dcaSchedule = "dca_schedule",
  dcaOrders = "dca_orders",
  dcaOrder = "dca_order",
  dcaExecutions = "dca_executions",
  limitConfig = "limit_config",
  limitOrders = "limit_orders",
  limitMarketPrices = "limit_market_prices",
  limitOrderFills = "limit_order_fills",

  // gas
  gasPrice = "gas_price",

  // faucet
  faucetNativeIsSupported = "faucetNative/isSupported",
  faucetGRC20IsSupported = "faucetGRC20/isSupported",
}
