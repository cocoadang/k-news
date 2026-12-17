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

## 공개 영상 목록 검증 (수동 수집 기록 → 인벤토리)

운영 보고에서는 `complete`를 직접 지정하지 말고, 유튜브 공식 동영상 탭을 확인해 남긴 기록으로 변환합니다. 이 검증기는 네트워크나 API 키를 사용하지 않으며 브라우저 수집기가 아닙니다. 입력에 기록한 관찰의 일관성을 검증하므로, 작업자가 직접 마지막 페이지와 원본 영상 정보를 확인해야 합니다.

```sh
node --test ops/outlook-inventory-ledger.test.mjs ops/outlook-coverage.test.mjs
node ops/outlook-inventory-ledger.mjs 2026-12-17 witness.json > inventory.json
node ops/outlook-coverage.mjs 2026-12-17 inventory.json reviews.json
```

`witness.json`은 채널 내부 ID를 키로 하며, 각 값에는 다음을 기록합니다.

- `version: 1`, 정확한 유튜브 `channelId`, 해당 공식 채널의 `videosTabUrl` (`https://www.youtube.com/channel/{channelId}/videos`), 실제 선택한 `selectedTab: "videos"`와 `sort: "latest"`, 시간대가 명시된 `observedAt`. 날짜는 한국 시간 기준이며, 당일 수치는 수집 시각 현재 공개분이지 하루가 끝났다는 뜻이 아닙니다.
- `pages: [{index: 1, ids: [영상 ID, …], after: "more"}, …]`: 공식 목록의 연속 확인 배치에만 1부터 번호를 붙입니다. 목록 끝을 명확히 관찰한 경우만 마지막 배치를 `"end"`로 기록합니다. 오류, 첫 페이지 또는 로딩 중단은 끝이 아닙니다. 후속 배치를 불러오지 못하면 `"more"` 또는 `"unknown"`으로 남깁니다. 공식 빈 탭이 명시될 때만 `emptyTabConfirmed: true`와 빈 첫 배치 `"end"`를 함께 씁니다.
- `watch: [{id, channelId, watchUrl, publishedAt, isPublic, wasOrIsLive, inShortsTab, inStreamsTab}]`: 목록에 있던 ID의 공식 `https://www.youtube.com/watch?v={id}`와 같은 채널을 대조합니다. `publishedAt`에는 원본에서 정확한 시간대를 확인한 시각만 기록합니다. 상대 날짜나 정밀도가 없는 날짜를 임의 시각으로 채우지 않습니다. 해당 영상이 쇼츠/라이브가 아니라는 근거를 확인한 경우만 각 플래그를 `false`로 쓰고, 첫 페이지에 없다는 이유로 단정하지 않습니다. 불명확하거나 확인 못 한 값은 `null`로 남깁니다.
- 종료가 입증되지 않았거나 분모에 영향을 줄 수 있는 영상의 날짜/공개/유형이 미확인인 경우 출력은 `complete: false`입니다. 중복 ID, 끊긴 배치 순서, 다른 채널·영상 URL, 모순된 유형, 잘못된 날짜는 오류로 처리합니다. 출력의 `witness`에는 수집 시각·배치 수·마지막 페이지 관찰 여부·미확인 수가 남습니다.

공개 영상 목록과 전체 자막·발언 검토는 다른 작업입니다. 분모가 확정되더라도 제목 요약이나 부분 발췌를 `fullVideo`로 올리지 않습니다. 유튜브 공식 API의 업로드 재생목록을 별도 확보할 경우에는 후보 대조에만 활용하고, 쇼츠·라이브 제외는 공식 탭과 영상의 원본 정보를 통해 별도로 확인합니다.
