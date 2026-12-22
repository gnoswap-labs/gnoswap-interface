import { getAddressByPackagePath } from "@utils/package-utils";

// Network Config
export const SUPPORT_CHAIN_IDS = process.env.NEXT_PUBLIC_SUPPORT_CHAIN_IDS?.split(",") || [];

export const DEFAULT_CHAIN_NAME = process.env.NEXT_PUBLIC_DEFAULT_CHAIN_NAME || "";
export const DEFAULT_CHAIN_ID = process.env.NEXT_PUBLIC_DEFAULT_CHAIN_ID || "";
export const DEFAULT_CHAIN_RPC_URL = process.env.NEXT_PUBLIC_DEFAULT_CHAIN_RPC_URL || "";
export const DEFAULT_CHAIN_FALLBACK_RPC_URL = process.env.NEXT_PUBLIC_DEFAULT_CHAIN_FALLBACK_RPC_URL || undefined;
export const DEFAULT_CHAIN_WS_URL = process.env.NEXT_PUBLIC_DEFAULT_CHAIN_WS_URL || "";
export const DEFAULT_CHAIN_API_URL = process.env.NEXT_PUBLIC_DEFAULT_CHAIN_API_URL || "";
export const DEFAULT_CHAIN_ROUTER_URL = process.env.NEXT_PUBLIC_DEFAULT_CHAIN_ROUTER_URL || "";
export const DEFAULT_CHAIN_SCANNER_URL = process.env.NEXT_PUBLIC_DEFAULT_CHAIN_SCANNER_URL || "";

// Contract Config
export const WRAPPED_GNOT_PATH = process.env.NEXT_PUBLIC_WRAPPED_GNOT_PATH || "gno.land/r/gnoland/wugnot.wugnot";
export const WRAPPED_GNOT_PACKAGE_PATH =
  process.env.NEXT_PUBLIC_WRAPPED_GNOT_PACKAGE_PATH || "gno.land/r/gnoland/wugnot";
export const GNS_TOKEN_PATH = process.env.NEXT_PUBLIC_GNS_TOKEN_PATH || "";
export const XGNS_TOKEN_PATH = process.env.NEXT_PUBLIC_XGNS_TOKEN_PATH || "";

export const PACKAGE_ROUTER_PATH = process.env.NEXT_PUBLIC_PACKAGE_ROUTER_PATH || "";
export const PACKAGE_ROUTER_ADDRESS = getAddressByPackagePath(PACKAGE_ROUTER_PATH);

export const PACKAGE_POOL_PATH = process.env.NEXT_PUBLIC_PACKAGE_POOL_PATH || "";
export const PACKAGE_POOL_ADDRESS = getAddressByPackagePath(PACKAGE_POOL_PATH);

export const PACKAGE_POSITION_PATH = process.env.NEXT_PUBLIC_PACKAGE_POSITION_PATH || "";
export const PACKAGE_POSITION_ADDRESS = getAddressByPackagePath(PACKAGE_POSITION_PATH);

export const PACKAGE_STAKER_PATH = process.env.NEXT_PUBLIC_PACKAGE_STAKER_PATH || "";
export const PACKAGE_STAKER_ADDRESS = getAddressByPackagePath(PACKAGE_STAKER_PATH);

export const PACKAGE_REFERRAL_PATH = process.env.NEXT_PUBLIC_PACKAGE_REFERRAL_PATH || "";
export const PACKAGE_REFERRAL_ADDRESS = getAddressByPackagePath(PACKAGE_REFERRAL_PATH);

export const PACKAGE_NFT_PATH = process.env.NEXT_PUBLIC_PACKAGE_NFT_PATH || "";

export const PACKAGE_COMMON_PATH = process.env.NEXT_PUBLIC_PACKAGE_COMMON_PATH || "gno.land/r/gnoswap/common";

/** GRC20 registry realm used by `MsgRun` messages to move token balances. */
export const PACKAGE_GRC20_REGISTRY_PATH =
  process.env.NEXT_PUBLIC_PACKAGE_GRC20_REGISTRY_PATH || "gno.land/r/nt/grc20reg/v0";

export const PACKAGE_GOVERNANCE_PATH = process.env.NEXT_PUBLIC_PACKAGE_GOVERNANCE_PATH || "";

export const PACKAGE_GOVERNANCE_STAKER_PATH = process.env.NEXT_PUBLIC_PACKAGE_GOVERNANCE_STAKER_PATH || "";

export const PACKAGE_GOVERNANCE_STAKER_ADDRESS = getAddressByPackagePath(PACKAGE_GOVERNANCE_STAKER_PATH);

export const PACKAGE_LAUNCHPAD_PATH = process.env.NEXT_PUBLIC_PACKAGE_LAUNCHPAD_PATH || "";

export const PACKAGE_LAUNCHPAD_ADDRESS = getAddressByPackagePath(PACKAGE_LAUNCHPAD_PATH);

export const PACKAGE_DCA_ORDER_PATH = process.env.NEXT_PUBLIC_PACKAGE_DCA_ORDER_PATH || "";

export const PACKAGE_DCA_ORDER_ADDRESS = getAddressByPackagePath(PACKAGE_DCA_ORDER_PATH);

export const PACKAGE_LIMIT_ORDER_PATH = process.env.NEXT_PUBLIC_PACKAGE_LIMIT_ORDER_PATH || "";

export const PACKAGE_LIMIT_ORDER_ADDRESS = getAddressByPackagePath(PACKAGE_LIMIT_ORDER_PATH);

// Webpage Config
export const BLOCKED_PAGES = process.env.NEXT_PUBLIC_BLOCKED_PAGES?.split(",") || [];
export const REPOSITION_ENABLED = process.env.NEXT_PUBLIC_REPOSITION_ENABLED !== "false";
export const GNOSCAN_OFFICIAL_CHAIN_IDS = process.env.NEXT_PUBLIC_GNOSCAN_OFFICIAL_CHAIN_IDS?.split(",") || [];
export const UMAMI_SCRIPT_URL = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL;
export const UMAMI_WEBSITE_ID = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
export const ALLOWED_DOMAINS = process.env.NEXT_PUBLIC_ALLOWED_DOMAINS?.split(",") || [];

// Adena Mobile Config
/** Relay shared with the wallet: the SDK's production relay unless set, e.g. to the relay of QA wallets. */
export const ADENA_MOBILE_RELAY_URL = process.env.NEXT_PUBLIC_ADENA_MOBILE_RELAY_URL || undefined;
/** Site address shown by the wallet. The page's own origin unless set; an http page (local development) needs one. */
export const ADENA_MOBILE_DAPP_URL = process.env.NEXT_PUBLIC_ADENA_MOBILE_DAPP_URL || undefined;

// Social Wallet Config
export const SOCIAL_WALLET_WEB3AUTH_CLIENT_ID = process.env.NEXT_PUBLIC_SOCIAL_WALLET_WEB3AUTH_CLIENT_ID || "";
export const SOCIAL_WALLET_AUTH_CLIENT_ID = process.env.NEXT_PUBLIC_SOCIAL_WALLET_AUTH_CLIENT_ID || "";
export const SOCIAL_WALLET_GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_SOCIAL_WALLET_GOOGLE_CLIENT_ID || "";
export const SOCIAL_WALLET_AUTH_DOMAIN = process.env.NEXT_PUBLIC_SOCIAL_WALLET_AUTH_DOMAIN || "";
export const SOCIAL_WALLET_GOOGLE_VERIFIER = process.env.NEXT_PUBLIC_SOCIAL_WALLET_GOOGLE_VERIFIER || "";
export const SOCIAL_WALLET_TWITTER_VERIFIER = process.env.NEXT_PUBLIC_SOCIAL_WALLET_TWITTER_VERIFIER || "";
export const SOCIAL_WALLET_EMAIL_VERIFIER = process.env.NEXT_PUBLIC_SOCIAL_WALLET_EMAIL_VERIFIER || "";
