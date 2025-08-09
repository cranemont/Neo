import type { ConversionResult, PlaywrightAction, TestScenario } from '../types';
import { parseCount } from '../types/count';

const ERROR_MESSAGES = {
  INVALID_SCENARIO: 'Invalid scenario: missing required fields',
  UNSUPPORTED_ACTION: (action: string) => `Unsupported action: ${action}`,
  MISSING_BASE_URL: 'baseUrl is required for relative URL assertions',
} as const;

/**
 * 테스트 시나리오를 Playwright 테스트 파일로 변환하는 클래스
 */
export class ScenarioConverter {
  constructor(
    private scenario: TestScenario,
    private options = {
      outputDir: 'tests',
      includeComments: true,
    },
  ) {}

  /**
   * 시나리오 구조와 지원되는 액션들을 검증
   * @throws {Error} 시나리오가 유효하지 않거나 지원되지 않는 액션이 포함된 경우
   */
  private validateScenario() {
    if (!this.scenario.id || !this.scenario.scenario || !Array.isArray(this.scenario.actions)) {
      throw new Error(ERROR_MESSAGES.INVALID_SCENARIO);
    }

    if (typeof this.scenario.id !== 'string' || /[/\\]/.test(this.scenario.id)) {
      throw new Error('Scenario ID must be a filename without directory separators.');
    }

    // 상대 URL assertion이 있는 경우 baseUrl 검증
    if (
      this.scenario.assertions?.some(
        (assertion) =>
          assertion.toolName === 'playwright_url' && assertion.parameters.url.startsWith('/') && !this.scenario.baseUrl,
      )
    ) {
      throw new Error(ERROR_MESSAGES.MISSING_BASE_URL);
    }
  }

  private responseName(id: string): string {
    const index = this.scenario.actions.findIndex(
      (action) => action.toolName === 'playwright_expect_response' && action.parameters.id === id,
    );
    if (index === -1) throw new Error(`Unknown response ID: ${id}`);
    return `response${index + 1}`;
  }

  private comment(action: PlaywrightAction): string {
    if (!this.options.includeComments || !action.description) return '';
    const text = action.description.replace(/[\r\n\u2028\u2029]+/g, ' ');
    return `  // ${text}\n`;
  }

  /**
   * 테스트 파일에 필요한 import 구문 생성
   */
  private generateImports(): string {
    let imports = `import { test, expect } from '@playwright/test';\n`;

    if (this.scenario.preconditions?.length) {
      imports += `import { runScenario } from '../src/helpers/scenarioRunner';\n`;
    }

    return imports;
  }

  /**
   * Playwright 액션을 테스트 스텝으로 변환
   * @param action 변환할 액션
   * @returns 변환된 테스트 스텝 코드
   */
  private convertActionToStep(action: PlaywrightAction): string {
    const { toolName, parameters } = action;

    switch (toolName) {
      case 'playwright_navigate':
        return `await page.goto(${JSON.stringify(parameters.url)});`;

      case 'playwright_click':
        return `await page.click(${JSON.stringify(parameters.selector)});`;

      case 'playwright_hover':
        return `await page.hover(${JSON.stringify(parameters.selector)});`;

      case 'playwright_fill':
        return `await page.fill(${JSON.stringify(parameters.selector)}, ${JSON.stringify(parameters.value)});`;

      case 'playwright_select':
        return `await page.selectOption(${JSON.stringify(parameters.selector)}, ${JSON.stringify(parameters.value)});`;

      case 'playwright_screenshot': {
        const options = parameters.fullPage ? 'fullPage: true' : '';
        return `await page.screenshot({ path: ${JSON.stringify(`${parameters.name}.png`)}${options ? `, ${options}` : ''} });`;
      }

      case 'playwright_expect_response':
        return `const ${this.responseName(parameters.id)} = await page.waitForResponse(${JSON.stringify(parameters.url)});`;

      default:
        throw new Error(ERROR_MESSAGES.UNSUPPORTED_ACTION(toolName));
    }
  }

  /**
   * 사전 조건 설정 코드 생성
   */
  private generatePreconditions(): string {
    if (!this.scenario.preconditions?.length) return '';

    const preconditionSteps = this.scenario.preconditions
      .map((scenarioId) => `  await runScenario(page, ${JSON.stringify(scenarioId)});`)
      .join('\n');

    return `// 사전 조건 설정
test.beforeEach(async ({ page }) => {
${preconditionSteps}
});
  `;
  }

  /**
   * 시나리오의 assertion들을 코드로 생성
   */
  private generateAssertions(): string {
    if (!this.scenario.assertions?.length) return '';

    const assertionSteps = this.scenario.assertions
      .map((assertion) => {
        const step = this.convertAssertionToStep(assertion);
        return `${this.comment(assertion)}  ${step}`;
      })
      .join('\n\n');

    return `\n${assertionSteps}`;
  }

  /**
   * Playwright assertion을 테스트 스텝으로 변환
   * @param assertion 변환할 assertion
   * @returns 변환된 assertion 코드
   */
  private convertAssertionToStep(assertion: PlaywrightAction): string {
    const { toolName, parameters } = assertion;

    switch (toolName) {
      case 'playwright_assert_response':
        if (parameters.value) {
          return `expect(await ${this.responseName(parameters.id)}.text()).toContain(${JSON.stringify(parameters.value)});`;
        }
        return `expect(${this.responseName(parameters.id)}.ok()).toBeTruthy();`;

      case 'playwright_url': {
        const expectedUrl = parameters.url.startsWith('/')
          ? `${this.scenario.baseUrl}${parameters.url}`
          : parameters.url;
        return `await expect(page).toHaveURL(${JSON.stringify(expectedUrl)});`;
      }

      case 'playwright_count': {
        const { count, greaterThan } = parseCount(parameters.count);
        const locator = `page.locator(${JSON.stringify(parameters.selector)})`;
        return greaterThan
          ? `await expect.poll(() => ${locator}.count()).toBeGreaterThan(${count});`
          : `await expect(${locator}).toHaveCount(${count});`;
      }

      default:
        throw new Error(ERROR_MESSAGES.UNSUPPORTED_ACTION(toolName));
    }
  }

  /**
   * 시나리오를 Playwright 테스트 파일로 변환
   * @returns 테스트 코드와 파일 정보를 포함한 변환 결과
   */
  public async convert(): Promise<ConversionResult> {
    this.validateScenario();

    const steps = this.scenario.actions
      .map((action) => {
        const step = this.convertActionToStep(action);
        return `${this.comment(action)}  ${step}`;
      })
      .join('\n\n');

    const testCode = `${this.generateImports()}${this.generatePreconditions()}
test(${JSON.stringify(this.scenario.scenario)}, async ({ page }) => {
${steps}${this.generateAssertions()}
});
`;

    return {
      testCode,
      filePath: `${this.options.outputDir}/${this.scenario.id}.spec.ts`,
      scenarioId: this.scenario.id,
    };
  }
}
