import { Type } from '@google/genai';
import { db } from './db';
import { getGeminiClient, getGeminiModel } from './newsAnalysisClient';

export interface CompanyKeywordSuggestions {
  coreBusinesses: string[];
  searchKeywords: string[];
  importantKeywords: string[];
}

/**
 * Uses Gemini to suggest latest core businesses and high-yield search keywords for a company.
 */
export async function suggestCompanyKeywords(
  companyName: string,
  ticker?: string
): Promise<CompanyKeywordSuggestions> {
  const sanitizeTag = (tag: unknown, maxLen = 20): string => {
    if (typeof tag !== 'string') return '';
    let clean = tag.trim().replace(/^[-•*#\d.]+\s*/, '');
    clean = clean.replace(/[.:;]+$/, '').trim();
    if (clean.length > maxLen) {
      clean = clean.slice(0, maxLen).trim();
    }
    return clean;
  };

  const ai = getGeminiClient();
  const modelId = getGeminiModel();

  if (!ai) {
    db.addLog('Gemini', 'info', `OPENAI_API_KEY is not configured. Returning high-quality default keywords for ${companyName}.`);
    return {
      coreBusinesses: [
        `${companyName} 주력사업`,
        `${companyName} 서비스`,
        'AI/클라우드',
        '핵심 인프라'
      ].slice(0, 4),
      searchKeywords: [
        companyName,
        ticker ? `${companyName} ${ticker}` : `${companyName} 주가`,
        `${companyName} 실적`,
        `${companyName} AI`,
        `${companyName} 투자`,
        `${companyName} CAPEX`
      ].slice(0, 6),
      importantKeywords: [companyName, ticker || '실적', 'CAPEX', 'M&A', '투자', '규제'].slice(0, 6)
    };
  }

  const prompt = `대상 기업: ${companyName}${ticker ? ` (티커: ${ticker})` : ''}

[필수 지침]
1. coreBusinesses: 설명형 문장이 절대 아니어야 하며, 2~3단어 이내의 간결한 핵심 사업/제품명(예: 'iPhone', 'Apple Intelligence', 'Cloud', 'Vision Pro')으로만 엄선 3~4개 단답형 배열로 반환할 것. (각 항목 20자 이내, 최대 4개 엄격 제한)
2. searchKeywords: 구글 뉴스 및 외신 RSS에서 시장을 움직이는 핵심 뉴스를 수집하는 데 가장 효과적인 투자/재무 영문 및 한글 복합 검색 키워드 엄선 5~6개 생성. (각 항목 30자 이내, 최대 6개 엄격 제한)
3. importantKeywords: 해당 기업 관련 뉴스 분석 시 가중치를 둘 핵심 식별 키워드 엄선 5~6개.`;

  try {
    const response = await ai.models.generateContent({
      model: modelId,
      contents: prompt,
      config: {
        systemInstruction:
          '너는 최고 투자 인텔리전스 분석가다. coreBusinesses는 문장이 아닌 2~3단어 이내의 간결한 핵심 사업/제품명(예: "iPhone", "Apple Intelligence", "Cloud", "Vision Pro")으로만 엄선 3~4개 단답형 배열로 반환할 것. searchKeywords는 구글 뉴스/외신 수집용 핵심 투자/재무 복합 키워드를 최대 6개 이내로 엄선하고, importantKeywords는 핵심 식별 키워드 5~6개를 JSON으로 응답하라.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            coreBusinesses: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '문장이 아닌 2~3단어 이내의 간결한 핵심 사업/제품명(예: iPhone, Apple Intelligence, Cloud, Vision Pro) 3~4개 단답형 배열 (최대 4개)',
            },
            searchKeywords: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '구글 뉴스/외신 수집용 핵심 영문 및 한글 복합 키워드 (최대 6개)',
            },
            importantKeywords: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '중요도 판단 시 가중치를 부여할 핵심 식별 키워드 (최대 6개)',
            },
          },
          required: ['coreBusinesses', 'searchKeywords', 'importantKeywords'],
        },
        maxOutputTokens: 512,
      },
    });

    if (response.usageMetadata) {
      const { promptTokenCount, candidatesTokenCount, totalTokenCount } = response.usageMetadata;
      db.addLog(
        'Gemini',
        'info',
        `[Token Usage: keywords] prompt: ${promptTokenCount ?? 0}, output: ${candidatesTokenCount ?? 0}, total: ${totalTokenCount ?? 0}`
      );
    }

    const text = response.text || '{}';
    const parsed = JSON.parse(text);

    const rawBusinesses: unknown[] = Array.isArray(parsed.coreBusinesses) ? parsed.coreBusinesses : [];
    const sanitizedBusinesses = rawBusinesses
      .map((b) => sanitizeTag(b, 20))
      .filter((b) => b.length > 0)
      .slice(0, 4);

    const rawSearchKeywords: unknown[] = Array.isArray(parsed.searchKeywords) ? parsed.searchKeywords : [];
    const sanitizedSearchKeywords = rawSearchKeywords
      .map((k) => sanitizeTag(k, 30))
      .filter((k) => k.length > 0)
      .slice(0, 6);

    const rawImportantKeywords: unknown[] = Array.isArray(parsed.importantKeywords) ? parsed.importantKeywords : [];
    const sanitizedImportantKeywords = rawImportantKeywords
      .map((k) => sanitizeTag(k, 20))
      .filter((k) => k.length > 0)
      .slice(0, 6);

    return {
      coreBusinesses: sanitizedBusinesses.length > 0
        ? sanitizedBusinesses
        : [`${companyName} 사업`, 'AI 인프라'].slice(0, 4),
      searchKeywords: sanitizedSearchKeywords.length > 0
        ? sanitizedSearchKeywords
        : [companyName, ticker ? `${companyName} ${ticker}` : `${companyName} 주가`, '실적'].filter(Boolean).slice(0, 6),
      importantKeywords: sanitizedImportantKeywords.length > 0
        ? sanitizedImportantKeywords
        : [companyName, '실적', '투자'].slice(0, 6),
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    db.addLog('Gemini', 'warn', `Gemini keyword suggestion error for ${companyName}: ${errorMsg}. Using fallback.`);
    return {
      coreBusinesses: [
        `${companyName} 주력사업`,
        `${companyName} 서비스`,
        '클라우드/AI',
        '인프라'
      ].slice(0, 4),
      searchKeywords: [
        companyName,
        ticker ? `${companyName} ${ticker}` : `${companyName} stock`,
        `${companyName} earnings`,
        `${companyName} capex`,
        `${companyName} 실적`,
        `${companyName} 투자`
      ].slice(0, 6),
      importantKeywords: [companyName, ticker || '실적', 'CAPEX', 'M&A', '투자', '규제'].slice(0, 6)
    };
  }
}
