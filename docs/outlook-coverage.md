# 2020년 이후 전망 검토 진척 집계

다른 운영 기능과 분리된 읽기 전용 도구입니다. 운영 수집, 발송, 모델 호출, 결제를 실행하지 않습니다.

```sh
node --test ops/outlook-coverage.test.mjs
node ops/outlook-coverage.mjs 2026-12-16 [inventory.json] [reviews.json]
```

- 기간: 2020-01-01부터 보고 기준일까지. 채널은 `INVESTING_CHANNELS` 등록 목록(미과장 포함 9곳).
- 채널의 일반 동영상 탭은 후보 목록입니다. Shorts 및 라이브 탭과 대조하고, 개별 영상의 게시일과 공개 여부, 라이브 상태를 확인합니다. 목록의 상대적 날짜, 제목, 재생시간만으로 유형이나 정확한 날짜를 정하지 않습니다.
- 인벤토리: 채널 ID별로 `{through, complete, rows: [{id, format, date}]}`. 여기서 채널 ID는 코드의 `wisdomtooth` 등 내부 ID입니다. `format`은 `regular|short|live|unknown`. 불명확한 날짜는 `null`. `complete`는 일반 동영상 탭의 전체 목록 범위를 확인했을 때만 `true`입니다. 집계 기준일이 다르거나 미확인 행이 남으면 분모를 내지 않습니다.
- 검토 기록: 채널별 `[{id, status, fullVideo, reviewedOn, seconds}]`. `status`는 `outlook|no_outlook|captions_unavailable`. 앞 두 상태에는 전체 영상의 발언 검토와 날짜가 필요하며, `outlook`은 재생 시작점(초)도 필요합니다. 다른 사람의 인용, 과거 회고, 단순 보도는 진행자의 전망이 아닙니다. 배포된 카드의 해당 구간을 확인했더라도 전체 영상을 검토했다는 뜻은 아닙니다. 자막을 얻지 못한 영상은 전망 없음이 아닙니다.
- 원문이나 자막 전문을 저장소에 올리지 않습니다. 영상 ID와 검토 상태 및 근거 재생 시점만 남깁니다.
- 인물은 직접 인터뷰·연설·서한에 귀속되는 전망만 넣습니다. 13F, 제목, 사후 재인용의 기사 날짜로 연도 공백을 메우지 않습니다.
