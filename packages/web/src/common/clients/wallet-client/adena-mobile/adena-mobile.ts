import { AdenaMobile } from "@adena-wallet/sdk/mobile";

import { ADENA_MOBILE_DAPP_URL, ADENA_MOBILE_RELAY_URL, DEFAULT_CHAIN_ID } from "@constants/environment.constant";

let adenaMobile: AdenaMobile | null = null;

/** One connection to the wallet per page. Browser only. */
export const getAdenaMobile = (): AdenaMobile => {
  if (!adenaMobile) {
    const url = ADENA_MOBILE_DAPP_URL ?? window.location.origin;
    adenaMobile = new AdenaMobile({
      relayUrl: ADENA_MOBILE_RELAY_URL,
      dapp: { name: "GnoSwap", url, icon: `${url}/apple-icon.png` },
    });
  }
  return adenaMobile;
};

/** Whether a session of an earlier visit, or of another tab, still works for this deployment's chain. */
export const hasAdenaMobileSession = (): boolean => {
  const mobile = getAdenaMobile();
  mobile.start();
  const { account } = mobile.getState();
  return account !== null && account.chainId === DEFAULT_CHAIN_ID;
};
