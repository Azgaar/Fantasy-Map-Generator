// These weights only rank offers. Settlement always uses the actual quote.
const risks: Record<string, number> = {
  Ally: 0.01, Vassal: 0.01, Suzerain: 0.01,
  Friendly: 0.02, Neutral: 0.05, Suspicion: 0.12, Rival: 0.12, Enemy: 0.25
};

export function tradePriority(state: number, other: number) {
  const local = !state || !other || state === other;
  const partner = !local && !!pack.states[state]?.tradePartners?.includes(other);
  const relation = pack.states[state]?.diplomacy?.[other] ?? "Neutral";
  const risk = local || partner ? 0 : risks[relation] ?? 0.05;
  return {partner, risk};
}

export function exportScore(net: number, state: number, other: number) {
  const {partner, risk} = tradePriority(state, other);
  return net * (1 - risk) / (partner ? 0.8 : 1);
}

export function importScore(cost: number, state: number, other: number) {
  const {partner, risk} = tradePriority(state, other);
  return cost * (1 + risk) / (partner ? 1.2 : 1);
}
