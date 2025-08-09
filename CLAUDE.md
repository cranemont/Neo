# 개발 가이드

설치, 로컬 예제, Gemini 탐색의 실행 순서는 [README](README.md)에 있습니다. 명령은 저장소 루트에서 실행합니다.

## 패키지

| 패키지 | 수정할 때 먼저 볼 파일 |
| --- | --- |
| `explorer` | [program.ts](packages/explorer/src/program.ts)에서 CLI를 정의하고 [config.ts](packages/explorer/src/config.ts)에서 YAML 필드를 검증합니다. |
| `playwright-mcp` | [server.ts](packages/playwright-mcp/server.ts)에서 브라우저 실행 옵션을 읽고 표준 입출력으로 탐색기의 요청을 받습니다. |
| `test-runner` | [ScenarioConverter.ts](packages/test-runner/src/converter/ScenarioConverter.ts)에서 JSON 시나리오를 Playwright 테스트로 변환합니다. |
| `client-electron` | [main.ts](packages/client-electron/src/main.ts)에서 tRPC로 탐색기를 호출합니다. |

## Electron 화면 실행

CLI와 로컬 예제는 Electron 실행 파일이 필요 없어 기본 설치에서 다운로드를 생략합니다. 데스크톱 화면을 열려면 Node.js 22에서 아래 명령을 실행합니다.

```sh
node packages/client-electron/node_modules/electron/install.js
pnpm start:client
```

`QA Agent` 창에서 시나리오와 시작 주소를 입력할 수 있습니다. 창을 열면 탐색 서버가 `127.0.0.1:3000`에서 시작합니다. `Run Test`를 실행하려면 Gemini API 키를 입력합니다.

## 변경 확인

- `pnpm build`는 워크스페이스 패키지를 빌드합니다. 브라우저 조작이나 시나리오 변환을 수정하면 `pnpm --filter test-runner demo`로 로컬 예제도 실행합니다.
- `pnpm exec biome check <파일 경로>`로 수정한 JS·TS 파일을 검사합니다. 루트의 `pnpm lint`와 `pnpm format`은 파일을 고칩니다.
- 테스트에는 예제 계정과 화면을 사용합니다. API 키, 브라우저 인증 상태, 실행 로그, 추적 파일은 로컬에서만 보관합니다.
