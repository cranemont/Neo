import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { type ExecutionResult, ExecutionStatus } from '../codegen/ExecutionResult.js';
import type { EvaluationResult } from '../llm/prompt/evaluate.js';

class TestStatus {
  static readonly PASSED = new TestStatus('PASSED');
  static readonly PASSED_SUSPICIOUS = new TestStatus('PASSED_SUSPICIOUS');
  static readonly FAILED = new TestStatus('FAILED');
  static readonly FAILED_SUSPICIOUS = new TestStatus('FAILED_SUSPICIOUS');
  static readonly ERROR = new TestStatus('ERROR');

  constructor(readonly code: string) {}

  static of(executionStatus: ExecutionStatus, evaluationResult?: EvaluationResult): TestStatus {
    switch (executionStatus) {
      case ExecutionStatus.SUCCESS:
        return evaluationResult?.isValid ? TestStatus.PASSED : TestStatus.PASSED_SUSPICIOUS;
      case ExecutionStatus.FAILURE:
        return evaluationResult?.isValid ? TestStatus.FAILED : TestStatus.FAILED_SUSPICIOUS;
      case ExecutionStatus.ERROR:
        return TestStatus.ERROR;
      default:
        throw new Error(`Unknown execution status: ${executionStatus}`);
    }
  }
}

export class Report {
  readonly results: {
    id: string;
    scenario: string;
    status: string;
    statusDescription: string;
    evaluation?: {
      isStatusValid: boolean;
      reason: string;
    };
    generatedCodes: {
      actions: string[];
      assertion?: string;
    };
    context: {
      baseUrl: string;
      userInputs: { key: string; description: string; value: string }[];
      domainContext: string[];
    };
  }[];

  constructor(
    results: {
      id: string;
      executionResult: ExecutionResult;
      evaluationResult?: EvaluationResult;
    }[],
  ) {
    this.results = results.map((result) => {
      return {
        id: result.id,
        scenario: result.executionResult.executionContext.scenario,
        status: TestStatus.of(result.executionResult.status, result.evaluationResult).code,
        statusDescription: result.executionResult.description,
        evaluation: result.evaluationResult
          ? {
              isStatusValid: result.evaluationResult.isValid,
              reason: result.evaluationResult.reason,
            }
          : undefined,
        generatedCodes: {
          actions: [...result.executionResult.playwrightCodes],
          assertion: result.executionResult.playwrightAssertion,
        },
        context: {
          baseUrl: result.executionResult.executionContext.baseUrl,
          userInputs: result.executionResult.executionContext.userInputs.map((input) => {
            return {
              key: input.key,
              description: input.description,
              value: input.key,
            };
          }),
          domainContext: [...result.executionResult.executionContext.domainContext],
        },
      };
    });
  }

  exportWithTraces(baseDir: string, traceDir: string) {
    for (const result of this.results) {
      const resultDir = path.join(baseDir, result.status, result.id);
      fs.mkdirSync(resultDir, { recursive: true });
      fs.writeFileSync(path.join(resultDir, 'report.json'), JSON.stringify(result, null, 2));
      fs.writeFileSync(path.join(resultDir, `test-${result.id}.spec.ts`), this.generateTestContent(result));

      const sourceTraceDir = path.join(traceDir, result.id);
      if (fs.existsSync(sourceTraceDir)) {
        const zip = new AdmZip();
        zip.addLocalFolder(sourceTraceDir);
        zip.writeZip(path.join(resultDir, 'trace.zip'));
      }
    }
  }

  private generateTestContent(result: (typeof this.results)[number]): string {
    const lines = [
      "import { test, expect } from '@playwright/test';",
      '',
      `test(${JSON.stringify(result.scenario)}, async ({ page }) => {`,
      ...result.generatedCodes.actions.map((code) => `  ${code}`),
    ];

    if (result.generatedCodes.assertion) {
      lines.push('', '  // Review this generated assertion before enabling it.');
      for (const line of result.generatedCodes.assertion.split(/\r\n|[\r\n\u2028\u2029]/)) {
        lines.push(`  // ${line}`);
      }
    }
    if (result.status !== TestStatus.PASSED.code) {
      const reason = result.evaluation?.reason ?? result.statusDescription;
      lines.push(`  throw new Error(${JSON.stringify(`${result.status}: ${reason}`)});`);
    }

    return [...lines, '});', ''].join('\n');
  }
}
