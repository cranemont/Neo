# Neo

Neo는 자연어로 설명한 QA 시나리오를 브라우저에서 실행하는 실험 도구입니다. 예를 들어 “할 일을 추가하면 목록에 나타난다”는 시나리오를 주면, 모델이 페이지를 살펴보고 입력란과 버튼을 고릅니다. Neo는 실제 조작을 Playwright 코드로 저장하고 모델이 성공이나 실패로 판단한 근거를 기록합니다.

## API 키 없이 실행하기

예제는 로컬에서 열리는 할 일 목록을 사용합니다. Node.js 22와 pnpm을 준비한 뒤 저장소 루트에서 실행합니다.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm --filter test-runner exec playwright install chromium
pnpm --filter test-runner demo
```

마지막 명령은 [시나리오 JSON](packages/test-runner/scenarios/add-task.json)을 Playwright 테스트로 변환한 뒤 Chromium에서 실행합니다. 테스트는 `Task` 입력란에 `Review the release notes`를 입력하고 `Add task`를 누릅니다. 목록에 같은 문구가 나타나면 테스트가 통과합니다. 이 경로는 저장된 단계를 재생하므로 모델 호출이 필요 없습니다.

## 같은 페이지를 Gemini로 탐색하기

탐색할 때는 Gemini API 키와 Google Chrome이 필요합니다. 로컬 예제는 앞에서 설치한 Chromium으로 재생하고, 탐색용 MCP 서버는 Chrome을 엽니다.

1. 저장소 루트에서 예제 서버를 실행합니다. 서버가 실행되는 동안 `http://127.0.0.1:4173/`에서 할 일 목록을 열 수 있습니다.

   ```sh
   pnpm --filter test-runner demo:serve
   ```

2. 다른 터미널에서 저장소 루트로 이동합니다. `GEMINI_API_KEY` 환경 변수에 키를 설정한 뒤 탐색을 시작합니다. 모델을 지정하려면 `GEMINI_MODEL`에 사용할 수 있는 Gemini 모델 이름을 설정합니다.

   ```sh
   pnpm start:explore-file --file packages/explorer/examples/example.yaml
   ```

3. 탐색이 끝나면 `packages/explorer/report/`에서 시나리오별 `report.json`과 생성한 `.spec.ts` 파일을 엽니다. 보고서에는 첫 판정과 모델이 실행 기록을 다시 검토한 이유가 있습니다. 모델이 제안한 검증문은 테스트 파일에 주석으로 표시합니다. 회귀 테스트로 사용하려면 검증문을 기대 결과에 맞게 수정하고 주석을 해제합니다.

[예제 YAML](packages/explorer/examples/example.yaml)의 `steps`와 `expectation`을 바꾸면 같은 페이지에서 다른 시나리오를 탐색할 수 있습니다. 예제 서버를 실행한 상태에서 `pnpm report:test`로 생성한 테스트를 재생합니다. `pnpm report:show`로 Playwright의 실행 보고서를 열 수 있습니다. 실행 기록과 생성한 코드에는 입력값이나 화면 내용이 남을 수 있습니다. 예제에는 테스트용 데이터만 사용합니다.

### 개별 명령

| 목적 | 저장소 루트에서 실행할 명령 |
| --- | --- |
| YAML 없이 시나리오 하나 탐색 | `pnpm start:explore --url http://127.0.0.1:4173/ --scenario "Add one task" --headless` |
| 사용자가 브라우저에서 직접 한 조작을 코드로 기록 | `pnpm start:record --url http://127.0.0.1:4173/` |
| 탐색 옵션과 기본값 확인 | `pnpm --filter explorer explore --help` |

녹화를 마치려면 터미널에서 `Ctrl+C`를 누릅니다. 기본 저장 위치는 `packages/explorer/preconditions/recording-*.spec.js`입니다.

## 코드 읽기

- [PlaywrightCodegen](packages/explorer/src/codegen/PlaywrightCodegen.ts)은 Gemini가 고른 도구를 MCP 서버에 요청하고, 브라우저 응답을 다음 모델 호출에 전달합니다. 이전 응답에서는 페이지 스냅샷을 지우고 당시 수행한 조작은 남깁니다.
- [Evaluator](packages/explorer/src/evaluator/Evaluator.ts)는 YAML 탐색이 끝난 뒤 실행 기록과 마지막 페이지 스냅샷으로 모델의 첫 판정을 다시 검토합니다. [Report](packages/explorer/src/reporter/Report.ts)는 두 판정을 조합해 결과를 분류하고 시나리오별 보고서를 저장합니다.
- [test-runner](packages/test-runner)는 정해진 단계를 Playwright 테스트로 옮깁니다. 로컬 예제는 이 변환기로 테스트 파일을 생성합니다.

탐색에서는 모델이 매번 다른 조작을 고를 수 있습니다. 같은 절차를 반복해서 확인하려면 검토한 Playwright 테스트를 사용합니다. 테스트에 필요한 계정이나 데이터는 실행 전에 준비해야 합니다.
