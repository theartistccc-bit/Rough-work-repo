// Nsibidi: only verified, non-restricted symbols may ever be shown. "Unexplained" is allowed.
export function usableSymbols(data) {
  return (data.symbols ?? []).filter((s) => s.verified === true && !s.restricted);
}

export function symbolMeaning(symbol) {
  return symbol.meaning && symbol.verified ? symbol.meaning : 'Unexplained';
}
