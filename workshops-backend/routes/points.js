"use strict";
const express = require("express");
const pool = require("../db");
const router = express.Router();
const ROLES = Object.freeze({
  SYSTEM_ADMIN: "system_admin",
  CENTER_MANAGER: "center_manager",
  EDUCATION_STAFF: "education_staff",
  WORKSHOP_TRAINER: "workshop_trainer",
  SOCIAL_WORKER: "social_worker",
  SUPERVISION_STAFF: "supervision_staff",
  MEDICAL_STAFF: "medical_staff",
  IOT_DEVICE: "iot_device"
});
const ROLE_ALIASES = Object.freeze({
  admin: ROLES.SYSTEM_ADMIN,
  system_admin: ROLES.SYSTEM_ADMIN,
  administrator: ROLES.SYSTEM_ADMIN,
  supervisor: ROLES.CENTER_MANAGER,
  center_manager: ROLES.CENTER_MANAGER,
  management_supervisor: ROLES.CENTER_MANAGER,
  manager: ROLES.CENTER_MANAGER,
  educator: ROLES.EDUCATION_STAFF,
  education: ROLES.EDUCATION_STAFF,
  education_staff: ROLES.EDUCATION_STAFF,
  trainer: ROLES.WORKSHOP_TRAINER,
  workshop_trainer: ROLES.WORKSHOP_TRAINER,
  social: ROLES.SOCIAL_WORKER,
  social_worker: ROLES.SOCIAL_WORKER,
  supervision: ROLES.SUPERVISION_STAFF,
  supervision_staff: ROLES.SUPERVISION_STAFF,
  medical: ROLES.MEDICAL_STAFF,
  medical_staff: ROLES.MEDICAL_STAFF,
  iot: ROLES.IOT_DEVICE,
  iot_device: ROLES.IOT_DEVICE
});
const ROLE_LABELS = Object.freeze({
  [ROLES.SYSTEM_ADMIN]: "Administrator",
  [ROLES.CENTER_MANAGER]: "Supervisor",
  [ROLES.EDUCATION_STAFF]: "Educator",
  [ROLES.WORKSHOP_TRAINER]: "Trainer",
  [ROLES.SOCIAL_WORKER]: "Social worker",
  [ROLES.SUPERVISION_STAFF]: "Supervision",
  [ROLES.MEDICAL_STAFF]: "Medical",
  [ROLES.IOT_DEVICE]: "IoT device"
});
// Normalizes a role value to its canonical name.
function normalizeRole(value) {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!key) return null;
  return ROLE_ALIASES[key] || key;
}
const MODULE_DENIED_ROLES =  new Set([
  ROLES.MEDICAL_STAFF,
  ROLES.IOT_DEVICE
]);
const READ_ROLES =  new Set([
  ROLES.SYSTEM_ADMIN,
  ROLES.CENTER_MANAGER,
  ROLES.EDUCATION_STAFF,
  ROLES.WORKSHOP_TRAINER,
  ROLES.SOCIAL_WORKER,
  ROLES.SUPERVISION_STAFF
]);
const AWARD_ROLES =  new Set([
  ROLES.SYSTEM_ADMIN,
  ROLES.CENTER_MANAGER,
  ROLES.EDUCATION_STAFF,
  ROLES.WORKSHOP_TRAINER,
  ROLES.SOCIAL_WORKER,
  ROLES.SUPERVISION_STAFF
]);
const DEDUCTION_REQUEST_ROLES =  new Set([
  ROLES.SYSTEM_ADMIN,
  ROLES.CENTER_MANAGER,
  ROLES.EDUCATION_STAFF,
  ROLES.WORKSHOP_TRAINER,
  ROLES.SUPERVISION_STAFF
]);
const TRANSACTION_WRITE_ROLES =  new Set([
  ...AWARD_ROLES,
  ...DEDUCTION_REQUEST_ROLES
]);
const APPROVAL_ROLES =  new Set([
  ROLES.CENTER_MANAGER
]);
const CATALOGUE_WRITE_ROLES =  new Set([
  ROLES.CENTER_MANAGER,
  ROLES.SYSTEM_ADMIN
]);
const REDEEM_ROLES =  new Set([
  ROLES.CENTER_MANAGER
]);
const TRANSACTION_TYPES =  new Set(["AWARD", "DEDUCTION", "REDEMPTION", "ADJUSTMENT"]);
const TRANSACTION_STATUSES =  new Set(["PENDING", "APPROVED", "REJECTED"]);
const MONTHS = Object.freeze([
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec"
]);
class ApiError extends Error {
  
  // ApiError: sets name, status and code.
  constructor(status, code, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}
// Bad request error.
const badRequest = (code, message) => new ApiError(400, code, message);
// Forbidden error.
const forbidden = (code, message) => new ApiError(403, code, message);
// Not found error.
const notFound = (code, message) => new ApiError(404, code, message);
// Conflict error.
const conflict = (code, message) => new ApiError(409, code, message);
// Unprocessable entity error.
const unprocessable = (code, message) => new ApiError(422, code, message);
// Returns the current ISO-8601 timestamp.
const nowIso = () => ( new Date()).toISOString();
// Sends a success response.
function ok(res, data, status = 200) {
  return res.status(status).json({ data, timestamp: nowIso() });
}
// Sends an error in the consistent envelope.
function fail(res, status, code, message) {
  const req = res.req;
  return res.status(status).json({
    code,
    message,
    timestamp: nowIso(),
    path: req && (req.originalUrl || req.url) || ""
  });
}
// Wraps an async handler so rejections reach the error handler.
function asyncRoute(handler) {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
// Reads req.body as a plain object.
function readBody(req) {
  const body = req.body;
  if (body === void 0 || body === null) return {};
  if (typeof body !== "object" || Array.isArray(body)) {
    throw badRequest("INVALID_BODY", "Request body must be a JSON object.");
  }
  return body;
}
// Converts a number or numeric string to an integer.
function toInteger(value) {
  if (typeof value === "number") {
    return Number.isInteger(value) ? value : Number.NaN;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isInteger(parsed) ? parsed : Number.NaN;
  }
  return Number.NaN;
}
// Validates a positive integer id.
function parseId(value, field) {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && /^[1-9]\d*$/.test(value.trim())) {
    return Number(value.trim());
  }
  throw badRequest("INVALID_ID", `${field} must be a positive integer.`);
}
// Parses an optional positive integer id.
function parseOptionalId(value, field) {
  if (value === void 0 || value === null || value === "") return null;
  return parseId(value, field);
}
// Validates a non-empty reason (min 5 chars).
function requireReason(value) {
  if (typeof value !== "string" || value.trim() === "") {
    throw badRequest("REASON_REQUIRED", "A non-empty reason is required.");
  }
  const reason = value.trim();
  if (reason.length < 5) {
    throw badRequest("REASON_TOO_SHORT", "The reason must be at least 5 characters long.");
  }
  if (reason.length > 500) {
    throw badRequest("REASON_TOO_LONG", "The reason must be 500 characters or fewer.");
  }
  return reason;
}
// Parses an optional boolean query value.
function parseOptionalBoolean(value, field) {
  if (value === void 0 || value === null || value === "") return null;
  if (value === "true" || value === true) return true;
  if (value === "false" || value === false) return false;
  throw badRequest("INVALID_QUERY", `${field} must be 'true' or 'false'.`);
}
// Validates a transaction type value.
function parseTransactionType(value) {
  if (typeof value !== "string" || !TRANSACTION_TYPES.has(value)) {
    throw badRequest(
      "INVALID_TYPE",
      "type must be 'AWARD', 'DEDUCTION', 'REDEMPTION' or 'ADJUSTMENT'."
    );
  }
  return value;
}
// Parses an optional decision comment.
function parseDecisionComment(value) {
  if (value === void 0 || value === null) return null;
  if (typeof value !== "string") {
    throw badRequest("INVALID_COMMENT", "decisionComment must be a string.");
  }
  const comment = value.trim();
  if (comment === "") return null;
  if (comment.length > 500) {
    throw badRequest("INVALID_COMMENT", "decisionComment must be 500 characters or fewer.");
  }
  return comment;
}
// Validates and normalizes reward input.
function parseRewardInput(body, config = {}) {
  const partial = config.partial === true;
  // Checks whether the body has the given key.
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);
  const fields = {};
  if (!partial || has("name")) {
    if (typeof body.name !== "string" || body.name.trim() === "") {
      throw badRequest("INVALID_NAME", "Reward name is required.");
    }
    const name = body.name.trim();
    if (name.length > 120) {
      throw badRequest("INVALID_NAME", "Reward name must be 120 characters or fewer.");
    }
    fields.name = name;
  }
  if (!partial || has("description")) {
    const raw = body.description === void 0 || body.description === null ? "" : body.description;
    if (typeof raw !== "string" || raw.length > 500) {
      throw badRequest(
        "INVALID_DESCRIPTION",
        "Reward description must be a string of 500 characters or fewer."
      );
    }
    fields.description = raw.trim();
  }
  if (!partial || has("costPoints")) {
    const costPoints = toInteger(body.costPoints);
    if (!Number.isInteger(costPoints) || costPoints <= 0) {
      throw badRequest("INVALID_COST_POINTS", "costPoints must be a positive integer.");
    }
    fields.costPoints = costPoints;
  }
  if (!partial || has("stock")) {
    if (body.stock === void 0 || body.stock === null || body.stock === "") {
      fields.stock = null;
    } else {
      const stock = toInteger(body.stock);
      if (!Number.isInteger(stock) || stock < 0) {
        throw badRequest("INVALID_STOCK", "stock must be a non-negative integer or null.");
      }
      fields.stock = stock;
    }
  }
  if (partial && has("active")) {
    if (typeof body.active !== "boolean") {
      throw badRequest("INVALID_ACTIVE_FLAG", "active must be a boolean.");
    }
    fields.active = body.active;
  }
  if (partial && Object.keys(fields).length === 0) {
    throw badRequest("INVALID_BODY", "No updatable reward fields were provided.");
  }
  return fields;
}
// Parses transaction list filters.
function parseTransactionFilters(query = {}) {
  const filters = {};
  if (query.residentId !== void 0) {
    filters.residentId = parseId(query.residentId, "residentId");
  }
  if (query.ruleId !== void 0) {
    filters.ruleId = parseId(query.ruleId, "ruleId");
  }
  if (query.rewardId !== void 0) {
    filters.rewardId = parseId(query.rewardId, "rewardId");
  }
  if (query.type !== void 0) {
    if (typeof query.type !== "string" || !TRANSACTION_TYPES.has(query.type)) {
      throw badRequest(
        "INVALID_TYPE_FILTER",
        "type must be 'AWARD', 'DEDUCTION', 'REDEMPTION' or 'ADJUSTMENT'."
      );
    }
    filters.type = query.type;
  }
  if (query.status !== void 0) {
    if (typeof query.status !== "string" || !TRANSACTION_STATUSES.has(query.status)) {
      throw badRequest(
        "INVALID_STATUS_FILTER",
        "status must be 'PENDING', 'APPROVED' or 'REJECTED'."
      );
    }
    filters.status = query.status;
  }
  if (query.limit !== void 0) {
    const limit = toInteger(query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw badRequest("INVALID_QUERY", "limit must be an integer between 1 and 500.");
    }
    filters.limit = limit;
  }
  if (query.order !== void 0) {
    if (query.order !== "asc" && query.order !== "desc") {
      throw badRequest("INVALID_QUERY", "order must be 'asc' or 'desc'.");
    }
    filters.order = query.order;
  }
  return filters;
}
// Converts a value to a Date, or null.
function toDate(value) {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}
// Formats a date as a short "d MMM" label.
function formatShortDate(value) {
  const date = toDate(value);
  if (!date) return null;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}
// Formats a date as a short relative label.
function formatRelative(value) {
  const date = toDate(value);
  if (!date) return null;
  const diff = Date.now() - date.getTime();
  if (diff < 6e4) return "just now";
  if (diff < 36e5) return `${Math.floor(diff / 6e4)} min ago`;
  if (diff < 864e5) return `${Math.floor(diff / 36e5)} h ago`;
  if (diff < 1728e5) return "Yesterday";
  return formatShortDate(date);
}
// Builds a human-readable actor label.
function displayActor(id, role) {
  if (id === null || id === void 0) return "\u2014";
  const label = role ? ROLE_LABELS[role] : null;
  return label ? `${label} #${id}` : `#${id}`;
}
// Returns the signed effect of a transaction on the balance.
function signedAmount(row) {
  const amount = Number(row.amount) || 0;
  if (row.type === "AWARD") return amount;
  if (row.type === "DEDUCTION" || row.type === "REDEMPTION") return -amount;
  if (row.type === "ADJUSTMENT") {
    return /^\s*\[(DEBIT|DEDUCT|REMOVE)\]/i.test(row.reason || "") ? -amount : amount;
  }
  return amount;
}
// Serializes a point rule for the API.
function serializeRule(row) {
  const amount = Number(row.defaultAmount) || 0;
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    type: row.type,
    points: row.type === "DEDUCTION" ? -amount : amount,
    defaultPoints: amount,
    defaultAmount: amount,
    maxPoints: Number(row.maxAmount) || amount,
    maxAmount: Number(row.maxAmount) || amount,
    allowedRoles: Array.isArray(row.allowedRoles) ? row.allowedRoles : [],
    active: row.active
  };
}
// Serializes a reward for the API.
function serializeReward(row) {
  const description = row.description || "";
  return {
    id: row.id,
    name: row.name,
    description,
    desc: description,
    costPoints: row.costPoints,
    cost: row.costPoints,
    stock: row.stock,
    unlimited: row.stock === null,
    available: Boolean(row.active) && (row.stock === null || Number(row.stock) > 0),
    active: row.active,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}
// Adds min/max bounds to the level ladder.
function decorateLevels(rows) {
  return rows.map((row, index) => {
    const next = rows[index + 1];
    const maxPoints = next ? Number(next.minPoints) - 1 : null;
    return {
      id: row.id,
      name: row.name,
      minPoints: Number(row.minPoints),
      min: Number(row.minPoints),
      maxPoints,
      max: maxPoints
    };
  });
}
// Resolves the level for a balance.
function resolveLevel(levels, balance) {
  let match = null;
  for (const level of levels) {
    if (Number(level.minPoints) <= balance) match = level;
    else break;
  }
  return match || levels[0] || null;
}
// Resolves the next level above a balance.
function resolveNextLevel(levels, balance) {
  return levels.find((level) => Number(level.minPoints) > balance) || null;
}
// Builds the balance payload used by the API.
function buildBalance(resident, levels) {
  const balance = Number(resident.currentBalance) || 0;
  const level = resolveLevel(levels, balance);
  const next = resolveNextLevel(levels, balance);
  return {
    residentId: resident.id,
    residentName: resident.name,
    fileNumber: resident.file_number,
    balance,
    points: balance,
    levelId: level ? level.id : null,
    level: level ? level.name : resident.legacyLevel || null,
    minPoints: level ? level.minPoints : null,
    maxPoints: level ? level.maxPoints : null,
    nextLevelAt: next ? next.minPoints : null,
    pointsToNextLevel: next ? Math.max(0, next.minPoints - balance) : null,
    updatedAt: resident.updatedAt || null
  };
}
// Serializes a transaction for the API.
function serializeTransaction(row) {
  const amount = signedAmount(row);
  const adjustment = row.type === "ADJUSTMENT" && row.reason
    ? row.reason.replace(/^\s*\[(DEBIT|DEDUCT|REMOVE)\]\s*/i, "")
    : null;
  const rule = row.ruleLabel || adjustment || (row.type === "REDEMPTION" ? `Reward redeemed \xB7 ${row.rewardName || "reward"}` : row.type);
  return {
    id: row.id,
    residentId: row.residentId,
    residentName: row.residentName,
    fileNumber: row.fileNumber,
    resident: row.residentName ? `${row.residentName} \xB7 ${row.fileNumber}` : null,
    ruleId: row.ruleId,
    ruleLabel: row.ruleLabel,
    ruleCode: row.ruleCode,
    rule,
    incidentId: row.incidentId,
    rewardId: row.rewardId,
    rewardName: row.rewardName,
    type: row.type,
    amount,
    absoluteAmount: Number(row.amount) || 0,
    points: amount,
    reason: row.reason,
    status: row.status,
    createdBy: row.createdBy,
    createdByRole: row.createdByRole,
    by: displayActor(row.createdBy, row.createdByRole),
    approvedBy: row.approvedBy,
    approver: row.approvedBy ? displayActor(row.approvedBy, null) : "\u2014",
    decidedAt: row.decidedAt,
    decisionComment: row.decisionComment,
    createdAt: row.createdAt,
    date: formatShortDate(row.createdAt),
    when: formatRelative(row.createdAt),
    isPending: row.status === "PENDING",
    // Workshop attendance award (given when the trainer closes the session)
    attendanceId: row.attendanceId ?? null,
    automatic: row.attendanceId !== null && row.attendanceId !== void 0,
    workshop: row.attendanceId ? {
      name: row.workshopName,
      day: row.sessionDay,
      entry: row.entryTime,
      exit: row.exitTime,
      insideMinutes: row.insideMinutes,
      plannedMinutes: row.plannedMinutes,
      percent: row.plannedMinutes ? Math.round((100 * Number(row.insideMinutes || 0)) / Number(row.plannedMinutes)) : null
    } : null
  };
}
// Serializes a redemption for the API.
function serializeRedemption(row) {
  return {
    id: row.id,
    residentId: row.residentId,
    residentName: row.residentName,
    fileNumber: row.fileNumber,
    rewardId: row.rewardId,
    rewardName: row.rewardName,
    pointsSpent: row.absoluteAmount,
    amount: row.amount,
    status: row.status === "APPROVED" ? "GRANTED" : row.status,
    grantedBy: row.createdBy,
    transactionId: row.id,
    reason: row.reason,
    createdAt: row.createdAt,
    date: row.date,
    when: row.when
  };
}
// Runs a unit of work inside a PostgreSQL transaction.
async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
    }
    throw error;
  } finally {
    client.release();
  }
}
// Ensures the resident exists.
async function assertResident(db, residentId) {
  const result = await db.query("SELECT id FROM residents WHERE id = $1", [residentId]);
  if (result.rows.length === 0) {
    throw notFound("RESIDENT_NOT_FOUND", `Resident ${residentId} was not found.`);
  }
}
// Loads the resident balance row, optionally locked.
async function findResidentBalanceRow(db, residentId, forUpdate = false) {
  const result = await db.query(
    `SELECT r.id,
                r.name,
                r.file_number,
                COALESCE(rp.balance, r.points, 0) AS "currentBalance",
                rp.updated_at AS "updatedAt",
                r.level AS "legacyLevel"
         FROM residents r
         LEFT JOIN resident_points rp ON rp.resident_id = r.id
         WHERE r.id = $1
         ${forUpdate ? "FOR UPDATE OF r" : ""}`,
    [residentId]
  );
  return result.rows[0] || null;
}
// Locks the resident for a write.
async function lockResident(client, residentId) {
  const resident = await findResidentBalanceRow(client, residentId, true);
  if (!resident) {
    throw notFound("RESIDENT_NOT_FOUND", `Resident ${residentId} was not found.`);
  }
  return resident;
}
// Lists the level ladder.
async function listLevels(db) {
  const result = await db.query(
    `SELECT id, name, min_points AS "minPoints"
         FROM levels
         ORDER BY min_points ASC, id ASC`
  );
  return decorateLevels(result.rows);
}
// Reads the resident balance without writing.
async function readResidentBalance(db, residentId) {
  const resident = await findResidentBalanceRow(db, residentId, false);
  if (!resident) {
    throw notFound("RESIDENT_NOT_FOUND", `Resident ${residentId} was not found.`);
  }
  const levels = await listLevels(db);
  return buildBalance(resident, levels);
}
// Applies a signed delta to the balance.
async function applyBalanceDelta(client, resident, delta) {
  const current = Number(resident.currentBalance) || 0;
  const nextBalance = current + delta;
  if (!Number.isInteger(nextBalance) || nextBalance < 0) {
    throw unprocessable(
      "INSUFFICIENT_POINTS",
      `This change would make the balance negative (${current} ${delta >= 0 ? "+" : "-"} ${Math.abs(delta)}).`
    );
  }
  const levels = await listLevels(client);
  const level = resolveLevel(levels, nextBalance);
  const next = resolveNextLevel(levels, nextBalance);
  const saved = await client.query(
    `INSERT INTO resident_points (resident_id, balance, level_id, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (resident_id) DO UPDATE
         SET balance = EXCLUDED.balance,
             level_id = EXCLUDED.level_id,
             updated_at = NOW()
         RETURNING updated_at AS "updatedAt"`,
    [resident.id, nextBalance, level ? level.id : null]
  );
  await client.query(
    `UPDATE residents
         SET points = $2,
             level = $3,
             next_level_at = $4
         WHERE id = $1`,
    [
      resident.id,
      nextBalance,
      level ? level.name : null,
      next ? next.minPoints : null
    ]
  );
  return buildBalance(
    {
      ...resident,
      currentBalance: nextBalance,
      updatedAt: saved.rows[0].updatedAt,
      legacyLevel: level ? level.name : resident.legacyLevel
    },
    levels
  );
}
// Loads and validates an active point rule.
async function requireRule(db, ruleId, expectedType) {
  const id = parseId(ruleId, "ruleId");
  const result = await db.query(
    `SELECT id,
                code,
                label,
                type,
                default_amount AS "defaultAmount",
                max_amount AS "maxAmount",
                allowed_roles AS "allowedRoles",
                active
         FROM point_rules
         WHERE id = $1`,
    [id]
  );
  const rule = result.rows[0];
  if (!rule || !rule.active) {
    throw badRequest("INVALID_RULE", `No active point rule found for ruleId '${id}'.`);
  }
  if (expectedType && rule.type !== expectedType) {
    throw badRequest(
      "INVALID_RULE",
      `Point rule '${rule.label}' is a ${rule.type} rule, not a ${expectedType} rule.`
    );
  }
  return rule;
}
// Enforces the per-rule role allow-list.
function assertRuleRole(rule, role) {
  const allowed = Array.isArray(rule.allowedRoles) ? rule.allowedRoles.map(normalizeRole).filter(Boolean) : [];
  if (allowed.length > 0 && !allowed.includes(role)) {
    throw forbidden(
      "RULE_FORBIDDEN",
      `Your role cannot use the point rule '${rule.label}'.`
    );
  }
}
// Enforces the global write role for a type.
function assertWriteRole(role, type) {
  const allowed = type === "AWARD" ? AWARD_ROLES : DEDUCTION_REQUEST_ROLES;
  if (!allowed.has(role)) {
    throw forbidden("FORBIDDEN", `Your role cannot create ${type} transactions.`);
  }
}
// Resolves the amount for a rule, capped by max_amount.
function resolveRuleAmount(rule, value) {
  if (value === void 0 || value === null) {
    return Number(rule.defaultAmount);
  }
  const amount = toInteger(value);
  if (!Number.isInteger(amount) || amount <= 0) {
    throw badRequest("INVALID_POINTS", "points must be a positive integer.");
  }
  if (amount > Number(rule.maxAmount)) {
    throw badRequest(
      "POINTS_EXCEED_RULE_CAP",
      `points cannot exceed the rule cap of ${rule.maxAmount}.`
    );
  }
  return amount;
}
// Ensures the incident exists for the resident.
async function assertIncident(db, incidentId, residentId) {
  const result = await db.query(
    "SELECT id FROM incidents WHERE id = $1 AND resident_id = $2",
    [incidentId, residentId]
  );
  if (result.rows.length === 0) {
    throw badRequest(
      "INVALID_INCIDENT",
      `Incident ${incidentId} was not found for resident ${residentId}.`
    );
  }
}
// Inserts a point transaction row.
async function insertTransaction(client, input) {
  const result = await client.query(
    `INSERT INTO point_transactions (
            resident_id, rule_id, incident_id, reward_id, type, amount, reason,
            status, created_by, created_by_role, approved_by, decided_at,
            decision_comment
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING id`,
    [
      input.residentId,
      input.ruleId || null,
      input.incidentId || null,
      input.rewardId || null,
      input.type,
      input.amount,
      input.reason,
      input.status,
      input.createdBy,
      input.createdByRole,
      input.approvedBy || null,
      input.decidedAt || null,
      input.decisionComment || null
    ]
  );
  return findTransactionById(client, result.rows[0].id);
}
const TRANSACTION_SELECT = `
    SELECT t.id,
           t.resident_id AS "residentId",
           t.rule_id AS "ruleId",
           t.incident_id AS "incidentId",
           t.reward_id AS "rewardId",
           t.type,
           t.amount,
           t.reason,
           t.status,
           t.created_by AS "createdBy",
           t.created_by_role AS "createdByRole",
           t.approved_by AS "approvedBy",
           t.decided_at AS "decidedAt",
           t.decision_comment AS "decisionComment",
           t.created_at AS "createdAt",
           r.name AS "residentName",
           r.file_number AS "fileNumber",
           pr.label AS "ruleLabel",
           pr.code AS "ruleCode",
           rw.name AS "rewardName",
           t.attendance_id AS "attendanceId",
           w.name AS "workshopName",
           to_char(s.session_date, 'DD/MM') AS "sessionDay",
           to_char(a.marked_at, 'HH24:MI') AS "entryTime",
           to_char(a.left_at, 'HH24:MI') AS "exitTime",
           CASE WHEN s.start_time IS NOT NULL AND s.end_time IS NOT NULL AND a.left_at IS NOT NULL THEN
               GREATEST(0, FLOOR(EXTRACT(EPOCH FROM
                   LEAST(a.left_at, s.session_date + s.end_time)
                   - GREATEST(a.marked_at, s.session_date + s.start_time)) / 60))::INTEGER
           END AS "insideMinutes",
           CASE WHEN s.start_time IS NOT NULL AND s.end_time IS NOT NULL THEN
               (EXTRACT(EPOCH FROM s.end_time - s.start_time) / 60)::INTEGER
           END AS "plannedMinutes"
    FROM point_transactions t
    LEFT JOIN residents r ON r.id = t.resident_id
    LEFT JOIN point_rules pr ON pr.id = t.rule_id
    LEFT JOIN rewards rw ON rw.id = t.reward_id
    -- Automatic workshop awards (recordAttendanceAward) point to their attendance row.
    LEFT JOIN attendance a ON a.id = t.attendance_id
    LEFT JOIN workshop_sessions s ON s.id = a.session_id
    LEFT JOIN workshops w ON w.id = s.workshop_id
`;
// Finds one transaction by id.
async function findTransactionById(db, transactionId) {
  const result = await db.query(
    `${TRANSACTION_SELECT} WHERE t.id = $1`,
    [transactionId]
  );
  return result.rows[0] ? serializeTransaction(result.rows[0]) : null;
}
// Loads and locks a transaction for decisions.
async function findTransactionForUpdate(client, transactionId) {
  const result = await client.query(
    `SELECT id,
                resident_id AS "residentId",
                type,
                amount,
                reason,
                status,
                created_by AS "createdBy",
                created_by_role AS "createdByRole",
                approved_by AS "approvedBy",
                decided_at AS "decidedAt",
                decision_comment AS "decisionComment",
                created_at AS "createdAt"
         FROM point_transactions
         WHERE id = $1
         FOR UPDATE`,
    [transactionId]
  );
  return result.rows[0] || null;
}
// Records a supervisor decision on a pending deduction.
async function updateTransactionDecision(client, transactionId, status, approverId, comment) {
  await client.query(
    `UPDATE point_transactions
         SET status = $2,
             approved_by = $3,
             decided_at = NOW(),
             decision_comment = $4
         WHERE id = $1`,
    [transactionId, status, approverId, comment]
  );
}
// Lists transactions with optional filters.
async function listTransactions(db, filters = {}) {
  const conditions = [];
  const values = [];
  if (filters.residentId !== void 0) {
    values.push(filters.residentId);
    conditions.push(`t.resident_id = $${values.length}`);
  }
  if (filters.ruleId !== void 0) {
    values.push(filters.ruleId);
    conditions.push(`t.rule_id = $${values.length}`);
  }
  if (filters.rewardId !== void 0) {
    values.push(filters.rewardId);
    conditions.push(`t.reward_id = $${values.length}`);
  }
  if (filters.type !== void 0) {
    values.push(filters.type);
    conditions.push(`t.type = $${values.length}`);
  }
  if (filters.status !== void 0) {
    values.push(filters.status);
    conditions.push(`t.status = $${values.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const order = filters.order === "asc" || filters.order === void 0 && filters.status === "PENDING" && filters.residentId === void 0 ? "ASC" : "DESC";
  const limit = filters.limit || 200;
  values.push(limit);
  const limitPlaceholder = `$${values.length}`;
  const result = await db.query(
    `${TRANSACTION_SELECT}
         ${where}
         ORDER BY t.created_at ${order}, t.id ${order}
         LIMIT ${limitPlaceholder}`,
    values
  );
  return result.rows.map(serializeTransaction);
}
// Lists levels through the public shape.
async function listLevelRows(db) {
  return listLevels(db);
}
// Lists point rules.
async function listRules(db, filters = {}) {
  const conditions = [];
  const values = [];
  if (filters.type !== void 0) {
    values.push(filters.type);
    conditions.push(`type = $${values.length}`);
  }
  if (filters.active !== null && filters.active !== void 0) {
    values.push(filters.active);
    conditions.push(`active = $${values.length}`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const result = await db.query(
    `SELECT id,
                code,
                label,
                type,
                default_amount AS "defaultAmount",
                max_amount AS "maxAmount",
                allowed_roles AS "allowedRoles",
                active
         FROM point_rules
         ${where}
         ORDER BY CASE WHEN type = 'AWARD' THEN 0 ELSE 1 END, label ASC`,
    values
  );
  return result.rows.map(serializeRule);
}
const REWARD_SELECT = `
    SELECT id,
           name,
           description,
           cost_points AS "costPoints",
           stock,
           active,
           created_by AS "createdBy",
           created_at AS "createdAt",
           updated_at AS "updatedAt"
    FROM rewards
`;
// Finds one reward, optionally locked.
async function findReward(db, rewardId, forUpdate = false) {
  const result = await db.query(
    `${REWARD_SELECT} WHERE id = $1 ${forUpdate ? "FOR UPDATE" : ""}`,
    [rewardId]
  );
  return result.rows[0] || null;
}
// Lists rewards.
async function listRewards(db, active = null) {
  const where = active === null ? "" : "WHERE active = $1";
  const values = active === null ? [] : [active];
  const result = await db.query(
    `${REWARD_SELECT}
         ${where}
         ORDER BY cost_points ASC, name ASC`,
    values
  );
  return result.rows.map(serializeReward);
}
// Appends an audit entry for a write.
async function logAudit(client, input) {
  // Stringifies a value for JSONB storage.
  const json = (value) => {
    if (value === void 0 || value === null) return null;
    return JSON.stringify(value);
  };
  await client.query(
    `INSERT INTO points_audit_logs (
            user_id, role, action, entity_type, entity_id, old_value, new_value, ip
         )
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8)`,
    [
      input.userId,
      input.role,
      input.action,
      input.entityType,
      input.entityId === void 0 ? null : input.entityId,
      json(input.oldValue),
      json(input.newValue),
      input.ip || null
    ]
  );
}
// Awards points with an active AWARD rule.
async function awardPoints(input) {
  return withTransaction(async (client) => {
    const resident = await lockResident(client, input.residentId);
    assertWriteRole(input.actor.role, "AWARD");
    const rule = await requireRule(client, input.ruleId, "AWARD");
    assertRuleRole(rule, input.actor.role);
    const reason = requireReason(input.reason);
    const amount = resolveRuleAmount(rule, input.points);
    if (input.incidentId) {
      await assertIncident(client, input.incidentId, input.residentId);
    }
    const transaction = await insertTransaction(client, {
      residentId: input.residentId,
      ruleId: rule.id,
      incidentId: input.incidentId || null,
      rewardId: null,
      type: "AWARD",
      amount,
      reason,
      status: "APPROVED",
      createdBy: input.actor.id,
      createdByRole: input.actor.role,
      approvedBy: null,
      decidedAt:  new Date(),
      decisionComment: null
    });
    const balance = await applyBalanceDelta(client, resident, amount);
    await logAudit(client, {
      userId: input.actor.id,
      role: input.actor.role,
      action: "AWARD_APPLIED",
      entityType: "point_transaction",
      entityId: transaction.id,
      oldValue: { balance: resident.currentBalance },
      newValue: { balance: balance.balance, transaction },
      ip: input.ip
    });
    return { transaction, balance };
  });
}
// Requests a deduction; it stays PENDING.
async function requestDeduction(input) {
  return withTransaction(async (client) => {
    const resident = await lockResident(client, input.residentId);
    assertWriteRole(input.actor.role, "DEDUCTION");
    const rule = await requireRule(client, input.ruleId, "DEDUCTION");
    assertRuleRole(rule, input.actor.role);
    const reason = requireReason(input.reason);
    const amount = resolveRuleAmount(rule, input.points);
    if (input.incidentId) {
      await assertIncident(client, input.incidentId, input.residentId);
    }
    const transaction = await insertTransaction(client, {
      residentId: input.residentId,
      ruleId: rule.id,
      incidentId: input.incidentId || null,
      rewardId: null,
      type: "DEDUCTION",
      amount,
      reason,
      status: "PENDING",
      createdBy: input.actor.id,
      createdByRole: input.actor.role,
      approvedBy: null,
      decidedAt: null,
      decisionComment: null
    });
    const levels = await listLevels(client);
    const balance = buildBalance(resident, levels);
    await logAudit(client, {
      userId: input.actor.id,
      role: input.actor.role,
      action: "DEDUCTION_REQUESTED",
      entityType: "point_transaction",
      entityId: transaction.id,
      oldValue: null,
      newValue: transaction,
      ip: input.ip
    });
    return { transaction, balance };
  });
}
// Approves or rejects a pending deduction.
async function decideDeduction(input) {
  return withTransaction(async (client) => {
    const existing = await findTransactionForUpdate(client, input.transactionId);
    if (!existing) {
      throw notFound(
        "TRANSACTION_NOT_FOUND",
        `Transaction '${input.transactionId}' was not found.`
      );
    }
    if (existing.type !== "DEDUCTION") {
      throw badRequest(
        "NOT_A_DEDUCTION",
        `Transaction '${input.transactionId}' is not a deduction request.`
      );
    }
    if (existing.status !== "PENDING") {
      throw conflict(
        "TRANSACTION_ALREADY_PROCESSED",
        `Transaction is already ${existing.status.toLowerCase()}.`
      );
    }
    if (Number(existing.createdBy) === input.actor.id) {
      throw forbidden(
        "SELF_APPROVAL_FORBIDDEN",
        "A deduction requester cannot approve or reject their own request."
      );
    }
    const resident = await lockResident(client, existing.residentId);
    let balance;
    if (input.decision === "APPROVED") {
      balance = await applyBalanceDelta(client, resident, -Number(existing.amount));
    } else {
      const levels = await listLevels(client);
      balance = buildBalance(resident, levels);
    }
    await updateTransactionDecision(
      client,
      existing.id,
      input.decision,
      input.actor.id,
      input.comment || null
    );
    const updated = await findTransactionById(client, existing.id);
    await logAudit(client, {
      userId: input.actor.id,
      role: input.actor.role,
      action: input.decision === "APPROVED" ? "DEDUCTION_APPROVED" : "TRANSACTION_REJECTED",
      entityType: "point_transaction",
      entityId: updated.id,
      oldValue: existing,
      newValue: updated,
      ip: input.ip
    });
    return { transaction: updated, balance };
  });
}
// Redeems a reward for a resident.
async function redeemReward(input) {
  return withTransaction(async (client) => {
    const resident = await lockResident(client, input.residentId);
    const reward = await findReward(client, input.rewardId, true);
    if (!reward) {
      throw notFound("REWARD_NOT_FOUND", `Reward '${input.rewardId}' was not found.`);
    }
    if (!reward.active) {
      throw badRequest("REWARD_INACTIVE", "This reward is no longer available.");
    }
    if (reward.stock !== null && Number(reward.stock) <= 0) {
      throw unprocessable("OUT_OF_STOCK", "This reward is out of stock.");
    }
    const currentBalance = Number(resident.currentBalance) || 0;
    if (currentBalance < Number(reward.costPoints)) {
      throw unprocessable(
        "INSUFFICIENT_POINTS",
        `Resident has ${currentBalance} points but the reward costs ${reward.costPoints}.`
      );
    }
    if (reward.stock !== null) {
      await client.query(
        `UPDATE rewards
                 SET stock = stock - 1,
                     updated_at = NOW()
                 WHERE id = $1`,
        [reward.id]
      );
    }
    const transaction = await insertTransaction(client, {
      residentId: input.residentId,
      ruleId: null,
      incidentId: null,
      rewardId: reward.id,
      type: "REDEMPTION",
      amount: Number(reward.costPoints),
      reason: `Redeem reward: ${reward.name}`,
      status: "APPROVED",
      createdBy: input.actor.id,
      createdByRole: input.actor.role,
      approvedBy: null,
      decidedAt:  new Date(),
      decisionComment: null
    });
    const balance = await applyBalanceDelta(
      client,
      resident,
      -Number(reward.costPoints)
    );
    const redemption = serializeRedemption(transaction);
    const updatedReward = await findReward(client, reward.id, false);
    await logAudit(client, {
      userId: input.actor.id,
      role: input.actor.role,
      action: "REWARD_REDEEMED",
      entityType: "point_transaction",
      entityId: transaction.id,
      oldValue: { reward, balance: currentBalance },
      newValue: { reward: updatedReward, redemption, balance },
      ip: input.ip
    });
    return { redemption, transaction, balance };
  });
}
// Creates a reward.
async function createReward(input) {
  return withTransaction(async (client) => {
    const fields = parseRewardInput(input.body);
    const result = await client.query(
      `INSERT INTO rewards (name, description, cost_points, stock, active, created_by)
             VALUES ($1, $2, $3, $4, TRUE, $5)
             RETURNING id`,
      [
        fields.name,
        fields.description,
        fields.costPoints,
        fields.stock,
        input.actor.id
      ]
    );
    const reward = await findReward(client, result.rows[0].id, false);
    await logAudit(client, {
      userId: input.actor.id,
      role: input.actor.role,
      action: "REWARD_CREATED",
      entityType: "reward",
      entityId: reward.id,
      oldValue: null,
      newValue: reward,
      ip: input.ip
    });
    return { reward: serializeReward(reward) };
  });
}
// Updates a reward.
async function updateReward(input) {
  return withTransaction(async (client) => {
    const existing = await findReward(client, input.rewardId, true);
    if (!existing) {
      throw notFound("REWARD_NOT_FOUND", `Reward '${input.rewardId}' was not found.`);
    }
    const changes = parseRewardInput(input.body, { partial: true });
    const next = { ...existing, ...changes };
    await client.query(
      `UPDATE rewards
             SET name = $2,
                 description = $3,
                 cost_points = $4,
                 stock = $5,
                 active = $6,
                 updated_at = NOW()
             WHERE id = $1`,
      [
        existing.id,
        next.name,
        next.description,
        next.costPoints,
        next.stock,
        next.active
      ]
    );
    const updated = await findReward(client, existing.id, false);
    await logAudit(client, {
      userId: input.actor.id,
      role: input.actor.role,
      action: "REWARD_UPDATED",
      entityType: "reward",
      entityId: updated.id,
      oldValue: serializeReward(existing),
      newValue: serializeReward(updated),
      ip: input.ip
    });
    return { reward: serializeReward(updated) };
  });
}
// Deactivates a reward (active = false).
async function deactivateReward(input) {
  return withTransaction(async (client) => {
    const existing = await findReward(client, input.rewardId, true);
    if (!existing) {
      throw notFound("REWARD_NOT_FOUND", `Reward '${input.rewardId}' was not found.`);
    }
    await client.query(
      `UPDATE rewards
             SET active = FALSE,
                 updated_at = NOW()
             WHERE id = $1`,
      [existing.id]
    );
    const updated = await findReward(client, existing.id, false);
    await logAudit(client, {
      userId: input.actor.id,
      role: input.actor.role,
      action: "REWARD_DEACTIVATED",
      entityType: "reward",
      entityId: updated.id,
      oldValue: serializeReward(existing),
      newValue: serializeReward(updated),
      ip: input.ip
    });
    return { reward: serializeReward(updated) };
  });
}
// Normalizes req.user into an actor.
function normalizeUser(user) {
  if (!user || typeof user !== "object") return null;
  const id = toInteger(user.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  const role = normalizeRole(user.role);
  if (!role) return null;
  return {
    id,
    role,
    name: typeof user.name === "string" ? user.name : null
  };
}
// Builds the role guard middleware for a route.
function requireRoles(allowedRoles) {
  return (req, res, next) => {
    const actor = normalizeUser(req.user);
    if (!actor) {
      return fail(res, 401, "UNAUTHENTICATED", "Authentication is required.");
    }
    if (MODULE_DENIED_ROLES.has(actor.role)) {
      return fail(
        res,
        403,
        "MODULE_FORBIDDEN",
        "This role has no access to the Points & Rewards module."
      );
    }
    if (!allowedRoles.has(actor.role)) {
      return fail(res, 403, "FORBIDDEN", "You are not allowed to perform this action.");
    }
    req.actor = actor;
    return next();
  };
}
// Composes the guard and the handler.
function endpoint(allowedRoles, handler) {
  return [
    requireRoles(allowedRoles),
    asyncRoute(handler)
  ];
}
// Accept JSON request bodies up to 100kb.
router.use(express.json({ limit: "100kb" }));
// GET /point-rules
router.get("/point-rules", ...endpoint(READ_ROLES, async (req, res) => {
  const { type } = req.query;
  if (type !== void 0 && type !== "AWARD" && type !== "DEDUCTION") {
    throw badRequest("INVALID_TYPE_FILTER", "type must be 'AWARD' or 'DEDUCTION'.");
  }
  const active = parseOptionalBoolean(req.query.active, "active");
  const items = await listRules(pool, { type, active });
  return ok(res, { items, total: items.length });
}));
// GET /levels
router.get("/levels", ...endpoint(READ_ROLES, async (req, res) => {
  const items = await listLevelRows(pool);
  return ok(res, { items, total: items.length });
}));
// GET /point-transactions
router.get("/point-transactions", ...endpoint(READ_ROLES, async (req, res) => {
  const filters = parseTransactionFilters(req.query);
  if (filters.residentId === void 0 && !APPROVAL_ROLES.has(req.actor.role)) {
    throw forbidden(
      "FORBIDDEN",
      "Only a supervisor can list transactions across residents."
    );
  }
  const items = await listTransactions(pool, filters);
  return ok(res, { items, total: items.length });
}));
// GET /point-transactions/pending
router.get("/point-transactions/pending", ...endpoint(APPROVAL_ROLES, async (req, res) => {
  const items = await listTransactions(pool, {
    type: "DEDUCTION",
    status: "PENDING",
    order: "asc"
  });
  return ok(res, { items, total: items.length });
}));
// POST /point-transactions
router.post("/point-transactions", ...endpoint(TRANSACTION_WRITE_ROLES, async (req, res) => {
  const body = readBody(req);
  const residentId = parseId(body.residentId, "residentId");
  const ruleId = parseId(body.ruleId, "ruleId");
  const incidentId = parseOptionalId(body.incidentId, "incidentId");
  let type = body.type === void 0 ? null : parseTransactionType(body.type);
  if (type === null) {
    const rule = await requireRule(pool, ruleId, null);
    type = rule.type;
  }
  if (type !== "AWARD" && type !== "DEDUCTION") {
    throw badRequest(
      "INVALID_TYPE",
      "Only AWARD and DEDUCTION transactions can be created through this endpoint."
    );
  }
  const input = {
    residentId,
    actor: req.actor,
    ruleId,
    points: body.points,
    reason: body.reason,
    incidentId,
    ip: req.ip
  };
  const result = type === "AWARD" ? await awardPoints(input) : await requestDeduction(input);
  return ok(res, result, 201);
}));
// POST /point-transactions/:txId/approve
router.post("/point-transactions/:txId/approve", ...endpoint(APPROVAL_ROLES, async (req, res) => {
  const body = readBody(req);
  const result = await decideDeduction({
    transactionId: parseId(req.params.txId, "transactionId"),
    actor: req.actor,
    decision: "APPROVED",
    comment: parseDecisionComment(
      body.comment !== void 0 ? body.comment : body.decisionComment
    ),
    ip: req.ip
  });
  return ok(res, result);
}));
// POST /point-transactions/:txId/reject
router.post("/point-transactions/:txId/reject", ...endpoint(APPROVAL_ROLES, async (req, res) => {
  const body = readBody(req);
  const result = await decideDeduction({
    transactionId: parseId(req.params.txId, "transactionId"),
    actor: req.actor,
    decision: "REJECTED",
    comment: parseDecisionComment(
      body.comment !== void 0 ? body.comment : body.decisionComment
    ),
    ip: req.ip
  });
  return ok(res, result);
}));
// POST /residents/:residentId/points/awards
router.post("/residents/:residentId/points/awards", ...endpoint(AWARD_ROLES, async (req, res) => {
  const body = readBody(req);
  const result = await awardPoints({
    residentId: parseId(req.params.residentId, "residentId"),
    actor: req.actor,
    ruleId: body.ruleId,
    points: body.points,
    reason: body.reason,
    incidentId: parseOptionalId(body.incidentId, "incidentId"),
    ip: req.ip
  });
  return ok(res, result, 201);
}));
// POST /residents/:residentId/points/deductions
router.post("/residents/:residentId/points/deductions", ...endpoint(DEDUCTION_REQUEST_ROLES, async (req, res) => {
  const body = readBody(req);
  const result = await requestDeduction({
    residentId: parseId(req.params.residentId, "residentId"),
    actor: req.actor,
    ruleId: body.ruleId,
    points: body.points,
    reason: body.reason,
    incidentId: parseOptionalId(body.incidentId, "incidentId"),
    ip: req.ip
  });
  return ok(res, result, 201);
}));
// GET /points/deductions/pending
router.get("/points/deductions/pending", ...endpoint(APPROVAL_ROLES, async (req, res) => {
  const items = await listTransactions(pool, {
    type: "DEDUCTION",
    status: "PENDING",
    order: "asc"
  });
  return ok(res, { items, total: items.length });
}));
// POST /points/deductions/:txId/approve
router.post("/points/deductions/:txId/approve", ...endpoint(APPROVAL_ROLES, async (req, res) => {
  const body = readBody(req);
  const result = await decideDeduction({
    transactionId: parseId(req.params.txId, "transactionId"),
    actor: req.actor,
    decision: "APPROVED",
    comment: parseDecisionComment(
      body.comment !== void 0 ? body.comment : body.decisionComment
    ),
    ip: req.ip
  });
  return ok(res, result);
}));
// POST /points/deductions/:txId/reject
router.post("/points/deductions/:txId/reject", ...endpoint(APPROVAL_ROLES, async (req, res) => {
  const body = readBody(req);
  const result = await decideDeduction({
    transactionId: parseId(req.params.txId, "transactionId"),
    actor: req.actor,
    decision: "REJECTED",
    comment: parseDecisionComment(
      body.comment !== void 0 ? body.comment : body.decisionComment
    ),
    ip: req.ip
  });
  return ok(res, result);
}));
// GET /residents/:residentId/points/balance
router.get("/residents/:residentId/points/balance", ...endpoint(READ_ROLES, async (req, res) => {
  const residentId = parseId(req.params.residentId, "residentId");
  return ok(res, await readResidentBalance(pool, residentId));
}));
// GET /residents/:residentId/points/history
router.get("/residents/:residentId/points/history", ...endpoint(READ_ROLES, async (req, res) => {
  const residentId = parseId(req.params.residentId, "residentId");
  await assertResident(pool, residentId);
  const filters = parseTransactionFilters(req.query);
  const items = await listTransactions(pool, { ...filters, residentId });
  return ok(res, { residentId, items, total: items.length });
}));
// GET /rewards
router.get("/rewards", ...endpoint(READ_ROLES, async (req, res) => {
  const active = parseOptionalBoolean(req.query.active, "active");
  const items = await listRewards(pool, active);
  return ok(res, { items, total: items.length });
}));
// POST /rewards
router.post("/rewards", ...endpoint(CATALOGUE_WRITE_ROLES, async (req, res) => {
  const result = await createReward({
    actor: req.actor,
    body: readBody(req),
    ip: req.ip
  });
  return ok(res, result, 201);
}));
// PUT /rewards/:rewardId
router.put("/rewards/:rewardId", ...endpoint(CATALOGUE_WRITE_ROLES, async (req, res) => {
  const result = await updateReward({
    actor: req.actor,
    rewardId: parseId(req.params.rewardId, "rewardId"),
    body: readBody(req),
    ip: req.ip
  });
  return ok(res, result);
}));
// DELETE /rewards/:rewardId
router.delete("/rewards/:rewardId", ...endpoint(CATALOGUE_WRITE_ROLES, async (req, res) => {
  const result = await deactivateReward({
    actor: req.actor,
    rewardId: parseId(req.params.rewardId, "rewardId"),
    ip: req.ip
  });
  return ok(res, result);
}));
// POST /residents/:residentId/rewards/:rewardId/redeem
router.post("/residents/:residentId/rewards/:rewardId/redeem", ...endpoint(REDEEM_ROLES, async (req, res) => {
  const result = await redeemReward({
    residentId: parseId(req.params.residentId, "residentId"),
    rewardId: parseId(req.params.rewardId, "rewardId"),
    actor: req.actor,
    ip: req.ip
  });
  return ok(res, result, 201);
}));
// GET /residents/:residentId/rewards/redemptions
router.get("/residents/:residentId/rewards/redemptions", ...endpoint(READ_ROLES, async (req, res) => {
  const residentId = parseId(req.params.residentId, "residentId");
  await assertResident(pool, residentId);
  const items = await listTransactions(pool, {
    residentId,
    type: "REDEMPTION",
    order: "desc"
  });
  return ok(res, {
    residentId,
    items: items.map(serializeRedemption),
    total: items.length
  });
}));
// Error handler for the consistent error envelope.
router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) {
    return fail(res, error.status, error.code, error.message);
  }
  if (error && error.type === "entity.parse.failed") {
    return fail(res, 400, "INVALID_JSON", "Request body is not valid JSON.");
  }
  if (error && error.type === "entity.too.large") {
    return fail(res, 413, "PAYLOAD_TOO_LARGE", "Request body is too large.");
  }
  if (error && error.code === "23505") {
    return fail(res, 409, "DUPLICATE_RECORD", "A record with the same identifier already exists.");
  }
  if (error && error.code === "23503") {
    return fail(res, 404, "REFERENCE_NOT_FOUND", "A referenced record does not exist.");
  }
  if (error && error.code === "23502") {
    return fail(res, 400, "MISSING_FIELD", "A required field is missing.");
  }
  if (error && error.code === "22P02") {
    return fail(res, 400, "INVALID_ID", "An identifier has an invalid format.");
  }
  if (error && error.code === "23514") {
    const constraint = String(error.constraint || "");
    if (constraint === "resident_points_balance_check") {
      return fail(res, 422, "INSUFFICIENT_POINTS", "The resident does not have enough points.");
    }
    if (constraint === "point_transactions_reason_check") {
      return fail(res, 400, "REASON_TOO_SHORT", "The reason must be at least 5 characters long.");
    }
    if (constraint === "point_transactions_check") {
      return fail(res, 403, "SELF_APPROVAL_FORBIDDEN", "A requester cannot decide on their own transaction.");
    }
    if (constraint === "rewards_stock_check") {
      return fail(res, 422, "OUT_OF_STOCK", "This reward is out of stock.");
    }
    if (constraint === "point_transactions_amount_check") {
      return fail(res, 400, "INVALID_POINTS", "The amount must be a positive integer.");
    }
    return fail(res, 400, "CONSTRAINT_VIOLATION", "The request violates a database constraint.");
  }
  console.error("Points route error:", error);
  return fail(res, 500, "INTERNAL_ERROR", "An unexpected error occurred.");
});
// Automatic workshop effort award, called when a session is closed (routes/workshopActivity.js),
// inside the caller's database transaction. One award per attendance row: a repeat does nothing.
// Returns the transaction id, or null if this attendance was already rewarded.
async function recordAttendanceAward(client, input) {
  const resident = await lockResident(client, input.residentId);
  const role = normalizeRole(input.actor.role);
  const inserted = await client.query(
    `INSERT INTO point_transactions (
            resident_id, rule_id, attendance_id, type, amount, reason, status,
            created_by, created_by_role, decided_at
         )
         VALUES ($1, $2, $3, 'AWARD', $4, $5, 'APPROVED', $6, $7, NOW())
         ON CONFLICT (attendance_id) WHERE attendance_id IS NOT NULL DO NOTHING
         RETURNING id`,
    [input.residentId, input.ruleId, input.attendanceId, input.amount, input.reason, input.actor.id, role]
  );
  if (!inserted.rows[0]) return null;
  const transactionId = inserted.rows[0].id;
  const balance = await applyBalanceDelta(client, resident, input.amount);
  await logAudit(client, {
    userId: input.actor.id,
    role,
    action: "AWARD_APPLIED",
    entityType: "point_transaction",
    entityId: transactionId,
    oldValue: { balance: resident.currentBalance },
    newValue: { balance: balance.balance, attendanceId: input.attendanceId, automatic: true },
    ip: input.ip
  });
  return transactionId;
}

module.exports = router;
module.exports.recordAttendanceAward = recordAttendanceAward;