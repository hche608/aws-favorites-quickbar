import * as fs from 'fs';
import * as path from 'path';

export type RiskTier = 'L1' | 'L2' | 'L3';
export type CheckStatus = 'passed' | 'failed' | 'blocked';

export interface OutcomeCheckMapping {
  outcome: string;
  check: string;
}

export interface RunCheckEvidence {
  runner: string;
  command: string;
  observation: string;
  status: CheckStatus;
  limitations: string;
}

export interface DualGateRunReport {
  approvedOutcome: string;
  approvalProvenance: string;
  outcomeToCheckMapping: OutcomeCheckMapping[];
  evaluatedRevision: string;
  checks: RunCheckEvidence[];
  implementationChanges: string[];
  testChanges: string[];
  riskTier: RiskTier;
  evidenceIndependenceBasis: string;
  acceptanceDecision: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

const VALID_RISK_TIERS: readonly RiskTier[] = ['L1', 'L2', 'L3'];
const VALID_CHECK_STATUSES: readonly CheckStatus[] = ['passed', 'failed', 'blocked'];

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => isNonEmptyString(item));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates a Dual-Gate RDD run report payload against required evidence fields.
 */
export function validateRunReport(report: unknown): ValidationResult {
  const errors: string[] = [];

  if (!isRecord(report)) {
    return { valid: false, errors: ['Report must be a JSON object'] };
  }

  if (!isNonEmptyString(report.approvedOutcome)) {
    errors.push('approvedOutcome must be a non-empty string');
  }

  if (!isNonEmptyString(report.approvalProvenance)) {
    errors.push('approvalProvenance must be a non-empty string');
  }

  if (!Array.isArray(report.outcomeToCheckMapping) || report.outcomeToCheckMapping.length === 0) {
    errors.push('outcomeToCheckMapping must be a non-empty array');
  } else {
    report.outcomeToCheckMapping.forEach((entry, index) => {
      if (!isRecord(entry) || !isNonEmptyString(entry.outcome) || !isNonEmptyString(entry.check)) {
        errors.push(`outcomeToCheckMapping[${index}] must have non-empty outcome and check`);
      }
    });
  }

  if (!isNonEmptyString(report.evaluatedRevision)) {
    errors.push('evaluatedRevision must be a non-empty string');
  }

  if (!Array.isArray(report.checks) || report.checks.length === 0) {
    errors.push('checks must be a non-empty array');
  } else {
    report.checks.forEach((check, index) => {
      if (!isRecord(check)) {
        errors.push(`checks[${index}] must be an object`);
        return;
      }
      if (!isNonEmptyString(check.runner)) {
        errors.push(`checks[${index}].runner must be a non-empty string`);
      }
      if (!isNonEmptyString(check.command)) {
        errors.push(`checks[${index}].command must be a non-empty string`);
      }
      if (!isNonEmptyString(check.observation)) {
        errors.push(`checks[${index}].observation must be a non-empty string`);
      }
      if (
        typeof check.status !== 'string' ||
        !VALID_CHECK_STATUSES.includes(check.status as CheckStatus)
      ) {
        errors.push(`checks[${index}].status must be one of: ${VALID_CHECK_STATUSES.join(', ')}`);
      }
      if (typeof check.limitations !== 'string') {
        errors.push(`checks[${index}].limitations must be a string`);
      }
    });
  }

  if (!isStringArray(report.implementationChanges)) {
    errors.push('implementationChanges must be an array of non-empty strings');
  }

  if (!isStringArray(report.testChanges)) {
    errors.push('testChanges must be an array of non-empty strings');
  }

  if (
    typeof report.riskTier !== 'string' ||
    !VALID_RISK_TIERS.includes(report.riskTier as RiskTier)
  ) {
    errors.push(`riskTier must be one of: ${VALID_RISK_TIERS.join(', ')}`);
  }

  if (!isNonEmptyString(report.evidenceIndependenceBasis)) {
    errors.push('evidenceIndependenceBasis must be a non-empty string');
  }

  if (!isNonEmptyString(report.acceptanceDecision)) {
    errors.push('acceptanceDecision must be a non-empty string');
  }

  return { valid: errors.length === 0, errors };
}

function main(): void {
  const target = process.argv[2];
  if (!target) {
    console.error('Usage: npx tsx scripts/validate-run-report.ts <report.json>');
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), target);
  if (!fs.existsSync(resolvedPath)) {
    console.error(`Report file not found: ${resolvedPath}`);
    process.exit(1);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(resolvedPath, 'utf-8'));
  } catch (error) {
    console.error('Failed to parse report JSON:', error);
    process.exit(1);
  }

  const result = validateRunReport(parsed);
  if (!result.valid) {
    console.error('Run report validation failed:');
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(`Run report valid: ${resolvedPath}`);
}

const isCliEntry = process.argv[1]?.endsWith('validate-run-report.ts');
if (isCliEntry) {
  main();
}
