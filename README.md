# 공부 플래너

D-Day까지 하루 공부 계획을 자동으로 짜 주는 웹앱입니다.

- 시험 이름·날짜, 요일별 공부 가능 시간
- 과목별 교재·인강 분량(단위·개수·1단위 소요 시간)
- 매일 루틴, 요일/날짜 고정 일정
- D-3~ 총정리(복습) 기간 자동 배려
- 오늘 체크리스트·스톱워치, 캘린더, 과목별 진도, 7일 통계
- **사진·PDF·텍스트로 자동 채우기**: 열품타 공부시간 캡처, 모트모트·굿노트·종이 플래너 사진/PDF,
  자유 메모를 Gemini API로 읽어 1~5단계를 채움 (읽은 내용과 추정 값을 나눠 요약)
  - 키는 `localStorage`의 `study_planner_gemini_key`에만 저장, 요청은 `?key=` 쿼리만 사용
  - 무료 키: https://aistudio.google.com/apikey · 키가 없으면 텍스트 메모만 로컬 패턴 파서로 채움
- 로컬 저장 + 계정 로그인 시 `study_planners/{uid}` 실시간 동기화

## GitHub Pages 배포

1. https://github.com/new 에서 공개 저장소 `study-planner`를 만들고(README 포함) 만듭니다.
2. Settings → Pages → Source: `Deploy from a branch`, Branch: `main`, 폴더: `/ (root)` → **Save**.
3. 이 폴더의 파일을 `main` 브랜치에 올리면 `https://kaoruko-dot.github.io/study-planner/` 에서 열립니다.

계정 동기화를 쓰려면 Firestore 보안 규칙에 아래를 추가해야 합니다.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid} { allow read, write: if request.auth != null && request.auth.uid == uid; }
    match /study_planners/{uid} { allow read, write: if request.auth != null && request.auth.uid == uid; }
  }
}
```
