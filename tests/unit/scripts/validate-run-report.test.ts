import { validateRunReport, type DualGateRunReport } from '../../../scripts/validate-run-report';

function createValidReport(): DualGateRunReport {
  return {
    approvedOutcome: 'Implement dual-gate-rdd governance and CI checks',
    approvalProvenance: 'Owner approved in Orca Item 209',
    outcomeToCheckMapping: [
      { outcome: 'Protected test surface CI gate', check: 'ci.yml diff check' },
      { outcome: 'Run report validator', check: 'validate-run-report.test.ts' }
    ],
    evaluatedRevision: 'gurnard@1df4600',
    checks: [
      {
        runner: 'vitest',
        command: 'npm test',
        observation: 'All unit and integration tests passed',
        status: 'passed',
        limitations: 'Live AWS console E2E not run offline'
      }
    ],
    implementationChanges: ['scripts/validate-run-report.ts', '.github/workflows/ci.yml'],
    testChanges: ['tests/unit/scripts/validate-run-report.test.ts'],
    riskTier: 'L3',
    evidenceIndependenceBasis: 'Checks executed in clean worktree against unmodified fixtures',
    acceptanceDecision: 'accepted'
  };
}

describe('validateRunReport', () => {
  it('accepts a complete, valid dual-gate-rdd run report', () => {
    const result = validateRunReport(createValidReport());
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('rejects non-object payloads', () => {
    expect(validateRunReport(null).valid).toBe(false);
    expect(validateRunReport('invalid').valid).toBe(false);
    expect(validateRunReport([]).valid).toBe(false);
  });

  it('rejects reports missing required fields or with invalid values', () => {
    const invalid = {
      ...createValidReport(),
      approvedOutcome: '',
      approvalProvenance: '   ',
      outcomeToCheckMapping: [],
      evaluatedRevision: '',
      checks: [
        { runner: '', command: 'npm test', observation: 'ok', status: 'unknown', limitations: 123 }
      ],
      implementationChanges: [42],
      testChanges: 'not-an-array',
      riskTier: 'L4',
      evidenceIndependenceBasis: '',
      acceptanceDecision: ''
    };

    const result = validateRunReport(invalid);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('approvedOutcome'),
        expect.stringContaining('approvalProvenance'),
        expect.stringContaining('outcomeToCheckMapping'),
        expect.stringContaining('evaluatedRevision'),
        expect.stringContaining('checks[0].runner'),
        expect.stringContaining('checks[0].status'),
        expect.stringContaining('checks[0].limitations'),
        expect.stringContaining('implementationChanges'),
        expect.stringContaining('testChanges'),
        expect.stringContaining('riskTier'),
        expect.stringContaining('evidenceIndependenceBasis'),
        expect.stringContaining('acceptanceDecision')
      ])
    );
  });
});
