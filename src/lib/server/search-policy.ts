import type { HistoryPlan } from './history';

export function initialSearchChoice(
  text: string,
  intent: HistoryPlan['intent'],
  hasHistory: boolean,
) {
  // shortcut: English routing covers explicit lookups; expand from missed/false-positive eval cases.
  if (
    /\b(do not|don't|never|without)\s+(?:use\s+)?(?:web\s+)?search(?:ing)?\b|\b(?:no web search|offline only)\b/i.test(
      text,
    )
  )
    return 'none' as const;
  const explicitSearch =
    /^(?:(?:please|can you|could you)\s+)*(?:search|look up|lookup|google|browse|research|verify|fact[- ]check)\b|\b(?:search (?:the web|online|for)|web search|look up|fact[- ]check)\b/i.test(
      text,
    );
  const writing =
    /^(?:(?:please|can you|could you)\s+)*(?:write|draft|rewrite|translate|summari[sz]e|proofread|edit|compose)\b/i.test(
      text.trim(),
    );
  if (
    writing &&
    !/\b(?:search the web|web search|look up|research|verify|fact[- ]check)\b/i.test(text)
  )
    return 'none' as const;
  if (
    intent === 'recall' &&
    !/^(?:(?:please|can you|could you)\s+)*(?:search|look up|lookup|browse|verify|fact[- ]check)\b/i.test(
      text.trim(),
    )
  )
    return 'none' as const;
  if (explicitSearch) return 'required' as const;
  // Do not force a public query for unresolved references to missing private history.
  if (intent === 'revalidate') return hasHistory ? ('required' as const) : ('auto' as const);
  if (/^(?:hi|hello|hey|thanks|thank you)[!.\s]*$/i.test(text.trim())) return 'none' as const;
  const lookup =
    /\b(?:movie|film|tv show|company|product|actor|actress|director|ceo|founder)\b|\bwho (?:is|was|are)\b|\b(?:current|latest|recent)\b|\b(?:pricing|prices|availability|news|released?)\b/i.test(
      text,
    );
  return lookup ? ('required' as const) : ('auto' as const);
}
