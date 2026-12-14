import { GnoProvider } from "@gnolang/gno-js-client";
import { PACKAGE_COMMON_PATH } from "@constants/environment.constant";
import { evaluateExpressionToIntegerString } from "@utils/rpc-utils";

export async function getGRC20Allowance(
  gnoProvider: Pick<GnoProvider, "evaluateExpression">,
  tokenKey: string,
  owner: string,
  spender: string,
): Promise<bigint | null> {
  const expression = `Allowance(${JSON.stringify(tokenKey)}, ${JSON.stringify(owner)}, ${JSON.stringify(spender)})`;
  try {
    const response = await gnoProvider.evaluateExpression(PACKAGE_COMMON_PATH, expression);
    const amount = evaluateExpressionToIntegerString(response);
    return amount === null ? null : BigInt(amount);
  } catch (error) {
    console.log(error);
    return null;
  }
}
