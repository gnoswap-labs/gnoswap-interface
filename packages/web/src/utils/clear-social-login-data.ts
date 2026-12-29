import { ACCOUNT_SESSION_INFO_KEY, GNOSWAP_WALLET_TYPE_KEY, GNOWSWAP_CONNECTED_KEY } from "@states/common";

// Web3Auth keeps its tokens under "auth_store:*", or "auth_store_<namespace>:*", in localStorage and cookies.
const WEB3AUTH_KEY_PREFIXES = ["auth_store", "Web3Auth-"];
const isWeb3AuthKey = (key: string) => WEB3AUTH_KEY_PREFIXES.some(prefix => key.startsWith(prefix));

const SOCIAL_SESSION_KEYS = [
  "gnoswap-social-login-type",
  "social-wallet-modal-shown-in-session",
  "adena-sdk-connection-state",
];

/** Removes everything the retired social login left in the browser. Sessions of other wallets are kept. */
export function clearSocialLoginData() {
  Object.keys(localStorage)
    .filter(isWeb3AuthKey)
    .forEach(key => localStorage.removeItem(key));
  localStorage.removeItem("social-wallet-modal-hide-expires-at");
  document.cookie
    .split("; ")
    .map(cookie => cookie.split("=")[0])
    .filter(isWeb3AuthKey)
    .forEach(name => {
      document.cookie = `${name}=; Path=/; Max-Age=0`;
    });
  SOCIAL_SESSION_KEYS.forEach(key => sessionStorage.removeItem(key));

  // Adena uses these keys too, so they are cleared only when a social wallet wrote them.
  if (sessionStorage.getItem(GNOSWAP_WALLET_TYPE_KEY) === "SOCIAL_WALLET") {
    [ACCOUNT_SESSION_INFO_KEY, GNOWSWAP_CONNECTED_KEY, GNOSWAP_WALLET_TYPE_KEY].forEach(key =>
      sessionStorage.removeItem(key),
    );
  }
}
