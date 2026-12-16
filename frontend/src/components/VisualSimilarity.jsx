import { visualSimilarity } from '../utils/visualSimilarity.js';


export function SimilarityBadge({ result, compact = false }) {
  const { score, partial } = visualSimilarity(result);
  return <span className={`photo-similarity ${score === null ? 'unavailable' : score >= 75 ? 'high' : score < 50 ? 'low' : 'moderate'}`}>
    {score === null ? 'No score available' : compact ? `${score}% similar` : `${score}% photo similarity${score < 50 ? ' · low' : ''}${partial ? ' · fewer checks' : ''}`}
  </span>;
}

