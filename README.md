# Diagram to RTL

블록 다이어그램으로 디지털 회로의 모듈, 포트, 비트 폭, 계층과 연결 관계를 설계하고 SystemVerilog RTL 초안을 생성하는 웹 프로토타입입니다.

## 주요 기능

- 회로 블록 드래그 앤 드롭 및 포트 간 연결
- 조합회로·순차회로와 계층 구조 시각화
- 포트 방향, 비트 폭, Clock/Reset, 다중 Driver 사전 검사
- Top 모듈, 하위 모듈 Interface 및 내부 Net 자동 생성
- 생성된 SystemVerilog 파일 개별 저장 또는 ZIP 일괄 다운로드
- 다중 선택, 화면 이동, 연결 해제, 실행 취소/다시 실행

## 실행 방법

Node.js 22 이상이 필요합니다.

```bash
npm install
npm run dev
```

로컬 주소는 기본적으로 `http://localhost:3000`입니다.

## 빌드

```bash
# Vinext/Sites 빌드
npm run build

# GitHub Pages용 정적 빌드
npm run build:pages
```

GitHub Pages 배포는 `main` 브랜치가 갱신될 때 `.github/workflows/deploy-pages.yml`을 통해 자동으로 실행됩니다.

## 기술 구성

- React 19, TypeScript
- React Flow 12
- Vinext, Vite
- SystemVerilog 생성기
- fflate 기반 RTL ZIP 내보내기

> 현재 AI Custom Block은 외부 LLM API에 연결되지 않은 프로토타입용 기본 블록입니다. RTL 생성은 설계 그래프와 구조화된 규칙을 기반으로 동작합니다.
