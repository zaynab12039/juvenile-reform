import { api } from "./client.js";
// Normalizes the API error message.
function describeError(error) {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  const text = raw.trim();
  if (!text) return "The request could not be completed.";
  if (text.startsWith("<")) return "The Points API is not available.";
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed.message === "string" && parsed.message) {
      return parsed.message;
    }
  } catch {
  }
  return text.length > 300 ? `${text.slice(0, 297)}\u2026` : text;
}
// Performs an API request and surfaces a readable error.
async function request(path, options) {
  try {
    return await api(path, options);
  } catch (error) {
    throw new Error(describeError(error));
  }
}
// Builds the query string for the API paths.
function query(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== void 0 && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}
// Fetches the residents list.
export async function fetchResidents() {
  const payload = await request("/residents");
  return Array.isArray(payload?.data) ? payload.data : [];
}
// Fetches the point rules.
export async function fetchPointRules(filters = {}) {
  const payload = await request(`/point-rules${query(filters)}`);
  return payload?.data?.items ?? [];
}
// Fetches the level ladder.
export async function fetchLevels() {
  const payload = await request("/levels");
  return payload?.data?.items ?? [];
}
// Fetches a resident balance.
export async function fetchResidentBalance(residentId) {
  const payload = await request(`/residents/${residentId}/points/balance`);
  return payload?.data ?? null;
}
// Fetches a resident transaction history.
export async function fetchResidentHistory(residentId, filters = {}) {
  const payload = await request(
    `/residents/${residentId}/points/history${query(filters)}`
  );
  return payload?.data?.items ?? [];
}
// Fetches the supervisor approval queue.
export async function fetchPendingDeductions() {
  const payload = await request("/point-transactions/pending");
  return payload?.data?.items ?? [];
}
// Creates a transaction (award or deduction request).
export async function createPointTransaction(input) {
  const body = {
    residentId: input.residentId,
    ruleId: input.ruleId,
    reason: input.reason
  };
  if (input.type) body.type = input.type;
  if (input.points !== void 0) body.points = input.points;
  if (input.incidentId !== void 0) body.incidentId = input.incidentId;
  const payload = await request("/point-transactions", { method: "POST", body });
  return payload?.data ?? null;
}
// Approves a pending deduction.
export async function approveDeduction(transactionId, comment) {
  const payload = await request(`/point-transactions/${transactionId}/approve`, {
    method: "POST",
    body: comment ? { comment } : {}
  });
  return payload?.data ?? null;
}
// Rejects a pending deduction.
export async function rejectDeduction(transactionId, comment) {
  const payload = await request(`/point-transactions/${transactionId}/reject`, {
    method: "POST",
    body: comment ? { comment } : {}
  });
  return payload?.data ?? null;
}
// Fetches the rewards catalogue.
export async function fetchRewards(filters = {}) {
  const payload = await request(`/rewards${query(filters)}`);
  return payload?.data?.items ?? [];
}
// Creates a reward.
export async function createReward(input) {
  const payload = await request("/rewards", {
    method: "POST",
    body: {
      name: input.name,
      description: input.description ?? "",
      costPoints: input.costPoints,
      stock: input.stock ?? null
    }
  });
  return payload?.data?.reward ?? null;
}
// Updates a reward.
export async function updateReward(rewardId, changes) {
  const payload = await request(`/rewards/${rewardId}`, {
    method: "PUT",
    body: changes
  });
  return payload?.data?.reward ?? null;
}
// Deactivates a reward.
export async function deactivateReward(rewardId) {
  const payload = await request(`/rewards/${rewardId}`, { method: "DELETE" });
  return payload?.data?.reward ?? null;
}
// Redeems a reward for a resident.
export async function redeemReward(residentId, rewardId) {
  const payload = await request(
    `/residents/${residentId}/rewards/${rewardId}/redeem`,
    { method: "POST" }
  );
  return payload?.data ?? null;
}
// Fetches a resident redemption history.
export async function fetchRedemptions(residentId) {
  const payload = await request(`/residents/${residentId}/rewards/redemptions`);
  return payload?.data?.items ?? [];
}
