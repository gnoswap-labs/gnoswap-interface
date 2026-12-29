import { clearSocialLoginData } from "./clear-social-login-data";

const SOCIAL_LOCAL_KEYS = [
  "auth_store",
  "auth_store:session_id",
  "auth_store:access_token",
  "auth_store:id_token",
  "auth_store_namespace:session_id",
  "Web3Auth-state",
  "social-wallet-modal-hide-expires-at",
];
const SOCIAL_SESSION_KEYS = [
  "gnoswap-social-login-type",
  "social-wallet-modal-shown-in-session",
  "adena-sdk-connection-state",
];
const SHARED_SESSION_KEYS = ["account_info", "connected-wallet", "gnoswap-wallet-type"];

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  SOCIAL_LOCAL_KEYS.forEach(key => localStorage.setItem(key, "value"));
  SOCIAL_SESSION_KEYS.forEach(key => sessionStorage.setItem(key, "value"));
  document.cookie = "auth_store:refresh_token=token; Path=/";
  document.cookie = "auth_store_namespace:refresh_token=token==; Path=/";
  document.cookie = "other=kept; Path=/";
  localStorage.setItem("transaction-history", "kept");
  sessionStorage.setItem("session_id", "kept");
});

it.each([
  ["SOCIAL_WALLET", []],
  ["ADENA", SHARED_SESSION_KEYS],
  ["ADENA_MOBILE", SHARED_SESSION_KEYS],
  // An earlier cleanup may have removed the wallet type already.
  [null, ["account_info", "connected-wallet"]],
])("clears social login data for a saved %s session and keeps %j", (walletType, keptSharedKeys) => {
  sessionStorage.setItem("account_info", "{}");
  sessionStorage.setItem("connected-wallet", "connected");
  if (walletType) sessionStorage.setItem("gnoswap-wallet-type", walletType);

  clearSocialLoginData();

  expect(Object.keys(localStorage)).toEqual(["transaction-history"]);
  expect(Object.keys(sessionStorage).sort()).toEqual([...keptSharedKeys, "session_id"].sort());
  expect(document.cookie).toBe("other=kept");
});
