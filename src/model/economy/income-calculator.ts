export type IncomeAmounts = {
  productBase: number;
  taxesBase: number;
  productRate: number;
  taxRate: number;
  productIncome: number;
  taxIncome: number;
  monthly: number;
};

// Campaign payouts only. Apply once per local row before summing descendants.
// Aurora 00-52 legacy treasury / starting workshop product across the same
// 28 trading states with output: 408977.37 / 56405.23. Never rebase each month.
export const PAYOUT_MULTIPLIER = 7.25;

const COPPER_PER_SILVER = 100;
const COPPER_PER_GOLD = 10000;

export function formatRpCoins(goldCoins: number): string {
  if (!Number.isFinite(goldCoins)) return "0 м.";
  let copperCoins = Math.round(Math.abs(goldCoins) * COPPER_PER_GOLD);
  const gold = Math.floor(copperCoins / COPPER_PER_GOLD);
  copperCoins %= COPPER_PER_GOLD;
  const silver = Math.floor(copperCoins / COPPER_PER_SILVER);
  const copper = copperCoins % COPPER_PER_SILVER;
  const formatCount = (count: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(count);
  const denominations = [
    gold ? `${formatCount(gold)} з.` : "",
    silver ? `${formatCount(silver)} с.` : "",
    copper ? `${formatCount(copper)} м.` : ""
  ].filter(Boolean);
  return `${goldCoins < 0 ? "−" : ""}${denominations.join(" ") || "0 м."}`;
}

export function calculateIncomeAmounts(
  productBase: number,
  taxesBase: number,
  productRate: number,
  taxRate: number
): IncomeAmounts {
  const productIncome = productBase * productRate * PAYOUT_MULTIPLIER;
  const taxIncome = taxesBase * taxRate;
  return {
    productBase,
    taxesBase,
    productRate,
    taxRate,
    productIncome,
    taxIncome,
    // One economy run represents a game month in the Renaissance campaign.
    monthly: productIncome + taxIncome
  };
}

export type IncomeTreeNode = {
  name: string;
  kind: string;
  parent: string;
  productBase: number;
  productSource: string;
  productRate: number;
  taxesBase: number;
  taxSource: string;
  taxRate: number;
  explanation: string;
  details?: string[];
  children: IncomeTreeNode[];
};

export type IncomeTreeResult = {
  node: IncomeTreeNode;
  own: IncomeAmounts;
  total: IncomeAmounts;
  children: IncomeTreeResult[];
};

export function getTaxSettlementRecipient(
  traderId: number,
  traderStateId: number,
  taxStateId: number,
  marketCenterBurgId: number
): number {
  return traderStateId === taxStateId ? traderId : marketCenterBurgId;
}

export function calculateIncomeTree(node: IncomeTreeNode): IncomeTreeResult {
  const own = calculateIncomeAmounts(node.productBase, node.taxesBase, node.productRate, node.taxRate);
  const children = node.children.map(child => calculateIncomeTree(child));
  const total = children.reduce(
    (sum, child) => ({
      productBase: sum.productBase + child.total.productBase,
      taxesBase: sum.taxesBase + child.total.taxesBase,
      productRate: 0,
      taxRate: 0,
      productIncome: sum.productIncome + child.total.productIncome,
      taxIncome: sum.taxIncome + child.total.taxIncome,
      monthly: sum.monthly + child.total.monthly
    }),
    own
  );
  return { node, own, total, children };
}
