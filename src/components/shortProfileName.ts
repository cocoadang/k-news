// Keep original channel names in article credits, search and source data.
const profileNames = new Map([
  ['이효석아카데미', '이효석'],
  ['박종훈의 지식한방', '박종훈'],
  ['전인구경제연구소', '전인구'],
  ['경제읽어주는남자', '경읽남'],
]);

export const shortProfileName = (name: string) => profileNames.get(name) ?? name;
