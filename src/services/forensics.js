export function detectTie(claims) {
  if (claims.length < 2) return { tied: false, claimIds: [], score: null };
  const topScore = Math.max(...claims.map((claim) => claim.match_score));
  const topClaims = claims.filter((claim) => claim.match_score === topScore);
  if (topClaims.length < 2) return { tied: false, claimIds: [], score: topScore };
  return { tied: true, claimIds: topClaims.map((claim) => claim.id), score: topScore };
}
