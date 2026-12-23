export function choiceLabels(field) {
  const labels = field.props['option-labels'];
  const pairs = Array.isArray(labels?.[0]) ? labels : [labels];
  return new Map(
    pairs.filter((pair) => Array.isArray(pair) && pair.length === 2)
  );
}
