# PlugReady — 나라별 콘센트·전압·수돗물·긴급번호·시차 체크 킷 (웹 테스트판)

- 라이브: https://ones4u.github.io/plugready-app/
- 개인정보처리방침: https://ones4u.github.io/plugready-app/privacy.html
- 기획서: `plans/new-ad-apps-v1/04-plug-voltage-kit.md`
- 데이터 확인일: **2026-12-22** (`checked: 2026-12-22`, `reviewDue: 2027-06-22`)

## 무엇을 하나

| 탭 | 내용 |
| --- | --- |
| **Countries** | **198개국·지역** 검색(영문·한글·ISO 코드) + 7개 지역 칩 필터, 국가별 플러그 타입 미니 SVG·전압·수돗물 배지·홈 기준 시차, 최근 본 국가 5개, ☆ 저장 |
| **국가 상세** | 플러그 **큰 인라인 SVG(A~O 15종 자체 제작)** + 타입 설명·접지·최대 전류, 전압·주파수·홈 비교(어댑터 필요/불필요), **내 기기 판정**(전압·W·Hz 입력 → 스위치모드/어댑터만/변환기 필요·고전력 경고·주파수 차이), 수돗물(상태·설명·공식/컴파일 구분·출처), 긴급번호(`tel:` 링크), **시차**(IANA tz + Intl 실시간 계산, 서머타임 자동, 다중 시간대, 통화하기 좋은 시간), 출처·확인일·오류 신고 |
| **Compare** | 최대 **4개국** 나란히 비교(플러그·전압/주파수·수돗물·긴급번호·홈 대비 시차·현지 시각) |
| **Kit** | 홈→목적지 선택 시 **자동 생성 체크리스트**(어댑터·전압·수돗물·보조배터리·액체류·긴급번호·서류·eSIM) 체크 저장, **내 기기** 목록 저장(이름·전압·W) 및 목적지별 즉시 판정 |
| **Saved** | 저장한 국가, About·개인정보·면책·출처, 크로스링크, 저장 데이터 초기화 |

공통: **오프라인 우선 PWA**(`sw.js`가 `cache:"reload"`로 앱 셸·JSON 선캐시, `manifest.webmanifest`) · **다크 모드**(시스템 자동 + 수동 토글) · **영어/한국어 전환** · **홈 국가 선택**(기본 KR) · `localStorage` 저장(서버 전송 없음).

광고 자리 시뮬레이션(실제 광고 요청 없음): 하단 고정 배너 + **국가 상세 5번째 열람마다 제한적 전면 모달**(5회마다·180초 쿨다운·세션당 1회). **긴급·안전 카드(`🆘 Emergency & safety card`)와 Kit 체크리스트에서는 전면이 절대 뜨지 않음** — 안전 화면은 별도 코드 경로(`openSafety`)로 열리고 광고 카운터를 올리지 않습니다.

## 폴더 구조

```
www/                  웹 테스트판 소스 (GitHub Pages는 docs/ 를 서빙)
  index.html  privacy.html  sw.js  manifest.webmanifest  icon.svg
  css/app.css
  js/plug-core.js     호환/판정/시차/체크리스트 엔진 (브라우저·Node 겸용)
  js/app.js           UI 컨트롤러
  data/countries.json   198개국 레코드 + meta(출처·면책)
  data/plug-types.json  플러그 타입 15종(A~O) 설명 + 자체 제작 SVG 15종
tests/plug-core.test.js  Node 단위 테스트 (외부 의존성 없음)
docs/                 www/ 복사본 + .nojekyll (GitHub Pages branch main / docs)
```

## 데이터 검증 범위

- **국가 수**: 198개국·지역 — UN 회원국 193 + 대만(TW)·코소보(XK)·팔레스타인(PS)·바티칸(VA)·홍콩(HK). ISO 3166-1 alpha-2 기준, 중복 없음.
- **플러그·전압·주파수**: PlugVerdict 세계 플러그 데이터셋(CC BY 4.0, snapshot 2026-12-20)을 기반으로 **IEC World Plugs**(`iec.ch/world-plugs`)·**WorldStandards.eu**(플러그·전압 국가표, 2025-09-07 갱신)와 교차 확인. 모든 국가에 `plugs[]`(A~O 중 1개 이상)·`voltage[]`·`frequency[]`·`variation`(none/regional/mixed/transitional)·`plugNote`·`confidence.plugCrossCheck` 수록.
- **SVG 15종(A~O)**: 직접 그린 인라인 SVG. 모두 `viewBox="0 0 64 64"`, `currentColor`(다크 모드 대응), 서로 다른 15종. 테스트에서 존재·형식·중복 여부 검증.
- **수돗물**: `safe / advisory / unsafe / unknown` 4값 + 국가별 설명 + `confidence`(official 45개국 / compiled 153개국). official은 CDC Yellow Book 수돗물 안전 목록 및 보건당국 자료 기준, compiled는 MyTripTools 국가별 수돗물 안내(2026-09-14 검토) 컴파일. 모든 레코드에 출처·확인일.
- **긴급번호**: 경찰·구급·소방·통합 번호. EmergencyNumbersAPI(ODbL, Wikipedia 기반) + 주요국 정부·관광청 페이지로 보정(예: KR 112/119, JP 110/119, US 911, GB 999, AU 000, EU 112). 전 198개국에 1개 이상 번호 존재(테스트 검증). 현지 사정으로 달라질 수 있다는 주의 문구 고정.
- **시차**: 저장된 오프셋 없이 **IANA tz 목록 + `Intl.DateTimeFormat` 실시간 계산**(서머타임 자동). 다중 시간대 국가(US·CA·AU·RU·BR·ID·MX·KZ·MN 등)는 대표 시간대 목록을 함께 표시. 테스트에서 런던·뉴욕·시드니 서머타임(1월 vs 7월) 오프셋과 한국↔런던 +9h/+8h 변화 검증.
- **면책**: "참고용, 출발 전 기기 라벨·현지 공식 안내 확인" — 모든 상세 화면·About·privacy에 고정.

## 테스트

```bash
node tests/plug-core.test.js   # 28 tests
```

검증 범위: 데이터 정합성(198개국·ISO 중복·A~O·전압/주파수·tz 유효성·수돗물·긴급번호·출처·확인일), SVG 15종, 검색(영문·한글·코드·지역), 플러그 호환(Europlug C→E/F/K/L/J/N/O, A/B→O), 어댑터 판정(8쌍), 기기 판정(스위치모드·단일 전압·강압/승압·고전력·주파수), IANA 서머타임 시차, 수돗물/긴급 헬퍼, 체크리스트 생성.

## 배포

GitHub Pages: `ones4u/plugready-app` → branch `main`, folder `/docs`. `www/` 수정 후 `docs/`에 복사해 커밋한다.

## 다음 단계 (이번 범위 밖)

- Android Kotlin WebView 래퍼(`WebViewAssetLoader` 오프라인 번들), AdMob(배너·전면 every_n=5 / 180 s·UMP), `app-ads.txt`, 스토어 자산.
- 제휴 링크(멀티 어댑터·보조배터리·eSIM·여행자보험), 추가 언어(KO/JA/DE/ES), 3·4번째 국가 비교 리워드 옵션.
